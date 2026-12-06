import {
  ALERT_SEVERITIES,
  ALERT_TYPES,
  CARE_LINK_ROLES,
  CARE_LINK_STATUSES,
  DOSE_STATUSES,
  INTAKE_SOURCES,
  INTRO_AUDIO,
  LOCALES,
  MEAL_INSTRUCTIONS,
  MEDICATION_FORMS,
  PAIRING_PURPOSES,
  PLATFORMS,
  ROLES,
  TREATMENT_STATUSES,
} from '@seniorcare/shared';
import { sql } from 'drizzle-orm';
import {
  bigserial,
  boolean,
  date,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const tstz = (name: string) => timestamp(name, { withTimezone: true, mode: 'date' });
const createdAt = () => tstz('created_at').notNull().defaultNow();
const updatedAt = () => tstz('updated_at').notNull().defaultNow();

export const userRole = pgEnum('user_role', ROLES);
export const locale = pgEnum('locale', LOCALES);
export const platform = pgEnum('platform', PLATFORMS);
export const introAudio = pgEnum('intro_audio', INTRO_AUDIO);
export const careLinkRole = pgEnum('care_link_role', CARE_LINK_ROLES);
export const careLinkStatus = pgEnum('care_link_status', CARE_LINK_STATUSES);
export const pairingPurpose = pgEnum('pairing_purpose', PAIRING_PURPOSES);
export const medicationForm = pgEnum('medication_form', MEDICATION_FORMS);
export const mealInstruction = pgEnum('meal_instruction', MEAL_INSTRUCTIONS);
export const treatmentStatus = pgEnum('treatment_status', TREATMENT_STATUSES);
export const doseStatus = pgEnum('dose_status', DOSE_STATUSES);
export const intakeSource = pgEnum('intake_source', INTAKE_SOURCES);
export const alertType = pgEnum('alert_type', ALERT_TYPES);
export const alertSeverity = pgEnum('alert_severity', ALERT_SEVERITIES);
export const outboxStatus = pgEnum('outbox_status', ['PENDING', 'SENT', 'DEAD']);

// ───────────────────────────── Identity ─────────────────────────────

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    role: userRole('role').notNull(),
    phoneE164: text('phone_e164'),
    displayName: text('display_name').notNull(),
    locale: locale('locale').notNull().default('fr'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    deletedAt: tstz('deleted_at'),
  },
  (t) => [
    uniqueIndex('users_phone_active_uq')
      .on(t.phoneE164)
      .where(sql`${t.phoneE164} is not null and ${t.deletedAt} is null`),
  ],
);

export const seniorProfiles = pgTable('senior_profiles', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  birthYear: smallint('birth_year'),
  timezone: text('timezone').notNull().default('Africa/Casablanca'),
  cognitiveSafetyMode: boolean('cognitive_safety_mode').notNull().default(false),
  voiceEnabled: boolean('voice_enabled').notNull().default(true),
  introAudio: introAudio('intro_audio').notNull().default('BASMALA'),
  reminderRepeatMinutes: smallint('reminder_repeat_minutes').notNull().default(10),
  reminderMaxRepeats: smallint('reminder_max_repeats').notNull().default(3),
  escalationDelayMinutes: smallint('escalation_delay_minutes').notNull().default(30),
  missedAfterMinutes: smallint('missed_after_minutes').notNull().default(120),
  privacyMode: boolean('privacy_mode').notNull().default(false),
  selfManaged: boolean('self_managed').notNull().default(false),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const careLinks = pgTable(
  'care_links',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    seniorId: uuid('senior_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    caregiverId: uuid('caregiver_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: careLinkRole('role').notNull(),
    relationship: text('relationship').notNull(),
    status: careLinkStatus('status').notNull().default('ACTIVE'),
    consentedAt: tstz('consented_at'),
    createdAt: createdAt(),
    revokedAt: tstz('revoked_at'),
  },
  (t) => [
    uniqueIndex('care_links_active_uq')
      .on(t.seniorId, t.caregiverId)
      .where(sql`${t.status} = 'ACTIVE'`),
    index('care_links_caregiver_idx').on(t.caregiverId, t.status),
  ],
);

export const pairingCodes = pgTable(
  'pairing_codes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    seniorId: uuid('senior_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    purpose: pairingPurpose('purpose').notNull(),
    codeHash: text('code_hash').notNull(),
    expiresAt: tstz('expires_at').notNull(),
    consumedAt: tstz('consumed_at'),
    consumedBy: uuid('consumed_by'),
    createdAt: createdAt(),
  },
  (t) => [index('pairing_codes_lookup_idx').on(t.codeHash, t.purpose)],
);

