import type { SyncIntakesResponse } from '@seniorcare/shared';
import { ApiError } from '../api/errors';
import type { KeyValueStore } from '../storage';
import { IntakeOutbox, type QueuedIntake } from './outbox';

function store(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getJson: async <T,>(key: string) => {
      const raw = data.get(key);
      return raw ? (JSON.parse(raw) as T) : null;
    },
    setJson: async (key, value) => void data.set(key, JSON.stringify(value)),
    remove: async (key) => void data.delete(key),
  };
}

let n = 0;
function event(overrides: Partial<QueuedIntake> = {}): QueuedIntake {
  n += 1;
  return {
    doseId: `dose-${n}`,
    clientEventId: `evt-${n}`,
    action: 'TAKEN',
    occurredAt: '2026-06-15T07:00:00.000Z',
    acknowledgeRisk: false,
    source: 'SENIOR_APP',
    ...overrides,
  };
}

const ok = (events: QueuedIntake[]): SyncIntakesResponse =>
  ({ results: events.map((e) => ({ clientEventId: e.clientEventId, ok: true })) }) as unknown as SyncIntakesResponse;

describe('IntakeOutbox', () => {
  it('persists events so they survive an app restart', async () => {
    const s = store();
    const first = new IntakeOutbox(s, async () => ok([]));
    await first.enqueue(event());
    const restarted = new IntakeOutbox(s, async () => ok([]));
    expect(await restarted.size()).toBe(1);
  });

  it('sends queued events and empties the queue on success', async () => {
    const send = jest.fn(async (events: QueuedIntake[]) => ok(events));
    const box = new IntakeOutbox(store(), send);
    const a = event();
    const b = event();
    await box.enqueue(a);
    await box.enqueue(b);
    const report = await box.flush();
    expect(report).toEqual({ accepted: [a.clientEventId, b.clientEventId], rejected: [], offline: false });
    expect(await box.size()).toBe(0);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('keeps events queued while offline', async () => {
    const box = new IntakeOutbox(store(), async () => {
      throw ApiError.network(new TypeError('offline'));
    });
    await box.enqueue(event());
    const report = await box.flush();
    expect(report.offline).toBe(true);
    expect(await box.size()).toBe(1);
  });

  it('drops events the server rejects for a business reason and reports them', async () => {
    const rejected = event();
    const box = new IntakeOutbox(store(), async (events) =>
      ({
        results: events.map((e) => ({
          clientEventId: e.clientEventId,
          ok: false,
          error: { type: 'x', title: 'Already taken', status: 409, code: 'DOSE_ALREADY_TAKEN' },
        })),
      }) as unknown as SyncIntakesResponse,
    );
    await box.enqueue(rejected);
    const report = await box.flush();
    expect(report.rejected).toHaveLength(1);
    expect(report.rejected[0]?.problem.code).toBe('DOSE_ALREADY_TAKEN');
    expect(await box.size()).toBe(0);
  });

  it('shares one in-flight flush between concurrent callers', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const send = jest.fn(async (events: QueuedIntake[]) => {
      await gate;
      return ok(events);
    });
    const box = new IntakeOutbox(store(), send);
    await box.enqueue(event());
    const p1 = box.flush();
    const p2 = box.flush();
    release();
    expect(await p1).toBe(await p2);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it('sends large backlogs in batches of 100', async () => {
    const send = jest.fn(async (events: QueuedIntake[]) => ok(events));
    const box = new IntakeOutbox(store(), send);
    for (let i = 0; i < 230; i += 1) await box.enqueue(event());
    const report = await box.flush();
    expect(report.accepted).toHaveLength(230);
    expect(send.mock.calls.map(([events]) => events.length)).toEqual([100, 100, 30]);
  });

  it('notifies subscribers of the queue size', async () => {
    const box = new IntakeOutbox(store(), async (events) => ok(events));
    const sizes: number[] = [];
    box.subscribe((size) => sizes.push(size));
    await box.enqueue(event());
    await box.flush();
    expect(sizes).toEqual([1, 0]);
  });
});
