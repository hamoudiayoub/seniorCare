import { MAX_TOTAL_SNOOZE_MINUTES } from '../constants';
import { ESCALATION_LEVELS, type DoseStatus, type EscalationLevel } from '../enums';

const MINUTE = 60_000;

export interface EscalationSettings {
  escalationDelayMinutes: number;
  missedAfterMinutes: number;
}

export interface EscalatableDose {
  status: DoseStatus;
  escalationLevel: number;
  scheduledAt: Date;
  snoozedUntil: Date | null;
}

export interface EscalationDeadlines {
  lateAt: Date;
  missedAt: Date;
}

/**
 * Deadlines are derived from data (ADR-0004): snoozing shifts both deadlines by the snooze
 * duration, capped so that repeated snoozes cannot defer escalation indefinitely.
 */
export function escalationDeadlines(
  dose: Pick<EscalatableDose, 'scheduledAt' | 'snoozedUntil'>,
  settings: EscalationSettings,
): EscalationDeadlines {
  const scheduled = dose.scheduledAt.getTime();
  const shiftMs = dose.snoozedUntil
    ? Math.min(Math.max(0, dose.snoozedUntil.getTime() - scheduled), MAX_TOTAL_SNOOZE_MINUTES * MINUTE)
    : 0;
  return {
    lateAt: new Date(scheduled + shiftMs + settings.escalationDelayMinutes * MINUTE),
    missedAt: new Date(scheduled + shiftMs + settings.missedAfterMinutes * MINUTE),
  };
}

/** The next instant at which the sweeper must look at this dose, or null when nothing is left. */
export function nextEscalationAt(dose: EscalatableDose, settings: EscalationSettings): Date | null {
  if (dose.status !== 'PENDING') return null;
  const { lateAt, missedAt } = escalationDeadlines(dose, settings);
  if (dose.escalationLevel < ESCALATION_LEVELS.LATE) return lateAt;
  if (dose.escalationLevel < ESCALATION_LEVELS.MISSED) return missedAt;
  return null;
}

export type EscalationStep =
  | { level: typeof ESCALATION_LEVELS.LATE; kind: 'LATE' }
  | { level: typeof ESCALATION_LEVELS.MISSED; kind: 'MISSED' };

/** Decides which escalation step (if any) applies now. Jumps straight to MISSED if both are due. */
export function evaluateEscalation(
  dose: EscalatableDose,
  settings: EscalationSettings,
  now: Date,
): EscalationStep | null {
  if (dose.status !== 'PENDING') return null;
  const { lateAt, missedAt } = escalationDeadlines(dose, settings);
  const level = dose.escalationLevel as EscalationLevel;
  if (now >= missedAt && level < ESCALATION_LEVELS.MISSED) {
    return { level: ESCALATION_LEVELS.MISSED, kind: 'MISSED' };
  }
  if (now >= lateAt && level < ESCALATION_LEVELS.LATE) {
    return { level: ESCALATION_LEVELS.LATE, kind: 'LATE' };
  }
  return null;
}
