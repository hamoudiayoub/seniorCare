import { describe, expect, it } from 'vitest';
import { otpVerifySchema, pairDeviceSchema } from './auth';
import { adherenceQuerySchema, dosesQuerySchema, intakeRequestSchema } from './doses';
import { createSeniorSchema, seniorSettingsSchema } from './seniors';
import { createTreatmentSchema, updateTreatmentSchema } from './treatments';
import { DEFAULT_SENIOR_SETTINGS } from '../constants';

const baseTreatment = {
  customName: 'Metformine',
  form: 'TABLET',
  doseQuantity: 1,
  doseUnit: 'comprimé',
  timesOfDay: ['08:00', '20:00'],
  startDate: '2026-12-07',
};

describe('contracts', () => {
  it('normalises phone numbers and applies defaults on OTP verification', () => {
    const parsed = otpVerifySchema.parse({
      phone: '06 12 34 56 78',
      code: '123456',
      device: { platform: 'android' },
    });
    expect(parsed.phone).toBe('+212612345678');
    expect(parsed.role).toBe('CAREGIVER');
    expect(otpVerifySchema.safeParse({ phone: '0522000000', code: '1', device: {} }).success).toBe(
      false,
    );
  });

  it('requires explicit consent to pair a senior device', () => {
    const device = { platform: 'android' };
    expect(pairDeviceSchema.safeParse({ code: '123456', consent: true, device }).success).toBe(true);
    expect(pairDeviceSchema.safeParse({ code: '123456', consent: false, device }).success).toBe(false);
  });

  it('validates senior settings coherence', () => {
    expect(seniorSettingsSchema.safeParse(DEFAULT_SENIOR_SETTINGS).success).toBe(true);
    const invalid = seniorSettingsSchema.safeParse({
      ...DEFAULT_SENIOR_SETTINGS,
      escalationDelayMinutes: 120,
      missedAfterMinutes: 60,
    });
    expect(invalid.success).toBe(false);
    expect(
      seniorSettingsSchema.safeParse({ ...DEFAULT_SENIOR_SETTINGS, timezone: 'Nowhere/City' }).success,
    ).toBe(false);
    expect(createSeniorSchema.parse({ displayName: 'Ahmed', relationship: 'Fille' }).locale).toBe('ar');
  });

  it('validates treatments', () => {
    const ok = createTreatmentSchema.parse(baseTreatment);
    expect(ok.daysOfWeek).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(ok.mealInstruction).toBe('NONE');

    const issues = (input: object) => {
      const result = createTreatmentSchema.safeParse(input);
      return result.success ? [] : result.error.issues.map((i) => i.path.join('.'));
    };
    expect(issues({ ...baseTreatment, customName: undefined })).toContain('medicationId');
    expect(issues({ ...baseTreatment, timesOfDay: ['08:00', '08:00'] })).toContain('timesOfDay');
    expect(issues({ ...baseTreatment, endDate: '2026-12-01' })).toContain('endDate');
    expect(issues({ ...baseTreatment, minIntervalMinutes: 720 })).toContain('minIntervalMinutes');
    expect(issues({ ...baseTreatment, timesOfDay: ['8h'] })).toContain('timesOfDay.0');
  });

  it('requires a version on treatment updates', () => {
    expect(updateTreatmentSchema.safeParse({ notes: 'x' }).success).toBe(false);
    expect(updateTreatmentSchema.safeParse({ notes: 'x', version: 2 }).success).toBe(true);
  });

  it('bounds dose and adherence query ranges', () => {
    expect(
      dosesQuerySchema.safeParse({ from: '2026-12-01T00:00:00Z', to: '2026-12-08T00:00:00Z' }).success,
    ).toBe(true);
    expect(
      dosesQuerySchema.safeParse({ from: '2026-12-08T00:00:00Z', to: '2026-12-01T00:00:00Z' }).success,
    ).toBe(false);
    expect(
      dosesQuerySchema.safeParse({ from: '2026-01-01T00:00:00Z', to: '2026-12-01T00:00:00Z' }).success,
    ).toBe(false);
    expect(adherenceQuerySchema.safeParse({ from: '2026-12-01', to: '2026-12-07' }).success).toBe(true);
    expect(adherenceQuerySchema.safeParse({ from: '2026-01-01', to: '2026-12-07' }).success).toBe(false);
  });

  it('defaults acknowledgeRisk to false on intake requests', () => {
    const parsed = intakeRequestSchema.parse({
      clientEventId: '3f1c3b7e-6c1f-4c55-9b0a-6f1d2b0c9a11',
      action: 'TAKEN',
      occurredAt: '2026-12-07T08:03:00+01:00',
    });
    expect(parsed.acknowledgeRisk).toBe(false);
  });
});
