import type { DoseStatus } from '../enums';
import { isOnTime } from './intake-policy';
import { eachLocalDate } from './schedule';

export interface AdherenceDose {
  status: DoseStatus;
  scheduledAt: Date;
  takenAt: Date | null;
  localDate: string;
}

export interface AdherenceTotals {
  scheduled: number;
  taken: number;
  takenOnTime: number;
  missed: number;
  skipped: number;
  pending: number;
  /** taken / (taken + missed + skipped); null when nothing is due yet. */
  rate: number | null;
  /** takenOnTime / (taken + missed + skipped); null when nothing is due yet. */
  onTimeRate: number | null;
}

export interface DayAdherence extends AdherenceTotals {
  date: string;
}

const round = (value: number) => Math.round(value * 1000) / 1000;

export function summarize(doses: readonly AdherenceDose[]): AdherenceTotals {
  const totals = { scheduled: 0, taken: 0, takenOnTime: 0, missed: 0, skipped: 0, pending: 0 };
  for (const d of doses) {
    totals.scheduled++;
    switch (d.status) {
      case 'TAKEN':
        totals.taken++;
        if (d.takenAt && isOnTime(d.scheduledAt, d.takenAt)) totals.takenOnTime++;
        break;
      case 'MISSED':
        totals.missed++;
        break;
      case 'SKIPPED':
        totals.skipped++;
        break;
      case 'PENDING':
        totals.pending++;
        break;
    }
  }
  const closed = totals.taken + totals.missed + totals.skipped;
  return {
    ...totals,
    rate: closed === 0 ? null : round(totals.taken / closed),
    onTimeRate: closed === 0 ? null : round(totals.takenOnTime / closed),
  };
}

/** Per local day summaries for every date in `[from, to]` (days without doses included). */
export function dailyAdherence(
  doses: readonly AdherenceDose[],
  from: string,
  to: string,
): DayAdherence[] {
  const byDate = new Map<string, AdherenceDose[]>();
  for (const d of doses) {
    const list = byDate.get(d.localDate) ?? [];
    list.push(d);
    byDate.set(d.localDate, list);
  }
  return eachLocalDate(from, to).map((date) => ({ date, ...summarize(byDate.get(date) ?? []) }));
}

/**
 * Consecutive fully-adherent days ending at the most recent day. Days without doses are neutral;
 * a day still in progress (pending doses, nothing missed) neither breaks nor extends the streak.
 */
export function currentStreak(days: readonly DayAdherence[]): number {
  let streak = 0;
  for (let i = days.length - 1; i >= 0; i--) {
    const day = days[i]!;
    if (day.scheduled === 0) continue;
    if (day.missed > 0 || day.skipped > 0) break;
    if (day.pending > 0) {
      if (i === days.length - 1) continue;
      break;
    }
    streak++;
  }
  return streak;
}
