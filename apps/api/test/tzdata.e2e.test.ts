import { and, eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { checkTzdata, OutdatedTzdataError } from '../src/common/tzdata';
import { doses } from '../src/database/schema';
import { MaterializerService } from '../src/modules/workers/escalation.service';
import { TzRealignService } from '../src/modules/workers/tz-realign.service';
import { careSetup, createTestApp, eventId, HOUR, NOW, type TestApp } from './helpers';

/**
 * Morocco returned to GMT on 2026-09-20. A runtime with an older tz database materialises every
 * reminder one hour early; these tests simulate such rows and check that the platform heals them.
 */
describe('Time-zone database changes', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });
  afterAll(() => t.close());
  beforeEach(() => t.clock.set(NOW));

  const rowsOf = (treatmentId: string) =>
    t.db.select().from(doses).where(eq(doses.treatmentId, treatmentId)).orderBy(doses.scheduledAt);

  it('re-derives the instant of upcoming doses from their wall-clock slot', async () => {
    const { treatment } = await careSetup(t);
    const before = await rowsOf(treatment.id);
    const [first, second] = before;
    // Simulate rows written by a runtime with stale rules: one hour early.
    for (const row of [first!, second!]) {
      await t.db
        .update(doses)
        .set({ scheduledAt: new Date(row.scheduledAt.getTime() - HOUR) })
        .where(eq(doses.id, row.id));
    }

    const fixed = await t.get(TzRealignService).run();

    expect(fixed).toBe(2);
    const after = await rowsOf(treatment.id);
    expect(after.map((r) => r.scheduledAt.toISOString())).toEqual(before.map((r) => r.scheduledAt.toISOString()));
    expect(after.find((r) => r.id === first!.id)?.nextEscalationAt?.toISOString()).toBe(
      before.find((r) => r.id === first!.id)?.nextEscalationAt?.toISOString(),
    );
    // Idempotent.
    expect(await t.get(TzRealignService).run()).toBe(0);
  });

  it('never moves a dose that was already acted upon', async () => {
    const { treatment, seniorDevice, doses: list } = await careSetup(t);
    const morning = list.find((d) => d.localTime === '08:00')!;
    await seniorDevice.client
      .post(`/v1/doses/${morning.id}/intake`, { clientEventId: eventId(), action: 'TAKEN', occurredAt: NOW })
      .expect(200);
    const shifted = new Date(Date.parse(morning.scheduledAt) - HOUR);
    await t.db.update(doses).set({ scheduledAt: shifted }).where(eq(doses.id, morning.id));

    await t.get(TzRealignService).run();

    const [row] = await t.db.select().from(doses).where(and(eq(doses.id, morning.id), eq(doses.treatmentId, treatment.id)));
    expect(row?.scheduledAt.toISOString()).toBe(shifted.toISOString());
  });

  it('does not materialise a wall-clock slot twice when instants differ', async () => {
    const { treatment } = await careSetup(t);
    const before = await rowsOf(treatment.id);
    await t.db
      .update(doses)
      .set({ scheduledAt: new Date(before[0]!.scheduledAt.getTime() - HOUR) })
      .where(eq(doses.id, before[0]!.id));

    await t.get(MaterializerService).run();

    expect(await rowsOf(treatment.id)).toHaveLength(before.length);
  });
});

describe('checkTzdata (startup guard)', () => {
  const problem = {
    zone: 'Africa/Casablanca',
    at: '2026-10-15T12:00:00Z',
    offsetMinutes: 0,
    since: '2026c',
    reason: 'Morocco returned to GMT on 2026-09-20',
    actualOffsetMinutes: 60,
  };

  it('refuses to start in production with an outdated tz database', () => {
    expect(() => checkTzdata({ NODE_ENV: 'production', TZDATA_ENFORCE: undefined }, () => undefined, [problem])).toThrow(
      OutdatedTzdataError,
    );
  });

  it('only warns outside production, unless enforcement is requested', () => {
    const warnings: string[] = [];
    checkTzdata({ NODE_ENV: 'development', TZDATA_ENFORCE: undefined }, (m) => warnings.push(m), [problem]);
    expect(warnings[0]).toContain('Africa/Casablanca');
    expect(() => checkTzdata({ NODE_ENV: 'development', TZDATA_ENFORCE: true }, () => undefined, [problem])).toThrow();
  });

  it('is silent with a current tz database', () => {
    const warnings: string[] = [];
    checkTzdata({ NODE_ENV: 'production', TZDATA_ENFORCE: undefined }, (m) => warnings.push(m), []);
    expect(warnings).toEqual([]);
  });
});
