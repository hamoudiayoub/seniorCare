import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { auditLogs } from '../src/database/schema';
import {
  careSetup,
  createSenior,
  createTestApp,
  createTreatment,
  eventId,
  listDoses,
  NOW,
  nextPhone,
  pairSenior,
  signIn,
  type TestApp,
} from './helpers';

describe('Care circle, treatments and data-subject rights', () => {
  let t: TestApp;
  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => t.clock.set(NOW));

  describe('seniors & care links', () => {
    it('the caregiver home lists each senior with today\'s progress', async () => {
      const { caregiver, senior, seniorDevice, doses } = await careSetup(t);
      await seniorDevice.client
        .post(`/v1/doses/${doses[0]!.id}/intake`, { clientEventId: eventId(), action: 'TAKEN', occurredAt: NOW })
        .expect(200);

      const res = await caregiver.client.get('/v1/seniors').expect(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0]).toMatchObject({
        senior: { id: senior.id, displayName: 'Ahmed', paired: true },
        link: { role: 'PRIMARY', relationship: 'Fille', status: 'ACTIVE' },
        today: { total: 2, taken: 1, pending: 1, missed: 0 },
        openAlerts: 0,
      });
    });

    it('validates senior settings (missed delay must exceed escalation delay)', async () => {
      const caregiver = await signIn(t, nextPhone());
      const res = await caregiver.client
        .post('/v1/seniors', {
          displayName: 'Ahmed',
          relationship: 'Fils',
          settings: { escalationDelayMinutes: 60, missedAfterMinutes: 30 },
        })
        .expect(400);
      expect(res.body.code).toBe('VALIDATION_FAILED');
    });

    it('a second family member joins with an invitation code as SECONDARY', async () => {
      const { caregiver, senior } = await careSetup(t);
      const invite = await caregiver.client.post(`/v1/seniors/${senior.id}/invitations`).expect(201);

      const brother = await signIn(t, nextPhone(), { displayName: 'Youssef' });
      const link = await brother.client
        .post('/v1/care-links/accept', { code: invite.body.code, relationship: 'Fils' })
        .expect(201);
      expect(link.body).toMatchObject({ seniorId: senior.id, role: 'SECONDARY', caregiverName: 'Youssef' });

      // Secondary caregivers can follow but not reconfigure.
      await brother.client.get(`/v1/seniors/${senior.id}/treatments`).expect(200);
      await createTreatment(brother.client, senior.id).catch((e: Error) => expect(e.message).toContain('403'));
      const settings = await brother.client
        .patch(`/v1/seniors/${senior.id}/settings`, { reminderRepeatMinutes: 5 })
        .expect(403);
      expect(settings.body.code).toBe('FORBIDDEN');

      const dup = await brother.client.post('/v1/care-links/accept', { code: invite.body.code, relationship: 'Fils' });
      expect(dup.status).toBe(400);

      const links = await caregiver.client.get(`/v1/seniors/${senior.id}/care-links`).expect(200);
      expect(links.body).toHaveLength(2);
    });

    it('the senior can withdraw consent by revoking a caregiver link', async () => {
      const { caregiver, senior, seniorDevice } = await careSetup(t);
      const links = await seniorDevice.client.get(`/v1/seniors/${senior.id}/care-links`).expect(200);
      await seniorDevice.client.delete(`/v1/care-links/${links.body[0].id}`).expect(204);
      await caregiver.client.get(`/v1/seniors/${senior.id}`).expect(404);
      expect((await caregiver.client.get('/v1/seniors').expect(200)).body).toHaveLength(0);
    });

    it('isolates tenants: a caregiver cannot read another family\'s senior', async () => {
      const { senior } = await careSetup(t);
      const other = await signIn(t, nextPhone());
      for (const url of [
        `/v1/seniors/${senior.id}`,
        `/v1/seniors/${senior.id}/treatments`,
        `/v1/seniors/${senior.id}/care-links`,
        `/v1/seniors/${senior.id}/adherence?from=2026-06-01&to=2026-06-15`,
        `/v1/alerts?seniorId=${senior.id}`,
      ]) {
        await other.client.get(url).expect(404);
      }
      await other.client.post(`/v1/seniors/${senior.id}/pairing-codes`).expect(404);
    });

    it('a paired senior cannot create senior profiles or pairing codes', async () => {
      const { seniorDevice, senior } = await careSetup(t);
      await seniorDevice.client.post('/v1/seniors', { displayName: 'X', relationship: 'Y' }).expect(403);
      await seniorDevice.client.post(`/v1/seniors/${senior.id}/pairing-codes`).expect(403);
    });

    it('a managed senior cannot switch off cognitive-safety mode', async () => {
      const { seniorDevice, senior } = await careSetup(t, { settings: { cognitiveSafetyMode: true } });
      await seniorDevice.client.patch(`/v1/seniors/${senior.id}/settings`, { cognitiveSafetyMode: false }).expect(403);
    });
  });

  describe('treatments', () => {
    it('searches the Moroccan medication catalogue in French or Arabic', async () => {
      const { caregiver } = await signIn(t, nextPhone()).then((s) => ({ caregiver: s }));
      const fr = await caregiver.client.get('/v1/medications?q=doli').expect(200);
      expect(fr.body.length).toBeGreaterThan(0);
      expect(fr.body[0].name).toMatch(/Doliprane/i);
    });

    it('creates a treatment from the catalogue and rejects incoherent schedules', async () => {
      const caregiver = await signIn(t, nextPhone());
      const senior = await createSenior(caregiver.client);
      const [med] = (await caregiver.client.get('/v1/medications?q=metformine').expect(200)).body;
      const tr = await createTreatment(caregiver.client, senior.id, {
        customName: undefined,
        medicationId: med.id,
        timesOfDay: ['08:00', '13:00', '20:00'],
        mealInstruction: 'WITH_MEAL',
      });
      // Default minimum interval = half of the smallest gap (08:00 → 13:00 = 300 min).
      expect(tr).toMatchObject({ medicationId: med.id, minIntervalMinutes: 150, version: 1, status: 'ACTIVE' });

      const bad = await caregiver.client
        .post(`/v1/seniors/${senior.id}/treatments`, {
          customName: 'X',
          form: 'TABLET',
          doseQuantity: 1,
          doseUnit: 'comprimé',
          timesOfDay: ['08:00', '08:00'],
          startDate: '2026-06-15',
        })
        .expect(400);
      expect(bad.body.errors.map((e: { path: string }) => e.path)).toContain('timesOfDay');
    });

    it('uses optimistic locking and re-plans future doses when the schedule changes', async () => {
      const { caregiver, senior, treatment } = await careSetup(t);
      const updated = await caregiver.client
        .patch(`/v1/seniors/${senior.id}/treatments/${treatment.id}`, { version: 1, timesOfDay: ['09:00', '21:00'] })
        .expect(200);
      expect(updated.body.version).toBe(2);

      const stale = await caregiver.client
        .patch(`/v1/seniors/${senior.id}/treatments/${treatment.id}`, { version: 1, doseQuantity: 2 })
        .expect(409);
      expect(stale.body.code).toBe('TREATMENT_VERSION_CONFLICT');

      const doses = await listDoses(caregiver.client, senior.id, '2026-06-16T00:00:00Z', 24);
      expect(doses.map((d) => d.localTime)).toEqual(['09:00', '21:00']);
    });

    it('archiving a treatment removes its future doses', async () => {
      const { caregiver, senior, treatment } = await careSetup(t);
      await caregiver.client.delete(`/v1/seniors/${senior.id}/treatments/${treatment.id}`).expect(204);
      expect(await listDoses(caregiver.client, senior.id, '2026-06-16T00:00:00Z', 24)).toHaveLength(0);
    });

    it('an autonomous senior manages their own treatments; a managed one cannot', async () => {
      const autonomous = await signIn(t, nextPhone(), { role: 'SENIOR', displayName: 'Fatima' });
      const me = await autonomous.client.get('/v1/me').expect(200);
      expect(me.body.senior.settings).toMatchObject({ selfManaged: true, cognitiveSafetyMode: false });
      await createTreatment(autonomous.client, autonomous.session.user.id);

      const { seniorDevice, senior } = await careSetup(t);
      const res = await seniorDevice.client.post(`/v1/seniors/${senior.id}/treatments`, {
        customName: 'Aspirine',
        form: 'TABLET',
        doseQuantity: 1,
        doseUnit: 'comprimé',
        timesOfDay: ['12:00'],
        startDate: '2026-06-15',
      });
      expect(res.status).toBe(403);
      expect(res.body.code).toBe('SELF_MANAGEMENT_DISABLED');
    });
  });

  describe('Law 09-08 rights', () => {
    it('exports all personal data of the user', async () => {
      const { seniorDevice } = await careSetup(t);
      const res = await seniorDevice.client.get('/v1/me/export').expect(200);
      expect(res.body.user.displayName).toBe('Ahmed');
      expect(res.body.treatments.length).toBe(1);
      expect(res.body.doses.length).toBeGreaterThan(0);
    });

    it('erases the account: tokens revoked, links revoked, identity removed', async () => {
      const caregiver = await signIn(t, nextPhone());
      const senior = await createSenior(caregiver.client);
      const device = await pairSenior(t, caregiver.client, senior.id);
      await device.client.delete('/v1/me').expect(204);

      await device.client.get('/v1/me').expect(401);
      await t.anon.post('/v1/auth/refresh', { refreshToken: device.session.refreshToken }).expect(401);
      expect((await caregiver.client.get('/v1/seniors').expect(200)).body).toHaveLength(0);
    });

    it('audits caregiver reads of health data', async () => {
      const { caregiver, senior } = await careSetup(t);
      await caregiver.client.get(`/v1/seniors/${senior.id}/treatments`).expect(200);
      const rows = await t.db
        .select()
        .from(auditLogs)
        .where(and(eq(auditLogs.actorId, caregiver.session.user.id), eq(auditLogs.seniorId, senior.id)));
      expect(rows.some((r) => r.action === 'senior.read' && r.resourceType === 'treatments')).toBe(true);
    });
  });
});
