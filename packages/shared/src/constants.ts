import type { IntroAudio } from './enums';

/** IANA zone for Morocco. Never use a fixed offset: the rules change (UTC+1 until 2026-09-20, GMT since; ADR-0009). */
export const DEFAULT_TIMEZONE = 'Africa/Casablanca';

export interface SeniorSettingsDefaults {
  timezone: string;
  cognitiveSafetyMode: boolean;
  voiceEnabled: boolean;
  introAudio: IntroAudio;
  reminderRepeatMinutes: number;
  reminderMaxRepeats: number;
  escalationDelayMinutes: number;
  missedAfterMinutes: number;
  privacyMode: boolean;
  selfManaged: boolean;
}

export const DEFAULT_SENIOR_SETTINGS: Readonly<SeniorSettingsDefaults> = Object.freeze({
  timezone: DEFAULT_TIMEZONE,
  cognitiveSafetyMode: false,
  voiceEnabled: true,
  introAudio: 'BASMALA',
  reminderRepeatMinutes: 10,
  reminderMaxRepeats: 3,
  escalationDelayMinutes: 30,
  missedAfterMinutes: 120,
  privacyMode: false,
  selfManaged: false,
});

/** A dose can be confirmed at most this long before its scheduled time. */
export const EARLY_INTAKE_WINDOW_MINUTES = 120;
/** A dose confirmed within ± this tolerance counts as "on time". */
export const ON_TIME_TOLERANCE_MINUTES = 60;
/** Client clocks may drift: an intake reported this far in the future is clamped to "now". */
export const MAX_CLOCK_SKEW_MINUTES = 5;
/** Bounds for the minimum interval between two intakes of the same treatment. */
export const MIN_INTERVAL_BOUNDS = Object.freeze({ min: 30, max: 720 });
/** Total time a dose can be pushed back by snoozing (escalation shift is capped by this). */
export const MAX_TOTAL_SNOOZE_MINUTES = 60;
export const SNOOZE_MINUTES_DEFAULT = 15;

/** iOS allows 64 pending local notifications per app; keep a safety margin. */
export const MAX_PENDING_LOCAL_NOTIFICATIONS = 60;
/** How far ahead the device plan (and therefore local reminders) reaches. */
export const PLAN_HORIZON_HOURS = 72;
/** How far ahead the server materialises dose rows. */
export const MATERIALIZATION_HORIZON_DAYS = 7;

export const OTP_LENGTH = 6;
export const OTP_TTL_SECONDS = 300;
export const OTP_MAX_ATTEMPTS = 5;
export const PAIRING_CODE_TTL_MINUTES = 15;
export const PAIRING_CODE_MAX_ATTEMPTS = 5;

export const MAX_DOSE_QUERY_RANGE_DAYS = 31;
export const MAX_ADHERENCE_RANGE_DAYS = 92;

export const REALTIME_EVENTS = Object.freeze({
  DOSE_UPDATED: 'dose.updated',
  ALERT_CREATED: 'alert.created',
  ALERT_UPDATED: 'alert.updated',
  PLAN_UPDATED: 'plan.updated',
} as const);
export type RealtimeEvent = (typeof REALTIME_EVENTS)[keyof typeof REALTIME_EVENTS];

export const API_VERSION_PREFIX = 'v1';
