import { z } from 'zod';
import { MAX_ADHERENCE_RANGE_DAYS, MAX_DOSE_QUERY_RANGE_DAYS } from '../constants';
import {
  ALERT_SEVERITIES,
  ALERT_TYPES,
  DOSE_STATUSES,
  INTAKE_ACTIONS,
  INTAKE_SOURCES,
  MEAL_INSTRUCTIONS,
  MEDICATION_FORMS,
  PARTS_OF_DAY,
} from '../enums';
import {
  isoDateSchema,
  isoDateTimeSchema,
  problemDetailsSchema,
  timeOfDaySchema,
  uuidSchema,
} from './common';
import { seniorSchema } from './seniors';
import { treatmentSchema } from './treatments';

const DAY_MS = 86_400_000;

export const doseSchema = z.object({
  id: uuidSchema,
  treatmentId: uuidSchema,
  seniorId: uuidSchema,
  scheduledAt: isoDateTimeSchema,
  localDate: isoDateSchema,
  localTime: timeOfDaySchema,
  partOfDay: z.enum(PARTS_OF_DAY),
  status: z.enum(DOSE_STATUSES),
  takenAt: isoDateTimeSchema.nullable(),
  late: z.boolean(),
  recordedBy: uuidSchema.nullable(),
  source: z.enum(INTAKE_SOURCES).nullable(),
  escalationLevel: z.number().int(),
  snoozedUntil: isoDateTimeSchema.nullable(),
  medication: z.object({
    displayName: z.string(),
    strength: z.string().nullable(),
    form: z.enum(MEDICATION_FORMS),
    doseQuantity: z.number(),
    doseUnit: z.string(),
    mealInstruction: z.enum(MEAL_INSTRUCTIONS),
    pillColor: z.string().nullable(),
  }),
});
export type Dose = z.infer<typeof doseSchema>;

export const dosesQuerySchema = z
  .object({ from: isoDateTimeSchema, to: isoDateTimeSchema })
  .refine((q) => Date.parse(q.to) > Date.parse(q.from), { error: '`to` must be after `from`' })
  .refine((q) => Date.parse(q.to) - Date.parse(q.from) <= MAX_DOSE_QUERY_RANGE_DAYS * DAY_MS, {
    error: `Range cannot exceed ${MAX_DOSE_QUERY_RANGE_DAYS} days`,
  });
export type DosesQuery = z.infer<typeof dosesQuerySchema>;

export const intakeRequestSchema = z.object({
  /** Client-generated idempotency key (UUID). */
  clientEventId: uuidSchema,
  action: z.enum(INTAKE_ACTIONS),
  /** When the senior actually took (or skipped) the medicine, as seen by the device. */
  occurredAt: isoDateTimeSchema,
  /** The user confirmed a "too soon" warning (never allowed in cognitive-safety mode). */
  acknowledgeRisk: z.boolean().default(false),
  source: z.enum(['SENIOR_APP', 'NOTIFICATION_ACTION', 'CAREGIVER']).optional(),
});
export type IntakeRequest = z.input<typeof intakeRequestSchema>;

export const intakeResultSchema = z.object({
  dose: doseSchema,
  /** True when the same clientEventId had already been applied (idempotent replay). */
  replayed: z.boolean(),
});
export type IntakeResult = z.infer<typeof intakeResultSchema>;

export const snoozeRequestSchema = z.object({
  minutes: z.number().int().min(5).max(60),
});
export type SnoozeRequest = z.infer<typeof snoozeRequestSchema>;

export const syncIntakesRequestSchema = z.object({
  events: z
    .array(intakeRequestSchema.extend({ doseId: uuidSchema }))
    .min(1)
    .max(100),
});
export type SyncIntakesRequest = z.input<typeof syncIntakesRequestSchema>;

export const syncIntakeResultSchema = z.object({
  clientEventId: uuidSchema,
  ok: z.boolean(),
  dose: doseSchema.optional(),
  error: problemDetailsSchema.optional(),
});
export const syncIntakesResponseSchema = z.object({ results: z.array(syncIntakeResultSchema) });
export type SyncIntakesResponse = z.infer<typeof syncIntakesResponseSchema>;

export const planResponseSchema = z.object({
  senior: seniorSchema,
  treatments: z.array(treatmentSchema),
  doses: z.array(doseSchema),
  generatedAt: isoDateTimeSchema,
  horizonEnd: isoDateTimeSchema,
});
export type PlanResponse = z.infer<typeof planResponseSchema>;

export const adherenceQuerySchema = z
  .object({ from: isoDateSchema, to: isoDateSchema })
  .refine((q) => q.to >= q.from, { error: '`to` must be on or after `from`' })
  .refine((q) => Date.parse(q.to) - Date.parse(q.from) < MAX_ADHERENCE_RANGE_DAYS * DAY_MS, {
    error: `Range cannot exceed ${MAX_ADHERENCE_RANGE_DAYS} days`,
  });
export type AdherenceQuery = z.infer<typeof adherenceQuerySchema>;

const adherenceTotalsShape = {
  scheduled: z.number().int(),
  taken: z.number().int(),
  takenOnTime: z.number().int(),
  missed: z.number().int(),
  skipped: z.number().int(),
  pending: z.number().int(),
  rate: z.number().nullable(),
  onTimeRate: z.number().nullable(),
};

export const adherenceReportSchema = z.object({
  seniorId: uuidSchema,
  from: isoDateSchema,
  to: isoDateSchema,
  totals: z.object(adherenceTotalsShape),
  currentStreakDays: z.number().int(),
  days: z.array(z.object({ date: isoDateSchema, ...adherenceTotalsShape })),
});
export type AdherenceReport = z.infer<typeof adherenceReportSchema>;

export const alertSchema = z.object({
  id: uuidSchema,
  seniorId: uuidSchema,
  seniorName: z.string(),
  type: z.enum(ALERT_TYPES),
  severity: z.enum(ALERT_SEVERITIES),
  doseId: uuidSchema.nullable(),
  treatmentId: uuidSchema.nullable(),
  payload: z.record(z.string(), z.unknown()),
  createdAt: isoDateTimeSchema,
  acknowledgedAt: isoDateTimeSchema.nullable(),
  acknowledgedBy: uuidSchema.nullable(),
});
export type Alert = z.infer<typeof alertSchema>;

export const alertsQuerySchema = z.object({
  seniorId: uuidSchema.optional(),
  status: z.enum(['open', 'all']).default('open'),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  before: isoDateTimeSchema.optional(),
});
export type AlertsQuery = z.infer<typeof alertsQuerySchema>;

export const alertsPageSchema = z.object({
  items: z.array(alertSchema),
  nextCursor: isoDateTimeSchema.nullable(),
});
export type AlertsPage = z.infer<typeof alertsPageSchema>;
