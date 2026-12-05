/**
 * Domain enumerations shared by the API and the mobile app.
 * Declared as `const` tuples so they can feed both zod schemas and database enums.
 */

export const ROLES = ['SENIOR', 'CAREGIVER'] as const;
export type Role = (typeof ROLES)[number];

export const LOCALES = ['fr', 'ar'] as const;
export type Locale = (typeof LOCALES)[number];

export const PLATFORMS = ['android', 'ios', 'web'] as const;
export type Platform = (typeof PLATFORMS)[number];

export const DOSE_STATUSES = ['PENDING', 'TAKEN', 'SKIPPED', 'MISSED'] as const;
export type DoseStatus = (typeof DOSE_STATUSES)[number];

export const INTAKE_ACTIONS = ['TAKEN', 'SKIPPED'] as const;
export type IntakeAction = (typeof INTAKE_ACTIONS)[number];

export const INTAKE_SOURCES = ['SENIOR_APP', 'NOTIFICATION_ACTION', 'CAREGIVER', 'SYSTEM'] as const;
export type IntakeSource = (typeof INTAKE_SOURCES)[number];

/** Escalation levels stored on a dose: 0 = none, 1 = caregivers told "late", 2 = marked missed. */
export const ESCALATION_LEVELS = { NONE: 0, LATE: 1, MISSED: 2 } as const;
export type EscalationLevel = (typeof ESCALATION_LEVELS)[keyof typeof ESCALATION_LEVELS];

export const ALERT_TYPES = [
  'DOSE_LATE',
  'DOSE_MISSED',
  'DOUBLE_DOSE_ATTEMPT',
  'DOUBLE_DOSE_RECORDED',
  'INTAKE_BLOCKED',
  'LOW_STOCK',
] as const;
export type AlertType = (typeof ALERT_TYPES)[number];

export const ALERT_SEVERITIES = ['INFO', 'WARNING', 'CRITICAL'] as const;
export type AlertSeverity = (typeof ALERT_SEVERITIES)[number];

export const CARE_LINK_ROLES = ['PRIMARY', 'SECONDARY'] as const;
export type CareLinkRole = (typeof CARE_LINK_ROLES)[number];

export const CARE_LINK_STATUSES = ['ACTIVE', 'REVOKED'] as const;
export type CareLinkStatus = (typeof CARE_LINK_STATUSES)[number];

/** Soothing intro played before a reminder (user-test finding R1). */
export const INTRO_AUDIO = ['NONE', 'BASMALA', 'INVOCATION'] as const;
export type IntroAudio = (typeof INTRO_AUDIO)[number];

export const MEDICATION_FORMS = [
  'TABLET',
  'CAPSULE',
  'SYRUP',
  'INJECTION',
  'DROPS',
  'INHALER',
  'PATCH',
  'SACHET',
  'OTHER',
] as const;
export type MedicationForm = (typeof MEDICATION_FORMS)[number];

export const MEAL_INSTRUCTIONS = ['NONE', 'BEFORE_MEAL', 'WITH_MEAL', 'AFTER_MEAL', 'FASTING'] as const;
export type MealInstruction = (typeof MEAL_INSTRUCTIONS)[number];

export const TREATMENT_STATUSES = ['ACTIVE', 'PAUSED', 'ARCHIVED'] as const;
export type TreatmentStatus = (typeof TREATMENT_STATUSES)[number];

export const PARTS_OF_DAY = ['MORNING', 'AFTERNOON', 'EVENING', 'NIGHT'] as const;
export type PartOfDay = (typeof PARTS_OF_DAY)[number];

export const PAIRING_PURPOSES = ['SENIOR_DEVICE', 'CAREGIVER_INVITE'] as const;
export type PairingPurpose = (typeof PAIRING_PURPOSES)[number];

/** Wording of a reminder: an order ("take your medicine") or a question ("have you already taken…?"). */
export const REMINDER_STYLES = ['ORDER', 'QUESTION'] as const;
export type ReminderStyle = (typeof REMINDER_STYLES)[number];
