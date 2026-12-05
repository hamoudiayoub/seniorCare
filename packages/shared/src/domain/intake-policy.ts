import {
  EARLY_INTAKE_WINDOW_MINUTES,
  MAX_CLOCK_SKEW_MINUTES,
  ON_TIME_TOLERANCE_MINUTES,
} from '../constants';
import type { AlertSeverity, AlertType, DoseStatus, IntakeAction } from '../enums';
import { ERROR_CODES } from '../errors';

const MINUTE = 60_000;

export interface IntakeDoseState {
  status: DoseStatus;
  scheduledAt: Date;
  takenAt: Date | null;
  clientEventId: string | null;
}

export interface IntakeRequestInput {
  clientEventId: string;
  action: IntakeAction;
  occurredAt: Date;
  acknowledgeRisk: boolean;
}

export interface IntakeContext {
  dose: IntakeDoseState;
  request: IntakeRequestInput;
  actor: 'SENIOR' | 'CAREGIVER';
  now: Date;
  cognitiveSafetyMode: boolean;
  minIntervalMinutes: number;
  /**
   * Instant of the intake of the SAME treatment (another dose) closest to the requested time,
   * or null. Used to detect "too soon" double intakes across doses.
   */
  nearestOtherIntakeAt: Date | null;
}

export interface AlertIntent {
  type: AlertType;
  severity: AlertSeverity;
}

export type IntakeRejectionCode =
  | typeof ERROR_CODES.DOSE_ALREADY_TAKEN
  | typeof ERROR_CODES.DOSE_NOT_DUE
  | typeof ERROR_CODES.INTAKE_TOO_SOON
  | typeof ERROR_CODES.INTAKE_BLOCKED_SAFETY;

export type IntakeDecision =
  | { outcome: 'REPLAY' }
  | { outcome: 'NOOP'; status: DoseStatus }
  | {
      outcome: 'ACCEPT';
      status: 'TAKEN' | 'SKIPPED';
      takenAt: Date | null;
      late: boolean;
      alerts: AlertIntent[];
    }
  | {
      outcome: 'REJECT';
      code: IntakeRejectionCode;
      alerts: AlertIntent[];
      meta: Record<string, string | number>;
    };

/** Clamps a client-reported instant: never in the future (beyond tolerated skew → now). */
export function effectiveIntakeTime(occurredAt: Date, now: Date): Date {
  return occurredAt.getTime() > now.getTime() + MAX_CLOCK_SKEW_MINUTES * MINUTE ? now : occurredAt;
}

/**
 * Single source of truth for accepting or rejecting an intake confirmation (ADR-0006).
 * Pure function: the caller must evaluate it while holding a row lock on the dose.
 */
export function evaluateIntake(ctx: IntakeContext): IntakeDecision {
  const { dose, request, now } = ctx;

  // 1. Idempotent replay of an event that was already applied.
  if (dose.clientEventId !== null && dose.clientEventId === request.clientEventId) {
    return { outcome: 'REPLAY' };
  }

  const at = effectiveIntakeTime(request.occurredAt, now);

  // 2. A dose that was already taken can never be taken again (double-dose guard, R4).
  if (dose.status === 'TAKEN') {
    const alerts: AlertIntent[] =
      request.action === 'TAKEN'
        ? [
            {
              type: 'DOUBLE_DOSE_ATTEMPT',
              severity: ctx.cognitiveSafetyMode ? 'CRITICAL' : 'WARNING',
            },
          ]
        : [];
    return {
      outcome: 'REJECT',
      code: ERROR_CODES.DOSE_ALREADY_TAKEN,
      alerts,
      meta: { takenAt: dose.takenAt?.toISOString() ?? '' },
    };
  }

  // 3. Too early: the dose is not due yet.
  if (at.getTime() < dose.scheduledAt.getTime() - EARLY_INTAKE_WINDOW_MINUTES * MINUTE) {
    return {
      outcome: 'REJECT',
      code: ERROR_CODES.DOSE_NOT_DUE,
      alerts: [],
      meta: { scheduledAt: dose.scheduledAt.toISOString() },
    };
  }

  if (request.action === 'SKIPPED') {
    if (dose.status === 'SKIPPED') return { outcome: 'NOOP', status: 'SKIPPED' };
    return { outcome: 'ACCEPT', status: 'SKIPPED', takenAt: null, late: false, alerts: [] };
  }

  // 4. Too soon after another intake of the same treatment.
  const alerts: AlertIntent[] = [];
  if (ctx.nearestOtherIntakeAt) {
    const gapMinutes = Math.abs(at.getTime() - ctx.nearestOtherIntakeAt.getTime()) / MINUTE;
    if (gapMinutes < ctx.minIntervalMinutes) {
      const meta = {
        lastIntakeAt: ctx.nearestOtherIntakeAt.toISOString(),
        minIntervalMinutes: ctx.minIntervalMinutes,
      };
      if (ctx.actor === 'SENIOR' && ctx.cognitiveSafetyMode) {
        return {
          outcome: 'REJECT',
          code: ERROR_CODES.INTAKE_BLOCKED_SAFETY,
          alerts: [{ type: 'INTAKE_BLOCKED', severity: 'CRITICAL' }],
          meta,
        };
      }
      if (!request.acknowledgeRisk) {
        return { outcome: 'REJECT', code: ERROR_CODES.INTAKE_TOO_SOON, alerts: [], meta };
      }
      alerts.push({ type: 'DOUBLE_DOSE_RECORDED', severity: 'CRITICAL' });
    }
  }

  const late =
    dose.status === 'MISSED' ||
    at.getTime() - dose.scheduledAt.getTime() > ON_TIME_TOLERANCE_MINUTES * MINUTE;

  return { outcome: 'ACCEPT', status: 'TAKEN', takenAt: at, late, alerts };
}

/** Whether a confirmed intake counts as "on time" for adherence reporting. */
export function isOnTime(scheduledAt: Date, takenAt: Date): boolean {
  return Math.abs(takenAt.getTime() - scheduledAt.getTime()) <= ON_TIME_TOLERANCE_MINUTES * MINUTE;
}
