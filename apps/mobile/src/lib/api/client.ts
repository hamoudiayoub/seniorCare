import type { AuthSession } from '@seniorcare/shared';
import { ApiError } from './errors';

export type Tokens = Pick<AuthSession, 'accessToken' | 'accessTokenExpiresAt' | 'refreshToken'>;

export interface ApiClientDeps {
  baseUrl: string;
  getSession(): Tokens | null;
  /** Called after a successful refresh; must persist the rotated refresh token. */
  onTokens(tokens: Tokens): void | Promise<void>;
  /** Called when the refresh token is rejected: the user must sign in again. */
  onSessionExpired(): void | Promise<void>;
  fetchImpl?: typeof fetch;
  now?: () => number;
}

interface RequestOptions {
  auth?: boolean;
  signal?: AbortSignal;
}

/** Refresh slightly before expiry so that requests do not race the token lifetime. */
const REFRESH_LEEWAY_MS = 30_000;

/**
 * Typed HTTP client for the SeniorCare API.
 * - Bearer auth with proactive + reactive (401) refresh, de-duplicated across concurrent calls.
 * - Refresh tokens rotate on every use (the server detects reuse), so only one refresh may be
 *   in flight at a time — this is what the single-flight promise guarantees.
 * - Errors are normalised to `ApiError` from RFC 9457 problem+json bodies.
 */
export function createApiClient(deps: ApiClientDeps) {
  const fetchImpl = deps.fetchImpl ?? ((input, init) => fetch(input, init));
  const now = deps.now ?? Date.now;
  let refreshing: Promise<boolean> | null = null;

  async function doRefresh(): Promise<boolean> {
    const session = deps.getSession();
    if (!session) return false;
    let res: Response;
    try {
      res = await fetchImpl(`${deps.baseUrl}/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ refreshToken: session.refreshToken }),
      });
    } catch (err) {
      throw ApiError.network(err);
    }
    if (res.ok) {
      await deps.onTokens((await res.json()) as Tokens);
      return true;
    }
    if (res.status === 401 || res.status === 400) {
      await deps.onSessionExpired();
      return false;
    }
    throw ApiError.fromResponse(res.status, await safeJson(res));
  }

  function refresh(): Promise<boolean> {
    refreshing ??= doRefresh().finally(() => {
      refreshing = null;
    });
    return refreshing;
  }

  async function request<T>(
    method: string,
    path: string,
    body?: unknown,
    options: RequestOptions = {},
    retried = false,
  ): Promise<T> {
    const auth = options.auth ?? true;
    if (auth) {
      if (refreshing) await refreshing;
      const session = deps.getSession();
      if (session && Date.parse(session.accessTokenExpiresAt) - now() < REFRESH_LEEWAY_MS) {
        await refresh();
      }
    }
    const session = auth ? deps.getSession() : null;
    if (auth && !session) throw new ApiError(401, 'UNAUTHENTICATED', 'Not signed in');

    const headers: Record<string, string> = { accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (session) headers.authorization = `Bearer ${session.accessToken}`;

    let res: Response;
    try {
      res = await fetchImpl(`${deps.baseUrl}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: options.signal,
      });
    } catch (err) {
      throw ApiError.network(err);
    }

    if (res.status === 401 && auth && !retried) {
      if (await refresh()) return request<T>(method, path, body, options, true);
      throw new ApiError(401, 'UNAUTHENTICATED', 'Session expired');
    }
    if (res.status === 204) return undefined as T;
    const json = await safeJson(res);
    if (!res.ok) throw ApiError.fromResponse(res.status, json);
    return json as T;
  }

  return {
    get: <T>(path: string, options?: RequestOptions) => request<T>('GET', path, undefined, options),
    post: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('POST', path, body ?? {}, options),
    patch: <T>(path: string, body: unknown, options?: RequestOptions) => request<T>('PATCH', path, body, options),
    put: <T>(path: string, body: unknown, options?: RequestOptions) => request<T>('PUT', path, body, options),
    delete: <T = void>(path: string, options?: RequestOptions) => request<T>('DELETE', path, undefined, options),
    refresh,
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;

async function safeJson(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
