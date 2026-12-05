import { describe, expect, it } from 'vitest';
import {
  defaultMinIntervalMinutes,
  eachLocalDate,
  expandSchedule,
  isValidTimeZone,
  localDayBounds,
  minutesOfDay,
  normalizeTimes,
  parseTimeOfDay,
  partOfDay,
  smallestGapMinutes,
  toLocalDate,
  toLocalTime,
} from './schedule';

const CASA = 'Africa/Casablanca';

describe('expandSchedule', () => {
  const rule = {
    timesOfDay: ['20:00', '08:00'],
    daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
    startDate: '2026-12-07',
    endDate: null,
  };

  it('expands daily times in the senior time zone, sorted', () => {
    const out = expandSchedule(
      rule,
      CASA,
      new Date('2026-12-07T00:00:00Z'),
      new Date('2026-12-09T00:00:00Z'),
    );
    expect(out.map((o) => `${o.localDate} ${o.localTime}`)).toEqual([
      '2026-12-07 08:00',
      '2026-12-07 20:00',
      '2026-12-08 08:00',
      '2026-12-08 20:00',
    ]);
    // Wall-clock round-trip is preserved whatever the current Moroccan offset is.
    for (const o of out) expect(toLocalTime(o.scheduledAt, CASA)).toBe(o.localTime);
  });

  it('respects start date, end date and weekdays', () => {
    const out = expandSchedule(
      { timesOfDay: ['09:00'], daysOfWeek: [1, 3], startDate: '2026-12-08', endDate: '2026-12-16' },
      'UTC',
      new Date('2026-12-01T00:00:00Z'),
      new Date('2026-12-31T00:00:00Z'),
    );
    // 2026-12-09 is a Wednesday, 2026-12-14 a Monday, 2026-12-16 a Wednesday.
    expect(out.map((o) => o.localDate)).toEqual(['2026-12-09', '2026-12-14', '2026-12-16']);
  });

  it('is half-open on the range and returns nothing for an empty range', () => {
    const from = new Date('2026-12-07T08:00:00Z');
    expect(expandSchedule({ ...rule, timesOfDay: ['08:00'] }, 'UTC', from, from)).toEqual([]);
    const out = expandSchedule(
      { ...rule, timesOfDay: ['08:00'] },
      'UTC',
      from,
      new Date('2026-12-08T08:00:00Z'),
    );
    expect(out).toHaveLength(1);
    expect(out[0]!.scheduledAt.toISOString()).toBe('2026-12-07T08:00:00.000Z');
  });

  it('handles daylight-saving transitions using wall-clock time', () => {
    // Europe/Paris switches to summer time on 2027-03-28.
    const out = expandSchedule(
      { timesOfDay: ['08:00'], daysOfWeek: [1, 2, 3, 4, 5, 6, 7], startDate: '2027-03-27' },
      'Europe/Paris',
      new Date('2027-03-27T00:00:00Z'),
      new Date('2027-03-29T00:00:00Z'),
    );
    expect(out.map((o) => o.scheduledAt.toISOString())).toEqual([
      '2027-03-27T07:00:00.000Z',
      '2027-03-28T06:00:00.000Z',
    ]);
  });

  it('rejects an invalid start date', () => {
    expect(() =>
      expandSchedule({ ...rule, startDate: 'nope' }, CASA, new Date(0), new Date(86_400_000)),
    ).toThrow(RangeError);
  });
});

describe('time helpers', () => {
  it('parses and validates HH:mm', () => {
    expect(parseTimeOfDay('07:45')).toEqual({ hour: 7, minute: 45 });
    expect(() => parseTimeOfDay('7:45')).toThrow(RangeError);
    expect(() => parseTimeOfDay('24:00')).toThrow(RangeError);
    expect(minutesOfDay('13:30')).toBe(810);
  });

  it('normalises times', () => {
    expect(normalizeTimes(['20:00', '08:00', '20:00'])).toEqual(['08:00', '20:00']);
  });

  it.each([
    ['06:00', 'MORNING'],
    ['11:59', 'MORNING'],
    ['12:00', 'AFTERNOON'],
    ['17:00', 'EVENING'],
    ['22:30', 'NIGHT'],
    ['03:00', 'NIGHT'],
  ])('partOfDay(%s) = %s', (time, expected) => {
    expect(partOfDay(time)).toBe(expected);
  });

  it('computes the smallest gap, wrapping around midnight', () => {
    expect(smallestGapMinutes(['08:00'])).toBe(1440);
    expect(smallestGapMinutes(['08:00', '20:00'])).toBe(720);
    expect(smallestGapMinutes(['22:00', '01:00', '12:00'])).toBe(180);
  });

  it('derives a sensible default minimum interval', () => {
    expect(defaultMinIntervalMinutes(['08:00'])).toBe(720);
    expect(defaultMinIntervalMinutes(['08:00', '20:00'])).toBe(360);
    expect(defaultMinIntervalMinutes(['08:00', '12:00', '16:00', '20:00'])).toBe(120);
    expect(defaultMinIntervalMinutes(['08:00', '08:30'])).toBe(30);
  });

  it('converts instants to local dates and day bounds', () => {
    const instant = new Date('2026-12-07T23:30:00Z');
    expect(toLocalDate(instant, 'Asia/Tokyo')).toBe('2026-12-08');
    const { start, end } = localDayBounds('2026-12-07', 'UTC');
    expect(start.toISOString()).toBe('2026-12-07T00:00:00.000Z');
    expect(end.toISOString()).toBe('2026-12-08T00:00:00.000Z');
  });

  it('lists local dates inclusively', () => {
    expect(eachLocalDate('2026-12-30', '2027-01-02')).toEqual([
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
    ]);
  });

  it('validates IANA zones', () => {
    expect(isValidTimeZone(CASA)).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
  });
});
