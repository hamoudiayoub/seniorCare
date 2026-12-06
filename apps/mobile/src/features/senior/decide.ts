import { ERROR_CODES, evaluateIntake, type Dose, type IntakeAction, type IntakeDecision, type PlanResponse } from '@seniorcare/shared';

const MINUTE = 60_000;

/** What the senior sees after a tap on "J'ai pris" / "Non". */
export type ConfirmOutcome =
  | { kind: 'ok'; action: IntakeAction; synced: boolean }
  | { kind: 'already-taken'; takenAt: string | null }
  | { kind: 'blocked'; lastIntakeAt: string | null }
  | { kind: 'too-soon'; lastIntakeAt: string | null }
  | { kind: 'not-due'; scheduledAt: string }
  | { kind: 'not-found' };

/**
 * Runs the server's own intake policy (`evaluateIntake` from @seniorcare/shared) against the
 * offline plan, so the double-dose guard answers instantly and without network.
 */
export function decideLocally(
  plan: PlanResponse,
  dose: Dose,
  action: IntakeAction,
  acknowledgeRisk: boolean,
  now: Date,
): IntakeDecision {
  const treatment = plan.treatments.find((t) => t.id === dose.treatmentId);
  const minInterval = treatment?.minIntervalMinutes ?? 0;
  const nearest =
    plan.doses
      .filter((d) => d.treatmentId === dose.treatmentId && d.id !== dose.id && d.status === 'TAKEN' && d.takenAt)
      .map((d) => new Date(d.takenAt!))
      .filter((at) => Math.abs(at.getTime() - now.getTime()) < minInterval * MINUTE)
      .sort((a, b) => Math.abs(a.getTime() - now.getTime()) - Math.abs(b.getTime() - now.getTime()))[0] ?? null;

  return evaluateIntake({
    dose: {
      status: dose.status,
      scheduledAt: new Date(dose.scheduledAt),
      takenAt: dose.takenAt ? new Date(dose.takenAt) : null,
      clientEventId: null,
    },
    request: { clientEventId: 'local', action, occurredAt: now, acknowledgeRisk },
    actor: 'SENIOR',
    now,
    cognitiveSafetyMode: plan.senior.settings.cognitiveSafetyMode,
    minIntervalMinutes: minInterval,
    nearestOtherIntakeAt: nearest,
  });
}

export function toOutcome(code: string, meta: Record<string, unknown>): ConfirmOutcome {
  const str = (k: string) => (typeof meta[k] === 'string' && meta[k] ? (meta[k] as string) : null);
  switch (code) {
    case ERROR_CODES.DOSE_ALREADY_TAKEN:
      return { kind: 'already-taken', takenAt: str('takenAt') };
    case ERROR_CODES.INTAKE_BLOCKED_SAFETY:
      return { kind: 'blocked', lastIntakeAt: str('lastIntakeAt') };
    case ERROR_CODES.INTAKE_TOO_SOON:
      return { kind: 'too-soon', lastIntakeAt: str('lastIntakeAt') };
    case ERROR_CODES.DOSE_NOT_DUE:
      return { kind: 'not-due', scheduledAt: str('scheduledAt') ?? '' };
    default:
      return { kind: 'not-found' };
  }
}
