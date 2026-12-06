import type { AddressInfo } from 'node:net';
import type { Dose } from '@seniorcare/shared';
import { eq } from 'drizzle-orm';
import { io, type Socket } from 'socket.io-client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { notificationOutbox } from '../src/database/schema';
import { OutboxService } from '../src/modules/notifications/outbox.service';
import { EscalationService, MaterializerService } from '../src/modules/workers/escalation.service';
import { careSetup, createTestApp, eventId, listDoses, NOW, travel, type TestApp } from './helpers';

const morning = (doses: Dose[]) => doses.find((d) => d.localTime === '08:00' && d.localDate === '2026-06-15')!;

describe('Server-side escalation, outbox and realtime', () => {
  let t: TestApp;
  let sweeper: EscalationService;
  let outbox: OutboxService;

  beforeAll(async () => {
    t = await createTestApp();
    sweeper = t.get(EscalationService);
    outbox = t.get(OutboxService);
  });
  afterAll(() => t.close());
  beforeEach(() => {
    t.clock.set(NOW);
    t.push.sent.length = 0;
  });

  async function setupWithPush(seniorBody: Record<string, unknown> = {}) {
    const ctx = await careSetup(t, seniorBody);
    await ctx.caregiver.client
      .put('/v1/me/push-token', { pushToken: `ExponentPushToken[${eventId()}]`, platform: 'android' })
      .expect(204);
    await outbox.dispatch(); // flush the plan.updated notifications of the setup
    t.push.sent.length = 0;
    return ctx;
  }

  it('escalates an unconfirmed dose: late after 30 min, missed after 2 h, exactly once each', async () => {
    const { caregiver, senior, doses } = await setupWithPush();

    await travel(t, '2026-06-15T07:29:00Z', caregiver);
    await sweeper.sweep();
    expect((await caregiver.client.get(`/v1/alerts?seniorId=${senior.id}`)).body.items).toHaveLength(0);

    await travel(t, '2026-06-15T07:31:00Z', caregiver);
    await sweeper.sweep();
    await sweeper.sweep(); // idempotent
    let alerts = (await caregiver.client.get(`/v1/alerts?seniorId=${senior.id}`).expect(200)).body.items;
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ type: 'DOSE_LATE', severity: 'WARNING', doseId: morning(doses).id });

    await outbox.dispatch();
    expect(t.push.sent).toHaveLength(1);
    expect(t.push.sent[0]).toMatchObject({ title: 'Prise non confirmée', channelId: 'alerts', priority: 'high' });
    expect(t.push.sent[0]!.body).toBe("Ahmed n'a pas encore confirmé Metformine 850 mg de 08:00.");

    await travel(t, '2026-06-15T09:01:00Z', caregiver);
    await sweeper.sweep();
    alerts = (await caregiver.client.get(`/v1/alerts?seniorId=${senior.id}`).expect(200)).body.items;
    expect(alerts.map((a: { type: string }) => a.type)).toEqual(['DOSE_MISSED', 'DOSE_LATE']);
    const dose = (await listDoses(caregiver.client, senior.id)).find((d) => d.id === morning(doses).id)!;
    expect(dose).toMatchObject({ status: 'MISSED', escalationLevel: 2 });
  });

  it('a missed dose can still be confirmed later and is flagged late', async () => {
    const { seniorDevice, doses } = await setupWithPush();
    await travel(t, '2026-06-15T09:30:00Z', seniorDevice);
    await sweeper.sweep();
    const res = await seniorDevice.client
      .post(`/v1/doses/${morning(doses).id}/intake`, {
        clientEventId: eventId(),
        action: 'TAKEN',
        occurredAt: t.clock.now().toISOString(),
      })
      .expect(200);
    expect(res.body.dose).toMatchObject({ status: 'TAKEN', late: true });
  });

  it('snoozing postpones the escalation deadline', async () => {
    const { caregiver, seniorDevice, senior, doses } = await setupWithPush();
    await seniorDevice.client.post(`/v1/doses/${morning(doses).id}/snooze`, { minutes: 15 }).expect(200);

    await travel(t, '2026-06-15T07:35:00Z', caregiver);
    await sweeper.sweep();
    expect((await caregiver.client.get(`/v1/alerts?seniorId=${senior.id}`)).body.items).toHaveLength(0);

    await travel(t, '2026-06-15T07:46:00Z', caregiver);
    await sweeper.sweep();
    expect((await caregiver.client.get(`/v1/alerts?seniorId=${senior.id}`)).body.items).toHaveLength(1);
  });

  it('privacy mode hides the medication name from push notifications', async () => {
    await setupWithPush({ settings: { privacyMode: true } });
    t.clock.set('2026-06-15T07:31:00Z');
    await sweeper.sweep();
    await outbox.dispatch();
    const pushes = t.push.sent.filter((p) => p.channelId === 'alerts');
    expect(pushes.length).toBeGreaterThan(0);
    for (const p of pushes) expect(p.body).not.toContain('Metformine');
  });

  it('retries failed pushes with exponential backoff', async () => {
    const { caregiver } = await setupWithPush();
    t.clock.set('2026-06-15T07:31:00Z');
    await sweeper.sweep();

    const original = t.push.send.bind(t.push);
    t.push.send = () => Promise.resolve({ ok: false, invalidTokens: [], error: 'HTTP 503' });
    try {
      await outbox.dispatch();
    } finally {
      t.push.send = original;
    }
    const [row] = await t.db
      .select()
      .from(notificationOutbox)
      .where(eq(notificationOutbox.userId, caregiver.session.user.id));
    expect(row).toMatchObject({ status: 'PENDING', attempts: 1, lastError: 'HTTP 503' });
    expect(row!.nextAttemptAt.toISOString()).toBe('2026-06-15T07:31:10.000Z');

    expect(await outbox.dispatch()).toBe(0); // not due yet
    t.clock.advance(10_000);
    expect(await outbox.dispatch()).toBe(1);
    expect(t.push.sent.at(-1)?.title).toBe('Prise non confirmée');
  });

  it('acknowledging an alert removes it from the open feed', async () => {
    const { caregiver, senior } = await setupWithPush();
    await travel(t, '2026-06-15T07:31:00Z', caregiver);
    await sweeper.sweep();
    const [alert] = (await caregiver.client.get(`/v1/alerts?seniorId=${senior.id}`)).body.items;
    const ack = await caregiver.client.post(`/v1/alerts/${alert.id}/acknowledge`).expect(200);
    expect(ack.body.acknowledgedBy).toBe(caregiver.session.user.id);
    expect((await caregiver.client.get(`/v1/alerts?seniorId=${senior.id}`)).body.items).toHaveLength(0);
    expect((await caregiver.client.get(`/v1/alerts?seniorId=${senior.id}&status=all`)).body.items).toHaveLength(1);
  });

  it('keeps 7 days of doses materialised', async () => {
    const { caregiver, senior } = await careSetup(t);
    await travel(t, '2026-06-20T07:00:00Z', caregiver);
    await t.get(MaterializerService).run();
    const doses = await listDoses(caregiver.client, senior.id, '2026-06-26T00:00:00Z', 24);
    expect(doses.map((d) => d.localTime)).toEqual(['08:00', '20:00']);
  });

  describe('realtime dashboard (Socket.IO)', () => {
    let url: string;
    const sockets: Socket[] = [];
    beforeAll(async () => {
      await t.app.listen(0, '127.0.0.1');
      const { port } = t.app.getHttpServer().address() as AddressInfo;
      url = `http://127.0.0.1:${port}/realtime`;
    });
    afterAll(() => sockets.forEach((s) => s.disconnect()));

    function connect(token: string): Promise<Socket> {
      return new Promise((resolve, reject) => {
        const socket = io(url, { transports: ['websocket'], auth: { token }, forceNew: true });
        sockets.push(socket);
        socket.once('ready', () => resolve(socket));
        socket.once('error', (e: unknown) => reject(new Error(JSON.stringify(e))));
        socket.once('connect_error', reject);
      });
    }

    it('pushes dose updates to the caregiver in real time', async () => {
      const { caregiver, seniorDevice, doses } = await careSetup(t);
      const socket = await connect(caregiver.session.accessToken);
      const received = new Promise<Dose>((resolve) => socket.once('dose.updated', resolve));
      await seniorDevice.client
        .post(`/v1/doses/${morning(doses).id}/intake`, { clientEventId: eventId(), action: 'TAKEN', occurredAt: NOW })
        .expect(200);
      expect(await received).toMatchObject({ id: morning(doses).id, status: 'TAKEN' });
    });

    it('refuses connections without a valid token', async () => {
      await expect(connect('nope')).rejects.toThrow('UNAUTHENTICATED');
    });
  });
});
