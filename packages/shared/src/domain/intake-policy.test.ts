import { describe, expect, it } from 'vitest';
import { evaluateIntake, effectiveIntakeTime, isOnTime, type IntakeContext } from './intake-policy';

const at = (iso: string) => new Date(iso);
const SCHEDULED = at('2026-12-07T08:00:00Z');

function ctx(overrides: Partial<IntakeContext> = {}): IntakeContext {
  return {
    dose: { status: 'PENDING', scheduledAt: SCHEDULED, takenAt: null, clientEventId: null },
    request: {
      clientEventId: 'evt-1',
      action: 'TAKEN',
      occurredAt: at('2026-12-07T08:03:00Z'),
      acknowledgeRisk: false,
    },
    actor: 'SENIOR',
    now: at('2026-12-07T08:03:00Z'),
    cognitiveSafetyMode: false,
    minIntervalMinutes: 360,
    nearestOtherIntakeAt: null,
    ...overrides,
  };
}

describe('evaluateIntake', () => {
  it('accepts an on-time intake', () => {
    const decision = evaluateIntake(ctx());
    expect(decision).toEqual({
      outcome: 'ACCEPT',
      status: 'TAKEN',
      takenAt: at('2026-12-07T08:03:00Z'),
      late: false,
      alerts: [],
    });
  });

  it('treats the same client event as an idempotent replay', () => {
    const decision = evaluateIntake(
      ctx({
        dose: { status: 'TAKEN', scheduledAt: SCHEDULED, takenAt: SCHEDULED, clientEventId: 'evt-1' },
      }),
    );
    expect(decision).toEqual({ outcome: 'REPLAY' });
  });

  describe('double-dose guard (finding R4)', () => {
    const taken = {
      status: 'TAKEN' as const,
      scheduledAt: SCHEDULED,
      takenAt: at('2026-12-07T08:05:00Z'),
      clientEventId: 'evt-0',
    };

    it('rejects a second confirmation of a taken dose and raises a warning alert', () => {
      const decision = evaluateIntake(ctx({ dose: taken }));
      expect(decision).toMatchObject({
        outcome: 'REJECT',
        code: 'DOSE_ALREADY_TAKEN',
        alerts: [{ type: 'DOUBLE_DOSE_ATTEMPT', severity: 'WARNING' }],
        meta: { takenAt: '2026-12-07T08:05:00.000Z' },
      });
    });

    it('escalates the attempt to CRITICAL in cognitive-safety mode', () => {
      const decision = evaluateIntake(ctx({ dose: taken, cognitiveSafetyMode: true }));
      expect(decision).toMatchObject({
        alerts: [{ type: 'DOUBLE_DOSE_ATTEMPT', severity: 'CRITICAL' }],
      });
    });

    it('does not alert when trying to skip an already taken dose', () => {
      const decision = evaluateIntake(
        ctx({ dose: taken, request: { ...ctx().request, action: 'SKIPPED' } }),
      );
      expect(decision).toMatchObject({ outcome: 'REJECT', code: 'DOSE_ALREADY_TAKEN', alerts: [] });
    });

    it('asks for acknowledgement when another dose was taken too recently', () => {
      const decision = evaluateIntake(
        ctx({ nearestOtherIntakeAt: at('2026-12-07T06:30:00Z'), minIntervalMinutes: 180 }),
      );
      expect(decision).toMatchObject({
        outcome: 'REJECT',
        code: 'INTAKE_TOO_SOON',
        alerts: [],
        meta: { minIntervalMinutes: 180, lastIntakeAt: '2026-12-07T06:30:00.000Z' },
      });
    });

    it('records a too-soon intake once acknowledged, with a critical alert', () => {
      const decision = evaluateIntake(
        ctx({
          nearestOtherIntakeAt: at('2026-12-07T06:30:00Z'),
          minIntervalMinutes: 180,
          request: { ...ctx().request, acknowledgeRisk: true },
        }),
      );
      expect(decision).toMatchObject({
        outcome: 'ACCEPT',
        status: 'TAKEN',
        alerts: [{ type: 'DOUBLE_DOSE_RECORDED', severity: 'CRITICAL' }],
      });
    });

    it('blocks a too-soon intake from the senior in cognitive-safety mode, even if acknowledged', () => {
      const decision = evaluateIntake(
        ctx({
          cognitiveSafetyMode: true,
          nearestOtherIntakeAt: at('2026-12-07T07:30:00Z'),
          request: { ...ctx().request, acknowledgeRisk: true },
        }),
      );
      expect(decision).toMatchObject({
        outcome: 'REJECT',
        code: 'INTAKE_BLOCKED_SAFETY',
        alerts: [{ type: 'INTAKE_BLOCKED', severity: 'CRITICAL' }],
      });
    });

    it('lets a caregiver record an acknowledged too-soon intake in cognitive-safety mode', () => {
      const decision = evaluateIntake(
        ctx({
          actor: 'CAREGIVER',
          cognitiveSafetyMode: true,
          nearestOtherIntakeAt: at('2026-12-07T07:30:00Z'),
          request: { ...ctx().request, acknowledgeRisk: true },
        }),
      );
      expect(decision).toMatchObject({ outcome: 'ACCEPT', alerts: [{ type: 'DOUBLE_DOSE_RECORDED' }] });
    });

    it('accepts when the other intake is outside the minimum interval', () => {
      const decision = evaluateIntake(
        ctx({ nearestOtherIntakeAt: at('2026-12-06T20:00:00Z'), minIntervalMinutes: 360 }),
      );
      expect(decision).toMatchObject({ outcome: 'ACCEPT', alerts: [] });
    });
  });

  it('rejects an intake more than 2 hours before the schedule', () => {
    const decision = evaluateIntake(
      ctx({
        request: { ...ctx().request, occurredAt: at('2026-12-07T05:30:00Z') },
        now: at('2026-12-07T05:30:00Z'),
      }),
    );
    expect(decision).toMatchObject({ outcome: 'REJECT', code: 'DOSE_NOT_DUE' });
  });

  it('accepts a late confirmation of a dose marked missed (offline sync) and flags it late', () => {
    const decision = evaluateIntake(
      ctx({
        dose: { status: 'MISSED', scheduledAt: SCHEDULED, takenAt: null, clientEventId: null },
        request: { ...ctx().request, occurredAt: at('2026-12-07T08:10:00Z') },
        now: at('2026-12-07T12:00:00Z'),
      }),
    );
    expect(decision).toMatchObject({ outcome: 'ACCEPT', status: 'TAKEN', late: true });
  });

  it('flags an intake confirmed more than an hour after schedule as late', () => {
    const decision = evaluateIntake(
      ctx({
        request: { ...ctx().request, occurredAt: at('2026-12-07T09:30:00Z') },
        now: at('2026-12-07T09:30:00Z'),
      }),
    );
    expect(decision).toMatchObject({ outcome: 'ACCEPT', late: true });
  });

  it('skips a pending dose, and treats a repeated skip as a no-op', () => {
    const skip = { ...ctx().request, action: 'SKIPPED' as const };
    expect(evaluateIntake(ctx({ request: skip }))).toMatchObject({
      outcome: 'ACCEPT',
      status: 'SKIPPED',
      takenAt: null,
    });
    expect(
      evaluateIntake(
        ctx({
          request: { ...skip, clientEventId: 'evt-2' },
          dose: { status: 'SKIPPED', scheduledAt: SCHEDULED, takenAt: null, clientEventId: 'evt-1' },
        }),
      ),
    ).toEqual({ outcome: 'NOOP', status: 'SKIPPED' });
  });

  it('allows taking a dose that was previously skipped (change of mind)', () => {
    const decision = evaluateIntake(
      ctx({
        dose: { status: 'SKIPPED', scheduledAt: SCHEDULED, takenAt: null, clientEventId: 'evt-0' },
      }),
    );
    expect(decision).toMatchObject({ outcome: 'ACCEPT', status: 'TAKEN' });
  });
});

describe('effectiveIntakeTime', () => {
  const now = at('2026-12-07T08:00:00Z');
  it('keeps a past instant', () => {
    expect(effectiveIntakeTime(at('2026-12-07T07:00:00Z'), now)).toEqual(at('2026-12-07T07:00:00Z'));
  });
  it('tolerates small clock skew', () => {
    expect(effectiveIntakeTime(at('2026-12-07T08:03:00Z'), now)).toEqual(at('2026-12-07T08:03:00Z'));
  });
  it('clamps a far-future instant to now', () => {
    expect(effectiveIntakeTime(at('2026-12-07T10:00:00Z'), now)).toEqual(now);
  });
});

describe('isOnTime', () => {
  it('uses a ±60 minutes tolerance', () => {
    expect(isOnTime(SCHEDULED, at('2026-12-07T08:59:00Z'))).toBe(true);
    expect(isOnTime(SCHEDULED, at('2026-12-07T07:01:00Z'))).toBe(true);
    expect(isOnTime(SCHEDULED, at('2026-12-07T09:01:00Z'))).toBe(false);
  });
});
