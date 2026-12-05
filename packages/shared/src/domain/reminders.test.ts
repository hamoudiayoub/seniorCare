import { describe, expect, it } from 'vitest';
import { planReminders, type PlannableDose } from './reminders';

const settings = { reminderRepeatMinutes: 10, reminderMaxRepeats: 3, cognitiveSafetyMode: false };
const dose = (id: string, iso: string, extra: Partial<PlannableDose> = {}): PlannableDose => ({
  id,
  status: 'PENDING',
  scheduledAt: new Date(iso),
  snoozedUntil: null,
  ...extra,
});
const now = new Date('2026-12-07T07:00:00Z');

describe('planReminders', () => {
  it('plans the initial reminder and the bounded repeats (R3)', () => {
    const plan = planReminders([dose('a', '2026-12-07T08:00:00Z')], settings, { now });
    expect(plan.map((p) => p.fireAt.toISOString())).toEqual([
      '2026-12-07T08:00:00.000Z',
      '2026-12-07T08:10:00.000Z',
      '2026-12-07T08:20:00.000Z',
      '2026-12-07T08:30:00.000Z',
    ]);
    expect(plan.map((p) => p.items[0]!.sequence)).toEqual([0, 1, 2, 3]);
    expect(plan.every((p) => p.style === 'ORDER')).toBe(true);
  });

  it('phrases repeats as questions in cognitive-safety mode (R4)', () => {
    const plan = planReminders(
      [dose('a', '2026-12-07T08:00:00Z')],
      { ...settings, cognitiveSafetyMode: true },
      { now },
    );
    expect(plan.map((p) => p.style)).toEqual(['ORDER', 'QUESTION', 'QUESTION', 'QUESTION']);
  });

  it('groups doses due at the same minute into a single notification (FR-25)', () => {
    const plan = planReminders(
      [dose('b', '2026-12-07T08:00:00Z'), dose('a', '2026-12-07T08:00:30Z')],
      { ...settings, reminderMaxRepeats: 0 },
      { now },
    );
    expect(plan).toHaveLength(1);
    expect(plan[0]!.items.map((i) => i.doseId)).toEqual(['a', 'b']);
    expect(plan[0]!.key).toBe(`reminder-${Date.parse('2026-12-07T08:00:00Z')}`);
  });

  it('marks a mixed group as ORDER when one item is an initial reminder', () => {
    const plan = planReminders(
      [dose('a', '2026-12-07T08:00:00Z'), dose('b', '2026-12-07T08:10:00Z')],
      { ...settings, cognitiveSafetyMode: true, reminderMaxRepeats: 1 },
      { now },
    );
    const at810 = plan.find((p) => p.fireAt.toISOString() === '2026-12-07T08:10:00.000Z')!;
    expect(at810.items).toHaveLength(2);
    expect(at810.style).toBe('ORDER');
  });

  it('ignores non-pending doses and past fire times', () => {
    const plan = planReminders(
      [
        dose('taken', '2026-12-07T08:00:00Z', { status: 'TAKEN' }),
        dose('past', '2026-12-07T06:45:00Z'),
      ],
      settings,
      { now },
    );
    expect(plan.map((p) => p.fireAt.toISOString())).toEqual([
      '2026-12-07T07:05:00.000Z',
      '2026-12-07T07:15:00.000Z',
    ]);
  });

  it('restarts the sequence after a snooze', () => {
    const plan = planReminders(
      [dose('a', '2026-12-07T08:00:00Z', { snoozedUntil: new Date('2026-12-07T08:15:00Z') })],
      { ...settings, reminderMaxRepeats: 1 },
      { now },
    );
    expect(plan.map((p) => p.fireAt.toISOString())).toEqual([
      '2026-12-07T08:15:00.000Z',
      '2026-12-07T08:25:00.000Z',
    ]);
  });

  it('keeps the earliest notifications when hitting the platform cap', () => {
    const doses = Array.from({ length: 30 }, (_, i) =>
      dose(`d${i}`, new Date(Date.parse('2026-12-07T08:00:00Z') + i * 3_600_000).toISOString()),
    );
    const plan = planReminders(doses, settings, { now, maxNotifications: 10 });
    expect(plan).toHaveLength(10);
    expect(plan[0]!.fireAt.toISOString()).toBe('2026-12-07T08:00:00.000Z');
    const times = plan.map((p) => p.fireAt.getTime());
    expect([...times].sort((a, b) => a - b)).toEqual(times);
  });
});
