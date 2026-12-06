import {
  ERROR_CODES,
  SNOOZE_MINUTES_DEFAULT,
  type Dose,
  type IntakeAction,
  type PlanResponse,
  type SyncIntakesResponse,
} from '@seniorcare/shared';
import * as Crypto from 'expo-crypto';
import { create } from 'zustand';
import i18n from '../../i18n';
import { api, ApiError } from '../../lib/api';
import { IntakeOutbox, type QueuedIntake } from '../../lib/offline/outbox';
import { cancelAllReminders, scheduleReminders } from '../../lib/reminders';
import { onSignOut, useSession } from '../../lib/session';
import { kv } from '../../lib/storage';
import { decideLocally, toOutcome, type ConfirmOutcome } from './decide';

export type { ConfirmOutcome } from './decide';

const PLAN_KEY = 'senior.plan.v1';
const MINUTE = 60_000;

export const outbox = new IntakeOutbox(kv, (events: QueuedIntake[]) =>
  api.post<SyncIntakesResponse>('/v1/sync/intakes', { events }),
);

interface PlanState {
  plan: PlanResponse | null;
  lastSyncedAt: string | null;
  online: boolean;
  pendingSync: number;
  loadCached(): Promise<void>;
  refresh(): Promise<void>;
  setOnline(online: boolean): void;
  confirm(doseId: string, action: IntakeAction, opts?: { acknowledgeRisk?: boolean; source?: QueuedIntake['source'] }): Promise<ConfirmOutcome>;
  snooze(doseId: string, minutes?: number): Promise<void>;
  sync(): Promise<void>;
}

/**
 * Senior-side engine: offline plan cache, local reminders and the intake queue.
 * The same pure `evaluateIntake` policy as the server runs here first, so the double-dose guard
 * works instantly and without network; the server remains the source of truth.
 */
export const usePlanStore = create<PlanState>((set, get) => {
  async function savePlan(plan: PlanResponse, synced: boolean) {
    set({ plan, ...(synced ? { lastSyncedAt: new Date().toISOString() } : {}) });
    await kv.setJson(PLAN_KEY, plan);
    try {
      await scheduleReminders(plan, i18n.t);
    } catch {
      // Notification scheduling must never break the intake flow.
    }
  }

  function patchDose(doseId: string, patch: Partial<Dose>): PlanResponse | null {
    const plan = get().plan;
    if (!plan) return null;
    return { ...plan, doses: plan.doses.map((d) => (d.id === doseId ? { ...d, ...patch } : d)) };
  }

  outbox.subscribe((n) => set({ pendingSync: n }));

  return {
    plan: null,
    lastSyncedAt: null,
    online: true,
    pendingSync: 0,

    async loadCached() {
      const cached = await kv.getJson<PlanResponse>(PLAN_KEY);
      if (cached && !get().plan) set({ plan: cached });
      set({ pendingSync: await outbox.size() });
    },

    async refresh() {
      const userId = useSession.getState().session?.user.id;
      if (!userId) return;
      // Flush first so that the server state already includes offline confirmations.
      await get().sync();
      const plan = await api.get<PlanResponse>(`/v1/seniors/${userId}/plan`);
      // Re-apply events still queued (not yet accepted) on top of the server view.
      const pending = await outbox.pending();
      let merged = plan;
      for (const e of pending) {
        merged = {
          ...merged,
          doses: merged.doses.map((d) =>
            d.id === e.doseId && d.status === 'PENDING'
              ? { ...d, status: e.action, takenAt: e.action === 'TAKEN' ? e.occurredAt : null }
              : d,
          ),
        };
      }
      await savePlan(merged, true);
    },

    setOnline(online) {
      const wasOffline = !get().online;
      set({ online });
      if (online && wasOffline) void get().refresh().catch(() => undefined);
    },

    async sync() {
      if (!get().online) return;
      await outbox.flush();
    },

    async confirm(doseId, action, opts = {}) {
      const plan = get().plan;
      const dose = plan?.doses.find((d) => d.id === doseId);
      if (!plan || !dose) return { kind: 'not-found' };
      const now = new Date();
      const event: QueuedIntake = {
        doseId,
        clientEventId: Crypto.randomUUID(),
        action,
        occurredAt: now.toISOString(),
        acknowledgeRisk: opts.acknowledgeRisk ?? false,
        source: opts.source ?? 'SENIOR_APP',
      };

      const decision = decideLocally(plan, dose, action, event.acknowledgeRisk, now);
      if (decision.outcome === 'REJECT') {
        // Attempts to re-take are still reported: the server alerts the family (finding R4).
        if (decision.code === ERROR_CODES.DOSE_ALREADY_TAKEN || decision.code === ERROR_CODES.INTAKE_BLOCKED_SAFETY) {
          await outbox.enqueue(event);
          void get().sync().catch(() => undefined);
        }
        return toOutcome(decision.code, decision.meta);
      }
      if (decision.outcome !== 'ACCEPT') return { kind: 'ok', action, synced: true };

      const optimistic = patchDose(doseId, {
        status: decision.status,
        takenAt: decision.takenAt?.toISOString() ?? null,
        late: decision.late,
        source: event.source,
      });
      if (optimistic) await savePlan(optimistic, false);
      await outbox.enqueue(event);

      if (!get().online) return { kind: 'ok', action, synced: false };
      const report = await outbox.flush();
      const rejection = report.rejected.find((r) => r.event.clientEventId === event.clientEventId);
      if (rejection) {
        void get().refresh().catch(() => undefined);
        return toOutcome(rejection.problem.code, (rejection.problem as { meta?: Record<string, unknown> }).meta ?? {});
      }
      const synced = report.accepted.includes(event.clientEventId);
      if (synced) void get().refresh().catch(() => undefined);
      return { kind: 'ok', action, synced };
    },

    async snooze(doseId, minutes = SNOOZE_MINUTES_DEFAULT) {
      const snoozedUntil = new Date(Date.now() + minutes * MINUTE).toISOString();
      const optimistic = patchDose(doseId, { snoozedUntil });
      if (optimistic) await savePlan(optimistic, false);
      try {
        await api.post(`/v1/doses/${doseId}/snooze`, { minutes });
      } catch (err) {
        // Offline: the local reminder is already moved; escalation will follow the server timing.
        if (!(err instanceof ApiError) || !err.isTransient) throw err;
      }
    },
  };
});

onSignOut(async () => {
  usePlanStore.setState({ plan: null, lastSyncedAt: null, pendingSync: 0 });
  await kv.remove(PLAN_KEY);
  await outbox.clear();
  await cancelAllReminders();
});
