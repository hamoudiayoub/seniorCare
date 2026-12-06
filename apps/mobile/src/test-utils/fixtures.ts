import { DEFAULT_SENIOR_SETTINGS, type Dose, type PlanResponse, type Treatment } from '@seniorcare/shared';

export const SENIOR_ID = '6f0c3c1e-2c4b-4d8e-9a51-1b2c3d4e5f60';
export const TREATMENT_ID = '0b7c1d2e-3f40-4a5b-8c6d-7e8f9a0b1c2d';
const CAREGIVER_ID = '9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d';

let seq = 0;
const uuid = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, '0')}`;

export function treatment(overrides: Partial<Treatment> = {}): Treatment {
  return {
    id: TREATMENT_ID,
    seniorId: SENIOR_ID,
    medicationId: null,
    displayName: 'Metformine',
    strength: '850 mg',
    form: 'TABLET',
    doseQuantity: 1,
    doseUnit: 'comprimé',
    mealInstruction: 'WITH_MEAL',
    pillColor: '#FFFFFF',
    notes: null,
    timesOfDay: ['08:00', '20:00'],
    daysOfWeek: [1, 2, 3, 4, 5, 6, 7],
    startDate: '2026-06-01',
    endDate: null,
    minIntervalMinutes: 360,
    stockQuantity: null,
    lowStockThreshold: null,
    status: 'ACTIVE',
    version: 1,
    createdBy: CAREGIVER_ID,
    createdAt: '2026-06-01T08:00:00.000Z',
    updatedAt: '2026-06-01T08:00:00.000Z',
    ...overrides,
  };
}

export function dose(overrides: Partial<Dose> = {}): Dose {
  return {
    id: uuid(),
    treatmentId: TREATMENT_ID,
    seniorId: SENIOR_ID,
    scheduledAt: '2026-06-15T07:00:00.000Z',
    localDate: '2026-06-15',
    localTime: '08:00',
    partOfDay: 'MORNING',
    status: 'PENDING',
    takenAt: null,
    late: false,
    recordedBy: null,
    source: null,
    escalationLevel: 0,
    snoozedUntil: null,
    medication: {
      displayName: 'Metformine',
      strength: '850 mg',
      form: 'TABLET',
      doseQuantity: 1,
      doseUnit: 'comprimé',
      mealInstruction: 'WITH_MEAL',
      pillColor: '#FFFFFF',
    },
    ...overrides,
  };
}

export function plan(doses: Dose[], opts: { cognitiveSafetyMode?: boolean; treatments?: Treatment[] } = {}): PlanResponse {
  return {
    senior: {
      id: SENIOR_ID,
      displayName: 'Ahmed',
      locale: 'ar',
      birthYear: 1950,
      settings: { ...DEFAULT_SENIOR_SETTINGS, cognitiveSafetyMode: opts.cognitiveSafetyMode ?? false },
      paired: true,
      createdAt: '2026-06-01T08:00:00.000Z',
    },
    treatments: opts.treatments ?? [treatment()],
    doses,
    generatedAt: '2026-06-15T06:00:00.000Z',
    horizonEnd: '2026-06-17T06:00:00.000Z',
  };
}
