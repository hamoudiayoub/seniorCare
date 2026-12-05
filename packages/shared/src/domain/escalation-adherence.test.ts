import { describe, expect, it } from 'vitest';
import { currentStreak, dailyAdherence, summarize, type AdherenceDose } from './adherence';
import { escalationDeadlines, evaluateEscalation, nextEscalationAt } from './escalation';
import { maskPhone, normalizeMoroccanMobile } from './phone';

const settings = { escalationDelayMinutes: 30, missedAfterMinutes: 120 };
const scheduledAt = new Date('2026-12-07T20:00:00Z');
const pending = { status: 'PENDING' as const, escalationLevel: 0, scheduledAt, snoozedUntil: null };

describe('escalation policy', () => {
  it('computes late and missed deadlines', () => {
    const { lateAt, missedAt } = escalationDeadlines(pending, settings);
    expect(lateAt.toISOString()).toBe('2026-12-07T20:30:00.000Z');
    expect(missedAt.toISOString()).toBe('2026-12-07T22:00:00.000Z');
  });

  it('shifts deadlines by the snooze, capped at 60 minutes', () => {
    const snoozed = escalationDeadlines(
      { scheduledAt, snoozedUntil: new Date('2026-12-07T20:15:00Z') },
      settings,
    );
    expect(snoozed.lateAt.toISOString()).toBe('2026-12-07T20:45:00.000Z');
    const capped = escalationDeadlines(
      { scheduledAt, snoozedUntil: new Date('2026-12-07T23:00:00Z') },
      settings,
    );
    expect(capped.lateAt.toISOString()).toBe('2026-12-07T21:30:00.000Z');
  });

  it('escalates to LATE then MISSED', () => {
    expect(evaluateEscalation(pending, settings, new Date('2026-12-07T20:29:59Z'))).toBeNull();
    expect(evaluateEscalation(pending, settings, new Date('2026-12-07T20:30:00Z'))).toEqual({
      level: 1,
      kind: 'LATE',
    });
    expect(
      evaluateEscalation({ ...pending, escalationLevel: 1 }, settings, new Date('2026-12-07T21:00:00Z')),
    ).toBeNull();
    expect(
      evaluateEscalation({ ...pending, escalationLevel: 1 }, settings, new Date('2026-12-07T22:00:00Z')),
    ).toEqual({ level: 2, kind: 'MISSED' });
  });

  it('jumps straight to MISSED when both deadlines have passed (worker downtime)', () => {
    expect(evaluateEscalation(pending, settings, new Date('2026-12-08T01:00:00Z'))).toEqual({
      level: 2,
      kind: 'MISSED',
    });
  });

  it('never escalates closed doses', () => {
    const taken = { ...pending, status: 'TAKEN' as const };
    expect(evaluateEscalation(taken, settings, new Date('2026-12-08T01:00:00Z'))).toBeNull();
    expect(nextEscalationAt(taken, settings)).toBeNull();
  });

  it('exposes the next sweep instant per level', () => {
    expect(nextEscalationAt(pending, settings)?.toISOString()).toBe('2026-12-07T20:30:00.000Z');
    expect(nextEscalationAt({ ...pending, escalationLevel: 1 }, settings)?.toISOString()).toBe(
      '2026-12-07T22:00:00.000Z',
    );
    expect(nextEscalationAt({ ...pending, escalationLevel: 2 }, settings)).toBeNull();
  });
});

describe('adherence', () => {
  const d = (
    localDate: string,
    status: AdherenceDose['status'],
    takenOffsetMin: number | null = 0,
  ): AdherenceDose => {
    const scheduled = new Date(`${localDate}T08:00:00Z`);
    return {
      localDate,
      status,
      scheduledAt: scheduled,
      takenAt:
        status === 'TAKEN' && takenOffsetMin !== null
          ? new Date(scheduled.getTime() + takenOffsetMin * 60_000)
          : null,
    };
  };

  it('summarises rates over closed doses only', () => {
    const totals = summarize([
      d('2026-12-01', 'TAKEN', 5),
      d('2026-12-01', 'TAKEN', 90),
      d('2026-12-01', 'MISSED'),
      d('2026-12-01', 'PENDING'),
    ]);
    expect(totals).toEqual({
      scheduled: 4,
      taken: 2,
      takenOnTime: 1,
      missed: 1,
      skipped: 0,
      pending: 1,
      rate: 0.667,
      onTimeRate: 0.333,
    });
    expect(summarize([d('2026-12-01', 'PENDING')]).rate).toBeNull();
  });

  it('builds a per-day report including empty days', () => {
    const days = dailyAdherence(
      [d('2026-12-01', 'TAKEN'), d('2026-12-03', 'SKIPPED')],
      '2026-12-01',
      '2026-12-03',
    );
    expect(days.map((x) => [x.date, x.scheduled, x.rate])).toEqual([
      ['2026-12-01', 1, 1],
      ['2026-12-02', 0, null],
      ['2026-12-03', 1, 0],
    ]);
  });

  it('computes the current streak, ignoring empty days and an in-progress today', () => {
    const days = dailyAdherence(
      [
        d('2026-12-01', 'MISSED'),
        d('2026-12-02', 'TAKEN'),
        d('2026-12-04', 'TAKEN'),
        d('2026-12-05', 'TAKEN'),
        d('2026-12-05', 'PENDING'),
      ],
      '2026-12-01',
      '2026-12-05',
    );
    expect(currentStreak(days)).toBe(2);
    expect(currentStreak([])).toBe(0);
  });

  it('breaks the streak on a past day left pending', () => {
    const days = dailyAdherence(
      [d('2026-12-01', 'TAKEN'), d('2026-12-02', 'PENDING'), d('2026-12-03', 'TAKEN')],
      '2026-12-01',
      '2026-12-03',
    );
    expect(currentStreak(days)).toBe(1);
  });
});

describe('Moroccan phone numbers', () => {
  it.each([
    ['0612345678', '+212612345678'],
    ['06 12 34 56 78', '+212612345678'],
    ['+212 7-12-34-56-78', '+212712345678'],
    ['00212612345678', '+212612345678'],
    ['212612345678', '+212612345678'],
    ['+2120612345678', '+212612345678'],
    ['612345678', '+212612345678'],
  ])('normalises %s', (input, expected) => {
    expect(normalizeMoroccanMobile(input)).toBe(expected);
  });

  it.each(['0522123456', '+33612345678', '12345', '06123456789', 'abc'])('rejects %s', (input) => {
    expect(normalizeMoroccanMobile(input)).toBeNull();
  });

  it('masks numbers', () => {
    expect(maskPhone('+212612345678')).toBe('+2126•• ••• •78');
    expect(maskPhone('+21')).toBe('••••');
  });
});
