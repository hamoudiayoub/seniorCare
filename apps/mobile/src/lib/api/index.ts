import { API_URL } from '../config';
import { useSession } from '../session';
import { createApiClient } from './client';

/** App-wide API client bound to the persisted session. */
export const api = createApiClient({
  baseUrl: API_URL,
  getSession: () => useSession.getState().session,
  onTokens: (tokens) => useSession.getState().setTokens(tokens),
  onSessionExpired: () => useSession.getState().signOut(),
});

export { ApiError } from './errors';
