import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '@/api/client';
import { GENERIC_ERROR } from '@/api/messages';
import { ConfirmDialog } from '@/components/confirm-dialog';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { removeTrack, TRACKS_KEY } from './cache';
import { trackStatus } from './status';
import type { Track, TrackPage } from './types';

/** The row's download and delete controls (LIB-06, LIB-07, LIB-08). */
export function TrackActions({
  track,
  onDeleted,
}: {
  track: Track;
  onDeleted?: (track: Track) => void;
}) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const { playable } = trackStatus(track);

  async function download() {
    setError(null);
    const { data } = await api.GET('/tracks/{id}/download-url', {
      params: { path: { id: track.id } },
    });
    if (!data) {
      setError(GENERIC_ERROR);
      return;
    }
    // An attachment: the browser saves `Artista - Título.mp3` and stays on the page.
    window.location.assign(data.url);
  }

  async function remove(): Promise<boolean> {
    setError(null);
    const { response } = await api.DELETE('/tracks/{id}', {
      params: { path: { id: track.id } },
    });
    // A 404 is already gone: the list drops it all the same.
    if (response.status !== 204 && response.status !== 404) {
      setError(GENERIC_ERROR);
      return true;
    }
    queryClient.setQueryData<InfiniteData<TrackPage>>(TRACKS_KEY, (old) =>
      removeTrack(old, track.id),
    );
    onDeleted?.(track);
    // The offset pages are read again, so the next "Carregar mais" skips none.
    void queryClient.invalidateQueries({ queryKey: TRACKS_KEY });
    return true;
  }

  return (
    <div className="flex items-center gap-1">
      <Button
        variant="ghost"
        size="sm"
        disabled={!playable}
        aria-label={`Baixar ${track.title}`}
        onClick={download}
      >
        Baixar
      </Button>
      <ConfirmDialog
        trigger={
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Apagar ${track.title}`}
          >
            Apagar
          </Button>
        }
        title={`Apagar "${track.title}"?`}
        description="A faixa e o arquivo dela serão apagados."
        confirmLabel="Apagar"
        onConfirm={remove}
      />
      {error && <Alert tone="error">{error}</Alert>}
    </div>
  );
}
