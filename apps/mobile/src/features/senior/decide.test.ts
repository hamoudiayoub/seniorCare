import { ERROR_CODES } from '@seniorcare/shared';
import { dose, plan, treatment } from '../../test-utils/fixtures';
import { decideLocally, toOutcome } from './decide';

const at = (iso: string) => new Date(iso);

describe('decideLocally (offline double-dose guard)', () => {
  it('accepts a due dose on time', () => {
    const d = dose();
    const decision = decideLocally(plan([d]), d, 'TAKEN', false, at('2026-06-15T07:05:00Z'));
    expect(decision).toMatchObject({ outcome: 'ACCEPT', status: 'TAKEN', late: false });
  });

  it('rejects a dose that is not due yet', () => {
    const d = dose();
    const decision = decideLocally(plan([d]), d, 'TAKEN', false, at('2026-06-15T03:00:00Z'));
    expect(decision).toMatchObject({ outcome: 'REJECT', code: ERROR_CODES.DOSE_NOT_DUE });
  });

  it('rejects a second intake of the same dose and raises a family alert', () => {
    const d = dose({ status: 'TAKEN', takenAt: '2026-06-15T07:02:00.000Z' });
    const decision = decideLocally(plan([d], { cognitiveSafetyMode: true }), d, 'TAKEN', false, at('2026-06-15T07:30:00Z'));
    expect(decision).toMatchObject({
      outcome: 'REJECT',
      code: ERROR_CODES.DOSE_ALREADY_TAKEN,
      alerts: [{ type: 'DOUBLE_DOSE_ATTEMPT', severity: 'CRITICAL' }],
    });
  });

  it('blocks a too-close intake of another dose in cognitive-safety mode', () => {
    const morning = dose({ status: 'TAKEN', takenAt: '2026-06-15T07:00:00.000Z' });
    const noon = dose({ scheduledAt: '2026-06-15T09:00:00.000Z', localTime: '10:00' });
    const decision = decideLocally(
      plan([morning, noon], { cognitiveSafetyMode: true }),
      noon,
      'TAKEN',
      false,
      at('2026-06-15T08:30:00Z'),
    );
    expect(decision).toMatchObject({ outcome: 'REJECT', code: ERROR_CODES.INTAKE_BLOCKED_SAFETY });
  });

  it('asks for confirmation (too soon) outside cognitive-safety mode, and accepts once acknowledged', () => {
    const morning = dose({ status: 'TAKEN', takenAt: '2026-06-15T07:00:00.000Z' });
    const noon = dose({ scheduledAt: '2026-06-15T09:00:00.000Z', localTime: '10:00' });
    const p = plan([morning, noon]);
    expect(decideLocally(p, noon, 'TAKEN', false, at('2026-06-15T08:30:00Z'))).toMatchObject({
      outcome: 'REJECT',
      code: ERROR_CODES.INTAKE_TOO_SOON,
    });
    expect(decideLocally(p, noon, 'TAKEN', true, at('2026-06-15T08:30:00Z'))).toMatchObject({ outcome: 'ACCEPT' });
  });

  it('ignores intakes of other treatments when checking the minimum interval', () => {
    const other = dose({ treatmentId: '11111111-1111-4111-8111-111111111111', status: 'TAKEN', takenAt: '2026-06-15T07:00:00.000Z' });
    const d = dose({ scheduledAt: '2026-06-15T07:30:00.000Z' });
    const p = plan([other, d], {
      cognitiveSafetyMode: true,
      treatments: [treatment(), treatment({ id: '11111111-1111-4111-8111-111111111111' })],
    });
    expect(decideLocally(p, d, 'TAKEN', false, at('2026-06-15T07:31:00Z'))).toMatchObject({ outcome: 'ACCEPT' });
  });
});

describe('toOutcome', () => {
  it('maps server rejections to screen states', () => {
    expect(toOutcome(ERROR_CODES.DOSE_ALREADY_TAKEN, { takenAt: '2026-06-15T07:00:00.000Z' })).toEqual({
      kind: 'already-taken',
      takenAt: '2026-06-15T07:00:00.000Z',
    });
    expect(toOutcome(ERROR_CODES.INTAKE_BLOCKED_SAFETY, {})).toEqual({ kind: 'blocked', lastIntakeAt: null });
    expect(toOutcome(ERROR_CODES.INTAKE_TOO_SOON, { lastIntakeAt: 'x' })).toEqual({ kind: 'too-soon', lastIntakeAt: 'x' });
    expect(toOutcome(ERROR_CODES.DOSE_NOT_DUE, {})).toEqual({ kind: 'not-due', scheduledAt: '' });
    expect(toOutcome('SOMETHING_ELSE', {})).toEqual({ kind: 'not-found' });
  });
});
