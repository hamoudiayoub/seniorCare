import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  MATERIALIZATION_HORIZON_DAYS,
  REALTIME_EVENTS,
  evaluateEscalation,
  nextEscalationAt,
} from '@seniorcare/shared';
import { and, asc, eq, gt, isNull, lte } from 'drizzle-orm';
import { Clock } from '../../common/clock';
import { Metrics } from '../../common/metrics';
import { DB, type Database } from '../../database/database';
import { doses, seniorProfiles, treatments, users } from '../../database/schema';
import { AlertsService } from '../alerts/alerts.service';
import { DosesService, medicationLabel } from '../doses/doses.service';
import { doseTreatmentColumns, toDoseDto } from '../mappers';
import { RealtimeService, type RealtimeEnvelope } from '../realtime/realtime.service';

/**
 * Server-side escalation (FR-40..42, ADR-0004): works even when the senior's phone is off.
 * Each sweep locks due doses with SKIP LOCKED, so N worker replicas never double-process.
 */
@Injectable()
export class EscalationService {
  private readonly logger = new Logger(EscalationService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly alerts: AlertsService,
    private readonly realtime: RealtimeService,
    private readonly clock: Clock,
    private readonly metrics: Metrics,
  ) {}

  async sweep(batchSize = 500): Promise<number> {
    const now = this.clock.now();
    const { processed, events } = await this.db.transaction(async (tx) => {
      const due = await tx
        .select({
          dose: doses,
          t: doseTreatmentColumns,
          settings: {
            escalationDelayMinutes: seniorProfiles.escalationDelayMinutes,
            missedAfterMinutes: seniorProfiles.missedAfterMinutes,
            cognitiveSafetyMode: seniorProfiles.cognitiveSafetyMode,
          },
        })
        .from(doses)
        .innerJoin(treatments, eq(treatments.id, doses.treatmentId))
        .innerJoin(seniorProfiles, eq(seniorProfiles.userId, doses.seniorId))
        .innerJoin(users, eq(users.id, doses.seniorId))
        .where(and(eq(doses.status, 'PENDING'), lte(doses.nextEscalationAt, now), isNull(users.deletedAt)))
        .orderBy(asc(doses.nextEscalationAt))
        .limit(batchSize)
        .for('update', { of: doses, skipLocked: true });

      const out: RealtimeEnvelope[] = [];
      for (const { dose, t, settings } of due) {
        const step = evaluateEscalation(dose, settings, now);
        if (!step) {
          // Deadline moved (snooze / settings change): just reschedule the next check.
          await tx.update(doses).set({ nextEscalationAt: nextEscalationAt(dose, settings) }).where(eq(doses.id, dose.id));
          continue;
        }
        const status = step.kind === 'MISSED' ? ('MISSED' as const) : dose.status;
        const [updated] = await tx
          .update(doses)
          .set({
            escalationLevel: step.level,
            status,
            nextEscalationAt: nextEscalationAt({ ...dose, status, escalationLevel: step.level }, settings),
            updatedAt: now,
          })
          .where(eq(doses.id, dose.id))
          .returning();

        out.push(
          ...(await this.alerts.create(tx, {
            seniorId: dose.seniorId,
            doseId: dose.id,
            treatmentId: dose.treatmentId,
            type: step.kind === 'MISSED' ? 'DOSE_MISSED' : 'DOSE_LATE',
            severity: step.kind === 'MISSED' && settings.cognitiveSafetyMode ? 'CRITICAL' : 'WARNING',
            dedupKey: `${step.kind}:${dose.id}`,
            medication: medicationLabel(t),
            time: dose.localTime,
          })),
        );
        out.push({ seniorId: dose.seniorId, event: REALTIME_EVENTS.DOSE_UPDATED, payload: toDoseDto(updated!, t) });
        this.metrics.escalations.inc({ kind: step.kind });
      }
      return { processed: due.length, events: out };
    });

    this.realtime.publish(events);
    if (processed > 0) this.logger.log(`Escalation sweep processed ${processed} dose(s)`);
    return processed;
  }
}

/** Keeps every active treatment materialised `MATERIALIZATION_HORIZON_DAYS` ahead. */
@Injectable()
export class MaterializerService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly doses: DosesService,
    private readonly clock: Clock,
  ) {}

  async run(pageSize = 200): Promise<number> {
    let cursor = '00000000-0000-0000-0000-000000000000';
    let created = 0;
    const now = this.clock.now();
    const to = new Date(now.getTime() + MATERIALIZATION_HORIZON_DAYS * 86_400_000);
    for (;;) {
      const page = await this.db
        .select({ treatment: treatments, profile: seniorProfiles })
        .from(treatments)
        .innerJoin(seniorProfiles, eq(seniorProfiles.userId, treatments.seniorId))
        .where(and(eq(treatments.status, 'ACTIVE'), gt(treatments.id, cursor)))
        .orderBy(asc(treatments.id))
        .limit(pageSize);
      for (const { treatment, profile } of page) {
        created += await this.doses.materializeTreatment(this.db, treatment, profile, now, to);
      }
      if (page.length < pageSize) break;
      cursor = page[page.length - 1]!.treatment.id;
    }
    return created;
  }
}
