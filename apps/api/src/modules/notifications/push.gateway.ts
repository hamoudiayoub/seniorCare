import { Logger } from '@nestjs/common';

export interface PushMessage {
  to: string;
  title?: string;
  body?: string;
  data: Record<string, string>;
  channelId: string;
  priority: 'high' | 'normal';
  sound?: 'default' | null;
  /** Silent/background push (iOS content-available) used to refresh the device plan. */
  contentAvailable?: boolean;
}

export interface PushResult {
  ok: boolean;
  invalidTokens: string[];
  error?: string;
}

/** Port for push delivery (Expo Push → FCM/APNs in production, in-memory in dev/tests). */
export abstract class PushGateway {
  abstract send(messages: PushMessage[]): Promise<PushResult>;
}

export class LogPushGateway extends PushGateway {
  private readonly logger = new Logger('Push');
  readonly sent: PushMessage[] = [];

  send(messages: PushMessage[]): Promise<PushResult> {
    this.sent.push(...messages);
    for (const m of messages) {
      this.logger.log(`push → ${m.to.slice(0, 18)}… [${m.channelId}] ${m.title ?? '(silent)'}`);
    }
    return Promise.resolve({ ok: true, invalidTokens: [] });
  }
}

interface ExpoTicket {
  status: 'ok' | 'error';
  message?: string;
  details?: { error?: string };
}

/** Expo Push API — https://docs.expo.dev/push-notifications/sending-notifications/ */
export class ExpoPushGateway extends PushGateway {
  private static readonly ENDPOINT = 'https://exp.host/--/api/v2/push/send';

  constructor(
    private readonly accessToken?: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    super();
  }

  async send(messages: PushMessage[]): Promise<PushResult> {
    if (messages.length === 0) return { ok: true, invalidTokens: [] };
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const res = await this.fetchImpl(ExpoPushGateway.ENDPOINT, {
        method: 'POST',
        signal: controller.signal,
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          ...(this.accessToken ? { authorization: `Bearer ${this.accessToken}` } : {}),
        },
        body: JSON.stringify(
          messages.map((m) => ({
            to: m.to,
            title: m.title,
            body: m.body,
            data: m.data,
            channelId: m.channelId,
            priority: m.priority,
            sound: m.sound ?? undefined,
            _contentAvailable: m.contentAvailable,
          })),
        ),
      });
      if (!res.ok) return { ok: false, invalidTokens: [], error: `HTTP ${res.status}` };
      const body = (await res.json()) as { data?: ExpoTicket[] };
      const tickets = body.data ?? [];
      const invalidTokens = tickets
        .map((t, i) => (t.details?.error === 'DeviceNotRegistered' ? messages[i]?.to : undefined))
        .filter((t): t is string => Boolean(t));
      const failures = tickets.filter(
        (t) => t.status === 'error' && t.details?.error !== 'DeviceNotRegistered',
      );
      return failures.length > 0
        ? { ok: false, invalidTokens, error: failures[0]?.message ?? 'Expo push error' }
        : { ok: true, invalidTokens };
    } catch (err) {
      return { ok: false, invalidTokens: [], error: (err as Error).message };
    } finally {
      clearTimeout(timeout);
    }
  }
}
