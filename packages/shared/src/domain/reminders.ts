import { MAX_PENDING_LOCAL_NOTIFICATIONS } from '../constants';
import type { DoseStatus, ReminderStyle } from '../enums';

const MINUTE = 60_000;

export interface PlannableDose {
  id: string;
  status: DoseStatus;
  scheduledAt: Date;
  snoozedUntil: Date | null;
}

export interface ReminderSettings {
  reminderRepeatMinutes: number;
  reminderMaxRepeats: number;
  cognitiveSafetyMode: boolean;
}

export interface ReminderItem {
  doseId: string;
  /** 0 = initial reminder, 1..n = repeats. */
  sequence: number;
  style: ReminderStyle;
}

export interface PlannedReminder {
  /** Stable key, used as the OS notification identifier (re-planning is idempotent). */
  key: string;
  fireAt: Date;
  items: ReminderItem[];
  /** ORDER if at least one item asks to take a medicine now, QUESTION otherwise. */
  style: ReminderStyle;
}

export interface PlanOptions {
  now: Date;
  /** Upper bound of pending OS notifications (iOS hard cap is 64). */
  maxNotifications?: number;
}

/**
 * Computes the local notifications to schedule on the senior's device (ADR-0002).
 *
 * - Initial reminder at the scheduled time (or at the end of a snooze), then up to
 *   `reminderMaxRepeats` repeats every `reminderRepeatMinutes` (user-test finding R3).
 * - In cognitive-safety mode repeats are phrased as questions (finding R4).
 * - Doses due at the same minute are grouped into ONE notification (no bursts, FR-25).
 * - The earliest notifications win when the platform cap is reached.
 */
export function planReminders(
  doses: readonly PlannableDose[],
  settings: ReminderSettings,
  options: PlanOptions,
): PlannedReminder[] {
  const max = options.maxNotifications ?? MAX_PENDING_LOCAL_NOTIFICATIONS;
  const now = options.now.getTime();
  const groups = new Map<number, ReminderItem[]>();

  for (const dose of doses) {
    if (dose.status !== 'PENDING') continue;
    const scheduled = dose.scheduledAt.getTime();
    const base =
      dose.snoozedUntil && dose.snoozedUntil.getTime() > scheduled
        ? dose.snoozedUntil.getTime()
        : scheduled;

    for (let sequence = 0; sequence <= settings.reminderMaxRepeats; sequence++) {
      const fireAt = base + sequence * settings.reminderRepeatMinutes * MINUTE;
      if (fireAt <= now) continue;
      const minuteKey = Math.floor(fireAt / MINUTE) * MINUTE;
      const style: ReminderStyle =
        sequence > 0 && settings.cognitiveSafetyMode ? 'QUESTION' : 'ORDER';
      const items = groups.get(minuteKey) ?? [];
      items.push({ doseId: dose.id, sequence, style });
      groups.set(minuteKey, items);
    }
  }

  return [...groups.entries()]
    .sort(([a], [b]) => a - b)
    .slice(0, max)
    .map(([minute, items]) => ({
      key: `reminder-${minute}`,
      fireAt: new Date(minute),
      items: items.sort((a, b) => a.doseId.localeCompare(b.doseId)),
      style: items.some((i) => i.style === 'ORDER') ? 'ORDER' : 'QUESTION',
    }));
}
