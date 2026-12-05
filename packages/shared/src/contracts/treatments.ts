import { z } from 'zod';
import { MIN_INTERVAL_BOUNDS } from '../constants';
import { MEAL_INSTRUCTIONS, MEDICATION_FORMS, TREATMENT_STATUSES } from '../enums';
import { smallestGapMinutes } from '../domain/schedule';
import { isoDateSchema, isoDateTimeSchema, timeOfDaySchema, uuidSchema } from './common';

export const medicationSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  strength: z.string().nullable(),
  form: z.enum(MEDICATION_FORMS),
  /** Arabic display name when available. */
  nameAr: z.string().nullable(),
});
export type Medication = z.infer<typeof medicationSchema>;

export const medicationSearchQuerySchema = z.object({
  q: z.string().trim().max(60).default(''),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type MedicationSearchQuery = z.infer<typeof medicationSearchQuerySchema>;

const treatmentShape = {
  medicationId: uuidSchema.optional(),
  customName: z.string().trim().min(2).max(80).optional(),
  strength: z.string().trim().max(40).optional(),
  form: z.enum(MEDICATION_FORMS),
  doseQuantity: z.number().positive().max(100),
  doseUnit: z.string().trim().min(1).max(30),
  mealInstruction: z.enum(MEAL_INSTRUCTIONS).default('NONE'),
  pillColor: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .optional(),
  notes: z.string().trim().max(500).optional(),
  timesOfDay: z.array(timeOfDaySchema).min(1).max(8),
  daysOfWeek: z.array(z.number().int().min(1).max(7)).min(1).max(7).default([1, 2, 3, 4, 5, 6, 7]),
  startDate: isoDateSchema,
  endDate: isoDateSchema.nullable().optional(),
  minIntervalMinutes: z
    .number()
    .int()
    .min(MIN_INTERVAL_BOUNDS.min)
    .max(MIN_INTERVAL_BOUNDS.max)
    .optional(),
  stockQuantity: z.number().min(0).max(10_000).optional(),
  lowStockThreshold: z.number().min(0).max(1_000).optional(),
};

interface ScheduleLike {
  timesOfDay?: string[] | undefined;
  startDate?: string | undefined;
  endDate?: string | null | undefined;
  minIntervalMinutes?: number | undefined;
}

function scheduleIssues(value: ScheduleLike): { path: string; message: string }[] {
  const issues: { path: string; message: string }[] = [];
  if (value.timesOfDay && new Set(value.timesOfDay).size !== value.timesOfDay.length) {
    issues.push({ path: 'timesOfDay', message: 'Duplicate intake times' });
  }
  if (value.startDate && value.endDate && value.endDate < value.startDate) {
    issues.push({ path: 'endDate', message: 'endDate must be on or after startDate' });
  }
  if (value.timesOfDay && value.minIntervalMinutes !== undefined) {
    if (value.minIntervalMinutes >= smallestGapMinutes(value.timesOfDay)) {
      issues.push({
        path: 'minIntervalMinutes',
        message: 'Minimum interval must be shorter than the smallest gap between intake times',
      });
    }
  }
  return issues;
}

export const createTreatmentSchema = z
  .object(treatmentShape)
  .superRefine((value, ctx) => {
    if (!value.medicationId && !value.customName) {
      ctx.addIssue({
        code: 'custom',
        path: ['medicationId'],
        message: 'Either a catalogue medication or a custom name is required',
      });
    }
    for (const issue of scheduleIssues(value)) {
      ctx.addIssue({ code: 'custom', path: [issue.path], message: issue.message });
    }
  });
export type CreateTreatmentRequest = z.input<typeof createTreatmentSchema>;

export const updateTreatmentSchema = z
  .object({
    ...treatmentShape,
    mealInstruction: z.enum(MEAL_INSTRUCTIONS),
    daysOfWeek: z.array(z.number().int().min(1).max(7)).min(1).max(7),
    status: z.enum(TREATMENT_STATUSES),
  })
  .partial()
  .extend({
    /** Optimistic locking: the version the client edited. */
    version: z.number().int().min(1),
  })
  .superRefine((value, ctx) => {
    for (const issue of scheduleIssues(value)) {
      ctx.addIssue({ code: 'custom', path: [issue.path], message: issue.message });
    }
  });
export type UpdateTreatmentRequest = z.input<typeof updateTreatmentSchema>;

export const treatmentSchema = z.object({
  id: uuidSchema,
  seniorId: uuidSchema,
  medicationId: uuidSchema.nullable(),
  displayName: z.string(),
  strength: z.string().nullable(),
  form: z.enum(MEDICATION_FORMS),
  doseQuantity: z.number(),
  doseUnit: z.string(),
  mealInstruction: z.enum(MEAL_INSTRUCTIONS),
  pillColor: z.string().nullable(),
  notes: z.string().nullable(),
  timesOfDay: z.array(timeOfDaySchema),
  daysOfWeek: z.array(z.number().int()),
  startDate: isoDateSchema,
  endDate: isoDateSchema.nullable(),
  minIntervalMinutes: z.number().int(),
  stockQuantity: z.number().nullable(),
  lowStockThreshold: z.number().nullable(),
  status: z.enum(TREATMENT_STATUSES),
  version: z.number().int(),
  createdBy: uuidSchema,
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type Treatment = z.infer<typeof treatmentSchema>;
