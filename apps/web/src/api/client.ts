import createClient, { type Middleware } from 'openapi-fetch';
import { endSession } from '@/session/end-session';
import { session } from '@/session/session';
import type { paths } from './schema';

export const API_URL: string =
  import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

/** Routes that need no access token: their 401 is an answer, never a reason to refresh. */
const PUBLIC_ROUTES = [
  /^\/auth\/(signup|login|refresh|verify-email)$/,
  /^\/auth\/password\//,
];

const isPublic = (url: string) =>
  PUBLIC_ROUTES.some((route) => route.test(new URL(url).pathname));

// A body can be sent once: each request keeps a copy to replay after a refresh.
const copies = new WeakMap<Request, Request>();

/**
 * Adds the in-memory access token, and on a 401 refreshes it once and replays the request
 * (SESS-02). A refresh answered 401 ends the session; a network error leaves it alone.
 */
const auth: Middleware = {
  onRequest({ request }) {
    const token = session.token();
    if (token) request.headers.set('Authorization', `Bearer ${token}`);
    copies.set(request, request.clone());
    return request;
  },
  async onResponse({ request, response }) {
    if (response.status !== 401 || isPublic(request.url)) return response;
    const copy = copies.get(request);
    if (!copy) return response;
    const result = await session.refresh();
    if (result === 'unauthorized') {
      await endSession('expired');
      return response;
    }
    if (result === 'error') return response;
    copy.headers.set('Authorization', `Bearer ${session.token()}`);
    return globalThis.fetch(copy);
  },
};

/** The one client for the API. Cookies travel with every call (the refresh and reset cookies). */
export const api = createClient<paths>({
  baseUrl: API_URL,
  credentials: 'include',
  // Read at call time, so a test's mocked fetch is the one used.
  fetch: (request) => globalThis.fetch(request),
});
api.use(auth);
