import { z } from 'zod';
import { CARE_LINK_ROLES, CARE_LINK_STATUSES, INTRO_AUDIO, LOCALES } from '../enums';
import {
  displayNameSchema,
  isoDateTimeSchema,
  timeZoneSchema,
  uuidSchema,
} from './common';
import { userSchema } from './auth';

const seniorSettingsShape = {
  timezone: timeZoneSchema,
  cognitiveSafetyMode: z.boolean(),
  voiceEnabled: z.boolean(),
  introAudio: z.enum(INTRO_AUDIO),
  reminderRepeatMinutes: z.number().int().min(5).max(60),
  reminderMaxRepeats: z.number().int().min(0).max(6),
  escalationDelayMinutes: z.number().int().min(10).max(240),
  missedAfterMinutes: z.number().int().min(30).max(720),
  /** Hide medication names on the lock screen. */
  privacyMode: z.boolean(),
  /** The senior may add/edit treatments themselves (autonomous senior, flow 1b). */
  selfManaged: z.boolean(),
};

export const seniorSettingsSchema = z
  .object(seniorSettingsShape)
  .refine((s) => s.missedAfterMinutes > s.escalationDelayMinutes, {
    error: 'missedAfterMinutes must be greater than escalationDelayMinutes',
    path: ['missedAfterMinutes'],
  });
export type SeniorSettings = z.infer<typeof seniorSettingsSchema>;

/** Partial update; the merged result is re-validated with `seniorSettingsSchema` server-side. */
export const updateSeniorSettingsSchema = z.object(seniorSettingsShape).partial();
export type UpdateSeniorSettingsRequest = z.infer<typeof updateSeniorSettingsSchema>;

export const createSeniorSchema = z.object({
  displayName: displayNameSchema,
  locale: z.enum(LOCALES).default('ar'),
  birthYear: z.number().int().min(1900).max(2015).optional(),
  /** How the caregiver relates to the senior, e.g. "Fille", "Fils", "Neveu". */
  relationship: z.string().trim().min(1).max(40),
  settings: updateSeniorSettingsSchema.optional(),
});
export type CreateSeniorRequest = z.input<typeof createSeniorSchema>;

export const seniorSchema = z.object({
  id: uuidSchema,
  displayName: z.string(),
  locale: z.enum(LOCALES),
  birthYear: z.number().int().nullable(),
  settings: seniorSettingsSchema,
  /** True when at least one senior device is bound. */
  paired: z.boolean(),
  createdAt: isoDateTimeSchema,
});
export type Senior = z.infer<typeof seniorSchema>;

export const careLinkSchema = z.object({
  id: uuidSchema,
  seniorId: uuidSchema,
  seniorName: z.string(),
  caregiverId: uuidSchema,
  caregiverName: z.string(),
  role: z.enum(CARE_LINK_ROLES),
  relationship: z.string(),
  status: z.enum(CARE_LINK_STATUSES),
  consentedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
});
export type CareLink = z.infer<typeof careLinkSchema>;

export const todaySummarySchema = z.object({
  total: z.number().int(),
  taken: z.number().int(),
  missed: z.number().int(),
  pending: z.number().int(),
  skipped: z.number().int(),
  nextDoseAt: isoDateTimeSchema.nullable(),
});
export type TodaySummary = z.infer<typeof todaySummarySchema>;

export const seniorOverviewSchema = z.object({
  senior: seniorSchema,
  link: careLinkSchema,
  today: todaySummarySchema,
  openAlerts: z.number().int(),
});
export type SeniorOverview = z.infer<typeof seniorOverviewSchema>;

export const codeResponseSchema = z.object({
  code: z.string().regex(/^\d{6}$/),
  expiresAt: isoDateTimeSchema,
});
export type CodeResponse = z.infer<typeof codeResponseSchema>;

export const acceptInvitationSchema = z.object({
  code: z.string().regex(/^\d{6}$/),
  relationship: z.string().trim().min(1).max(40),
});
export type AcceptInvitationRequest = z.infer<typeof acceptInvitationSchema>;

export const meResponseSchema = z.object({
  user: userSchema,
  senior: seniorSchema.nullable(),
  careLinks: z.array(careLinkSchema),
});
export type MeResponse = z.infer<typeof meResponseSchema>;
