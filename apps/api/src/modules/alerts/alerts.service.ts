import { Inject, Injectable } from '@nestjs/common';
import {
  REALTIME_EVENTS,
  type AlertSeverity,
  type AlertsPage,
  type AlertsQuery,
  type AlertType,
  type Alert,
} from '@seniorcare/shared';
import { and, count, desc, eq, inArray, isNull, lt } from 'drizzle-orm';
import type { AuthUser } from '../../common/auth';
import { Clock } from '../../common/clock';
import { AppError } from '../../common/errors';
import { Metrics } from '../../common/metrics';
import { DB, type Database } from '../../database/database';
import { alerts, careLinks, seniorProfiles, users } from '../../database/schema';
import { toAlertDto } from '../mappers';
import { OutboxService } from '../notifications/outbox.service';
import type { RealtimeEnvelope } from '../realtime/realtime.service';
import { RealtimeService } from '../realtime/realtime.service';
import { AccessService } from '../seniors/access.service';
import { renderAlertMessage } from './alert-messages';

export interface CreateAlertInput {
  seniorId: string;
  type: AlertType;
  severity: AlertSeverity;
  doseId?: string | null;
  treatmentId?: string | null;
  /** Idempotency key: the same key never creates two alerts. */
  dedupKey: string;
  medication: string | null;
  time?: string;
  takenTime?: string;
  stock?: string;
}

@Injectable()
export class AlertsService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly outbox: OutboxService,
    private readonly realtime: RealtimeService,
    private readonly access: AccessService,
    private readonly clock: Clock,
    private readonly metrics: Metrics,
  ) {}

  /**
   * Creates an alert and enqueues a localised push for every active caregiver, inside the
   * caller's transaction. Returns the realtime events to publish after commit.
   */
  async create(tx: Database, input: CreateAlertInput): Promise<RealtimeEnvelope[]> {
    const [senior] = await tx
      .select({ name: users.displayName, privacyMode: seniorProfiles.privacyMode })
      .from(users)
      .innerJoin(seniorProfiles, eq(seniorProfiles.userId, users.id))
      .where(eq(users.id, input.seniorId))
      .limit(1);
    if (!senior) return [];

    const [alert] = await tx
      .insert(alerts)
      .values({
        seniorId: input.seniorId,
        type: input.type,
        severity: input.severity,
        doseId: input.doseId ?? null,
        treatmentId: input.treatmentId ?? null,
        dedupKey: input.dedupKey,
        createdAt: this.clock.now(),
        payload: {
          medication: input.medication,
          ...(input.time ? { time: input.time } : {}),
          ...(input.takenTime ? { takenTime: input.takenTime } : {}),
          ...(input.stock ? { stock: input.stock } : {}),
        },
      })
      .onConflictDoNothing({ target: alerts.dedupKey })
      .returning();
    if (!alert) return []; // duplicate (retry / replay)

    this.metrics.alerts.inc({ type: input.type, severity: input.severity });

    const caregivers = await tx
      .select({ id: users.id, locale: users.locale })
      .from(careLinks)
      .innerJoin(users, eq(users.id, careLinks.caregiverId))
      .where(
        and(eq(careLinks.seniorId, input.seniorId), eq(careLinks.status, 'ACTIVE'), isNull(users.deletedAt)),
      );
    const localeOf = new Map(caregivers.map((c) => [c.id, c.locale]));

    await this.outbox.enqueue(
      tx,
      caregivers.map((c) => c.id),
      `alert.${input.type}`,
      (userId) => {
        const message = renderAlertMessage(
          input.type,
          localeOf.get(userId) ?? 'fr',
          {
            senior: senior.name,
            medication: input.medication,
            time: input.time,
            takenTime: input.takenTime,
            stock: input.stock,
          },
          senior.privacyMode,
        );
        return {
          ...message,
          channel: 'alerts',
          data: {
            type: 'alert',
            alertId: alert.id,
            alertType: input.type,
            seniorId: input.seniorId,
            severity: input.severity,
          },
        };
      },
    );

    return [
      { seniorId: input.seniorId, event: REALTIME_EVENTS.ALERT_CREATED, payload: toAlertDto(alert, senior.name) },
    ];
  }

  async list(user: AuthUser, query: AlertsQuery): Promise<AlertsPage> {
    let seniorIds: string[];
    if (query.seniorId) {
      await this.access.assertRead(user, query.seniorId, 'alerts');
      seniorIds = [query.seniorId];
    } else {
      seniorIds = await this.access.accessibleSeniorIds(user);
    }
    if (seniorIds.length === 0) return { items: [], nextCursor: null };

    const conditions = [inArray(alerts.seniorId, seniorIds)];
    if (query.status === 'open') conditions.push(isNull(alerts.acknowledgedAt));
    if (query.before) conditions.push(lt(alerts.createdAt, new Date(query.before)));

    const rows = await this.db
      .select({ alert: alerts, seniorName: users.displayName })
      .from(alerts)
      .innerJoin(users, eq(users.id, alerts.seniorId))
      .where(and(...conditions))
      .orderBy(desc(alerts.createdAt), desc(alerts.id))
      .limit(query.limit + 1);

    const page = rows.slice(0, query.limit);
    const hasMore = rows.length > query.limit;
    return {
      items: page.map((r) => toAlertDto(r.alert, r.seniorName)),
      nextCursor: hasMore ? page[page.length - 1]!.alert.createdAt.toISOString() : null,
    };
  }

  async acknowledge(user: AuthUser, alertId: string): Promise<Alert> {
    const [row] = await this.db
      .select({ alert: alerts, seniorName: users.displayName })
      .from(alerts)
      .innerJoin(users, eq(users.id, alerts.seniorId))
      .where(eq(alerts.id, alertId))
      .limit(1);
    if (!row) throw AppError.notFound('Alert');
    await this.access.resolve(user, row.alert.seniorId);
    if (row.alert.acknowledgedAt) return toAlertDto(row.alert, row.seniorName);

    const [updated] = await this.db
      .update(alerts)
      .set({ acknowledgedAt: this.clock.now(), acknowledgedBy: user.id })
      .where(and(eq(alerts.id, alertId), isNull(alerts.acknowledgedAt)))
      .returning();
    const dto = toAlertDto(updated ?? row.alert, row.seniorName);
    this.realtime.publish([{ seniorId: dto.seniorId, event: REALTIME_EVENTS.ALERT_UPDATED, payload: dto }]);
    return dto;
  }

  async countOpen(seniorId: string): Promise<number> {
    const [row] = await this.db
      .select({ n: count() })
      .from(alerts)
      .where(and(eq(alerts.seniorId, seniorId), isNull(alerts.acknowledgedAt)));
    return row?.n ?? 0;
  }
}
