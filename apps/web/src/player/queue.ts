import type { Track } from '@/library/types';

/**
 * The `ready` track after (`dir` 1) or before (`dir` -1) `currentId` in list order, or null when
 * there is none, or when the current track is no longer in the list (PLAY-03).
 */
export function nextReady(
  tracks: readonly Track[],
  currentId: string,
  dir: 1 | -1,
): Track | null {
  const at = tracks.findIndex((track) => track.id === currentId);
  if (at === -1) return null;
  for (let i = at + dir; i >= 0 && i < tracks.length; i += dir) {
    if (tracks[i].status === 'ready') return tracks[i];
  }
  return null;
}
