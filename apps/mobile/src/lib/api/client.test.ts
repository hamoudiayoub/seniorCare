import { createApiClient, type Tokens } from './client';
import { ApiError } from './errors';

const BASE = 'https://api.test';
const NOW = Date.parse('2026-06-15T07:00:00Z');

function json(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': status >= 400 ? 'application/problem+json' : 'application/json' },
  });
}

function tokens(n: number, expiresInMs = 15 * 60_000): Tokens {
  return {
    accessToken: `access-${n}`,
    accessTokenExpiresAt: new Date(NOW + expiresInMs).toISOString(),
    refreshToken: `refresh-${n}`,
  };
}

function setup(initial: Tokens | null = tokens(1)) {
  let session = initial;
  const calls: { url: string; init: RequestInit }[] = [];
  const handlers: ((url: string, init: RequestInit) => Response | Promise<Response> | undefined)[] = [];
  const onSessionExpired = jest.fn(() => {
    session = null;
  });
  const fetchImpl = jest.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = String(input);
    calls.push({ url, init });
    for (const h of handlers) {
      const res = await h(url, init);
      if (res) return res;
    }
    throw new Error(`unexpected ${url}`);
  }) as unknown as typeof fetch;
  const client = createApiClient({
    baseUrl: BASE,
    getSession: () => session,
    onTokens: (t) => {
      session = t;
    },
    onSessionExpired,
    fetchImpl,
    now: () => NOW,
  });
  const auth = (i: number) => (calls[i]?.init.headers as Record<string, string>).authorization;
  return { client, calls, handlers, onSessionExpired, auth, session: () => session };
}

describe('createApiClient', () => {
  it('sends the bearer token and parses JSON', async () => {
    const t = setup();
    t.handlers.push((url) => (url.endsWith('/v1/me') ? json(200, { id: 'u1' }) : undefined));
    await expect(t.client.get('/v1/me')).resolves.toEqual({ id: 'u1' });
    expect(t.auth(0)).toBe('Bearer access-1');
  });

  it('omits authentication on public calls', async () => {
    const t = setup(null);
    t.handlers.push(() => json(202, { expiresInSeconds: 300 }));
    await t.client.post('/v1/auth/otp/request', { phone: '0600000001' }, { auth: false });
    expect(t.auth(0)).toBeUndefined();
  });

  it('refreshes once and retries after a 401', async () => {
    const t = setup();
    t.handlers.push((url, init) => {
      if (url.endsWith('/v1/auth/refresh')) return json(200, tokens(2));
      const authz = (init.headers as Record<string, string>).authorization;
      return authz === 'Bearer access-2' ? json(200, { ok: true }) : json(401, { code: 'UNAUTHENTICATED' });
    });
    await expect(t.client.get('/v1/me')).resolves.toEqual({ ok: true });
    expect(t.calls.map((c) => c.url.replace(BASE, ''))).toEqual(['/v1/me', '/v1/auth/refresh', '/v1/me']);
    expect(t.session()?.refreshToken).toBe('refresh-2');
  });

  it('shares a single refresh between concurrent requests (rotating refresh tokens)', async () => {
    const t = setup(tokens(1, 10_000)); // expires within the 30 s leeway: proactive refresh
    let refreshes = 0;
    t.handlers.push((url) => {
      if (url.endsWith('/v1/auth/refresh')) {
        refreshes += 1;
        return new Promise((resolve) => setTimeout(() => resolve(json(200, tokens(2))), 5));
      }
      return json(200, {});
    });
    await Promise.all([t.client.get('/v1/a'), t.client.get('/v1/b'), t.client.get('/v1/c')]);
    expect(refreshes).toBe(1);
    expect(t.calls.filter((c) => !c.url.endsWith('/refresh')).every((c) => (c.init.headers as Record<string, string>).authorization === 'Bearer access-2')).toBe(true);
  });

  it('signs out when the refresh token is rejected', async () => {
    const t = setup();
    t.handlers.push((url) =>
      url.endsWith('/v1/auth/refresh') ? json(401, { code: 'REFRESH_TOKEN_REUSED' }) : json(401, { code: 'UNAUTHENTICATED' }),
    );
    await expect(t.client.get('/v1/me')).rejects.toMatchObject({ status: 401, code: 'UNAUTHENTICATED' });
    expect(t.onSessionExpired).toHaveBeenCalledTimes(1);
  });

  it('normalises RFC 9457 problems', async () => {
    const t = setup();
    t.handlers.push(() =>
      json(409, { type: 'x', title: 'Conflict', status: 409, code: 'DOSE_ALREADY_TAKEN', detail: 'Already taken', meta: { takenAt: 'T' } }),
    );
    const err = (await t.client.post('/v1/doses/1/intake', {}).catch((e: unknown) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe('DOSE_ALREADY_TAKEN');
    expect(err.message).toBe('Already taken');
    expect(err.meta()).toEqual({ takenAt: 'T' });
    expect(err.isTransient).toBe(false);
  });

  it('turns fetch failures into transient network errors', async () => {
    const t = setup();
    t.handlers.push(() => {
      throw new TypeError('Network request failed');
    });
    const err = (await t.client.get('/v1/me').catch((e: unknown) => e)) as ApiError;
    expect(err.isNetwork).toBe(true);
    expect(err.isTransient).toBe(true);
  });

  it('returns undefined for 204 responses', async () => {
    const t = setup();
    t.handlers.push(() => new Response(null, { status: 204 }));
    await expect(t.client.delete('/v1/me')).resolves.toBeUndefined();
  });
});
