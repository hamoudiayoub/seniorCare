import { z } from 'zod';
import { LOCALES, PLATFORMS, ROLES } from '../enums';
import { displayNameSchema, isoDateTimeSchema, moroccanMobileSchema, uuidSchema } from './common';

export const deviceInfoSchema = z.object({
  platform: z.enum(PLATFORMS),
  name: z.string().trim().max(100).optional(),
  appVersion: z.string().trim().max(40).optional(),
});
export type DeviceInfo = z.infer<typeof deviceInfoSchema>;

export const otpRequestSchema = z.object({ phone: moroccanMobileSchema });
export type OtpRequest = z.input<typeof otpRequestSchema>;

export const otpRequestResponseSchema = z.object({
  expiresInSeconds: z.number().int(),
  /** Only returned when the server runs with OTP_DEV_ECHO=true (never in production). */
  devCode: z.string().optional(),
});
export type OtpRequestResponse = z.infer<typeof otpRequestResponseSchema>;

export const otpVerifySchema = z.object({
  phone: moroccanMobileSchema,
  code: z.string().regex(/^\d{6}$/, { error: 'Expected a 6-digit code' }),
  /** Role requested when the account does not exist yet. */
  role: z.enum(ROLES).default('CAREGIVER'),
  displayName: displayNameSchema.optional(),
  locale: z.enum(LOCALES).optional(),
  device: deviceInfoSchema,
});
export type OtpVerifyRequest = z.input<typeof otpVerifySchema>;

export const pairDeviceSchema = z.object({
  code: z.string().regex(/^\d{6}$/, { error: 'Expected a 6-digit code' }),
  /** The senior explicitly accepts that linked caregivers follow their intakes (Law 09-08). */
  consent: z.literal(true),
  device: deviceInfoSchema,
});
export type PairDeviceRequest = z.input<typeof pairDeviceSchema>;

export const refreshRequestSchema = z.object({ refreshToken: z.string().min(20).max(512) });
export type RefreshRequest = z.infer<typeof refreshRequestSchema>;

export const userSchema = z.object({
  id: uuidSchema,
  role: z.enum(ROLES),
  displayName: z.string(),
  locale: z.enum(LOCALES),
  phone: z.string().nullable(),
  createdAt: isoDateTimeSchema,
});
export type User = z.infer<typeof userSchema>;

export const authSessionSchema = z.object({
  accessToken: z.string(),
  accessTokenExpiresAt: isoDateTimeSchema,
  refreshToken: z.string(),
  user: userSchema,
});
export type AuthSession = z.infer<typeof authSessionSchema>;

export const updateMeSchema = z.object({
  displayName: displayNameSchema.optional(),
  locale: z.enum(LOCALES).optional(),
});
export type UpdateMeRequest = z.infer<typeof updateMeSchema>;

export const pushTokenSchema = z.object({
  pushToken: z.string().min(10).max(255),
  platform: z.enum(PLATFORMS),
});
export type PushTokenRequest = z.infer<typeof pushTokenSchema>;
