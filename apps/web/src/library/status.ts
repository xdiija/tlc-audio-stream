import type { Track } from './types';

const REASONS: Record<NonNullable<Track['failureReason']>, string> = {
  unavailable: 'Vídeo indisponível',
  too_large: 'Áudio maior que 50 MB',
  source_error: 'Não foi possível baixar do YouTube',
  interrupted: 'Importação interrompida',
};

/** What the list shows for a track's status, and whether it can be played and downloaded (LIB-06). */
export function trackStatus(track: Track): {
  label: string | null;
  reason: string | null;
  playable: boolean;
} {
  if (track.status === 'importing') {
    return { label: 'Importando…', reason: null, playable: false };
  }
  if (track.status === 'failed') {
    return {
      label: 'Falhou',
      reason: track.failureReason ? REASONS[track.failureReason] : null,
      playable: false,
    };
  }
  return { label: null, reason: null, playable: true };
}
