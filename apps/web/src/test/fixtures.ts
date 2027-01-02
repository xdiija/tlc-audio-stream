import { http, HttpResponse } from 'msw';
import type { Track } from '@/library/types';
import { API, server } from './server';

export const ME = {
  id: '6f1c1e4e-6c1a-4c55-9a51-7a3c1d1f2b10',
  email: 'ana@example.com',
  name: 'Ana',
  emailVerified: true,
  createdAt: '2026-12-31T00:00:00.000Z',
};

let n = 0;
/** A ready track; `overrides` change any field. */
export function track(overrides: Partial<Track> = {}): Track {
  n++;
  const id = `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  return {
    id,
    title: `Faixa ${n}`,
    artist: `Artista ${n}`,
    duration: 180,
    audio: {
      id: `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
      sizeInKb: 3000,
    },
    status: 'ready',
    failureReason: null,
    createdAt: '2026-12-31T00:00:00.000Z',
    updatedAt: '2026-12-31T00:00:00.000Z',
    ...overrides,
  };
}

/**
 * The API as a signed-in user sees it: `GET /me` answers `me`, `GET /tracks` pages `tracks`
 * (newest first, as given). Returns what was asked of it.
 */
export function signedInApi({
  me = ME,
  tracks = [] as Track[],
}: { me?: typeof ME; tracks?: Track[] } = {}) {
  const seen = { trackPages: [] as { page: number; limit: number }[] };
  server.use(
    http.get(`${API}/me`, () => HttpResponse.json(me)),
    http.get(`${API}/tracks`, ({ request }) => {
      const url = new URL(request.url);
      const page = Number(url.searchParams.get('page') ?? 1);
      const limit = Number(url.searchParams.get('limit') ?? 20);
      seen.trackPages.push({ page, limit });
      return HttpResponse.json({
        items: tracks.slice((page - 1) * limit, page * limit),
        page,
        limit,
        total: tracks.length,
      });
    }),
  );
  return seen;
}
