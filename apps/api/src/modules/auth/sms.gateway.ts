import { Logger } from '@nestjs/common';
import { maskPhone } from '@seniorcare/shared';

/** Port for SMS delivery (Moroccan operator / aggregator HTTP API in production). */
export abstract class SmsGateway {
  abstract send(phoneE164: string, text: string): Promise<void>;
}

export class LogSmsGateway extends SmsGateway {
  private readonly logger = new Logger('Sms');
  readonly sent: { to: string; text: string }[] = [];

  send(phoneE164: string, text: string): Promise<void> {
    this.sent.push({ to: phoneE164, text });
    this.logger.log(`SMS → ${maskPhone(phoneE164)}: ${text}`);
    return Promise.resolve();
  }
}

/** Generic JSON HTTP aggregator adapter: POST { to, text } with a bearer token. */
export class HttpSmsGateway extends SmsGateway {
  constructor(
    private readonly url: string,
    private readonly token?: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    super();
  }

  async send(phoneE164: string, text: string): Promise<void> {
    const res = await this.fetchImpl(this.url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(this.token ? { authorization: `Bearer ${this.token}` } : {}),
      },
      body: JSON.stringify({ to: phoneE164, text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`SMS provider answered HTTP ${res.status}`);
  }
}
