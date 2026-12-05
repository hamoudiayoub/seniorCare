import { DateTime } from 'luxon';
import { MIN_INTERVAL_BOUNDS } from '../constants';
import type { PartOfDay } from '../enums';

export interface ScheduleRule {
  /** Local wall-clock times, `HH:mm`, in the senior's time zone. */
  timesOfDay: readonly string[];
  /** ISO weekdays, 1 = Monday … 7 = Sunday. */
  daysOfWeek: readonly number[];
  /** Inclusive local start date `YYYY-MM-DD`. */
  startDate: string;
  /** Inclusive local end date `YYYY-MM-DD`, or null for a chronic treatment. */
  endDate?: string | null;
}

export interface Occurrence {
  scheduledAt: Date;
  localDate: string;
  localTime: string;
}

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseTimeOfDay(value: string): { hour: number; minute: number } {
  const match = TIME_RE.exec(value);
  if (!match) throw new RangeError(`Invalid time of day "${value}", expected HH:mm`);
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

export function minutesOfDay(value: string): number {
  const { hour, minute } = parseTimeOfDay(value);
  return hour * 60 + minute;
}

/** Sorted, de-duplicated times of day. */
export function normalizeTimes(times: readonly string[]): string[] {
  return [...new Set(times)].sort((a, b) => minutesOfDay(a) - minutesOfDay(b));
}

/**
 * Expands a recurring schedule into concrete instants within `[from, to)`.
 * Wall-clock times are resolved in `zone` (IANA), so DST/Ramadan offset changes are handled:
 * a non-existent local time (clock jumps forward) is shifted forward by Luxon.
 */
export function expandSchedule(rule: ScheduleRule, zone: string, from: Date, to: Date): Occurrence[] {
  if (to <= from) return [];
  const times = normalizeTimes(rule.timesOfDay).map((t) => ({ label: t, ...parseTimeOfDay(t) }));
  const days = new Set(rule.daysOfWeek);
  const start = DateTime.fromISO(rule.startDate, { zone });
  const end = rule.endDate ? DateTime.fromISO(rule.endDate, { zone }) : null;
  if (!start.isValid) throw new RangeError(`Invalid start date "${rule.startDate}"`);

  // Walk local calendar days with one day of margin on both sides (zone offsets up to ±14 h).
  let cursor = DateTime.fromJSDate(from, { zone }).startOf('day').minus({ days: 1 });
  const last = DateTime.fromJSDate(to, { zone }).startOf('day').plus({ days: 1 });
  const out: Occurrence[] = [];

  while (cursor <= last) {
    const localDate = cursor.toISODate()!;
    const inRange = cursor >= start.startOf('day') && (!end || cursor <= end.startOf('day'));
    if (inRange && days.has(cursor.weekday)) {
      for (const t of times) {
        const at = cursor.set({ hour: t.hour, minute: t.minute, second: 0, millisecond: 0 });
        const instant = at.toJSDate();
        if (instant >= from && instant < to) {
          out.push({ scheduledAt: instant, localDate, localTime: t.label });
        }
      }
    }
    cursor = cursor.plus({ days: 1 });
  }
  return out.sort((a, b) => a.scheduledAt.getTime() - b.scheduledAt.getTime());
}

/** Groups a local time into the sections used by the UI (Matin / Après-midi / Soir / Nuit). */
export function partOfDay(localTime: string): PartOfDay {
  const m = minutesOfDay(localTime);
  if (m >= 5 * 60 && m < 12 * 60) return 'MORNING';
  if (m >= 12 * 60 && m < 17 * 60) return 'AFTERNOON';
  if (m >= 17 * 60 && m < 22 * 60) return 'EVENING';
  return 'NIGHT';
}

/** Smallest gap, in minutes, between two consecutive intakes of a daily schedule (wraps midnight). */
export function smallestGapMinutes(times: readonly string[]): number {
  const sorted = normalizeTimes(times).map(minutesOfDay);
  if (sorted.length <= 1) return 24 * 60;
  let gap = 24 * 60 - sorted[sorted.length - 1]! + sorted[0]!;
  for (let i = 1; i < sorted.length; i++) gap = Math.min(gap, sorted[i]! - sorted[i - 1]!);
  return gap;
}

/**
 * Default minimum interval between two intakes of the same treatment: half the smallest gap of
 * the schedule, clamped to [30 min, 12 h]. Once daily → 12 h, twice (08/20) → 6 h, 4× → 2 h.
 */
export function defaultMinIntervalMinutes(times: readonly string[]): number {
  const half = Math.floor(smallestGapMinutes(times) / 2);
  return Math.min(MIN_INTERVAL_BOUNDS.max, Math.max(MIN_INTERVAL_BOUNDS.min, half));
}

/** Local calendar date (`YYYY-MM-DD`) of an instant in a zone. */
export function toLocalDate(instant: Date, zone: string): string {
  return DateTime.fromJSDate(instant, { zone }).toISODate()!;
}

/** Local wall-clock time (`HH:mm`) of an instant in a zone. */
export function toLocalTime(instant: Date, zone: string): string {
  return DateTime.fromJSDate(instant, { zone }).toFormat('HH:mm');
}

/** UTC instants bounding a local calendar day `[start, end)`. */
export function localDayBounds(localDate: string, zone: string): { start: Date; end: Date } {
  const start = DateTime.fromISO(localDate, { zone }).startOf('day');
  return { start: start.toJSDate(), end: start.plus({ days: 1 }).toJSDate() };
}

/** Inclusive list of local dates between two `YYYY-MM-DD` dates. */
export function eachLocalDate(from: string, to: string): string[] {
  const out: string[] = [];
  let cursor = DateTime.fromISO(from, { zone: 'UTC' });
  const end = DateTime.fromISO(to, { zone: 'UTC' });
  while (cursor <= end) {
    out.push(cursor.toISODate()!);
    cursor = cursor.plus({ days: 1 });
  }
  return out;
}

export function isValidTimeZone(zone: string): boolean {
  return DateTime.now().setZone(zone).isValid;
}
