import type { InfiniteData } from '@tanstack/react-query';
import type { Track, TrackPage } from './types';

export const PAGE_SIZE = 20;
export const TRACKS_KEY = ['tracks'] as const;

/**
 * The loaded pages as one list, newest first as the API sent them. A track already shown is not
 * shown again: an insert shifts the server's offsets, so a later page can repeat one (LIB-03).
 */
export function flattenPages(data: InfiniteData<TrackPage> | undefined): {
  tracks: Track[];
  total: number;
} {
  if (!data) return { tracks: [], total: 0 };
  const seen = new Set<string>();
  const tracks: Track[] = [];
  for (const page of data.pages) {
    for (const track of page.items) {
      if (seen.has(track.id)) continue;
      seen.add(track.id);
      tracks.push(track);
    }
  }
  return { tracks, total: data.pages.at(-1)?.total ?? 0 };
}

/** The page after the last loaded one, while fewer tracks are loaded than `total`. */
export function nextPage(
  last: TrackPage,
  pages: TrackPage[],
): number | undefined {
  const loaded = pages.reduce((sum, page) => sum + page.items.length, 0);
  return loaded < last.total && last.items.length > 0
    ? last.page + 1
    : undefined;
}

/** UP-01, IMPW-01: the track the API returned goes on top, and the total grows by one. */
export function insertTrack(
  data: InfiniteData<TrackPage> | undefined,
  track: Track,
): InfiniteData<TrackPage> | undefined {
  if (!data) return data;
  return {
    ...data,
    pages: data.pages.map((page, index) => ({
      ...page,
      items: index === 0 ? [track, ...page.items] : page.items,
      total: page.total + 1,
    })),
  };
}

/** LIB-08: the deleted track leaves every page, and the total drops by one. */
export function removeTrack(
  data: InfiniteData<TrackPage> | undefined,
  id: string,
): InfiniteData<TrackPage> | undefined {
  if (!data) return data;
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      items: page.items.filter((track) => track.id !== id),
      total: Math.max(0, page.total - 1),
    })),
  };
}

/** LIB-05: whether any loaded track is still importing. */
export function anyImporting(
  data: InfiniteData<TrackPage> | undefined,
): boolean {
  return (data?.pages ?? []).some((page) =>
    page.items.some((track) => track.status === 'importing'),
  );
}

export const POLL_MS = 3_000;
