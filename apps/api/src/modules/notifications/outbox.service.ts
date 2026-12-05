import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, asc, eq, inArray, isNotNull, isNull, lte } from 'drizzle-orm';
import { Clock } from '../../common/clock';
import { Metrics } from '../../common/metrics';
import { DB, type Database } from '../../database/database';
import { devices, notificationOutbox, type PushPayload } from '../../database/schema';
import { PushGateway } from './push.gateway';

export const MAX_PUSH_ATTEMPTS = 8;

/** Exponential backoff: 10 s, 20 s, 40 s … capped at 30 min. */
export function backoffMs(attempts: number): number {
  return Math.min(10_000 * 2 ** Math.max(0, attempts - 1), 30 * 60_000);
}

/**
 * Transactional outbox (ADR-0004): notifications are written in the same transaction as the
 * state change that causes them, then delivered asynchronously with retries.
 */
@Injectable()
export class OutboxService {
  private readonly logger = new Logger(OutboxService.name);

  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly push: PushGateway,
    private readonly clock: Clock,
    private readonly metrics: Metrics,
  ) {}

  async enqueue(
    tx: Database,
    userIds: readonly string[],
    kind: string,
    payload: PushPayload | ((userId: string) => PushPayload),
  ): Promise<void> {
    if (userIds.length === 0) return;
    await tx.insert(notificationOutbox).values(
      userIds.map((userId) => ({
        userId,
        kind,
        payload: typeof payload === 'function' ? payload(userId) : payload,
        nextAttemptAt: this.clock.now(),
      })),
    );
  }

  /** Delivers due outbox rows. Safe to run concurrently on several workers (SKIP LOCKED). */
  async dispatch(batchSize = 100): Promise<number> {
    const now = this.clock.now();
    return this.db.transaction(async (tx) => {
      const rows = await tx
        .select()
        .from(notificationOutbox)
        .where(and(eq(notificationOutbox.status, 'PENDING'), lte(notificationOutbox.nextAttemptAt, now)))
        .orderBy(asc(notificationOutbox.nextAttemptAt))
        .limit(batchSize)
        .for('update', { skipLocked: true });
      if (rows.length === 0) return 0;

      const userIds = [...new Set(rows.map((r) => r.userId))];
      const tokens = await tx
        .select({ id: devices.id, userId: devices.userId, pushToken: devices.pushToken })
        .from(devices)
        .where(
          and(inArray(devices.userId, userIds), isNotNull(devices.pushToken), isNull(devices.revokedAt)),
        );

      for (const row of rows) {
        const targets = tokens.filter((t) => t.userId === row.userId && t.pushToken);
        if (targets.length === 0) {
          await tx
            .update(notificationOutbox)
            .set({ status: 'SENT', sentAt: now, lastError: 'NO_REGISTERED_DEVICE' })
            .where(eq(notificationOutbox.id, row.id));
          this.metrics.pushes.inc({ result: 'no_device' });
          continue;
        }

        const p = row.payload;
        const result = await this.push.send(
          targets.map((t) => ({
            to: t.pushToken!,
            ...(p.silent ? {} : { title: p.title, body: p.body }),
            data: p.data,
            channelId: p.channel,
            priority: p.silent ? 'normal' : 'high',
            sound: p.silent ? null : 'default',
            contentAvailable: Boolean(p.silent),
          })),
        );

        if (result.invalidTokens.length > 0) {
          await tx
            .update(devices)
            .set({ pushToken: null })
            .where(inArray(devices.pushToken, result.invalidTokens));
        }

        if (result.ok) {
          await tx
            .update(notificationOutbox)
            .set({ status: 'SENT', sentAt: now, attempts: row.attempts + 1, lastError: null })
            .where(eq(notificationOutbox.id, row.id));
          this.metrics.pushes.inc({ result: 'sent' });
        } else {
          const attempts = row.attempts + 1;
          const dead = attempts >= MAX_PUSH_ATTEMPTS;
          await tx
            .update(notificationOutbox)
            .set({
              attempts,
              status: dead ? 'DEAD' : 'PENDING',
              lastError: result.error ?? 'unknown',
              nextAttemptAt: new Date(now.getTime() + backoffMs(attempts)),
            })
            .where(eq(notificationOutbox.id, row.id));
          this.metrics.pushes.inc({ result: dead ? 'dead' : 'retry' });
          if (dead) this.logger.warn(`Outbox ${row.id} dead-lettered: ${result.error}`);
        }
      }
      return rows.length;
    });
  }
}
