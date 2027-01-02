import { useInfiniteQuery } from '@tanstack/react-query';
import { api } from '@/api/client';
import {
  anyImporting,
  nextPage,
  PAGE_SIZE,
  POLL_MS,
  TRACKS_KEY,
} from './cache';
import type { TrackPage } from './types';

/** The user's tracks, 20 at a time, newest first (LIB-02, LIB-03). */
export function useTracks(enabled: boolean) {
  return useInfiniteQuery({
    queryKey: TRACKS_KEY,
    enabled,
    initialPageParam: 1,
    queryFn: async ({ pageParam }): Promise<TrackPage> => {
      const { data, response } = await api.GET('/tracks', {
        params: { query: { page: pageParam, limit: PAGE_SIZE } },
      });
      if (!data) throw new Error(`GET /tracks answered ${response.status}`);
      return data;
    },
    getNextPageParam: (last, pages) => nextPage(last, pages),
    // LIB-05: every loaded page is read again while an import runs, and polling stops after.
    refetchInterval: (query) =>
      anyImporting(query.state.data) ? POLL_MS : false,
  });
}
