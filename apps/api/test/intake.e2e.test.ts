import type { Dose } from '@seniorcare/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  careSetup,
  createTestApp,
  createTreatment,
  eventId,
  HOUR,
  listDoses,
  MINUTE,
  NOW,
  nextPhone,
  signIn,
  travel,
  type TestApp,
} from './helpers';

const at = (iso: string) => new Date(iso).toISOString();
const doseAt = (doses: Dose[], localTime: string, localDate = '2026-06-15') =>
  doses.find((d) => d.localTime === localTime && d.localDate === localDate)!;

describe('Dose intake (double-dose guard, idempotency, offline sync)', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => t.clock.set(NOW));

  it('materialises doses in the senior time zone (Africa/Casablanca)', async () => {
    const { doses } = await careSetup(t);
    const morning = doseAt(doses, '08:00');
    expect(morning.scheduledAt).toBe(at('2026-06-15T07:00:00Z'));
    expect(morning).toMatchObject({ status: 'PENDING', partOfDay: 'MORNING', escalationLevel: 0 });
    expect(doseAt(doses, '20:00').partOfDay).toBe('EVENING');
  });

  it('one-tap confirmation by the senior records an on-time intake', async () => {
    const { seniorDevice, doses } = await careSetup(t);
    const dose = doseAt(doses, '08:00');
    t.clock.advance(10 * MINUTE);
    const res = await seniorDevice.client
      .post(`/v1/doses/${dose.id}/intake`, { clientEventId: eventId(), action: 'TAKEN', occurredAt: t.clock.now().toISOString() })
      .expect(200);
    expect(res.body.replayed).toBe(false);
    expect(res.body.dose).toMatchObject({ status: 'TAKEN', late: false, source: 'SENIOR_APP' });
    expect(res.body.dose.takenAt).toBe(at('2026-06-15T07:10:00Z'));
  });

  it('is idempotent: replaying the same clientEventId returns the same result', async () => {
    const { seniorDevice, doses } = await careSetup(t);
    const dose = doseAt(doses, '08:00');
    const body = { clientEventId: eventId(), action: 'TAKEN', occurredAt: NOW };
    const first = await seniorDevice.client.post(`/v1/doses/${dose.id}/intake`, body).expect(200);
    const replay = await seniorDevice.client.post(`/v1/doses/${dose.id}/intake`, body).expect(200);
    expect(replay.body.replayed).toBe(true);
    expect(replay.body.dose).toEqual(first.body.dose);
  });

  it('blocks a second confirmation of a taken dose and alerts the caregiver (R4, cognitive mode)', async () => {
    const { caregiver, seniorDevice, senior, doses } = await careSetup(t, {
      settings: { cognitiveSafetyMode: true },
    });
    const dose = doseAt(doses, '08:00');
    await seniorDevice.client
      .post(`/v1/doses/${dose.id}/intake`, { clientEventId: eventId(), action: 'TAKEN', occurredAt: NOW })
      .expect(200);

    await travel(t, '2026-06-15T07:20:00Z', seniorDevice, caregiver);
    const res = await seniorDevice.client
      .post(`/v1/doses/${dose.id}/intake`, { clientEventId: eventId(), action: 'TAKEN', occurredAt: t.clock.now().toISOString() })
      .expect(409);
    expect(res.body.code).toBe('DOSE_ALREADY_TAKEN');
    expect(res.body.meta.takenAt).toBe(at(NOW));

    const alerts = await caregiver.client.get(`/v1/alerts?seniorId=${senior.id}`).expect(200);
    expect(alerts.body.items).toHaveLength(1);
    expect(alerts.body.items[0]).toMatchObject({ type: 'DOUBLE_DOSE_ATTEMPT', severity: 'CRITICAL', doseId: dose.id });
  });

  it('rejects confirmations more than 2 h before the scheduled time', async () => {
    const { seniorDevice, doses } = await careSetup(t);
    const evening = doseAt(doses, '20:00');
    const res = await seniorDevice.client
      .post(`/v1/doses/${evening.id}/intake`, { clientEventId: eventId(), action: 'TAKEN', occurredAt: NOW })
      .expect(422);
    expect(res.body.code).toBe('DOSE_NOT_DUE');
  });

  describe('minimum interval between two intakes of the same medicine', () => {
    async function closeDoses(seniorSettings: Record<string, unknown>) {
      const ctx = await careSetup(t, { settings: seniorSettings });
      // 08:00 and 12:00 → smallest gap 240 min → default minimum interval 120 min.
      const tr = await createTreatment(ctx.caregiver.client, ctx.senior.id, {
        customName: 'Doliprane',
        timesOfDay: ['08:00', '12:00'],
      });
      expect(tr.minIntervalMinutes).toBe(120);
      const all = await listDoses(ctx.caregiver.client, ctx.senior.id);
      const mine = all.filter((d) => d.treatmentId === tr.id);
      return { ...ctx, first: doseAt(mine, '08:00'), second: doseAt(mine, '12:00') };
    }

    it('cognitive-safety mode: the senior cannot take it too soon, the caregiver is alerted', async () => {
      const { caregiver, seniorDevice, senior, first, second } = await closeDoses({ cognitiveSafetyMode: true });
      await travel(t, '2026-06-15T09:30:00Z', seniorDevice, caregiver); // 10:30 local, late morning intake
      await seniorDevice.client
        .post(`/v1/doses/${first.id}/intake`, { clientEventId: eventId(), action: 'TAKEN', occurredAt: t.clock.now().toISOString() })
        .expect(200);

      await travel(t, '2026-06-15T10:00:00Z', seniorDevice, caregiver); // 11:00 local, only 30 min later
      const res = await seniorDevice.client
        .post(`/v1/doses/${second.id}/intake`, {
          clientEventId: eventId(),
          action: 'TAKEN',
          occurredAt: t.clock.now().toISOString(),
          acknowledgeRisk: true,
        })
        .expect(409);
      expect(res.body.code).toBe('INTAKE_BLOCKED_SAFETY');
      expect(res.body.meta.minIntervalMinutes).toBe(120);

      const alerts = await caregiver.client.get(`/v1/alerts?seniorId=${senior.id}`).expect(200);
      expect(alerts.body.items.map((a: { type: string }) => a.type)).toContain('INTAKE_BLOCKED');
    });

    it('autonomous mode: warns first, then records with a critical alert when the risk is acknowledged', async () => {
      const { caregiver, seniorDevice, senior, first, second } = await closeDoses({ cognitiveSafetyMode: false });
      await travel(t, '2026-06-15T09:30:00Z', seniorDevice, caregiver);
      await seniorDevice.client
        .post(`/v1/doses/${first.id}/intake`, { clientEventId: eventId(), action: 'TAKEN', occurredAt: t.clock.now().toISOString() })
        .expect(200);
      await travel(t, '2026-06-15T10:00:00Z', seniorDevice, caregiver);
      const occurredAt = t.clock.now().toISOString();

      const warn = await seniorDevice.client
        .post(`/v1/doses/${second.id}/intake`, { clientEventId: eventId(), action: 'TAKEN', occurredAt })
        .expect(409);
      expect(warn.body.code).toBe('INTAKE_TOO_SOON');

      const ok = await seniorDevice.client
        .post(`/v1/doses/${second.id}/intake`, { clientEventId: eventId(), action: 'TAKEN', occurredAt, acknowledgeRisk: true })
        .expect(200);
      expect(ok.body.dose.status).toBe('TAKEN');

      const alerts = await caregiver.client.get(`/v1/alerts?seniorId=${senior.id}`).expect(200);
      expect(alerts.body.items[0]).toMatchObject({ type: 'DOUBLE_DOSE_RECORDED', severity: 'CRITICAL' });
    });
  });

  it('lets the caregiver record an intake on behalf of the senior', async () => {
    const { caregiver, doses } = await careSetup(t);
    const res = await caregiver.client
      .post(`/v1/doses/${doseAt(doses, '08:00').id}/intake`, { clientEventId: eventId(), action: 'TAKEN', occurredAt: NOW })
      .expect(200);
    expect(res.body.dose).toMatchObject({ status: 'TAKEN', source: 'CAREGIVER', recordedBy: caregiver.session.user.id });
  });

  it('records a skipped dose without decrementing anything', async () => {
    const { seniorDevice, doses } = await careSetup(t);
    const res = await seniorDevice.client
      .post(`/v1/doses/${doseAt(doses, '08:00').id}/intake`, { clientEventId: eventId(), action: 'SKIPPED', occurredAt: NOW })
      .expect(200);
    expect(res.body.dose).toMatchObject({ status: 'SKIPPED', takenAt: null });
  });

  it('snoozes a pending dose ("remind me in 15 min") but never a taken one', async () => {
    const { seniorDevice, doses } = await careSetup(t);
    const dose = doseAt(doses, '08:00');
    const res = await seniorDevice.client.post(`/v1/doses/${dose.id}/snooze`, { minutes: 15 }).expect(200);
    expect(res.body.snoozedUntil).toBe(at('2026-06-15T07:15:00Z'));

    await seniorDevice.client
      .post(`/v1/doses/${dose.id}/intake`, { clientEventId: eventId(), action: 'TAKEN', occurredAt: NOW })
      .expect(200);
    const again = await seniorDevice.client.post(`/v1/doses/${dose.id}/snooze`, { minutes: 15 }).expect(409);
    expect(again.body.code).toBe('DOSE_NOT_PENDING');
  });

  it('decrements stock and raises a low-stock alert once', async () => {
    const ctx = await careSetup(t);
    const tr = await createTreatment(ctx.caregiver.client, ctx.senior.id, {
      customName: 'Amlodipine',
      timesOfDay: ['09:00'],
      stockQuantity: 4,
      lowStockThreshold: 3,
    });
    const dose = (await listDoses(ctx.caregiver.client, ctx.senior.id)).find((d) => d.treatmentId === tr.id)!;
    await travel(t, '2026-06-15T08:00:00Z', ctx.seniorDevice, ctx.caregiver);
    await ctx.seniorDevice.client
      .post(`/v1/doses/${dose.id}/intake`, { clientEventId: eventId(), action: 'TAKEN', occurredAt: t.clock.now().toISOString() })
      .expect(200);
    const treatments = await ctx.caregiver.client.get(`/v1/seniors/${ctx.senior.id}/treatments`).expect(200);
    expect(treatments.body.find((x: { id: string }) => x.id === tr.id).stockQuantity).toBe(3);
    const alerts = await ctx.caregiver.client.get(`/v1/alerts?seniorId=${ctx.senior.id}`).expect(200);
    expect(alerts.body.items.filter((a: { type: string }) => a.type === 'LOW_STOCK')).toHaveLength(1);
  });

  it('replays an offline queue in chronological order with per-event results', async () => {
    const { seniorDevice, doses } = await careSetup(t);
    const morning = doseAt(doses, '08:00');
    const evening = doseAt(doses, '20:00');
    await travel(t, '2026-06-15T20:00:00Z', seniorDevice); // the phone comes back online at 21:00 local

    const morningEvent = { doseId: morning.id, clientEventId: eventId(), action: 'TAKEN', occurredAt: '2026-06-15T07:05:00Z' };
    const eveningEvent = { doseId: evening.id, clientEventId: eventId(), action: 'TAKEN', occurredAt: '2026-06-15T19:02:00Z' };
    const res = await seniorDevice.client
      .post('/v1/sync/intakes', { events: [eveningEvent, morningEvent, { ...morningEvent, clientEventId: eventId() }] })
      .expect(200);

    const results = res.body.results as { clientEventId: string; ok: boolean; error?: { code: string } }[];
    expect(results.map((r) => r.ok)).toEqual([true, false, true]);
    expect(results[0]!.clientEventId).toBe(morningEvent.clientEventId);
    expect(results[1]!.error?.code).toBe('DOSE_ALREADY_TAKEN');

    const after = await listDoses(seniorDevice.client, seniorDevice.session.user.id, NOW, 24);
    expect(doseAt(after, '08:00')).toMatchObject({ status: 'TAKEN', late: false, takenAt: at('2026-06-15T07:05:00Z') });
    expect(doseAt(after, '20:00').status).toBe('TAKEN');
  });

  it('never trusts a device clock in the future', async () => {
    const { seniorDevice, doses } = await careSetup(t);
    const res = await seniorDevice.client
      .post(`/v1/doses/${doseAt(doses, '08:00').id}/intake`, {
        clientEventId: eventId(),
        action: 'TAKEN',
        occurredAt: new Date(Date.parse(NOW) + 3 * HOUR).toISOString(),
      })
      .expect(200);
    expect(res.body.dose.takenAt).toBe(at(NOW));
  });

  it('serves the 72 h offline plan to the senior device', async () => {
    const { seniorDevice, senior, treatment } = await careSetup(t);
    const res = await seniorDevice.client.get(`/v1/seniors/${senior.id}/plan`).expect(200);
    expect(res.body.senior.id).toBe(senior.id);
    expect(res.body.treatments.map((x: { id: string }) => x.id)).toContain(treatment.id);
    // From the start of the local day until now + 72 h: 08:00 & 20:00 for 15, 16, 17 June + 18 June 08:00 (< 07:00Z+72h)
    expect(res.body.doses).toHaveLength(6);
  });

  it('computes the adherence report per local day', async () => {
    const { caregiver, seniorDevice, senior, doses } = await careSetup(t);
    await seniorDevice.client
      .post(`/v1/doses/${doseAt(doses, '08:00').id}/intake`, { clientEventId: eventId(), action: 'TAKEN', occurredAt: NOW })
      .expect(200);
    const res = await caregiver.client
      .get(`/v1/seniors/${senior.id}/adherence?from=2026-06-15&to=2026-06-15`)
      .expect(200);
    expect(res.body.totals).toMatchObject({ scheduled: 2, taken: 1, takenOnTime: 1, pending: 1 });
    expect(res.body.days).toHaveLength(1);
  });

  it('does not let a stranger touch someone else\'s doses (IDOR)', async () => {
    const { doses, senior } = await careSetup(t);
    const stranger = await signIn(t, nextPhone(), { displayName: 'Intrus' });
    const res = await stranger.client
      .post(`/v1/doses/${doseAt(doses, '08:00').id}/intake`, { clientEventId: eventId(), action: 'TAKEN', occurredAt: NOW })
      .expect(404);
    expect(res.body.code).toBe('NOT_FOUND');
    await stranger.client.get(`/v1/seniors/${senior.id}/plan`).expect(404);
  });
});