export const otpChallenges = pgTable(
  'otp_challenges',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    phoneE164: text('phone_e164').notNull(),
    codeHash: text('code_hash').notNull(),
    attempts: smallint('attempts').notNull().default(0),
    expiresAt: tstz('expires_at').notNull(),
    consumedAt: tstz('consumed_at'),
    createdAt: createdAt(),
  },
  (t) => [index('otp_phone_idx').on(t.phoneE164, t.createdAt)],
);

export const devices = pgTable(
  'devices',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    platform: platform('platform').notNull(),
    name: text('name'),
    appVersion: text('app_version'),
    pushToken: text('push_token'),
    lastSeenAt: tstz('last_seen_at').notNull().defaultNow(),
    createdAt: createdAt(),
    revokedAt: tstz('revoked_at'),
  },
  (t) => [index('devices_user_idx').on(t.userId)],
);

export const refreshTokens = pgTable(
  'refresh_tokens',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    deviceId: uuid('device_id')
      .notNull()
      .references(() => devices.id, { onDelete: 'cascade' }),
    familyId: uuid('family_id').notNull(),
    tokenHash: text('token_hash').notNull(),
    expiresAt: tstz('expires_at').notNull(),
    revokedAt: tstz('revoked_at'),
    replacedById: uuid('replaced_by_id'),
    createdAt: createdAt(),
  },
  (t) => [index('refresh_family_idx').on(t.familyId)],
);

// ───────────────────────────── Treatments ─────────────────────────────

export const medications = pgTable(
  'medications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    name: text('name').notNull(),
    nameAr: text('name_ar'),
    strength: text('strength'),
    form: medicationForm('form').notNull(),
    searchText: text('search_text').notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('medications_name_strength_uq').on(t.name, t.strength, t.form)],
);

