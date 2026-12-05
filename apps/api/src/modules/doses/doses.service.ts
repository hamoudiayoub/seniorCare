import { Inject, Injectable } from '@nestjs/common';
import {
  ERROR_CODES,
  MATERIALIZATION_HORIZON_DAYS,
  PLAN_HORIZON_HOURS,
  REALTIME_EVENTS,
  effectiveIntakeTime,
  evaluateIntake,
  expandSchedule,
  localDayBounds,
  nextEscalationAt,
  toLocalDate,
  toLocalTime,
  type Dose,
  type IntakeResult,
  type PlanResponse,
  type SyncIntakesResponse,
  type TodaySummary,
  intakeRequestSchema,
  syncIntakesRequestSchema,
} from '@seniorcare/shared';
import { and, asc, eq, gt, gte, inArray, isNull, lt, max, ne, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { AuthUser } from '../../common/auth';
import { AuditService } from '../../common/audit.service';
import { Clock } from '../../common/clock';
import { AppError } from '../../common/errors';
import { Metrics } from '../../common/metrics';
import { toProblem } from '../../common/problem-details.filter';
import { DB, type Database } from '../../database/database';
import {
  devices,
  doses,
  treatments,
  type DoseRow,
  type SeniorProfileRow,
  type TreatmentRow,
} from '../../database/schema';
import { AlertsService } from '../alerts/alerts.service';
import { doseTreatmentColumns, toDoseDto, toSeniorDto, toTreatmentDto } from '../mappers';
import { OutboxService } from '../notifications/outbox.service';
import { RealtimeService, type RealtimeEnvelope } from '../realtime/realtime.service';
import { AccessService } from '../seniors/access.service';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

type ProfileForSchedule = Pick<
  SeniorProfileRow,
  'timezone' | 'escalationDelayMinutes' | 'missedAfterMinutes'
>;
type IntakeInput = z.output<typeof intakeRequestSchema>;

export const medicationLabel = (t: Pick<TreatmentRow, 'displayName' | 'strength'>) =>
  t.strength ? `${t.displayName} ${t.strength}` : t.displayName;

const REJECTION_STATUS: Record<string, number> = {
  [ERROR_CODES.DOSE_ALREADY_TAKEN]: 409,
  [ERROR_CODES.INTAKE_TOO_SOON]: 409,
  [ERROR_CODES.INTAKE_BLOCKED_SAFETY]: 409,
  [ERROR_CODES.DOSE_NOT_DUE]: 422,
};

@Injectable()
export class DosesService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly clock: Clock,
    private readonly access: AccessService,
    private readonly alerts: AlertsService,
    private readonly outbox: OutboxService,
    private readonly realtime: RealtimeService,
    private readonly audit: AuditService,
    private readonly metrics: Metrics,
  ) {}

  // ─────────────────────────── Materialisation ───────────────────────────

  /** Creates the dose rows of a treatment within `[from, to)`. Idempotent (unique slot). */
  async materializeTreatment(
    tx: Database,
    treatment: TreatmentRow,
    profile: ProfileForSchedule,
    from: Date,
    to: Date,
  ): Promise<number> {
    if (treatment.status !== 'ACTIVE') return 0;
    const occurrences = expandSchedule(treatment, profile.timezone, from, to);
    if (occurrences.length === 0) return 0;
    const inserted = await tx
      .insert(doses)
      .values(
        occurrences.map((o) => ({
          treatmentId: treatment.id,
          seniorId: treatment.seniorId,
          scheduledAt: o.scheduledAt,
          localDate: o.localDate,
          localTime: o.localTime,
          nextEscalationAt: nextEscalationAt(
            { status: 'PENDING', escalationLevel: 0, scheduledAt: o.scheduledAt, snoozedUntil: null },
            profile,
          ),
        })),
      )
      .onConflictDoNothing({ target: [doses.treatmentId, doses.scheduledAt] })
      .returning({ id: doses.id });
    return inserted.length;
  }

  /** After a schedule change: drop future pending doses and re-create them from now. */
  async rematerializeTreatment(tx: Database, treatment: TreatmentRow, profile: ProfileForSchedule): Promise<void> {
    const now = this.clock.now();
    await tx
      .delete(doses)
      .where(and(eq(doses.treatmentId, treatment.id), eq(doses.status, 'PENDING'), gt(doses.scheduledAt, now)));
    await this.materializeTreatment(tx, treatment, profile, now, new Date(now.getTime() + MATERIALIZATION_HORIZON_DAYS * DAY));
  }

  /** Extends the materialised horizon of a senior's active treatments when it runs short. */
  async ensureMaterialized(seniorId: string, profile: ProfileForSchedule, db: Database = this.db): Promise<void> {
    const now = this.clock.now();
    const horizon = new Date(now.getTime() + MATERIALIZATION_HORIZON_DAYS * DAY);
    const refreshBefore = new Date(horizon.getTime() - DAY);
    const rows = await db
      .select({ treatment: treatments, last: max(doses.scheduledAt) })
      .from(treatments)
      .leftJoin(doses, eq(doses.treatmentId, treatments.id))
      .where(and(eq(treatments.seniorId, seniorId), eq(treatments.status, 'ACTIVE')))
      .groupBy(treatments.id);
    for (const { treatment, last } of rows) {
      const lastAt = last ? new Date(last as unknown as string | Date) : null;
      if (lastAt && lastAt >= refreshBefore) continue;
      const from = lastAt && lastAt > now ? lastAt : now;
      await this.materializeTreatment(db, treatment, profile, from, horizon);
    }
  }

  /** Re-computes escalation deadlines of pending doses after a settings change. */
  async recomputeEscalations(tx: Database, seniorId: string, profile: ProfileForSchedule): Promise<void> {
    const pending = await tx
      .select()
      .from(doses)
      .where(and(eq(doses.seniorId, seniorId), eq(doses.status, 'PENDING')));
    for (const d of pending) {
      await tx
        .update(doses)
        .set({ nextEscalationAt: nextEscalationAt(d, profile) })
        .where(eq(doses.id, d.id));
    }
  }

  /** Silent push + realtime event telling the senior device to re-sync its plan. */
  async notifyPlanChanged(tx: Database, seniorId: string): Promise<RealtimeEnvelope[]> {
    await this.outbox.enqueue(tx, [seniorId], 'plan.updated', {
      title: '',
      body: '',
      channel: 'plan',
      silent: true,
      data: { type: 'plan.updated', seniorId },
    });
    return [{ seniorId, event: REALTIME_EVENTS.PLAN_UPDATED, payload: { seniorId } }];
  }

  // ─────────────────────────── Queries ───────────────────────────

  private async selectDoses(seniorId: string, from: Date, to: Date): Promise<Dose[]> {
    const rows = await this.db
      .select({ dose: doses, t: doseTreatmentColumns })
      .from(doses)
      .innerJoin(treatments, eq(treatments.id, doses.treatmentId))
      .where(and(eq(doses.seniorId, seniorId), gte(doses.scheduledAt, from), lt(doses.scheduledAt, to)))
      .orderBy(asc(doses.scheduledAt), asc(treatments.displayName));
    return rows.map((r) => toDoseDto(r.dose, r.t));
  }

  async listDoses(user: AuthUser, seniorId: string, from: Date, to: Date): Promise<Dose[]> {
    const { profile } = await this.access.assertRead(user, seniorId, 'doses');
    await this.ensureMaterialized(seniorId, profile);
    return this.selectDoses(seniorId, from, to);
  }

  /** Everything the senior device needs to work offline and schedule its local reminders. */
  async plan(user: AuthUser, seniorId: string): Promise<PlanResponse> {
    const { senior, profile } = await this.access.assertRead(user, seniorId, 'plan');
    await this.ensureMaterialized(seniorId, profile);
    const now = this.clock.now();
    const { start } = localDayBounds(toLocalDate(now, profile.timezone), profile.timezone);
    const horizonEnd = new Date(now.getTime() + PLAN_HORIZON_HOURS * HOUR);

    const [activeTreatments, planDoses, paired] = await Promise.all([
      this.db
        .select()
        .from(treatments)
        .where(and(eq(treatments.seniorId, seniorId), eq(treatments.status, 'ACTIVE')))
        .orderBy(asc(treatments.displayName)),
      this.selectDoses(seniorId, start, horizonEnd),
      this.isPaired(seniorId),
    ]);

    return {
      senior: toSeniorDto(senior, profile, paired),
      treatments: activeTreatments.map(toTreatmentDto),
      doses: planDoses,
      generatedAt: now.toISOString(),
      horizonEnd: horizonEnd.toISOString(),
    };
  }

  async todaySummary(seniorId: string, profile: ProfileForSchedule): Promise<TodaySummary> {
    await this.ensureMaterialized(seniorId, profile);
    const now = this.clock.now();
    const today = toLocalDate(now, profile.timezone);
    const rows = await this.db
      .select({ status: doses.status, scheduledAt: doses.scheduledAt })
      .from(doses)
      .where(and(eq(doses.seniorId, seniorId), eq(doses.localDate, today)))
      .orderBy(asc(doses.scheduledAt));
    const count = (s: DoseRow['status']) => rows.filter((r) => r.status === s).length;
    const next = rows.find((r) => r.status === 'PENDING' && r.scheduledAt >= now);
    return {
      total: rows.length,
      taken: count('TAKEN'),
      missed: count('MISSED'),
      pending: count('PENDING'),
      skipped: count('SKIPPED'),
      nextDoseAt: next ? next.scheduledAt.toISOString() : null,
    };
  }

  async isPaired(seniorId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: devices.id })
      .from(devices)
      .where(and(eq(devices.userId, seniorId), isNull(devices.revokedAt)))
      .limit(1);
    return Boolean(row);
  }

  // ─────────────────────────── Intake (ADR-0006) ───────────────────────────

  async recordIntake(user: AuthUser, doseId: string, input: IntakeInput): Promise<IntakeResult> {
    const [head] = await this.db
      .select({ seniorId: doses.seniorId })
      .from(doses)
      .where(eq(doses.id, doseId))
      .limit(1);
    if (!head) throw AppError.notFound('Dose');
    const access = await this.access.assertRecordIntake(user, head.seniorId);
    const now = this.clock.now();
    const tz = access.profile.timezone;

    const outcome = await this.db.transaction(async (tx) => {
      const [dose] = await tx.select().from(doses).where(eq(doses.id, doseId)).for('update');
      if (!dose) throw AppError.notFound('Dose');
      const [treatment] = await tx.select().from(treatments).where(eq(treatments.id, dose.treatmentId));
      if (!treatment) throw AppError.notFound('Treatment');

      const [reused] = await tx
        .select({ id: doses.id })
        .from(doses)
        .where(and(eq(doses.clientEventId, input.clientEventId), ne(doses.id, dose.id)))
        .limit(1);
      if (reused) throw AppError.conflict(ERROR_CODES.CONFLICT, 'clientEventId already used for another dose');

      const at = effectiveIntakeTime(new Date(input.occurredAt), now);
      const windowMs = treatment.minIntervalMinutes * 60_000;
      const others = await tx
        .select({ takenAt: doses.takenAt })
        .from(doses)
        .where(
          and(
            eq(doses.treatmentId, dose.treatmentId),
            ne(doses.id, dose.id),
            eq(doses.status, 'TAKEN'),
            gt(doses.takenAt, new Date(at.getTime() - windowMs)),
            lt(doses.takenAt, new Date(at.getTime() + windowMs)),
          ),
        );
      const nearest =
        others
          .map((o) => o.takenAt!)
          .sort((a, b) => Math.abs(a.getTime() - at.getTime()) - Math.abs(b.getTime() - at.getTime()))[0] ??
        null;

      const decision = evaluateIntake({
        dose: {
          status: dose.status,
          scheduledAt: dose.scheduledAt,
          takenAt: dose.takenAt,
          clientEventId: dose.clientEventId,
        },
        request: {
          clientEventId: input.clientEventId,
          action: input.action,
          occurredAt: new Date(input.occurredAt),
          acknowledgeRisk: input.acknowledgeRisk,
        },
        actor: access.actor,
        now,
        cognitiveSafetyMode: access.profile.cognitiveSafetyMode,
        minIntervalMinutes: treatment.minIntervalMinutes,
        nearestOtherIntakeAt: nearest,
      });

      const events: RealtimeEnvelope[] = [];
      const alertBase = {
        seniorId: dose.seniorId,
        doseId: dose.id,
        treatmentId: treatment.id,
        medication: medicationLabel(treatment),
        time: dose.localTime,
      };
      const auditBase = {
        actorId: user.id,
        actorRole: user.role,
        resourceType: 'dose',
        resourceId: dose.id,
        seniorId: dose.seniorId,
      };

      if (decision.outcome === 'REPLAY' || decision.outcome === 'NOOP') {
        return { dose, treatment, events, replayed: decision.outcome === 'REPLAY', error: null };
      }

      if (decision.outcome === 'REJECT') {
        for (const a of decision.alerts) {
          events.push(
            ...(await this.alerts.create(tx, {
              ...alertBase,
              type: a.type,
              severity: a.severity,
              dedupKey: `${a.type}:${input.clientEventId}`,
              ...(dose.takenAt ? { takenTime: toLocalTime(dose.takenAt, tz) } : {}),
            })),
          );
        }
        await this.audit.record(
          { ...auditBase, action: 'dose.intake.rejected', metadata: { code: decision.code, clientEventId: input.clientEventId } },
          tx,
        );
        const error = new AppError(REJECTION_STATUS[decision.code] ?? 409, decision.code, undefined, decision.meta);
        return { dose, treatment, events, replayed: false, error };
      }

      const source = access.actor === 'CAREGIVER' ? 'CAREGIVER' : (input.source ?? 'SENIOR_APP');
      const [updated] = await tx
        .update(doses)
        .set({
          status: decision.status,
          takenAt: decision.takenAt,
          late: decision.late,
          recordedAt: now,
          recordedBy: user.id,
          source,
          clientEventId: input.clientEventId,
          nextEscalationAt: null,
          updatedAt: now,
        })
        .where(eq(doses.id, dose.id))
        .returning();

      let current = treatment;
      if (decision.status === 'TAKEN' && treatment.stockQuantity !== null) {
        const stock = Math.max(0, treatment.stockQuantity - treatment.doseQuantity);
        const [restocked] = await tx
          .update(treatments)
          .set({ stockQuantity: stock })
          .where(eq(treatments.id, treatment.id))
          .returning();
        current = restocked ?? treatment;
        const threshold = treatment.lowStockThreshold;
        if (threshold !== null && treatment.stockQuantity > threshold && stock <= threshold) {
          events.push(
            ...(await this.alerts.create(tx, {
              ...alertBase,
              type: 'LOW_STOCK',
              severity: 'INFO',
              dedupKey: `LOW_STOCK:${treatment.id}:${dose.localDate}`,
              stock: `${stock} ${treatment.doseUnit}`,
            })),
          );
        }
      }

      for (const a of decision.alerts) {
        events.push(
          ...(await this.alerts.create(tx, {
            ...alertBase,
            type: a.type,
            severity: a.severity,
            dedupKey: `${a.type}:${input.clientEventId}`,
            ...(nearest ? { takenTime: toLocalTime(nearest, tz) } : {}),
          })),
        );
      }
      await this.audit.record(
        {
          ...auditBase,
          action: 'dose.intake',
          metadata: { status: decision.status, late: decision.late, source, clientEventId: input.clientEventId },
        },
        tx,
      );
      events.push({
        seniorId: dose.seniorId,
        event: REALTIME_EVENTS.DOSE_UPDATED,
        payload: toDoseDto(updated!, current),
      });
      return { dose: updated!, treatment: current, events, replayed: false, error: null };
    });

    this.realtime.publish(outcome.events);
    if (outcome.error) {
      this.metrics.intakes.inc({ outcome: 'rejected', code: outcome.error.code });
      throw outcome.error;
    }
    this.metrics.intakes.inc({ outcome: outcome.replayed ? 'replayed' : 'accepted', code: 'OK' });
    return { dose: toDoseDto(outcome.dose, outcome.treatment), replayed: outcome.replayed };
  }

  async snooze(user: AuthUser, doseId: string, minutes: number): Promise<Dose> {
    const [head] = await this.db.select({ seniorId: doses.seniorId }).from(doses).where(eq(doses.id, doseId)).limit(1);
    if (!head) throw AppError.notFound('Dose');
    const { profile } = await this.access.assertRecordIntake(user, head.seniorId);
    const now = this.clock.now();

    const result = await this.db.transaction(async (tx) => {
      const [dose] = await tx.select().from(doses).where(eq(doses.id, doseId)).for('update');
      if (!dose) throw AppError.notFound('Dose');
      if (dose.status !== 'PENDING') {
        throw AppError.conflict(ERROR_CODES.DOSE_NOT_PENDING, 'Only a pending dose can be snoozed');
      }
      const snoozedUntil = new Date(now.getTime() + minutes * 60_000);
      const [updated] = await tx
        .update(doses)
        .set({ snoozedUntil, nextEscalationAt: nextEscalationAt({ ...dose, snoozedUntil }, profile), updatedAt: now })
        .where(eq(doses.id, dose.id))
        .returning();
      const [t] = await tx.select(doseTreatmentColumns).from(treatments).where(eq(treatments.id, dose.treatmentId));
      await this.audit.record(
        { actorId: user.id, actorRole: user.role, action: 'dose.snoozed', resourceType: 'dose', resourceId: dose.id, seniorId: dose.seniorId, metadata: { minutes } },
        tx,
      );
      return toDoseDto(updated!, t!);
    });

    this.realtime.publish([{ seniorId: result.seniorId, event: REALTIME_EVENTS.DOSE_UPDATED, payload: result }]);
    return result;
  }

  /** Replays an offline queue. Each event is independent; one failure does not stop the batch. */
  async syncIntakes(
    user: AuthUser,
    body: z.output<typeof syncIntakesRequestSchema>,
  ): Promise<SyncIntakesResponse> {
    const results: SyncIntakesResponse['results'] = [];
    const ordered = [...body.events].sort((a, b) => Date.parse(a.occurredAt) - Date.parse(b.occurredAt));
    for (const { doseId, ...event } of ordered) {
      try {
        const res = await this.recordIntake(user, doseId, event);
        results.push({ clientEventId: event.clientEventId, ok: true, dose: res.dose });
      } catch (err) {
        if (!(err instanceof AppError)) throw err;
        results.push({ clientEventId: event.clientEventId, ok: false, error: toProblem(err) });
      }
    }
    return { results };
  }

  /** Helper for tests and the seeding script. */
  async countDoses(seniorId: string): Promise<number> {
    const [row] = await this.db.select({ n: sql<number>`count(*)::int` }).from(doses).where(eq(doses.seniorId, seniorId));
    return row?.n ?? 0;
  }

  async dosesByIds(ids: string[]): Promise<DoseRow[]> {
    if (ids.length === 0) return [];
    return this.db.select().from(doses).where(inArray(doses.id, ids));
  }
}
