import type { IntakeAction, ProblemDetails, SyncIntakesResponse } from '@seniorcare/shared';
import { ApiError } from '../api/errors';
import type { KeyValueStore } from '../storage';

export interface QueuedIntake {
  doseId: string;
  clientEventId: string;
  action: IntakeAction;
  occurredAt: string;
  acknowledgeRisk: boolean;
  source: 'SENIOR_APP' | 'NOTIFICATION_ACTION';
}

export interface FlushReport {
  /** Events the server applied (or had already applied: idempotent replay). */
  accepted: string[];
  /** Events the server refused for a business reason; they are dropped from the queue. */
  rejected: { event: QueuedIntake; problem: ProblemDetails }[];
  /** True when the network failed: the remaining events stay queued. */
  offline: boolean;
}

const KEY = 'outbox.intakes.v1';
const BATCH = 100;

/**
 * Durable queue of intake confirmations (ADR-0002, FR-30).
 * A tap on "J'ai pris" is written here first, so it survives no network, app kill or reboot,
 * then replayed through `POST /v1/sync/intakes`. Every event carries a client-generated UUID,
 * so retries are idempotent on the server.
 */
export class IntakeOutbox {
  private queue: QueuedIntake[] = [];
  private loaded: Promise<void> | null = null;
  private flushing: Promise<FlushReport> | null = null;
  private readonly listeners = new Set<(size: number) => void>();

  constructor(
    private readonly store: KeyValueStore,
    private readonly send: (events: QueuedIntake[]) => Promise<SyncIntakesResponse>,
  ) {}

  private load(): Promise<void> {
    this.loaded ??= this.store.getJson<QueuedIntake[]>(KEY).then((q) => {
      this.queue = [...(q ?? []), ...this.queue];
    });
    return this.loaded;
  }

  private async persist(): Promise<void> {
    await this.store.setJson(KEY, this.queue);
    for (const l of this.listeners) l(this.queue.length);
  }

  subscribe(listener: (size: number) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async size(): Promise<number> {
    await this.load();
    return this.queue.length;
  }

  async pending(): Promise<readonly QueuedIntake[]> {
    await this.load();
    return [...this.queue];
  }

  async enqueue(event: QueuedIntake): Promise<void> {
    await this.load();
    this.queue.push(event);
    await this.persist();
  }

  async clear(): Promise<void> {
    await this.load();
    this.queue = [];
    await this.persist();
  }

  /** Sends queued events. Concurrent calls share the same in-flight flush. */
  flush(): Promise<FlushReport> {
    this.flushing ??= this.doFlush().finally(() => {
      this.flushing = null;
    });
    return this.flushing;
  }

  private async doFlush(): Promise<FlushReport> {
    await this.load();
    const report: FlushReport = { accepted: [], rejected: [], offline: false };
    while (this.queue.length > 0) {
      const batch = this.queue.slice(0, BATCH);
      let response: SyncIntakesResponse;
      try {
        response = await this.send(batch);
      } catch (err) {
        if (err instanceof ApiError && !err.isTransient && err.status !== 401) {
          // The whole batch is malformed (should never happen): drop it rather than loop forever.
          this.queue = this.queue.slice(batch.length);
          await this.persist();
          continue;
        }
        report.offline = true;
        break;
      }
      const byId = new Map(response.results.map((r) => [r.clientEventId, r]));
      const processed = new Set<string>();
      for (const event of batch) {
        const result = byId.get(event.clientEventId);
        if (!result) continue;
        processed.add(event.clientEventId);
        if (result.ok) report.accepted.push(event.clientEventId);
        else if (result.error) report.rejected.push({ event, problem: result.error });
      }
      this.queue = this.queue.filter((e) => !processed.has(e.clientEventId));
      await this.persist();
      if (processed.size === 0) break; // defensive: no progress
    }
    return report;
  }
}
