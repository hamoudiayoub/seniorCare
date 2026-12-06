import type { AuthSession, Locale, User } from '@seniorcare/shared';
import { create } from 'zustand';
import type { Tokens } from './api/client';
import { kv, secureStorage } from './storage';

const SESSION_KEY = 'seniorcare.session';
const LOCALE_KEY = 'prefs.locale';

type Status = 'loading' | 'signedOut' | 'signedIn';

interface SessionState {
  status: Status;
  session: AuthSession | null;
  /** UI language; follows the account locale once signed in, the device language before. */
  locale: Locale;
  hydrate(deviceLocale: Locale): Promise<void>;
  signIn(session: AuthSession): Promise<void>;
  setTokens(tokens: Tokens): Promise<void>;
  setUser(user: User): Promise<void>;
  setLocale(locale: Locale): Promise<void>;
  signOut(): Promise<void>;
}

/** Hooks registered by features that keep per-user state (plan cache, outbox, reminders). */
const signOutHooks = new Set<() => Promise<void> | void>();
export function onSignOut(hook: () => Promise<void> | void): () => void {
  signOutHooks.add(hook);
  return () => signOutHooks.delete(hook);
}

export const useSession = create<SessionState>((set, get) => ({
  status: 'loading',
  session: null,
  locale: 'fr',

  async hydrate(deviceLocale) {
    const [raw, savedLocale] = await Promise.all([
      secureStorage.get(SESSION_KEY),
      kv.getJson<Locale>(LOCALE_KEY),
    ]);
    let session: AuthSession | null = null;
    try {
      session = raw ? (JSON.parse(raw) as AuthSession) : null;
    } catch {
      session = null;
    }
    set({
      session,
      status: session ? 'signedIn' : 'signedOut',
      locale: savedLocale ?? session?.user.locale ?? deviceLocale,
    });
  },

  async signIn(session) {
    await secureStorage.set(SESSION_KEY, JSON.stringify(session));
    await kv.setJson(LOCALE_KEY, session.user.locale);
    set({ session, status: 'signedIn', locale: session.user.locale });
  },

  async setTokens(tokens) {
    const current = get().session;
    if (!current) return;
    const session = { ...current, ...tokens };
    await secureStorage.set(SESSION_KEY, JSON.stringify(session));
    set({ session });
  },

  async setUser(user) {
    const current = get().session;
    if (!current) return;
    const session = { ...current, user };
    await secureStorage.set(SESSION_KEY, JSON.stringify(session));
    set({ session });
  },

  async setLocale(locale) {
    await kv.setJson(LOCALE_KEY, locale);
    set({ locale });
  },

  async signOut() {
    await secureStorage.remove(SESSION_KEY);
    for (const hook of signOutHooks) {
      try {
        await hook();
      } catch {
        // best effort: never block sign-out
      }
    }
    set({ session: null, status: 'signedOut' });
  },
}));