export const treatments = pgTable(
  'treatments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    seniorId: uuid('senior_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    medicationId: uuid('medication_id').references(() => medications.id),
    displayName: text('display_name').notNull(),
    strength: text('strength'),
    form: medicationForm('form').notNull(),
    doseQuantity: doublePrecision('dose_quantity').notNull(),
    doseUnit: text('dose_unit').notNull(),
    mealInstruction: mealInstruction('meal_instruction').notNull().default('NONE'),
    pillColor: text('pill_color'),
    notes: text('notes'),
    timesOfDay: text('times_of_day').array().notNull(),
    daysOfWeek: integer('days_of_week').array().notNull(),
    startDate: date('start_date', { mode: 'string' }).notNull(),
    endDate: date('end_date', { mode: 'string' }),
    minIntervalMinutes: integer('min_interval_minutes').notNull(),
    stockQuantity: doublePrecision('stock_quantity'),
    lowStockThreshold: doublePrecision('low_stock_threshold'),
    status: treatmentStatus('status').notNull().default('ACTIVE'),
    version: integer('version').notNull().default(1),
    createdBy: uuid('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index('treatments_senior_idx').on(t.seniorId, t.status)],
);

export const doses = pgTable(
  'doses',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    treatmentId: uuid('treatment_id')
      .notNull()
      .references(() => treatments.id, { onDelete: 'cascade' }),
    seniorId: uuid('senior_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    scheduledAt: tstz('scheduled_at').notNull(),
    localDate: date('local_date', { mode: 'string' }).notNull(),
    localTime: text('local_time').notNull(),
    status: doseStatus('status').notNull().default('PENDING'),
    takenAt: tstz('taken_at'),
    late: boolean('late').notNull().default(false),
    recordedAt: tstz('recorded_at'),
    recordedBy: uuid('recorded_by'),
    source: intakeSource('source'),
    clientEventId: uuid('client_event_id'),
    escalationLevel: smallint('escalation_level').notNull().default(0),
    nextEscalationAt: tstz('next_escalation_at'),
    snoozedUntil: tstz('snoozed_until'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    // A dose is identified by its wall-clock slot, not by its UTC instant: instants are re-derived
    // when the tz database changes (e.g. Morocco's return to GMT), the slot never changes.
    uniqueIndex('doses_wall_slot_uq').on(t.treatmentId, t.localDate, t.localTime),
    index('doses_treatment_time_idx').on(t.treatmentId, t.scheduledAt),
    uniqueIndex('doses_client_event_uq').on(t.clientEventId),
    index('doses_senior_time_idx').on(t.seniorId, t.scheduledAt),
    index('doses_treatment_taken_idx').on(t.treatmentId, t.takenAt),
    index('doses_escalation_due_idx')
      .on(t.nextEscalationAt)
      .where(sql`${t.status} = 'PENDING'`),
  ],
);

// ───────────────────────────── Alerts & notifications ─────────────────────────────

export const alerts = pgTable(
  'alerts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    seniorId: uuid('senior_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    doseId: uuid('dose_id').references(() => doses.id, { onDelete: 'set null' }),
    treatmentId: uuid('treatment_id').references(() => treatments.id, { onDelete: 'set null' }),
    type: alertType('type').notNull(),
    severity: alertSeverity('severity').notNull(),
    payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
    /** Idempotency of alert creation (e.g. `late:<doseId>`, `attempt:<clientEventId>`). */
    dedupKey: text('dedup_key'),
    createdAt: createdAt(),
    acknowledgedAt: tstz('acknowledged_at'),
    acknowledgedBy: uuid('acknowledged_by'),
  },
  (t) => [
    uniqueIndex('alerts_dedup_uq').on(t.dedupKey),
    index('alerts_senior_time_idx').on(t.seniorId, t.createdAt),
  ],
);

export interface PushPayload {
  title: string;
  body: string;
  data: Record<string, string>;
  /** Android channel / iOS category. */
  channel: 'alerts' | 'plan';
  silent?: boolean;
}

export const notificationOutbox = pgTable(
  'notification_outbox',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull(),
    payload: jsonb('payload').$type<PushPayload>().notNull(),
    status: outboxStatus('status').notNull().default('PENDING'),
    attempts: smallint('attempts').notNull().default(0),
    nextAttemptAt: tstz('next_attempt_at').notNull().defaultNow(),
    lastError: text('last_error'),
    createdAt: createdAt(),
    sentAt: tstz('sent_at'),
  },
  (t) => [
    index('outbox_due_idx')
      .on(t.nextAttemptAt)
      .where(sql`${t.status} = 'PENDING'`),
  ],
);

// ───────────────────────────── Compliance ─────────────────────────────

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: bigserial('id', { mode: 'number' }).primaryKey(),
    actorId: uuid('actor_id'),
    actorRole: text('actor_role'),
    action: text('action').notNull(),
    resourceType: text('resource_type').notNull(),
    resourceId: text('resource_id'),
    seniorId: uuid('senior_id'),
    requestId: text('request_id'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [
    index('audit_senior_idx').on(t.seniorId, t.createdAt),
    index('audit_actor_idx').on(t.actorId, t.createdAt),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type SeniorProfileRow = typeof seniorProfiles.$inferSelect;
export type CareLinkRow = typeof careLinks.$inferSelect;
export type TreatmentRow = typeof treatments.$inferSelect;
export type DoseRow = typeof doses.$inferSelect;
export type AlertRow = typeof alerts.$inferSelect;
export type MedicationRow = typeof medications.$inferSelect;
