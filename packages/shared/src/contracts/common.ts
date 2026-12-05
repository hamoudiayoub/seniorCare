import { z } from 'zod';
import { normalizeMoroccanMobile } from '../domain/phone';
import { isValidTimeZone } from '../domain/schedule';

export const uuidSchema = z.uuid();
export const isoDateTimeSchema = z.iso.datetime({ offset: true });
export const isoDateSchema = z.iso.date();
export const timeOfDaySchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: 'Expected a time of day HH:mm' });
export const timeZoneSchema = z
  .string()
  .min(1)
  .max(64)
  .refine(isValidTimeZone, { error: 'Unknown IANA time zone' });

/** Accepts any common notation of a Moroccan mobile number and outputs E.164. */
export const moroccanMobileSchema = z
  .string()
  .trim()
  .min(9)
  .max(20)
  .transform((value, ctx) => {
    const normalized = normalizeMoroccanMobile(value);
    if (!normalized) {
      ctx.addIssue({ code: 'custom', message: 'Expected a Moroccan mobile number (06/07…)' });
      return z.NEVER;
    }
    return normalized;
  });

export const displayNameSchema = z.string().trim().min(1).max(80);

/** RFC 9457 problem details, extended with a stable machine `code`. */
export const problemDetailsSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  code: z.string(),
  detail: z.string().optional(),
  instance: z.string().optional(),
  requestId: z.string().optional(),
  errors: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
  meta: z.record(z.string(), z.unknown()).optional(),
});
export type ProblemDetails = z.infer<typeof problemDetailsSchema>;
