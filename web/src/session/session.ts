import createClient from 'openapi-fetch';
import type { paths } from '@/api/schema';

export type RefreshResult = 'ok' | 'unauthorized' | 'error';

/** The Web Locks name every call that sets or clears the refresh cookie runs under. */
export const COOKIE_LOCK = 'fs-refresh';

// The access token lives only here, in memory (SESS-04). The refresh token is an HttpOnly cookie.
let accessToken: string | null = null;
let inflight: Promise<RefreshResult> | null = null;
let holding = 0;

// A client of its own: the refresh must not go through the main client's middleware.
const auth = createClient<paths>({
  baseUrl: import.meta.env.VITE_API_URL ?? 'http://localhost:3000',
  credentials: 'include',
  // Read at call time, so a test's mocked fetch is the one used.
  fetch: (request) => globalThis.fetch(request),
});

/**
 * Runs `fn` while no other tab of this origin runs a call that sets or clears the refresh cookie
 * (SESS-03, N2). Otherwise a refresh's expired cookie could land after another tab's new one.
 */
export function withCookieLock<T>(fn: () => Promise<T>): Promise<T> {
  const locks = globalThis.navigator?.locks;
  // Web Locks are not reentrant: a refresh started by a 401 inside a locked call (a logout whose
  // access token expired) runs in the lock this tab already holds.
  if (!locks || holding > 0) return fn();
  return locks.request(COOKIE_LOCK, { mode: 'exclusive' }, async () => {
    holding++;
    try {
      return await fn();
    } finally {
      holding--;
    }
  }) as Promise<T>;
}

async function doRefresh(): Promise<RefreshResult> {
  try {
    const { data, response } = await auth.POST('/auth/refresh');
    if (data) {
      accessToken = data.accessToken;
      return 'ok';
    }
    return response.status === 401 ? 'unauthorized' : 'error';
  } catch {
    return 'error';
  }
}

export const session = {
  token: () => accessToken,
  setToken(token: string | null) {
    accessToken = token;
  },

  /**
   * Trades the refresh cookie for a new access token. Calls in this tab share one; other tabs wait
   * for the lock. Only a 401 means the sign-in is over.
   */
  refresh(): Promise<RefreshResult> {
    inflight ??= withCookieLock(doRefresh).finally(() => {
      inflight = null;
    });
    return inflight;
  },
};
