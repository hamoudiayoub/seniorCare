import {
  partOfDay,
  type Alert,
  type CareLink,
  type Dose,
  type Senior,
  type Treatment,
  type User,
} from '@seniorcare/shared';
import type {
  AlertRow,
  CareLinkRow,
  DoseRow,
  SeniorProfileRow,
  TreatmentRow,
  UserRow,
} from '../database/schema';
import { treatments } from '../database/schema';

const iso = (d: Date) => d.toISOString();
const isoOrNull = (d: Date | null) => (d ? d.toISOString() : null);

export function toUserDto(u: UserRow): User {
  return {
    id: u.id,
    role: u.role,
    displayName: u.displayName,
    locale: u.locale,
    phone: u.phoneE164,
    createdAt: iso(u.createdAt),
  };
}

export function toSeniorDto(u: UserRow, p: SeniorProfileRow, paired: boolean): Senior {
  return {
    id: u.id,
    displayName: u.displayName,
    locale: u.locale,
    birthYear: p.birthYear,
    paired,
    createdAt: iso(u.createdAt),
    settings: {
      timezone: p.timezone,
      cognitiveSafetyMode: p.cognitiveSafetyMode,
      voiceEnabled: p.voiceEnabled,
      introAudio: p.introAudio,
      reminderRepeatMinutes: p.reminderRepeatMinutes,
      reminderMaxRepeats: p.reminderMaxRepeats,
      escalationDelayMinutes: p.escalationDelayMinutes,
      missedAfterMinutes: p.missedAfterMinutes,
      privacyMode: p.privacyMode,
      selfManaged: p.selfManaged,
    },
  };
}

export function toCareLinkDto(l: CareLinkRow, seniorName: string, caregiverName: string): CareLink {
  return {
    id: l.id,
    seniorId: l.seniorId,
    seniorName,
    caregiverId: l.caregiverId,
    caregiverName,
    role: l.role,
    relationship: l.relationship,
    status: l.status,
    consentedAt: isoOrNull(l.consentedAt),
    createdAt: iso(l.createdAt),
  };
}

export function toTreatmentDto(t: TreatmentRow): Treatment {
  return {
    id: t.id,
    seniorId: t.seniorId,
    medicationId: t.medicationId,
    displayName: t.displayName,
    strength: t.strength,
    form: t.form,
    doseQuantity: t.doseQuantity,
    doseUnit: t.doseUnit,
    mealInstruction: t.mealInstruction,
    pillColor: t.pillColor,
    notes: t.notes,
    timesOfDay: t.timesOfDay,
    daysOfWeek: t.daysOfWeek,
    startDate: t.startDate,
    endDate: t.endDate,
    minIntervalMinutes: t.minIntervalMinutes,
    stockQuantity: t.stockQuantity,
    lowStockThreshold: t.lowStockThreshold,
    status: t.status,
    version: t.version,
    createdBy: t.createdBy,
    createdAt: iso(t.createdAt),
    updatedAt: iso(t.updatedAt),
  };
}

export type DoseTreatmentFields = Pick<
  TreatmentRow,
  'displayName' | 'strength' | 'form' | 'doseQuantity' | 'doseUnit' | 'mealInstruction' | 'pillColor'
>;

export function toDoseDto(d: DoseRow, t: DoseTreatmentFields): Dose {
  return {
    id: d.id,
    treatmentId: d.treatmentId,
    seniorId: d.seniorId,
    scheduledAt: iso(d.scheduledAt),
    localDate: d.localDate,
    localTime: d.localTime,
    partOfDay: partOfDay(d.localTime),
    status: d.status,
    takenAt: isoOrNull(d.takenAt),
    late: d.late,
    recordedBy: d.recordedBy,
    source: d.source,
    escalationLevel: d.escalationLevel,
    snoozedUntil: isoOrNull(d.snoozedUntil),
    medication: {
      displayName: t.displayName,
      strength: t.strength,
      form: t.form,
      doseQuantity: t.doseQuantity,
      doseUnit: t.doseUnit,
      mealInstruction: t.mealInstruction,
      pillColor: t.pillColor,
    },
  };
}

export function toAlertDto(a: AlertRow, seniorName: string): Alert {
  return {
    id: a.id,
    seniorId: a.seniorId,
    seniorName,
    type: a.type,
    severity: a.severity,
    doseId: a.doseId,
    treatmentId: a.treatmentId,
    payload: a.payload,
    createdAt: iso(a.createdAt),
    acknowledgedAt: isoOrNull(a.acknowledgedAt),
    acknowledgedBy: a.acknowledgedBy,
  };
}

/** Columns of `treatments` needed to render a dose. */
export const doseTreatmentColumns = {
  displayName: treatments.displayName,
  strength: treatments.strength,
  form: treatments.form,
  doseQuantity: treatments.doseQuantity,
  doseUnit: treatments.doseUnit,
  mealInstruction: treatments.mealInstruction,
  pillColor: treatments.pillColor,
};
