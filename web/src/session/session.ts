import createClient from 'openapi-fetch';
import type { paths } from '@/api/schema';

export type RefreshResult = 'ok' | 'unauthorized' | 'error';

// The access token lives only here, in memory (SESS-04). The refresh token is an HttpOnly cookie.
let accessToken: string | null = null;

// A client of its own: the refresh must not go through the main client's middleware.
const auth = createClient<paths>({
  baseUrl: import.meta.env.VITE_API_URL ?? 'http://localhost:3000',
  credentials: 'include',
  // Read at call time, so a test's mocked fetch is the one used.
  fetch: (request) => globalThis.fetch(request),
});

export const session = {
  token: () => accessToken,
  setToken(token: string | null) {
    accessToken = token;
  },

  /** Trades the refresh cookie for a new access token. Only a 401 means the sign-in is over. */
  async refresh(): Promise<RefreshResult> {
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
  },
};
