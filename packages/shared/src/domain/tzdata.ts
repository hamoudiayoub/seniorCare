import { DateTime } from 'luxon';

/**
 * Known facts about time-zone rules the product depends on. Every reminder instant is derived from a
 * wall-clock time ("08:00") and the senior's IANA zone, so a runtime with an outdated tz database
 * would ring every reminder at the wrong hour.
 *
 * Morocco left permanent UTC+1 and returned to GMT on 2026-09-20 (decree 2.26.530, IANA tzdata 2026c).
 * Runtimes built before that release (e.g. Node.js with ICU tz 2025b) still apply UTC+1.
 */
export const TZDATA_EXPECTATIONS = [
  {
    zone: 'Africa/Casablanca',
    at: '2026-10-15T12:00:00Z',
    offsetMinutes: 0,
    since: '2026c',
    reason: 'Morocco returned to GMT on 2026-09-20',
  },
  {
    zone: 'Africa/Casablanca',
    at: '2026-06-15T12:00:00Z',
    offsetMinutes: 60,
    since: '2018h',
    reason: 'Morocco used UTC+1 outside Ramadan from 2018 to 2026',
  },
] as const;

export interface TzdataExpectation {
  zone: string;
  at: string;
  offsetMinutes: number;
  since: string;
  reason: string;
}

export interface TzdataProblem extends TzdataExpectation {
  actualOffsetMinutes: number | null;
}

/** Returns the expectations the current runtime violates (empty when its tz database is current). */
export function tzdataProblems(expectations: readonly TzdataExpectation[] = TZDATA_EXPECTATIONS): TzdataProblem[] {
  return expectations.flatMap((e) => {
    const dt = DateTime.fromISO(e.at, { zone: e.zone });
    const actual = dt.isValid ? dt.offset : null;
    return actual === e.offsetMinutes ? [] : [{ ...e, actualOffsetMinutes: actual }];
  });
}

/**
 * UTC instant of a wall-clock time in a zone. Doses persist `localDate` + `localTime` next to the
 * instant precisely so that instants can be re-derived after a tz database update.
 */
export function wallTimeToInstant(localDate: string, localTime: string, zone: string): Date {
  return DateTime.fromISO(`${localDate}T${localTime}`, { zone }).toJSDate();
}
