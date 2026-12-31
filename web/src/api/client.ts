import createClient, { type Middleware } from 'openapi-fetch';
import { session } from '@/session/session';
import type { paths } from './schema';

export const API_URL: string =
  import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

/** Adds the in-memory access token to every request that has one. */
const bearer: Middleware = {
  onRequest({ request }) {
    const token = session.token();
    if (token) request.headers.set('Authorization', `Bearer ${token}`);
    return request;
  },
};

/** The one client for the API. Cookies travel with every call (the refresh and reset cookies). */
export const api = createClient<paths>({
  baseUrl: API_URL,
  credentials: 'include',
  // Read at call time, so a test's mocked fetch is the one used.
  fetch: (request) => globalThis.fetch(request),
});
api.use(bearer);
