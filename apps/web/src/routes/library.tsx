import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { flattenPages } from '@/library/cache';
import { formatDuration } from '@/library/format';
import { ImportTrackForm } from '@/library/import-form';
import { trackStatus } from '@/library/status';
import { TrackActions } from '@/library/track-actions';
import { UploadTrackForm } from '@/library/upload-form';
import { useTracks } from '@/library/use-tracks';
import { useMe } from '@/session/use-me';
import { VerificationBanner } from '@/session/verification-banner';

export function LibraryPage() {
  const me = useMe();
  const verified = me.data?.emailVerified === true;
  const tracks = useTracks(verified);
  const { tracks: list, total } = flattenPages(tracks.data);

  return (
    <main className="mx-auto grid max-w-4xl grid-cols-1 gap-4 p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h1 className="text-2xl font-semibold">Sua biblioteca</h1>
        {tracks.isSuccess && total > 0 && (
          <p className="text-sm text-muted-foreground">
            {total === 1 ? '1 faixa' : `${total} faixas`}
          </p>
        )}
      </div>
      {me.data && !verified && <VerificationBanner />}
      {verified && (
        <div className="grid gap-4 lg:grid-cols-2">
          <UploadTrackForm />
          <ImportTrackForm />
        </div>
      )}
      {verified && tracks.isPending && (
        <p role="status" className="text-muted-foreground">
          Carregando…
        </p>
      )}
      {verified && tracks.isError && (
        <div className="grid justify-items-start gap-3">
          <Alert tone="error">Não foi possível carregar suas faixas.</Alert>
          <Button variant="outline" onClick={() => tracks.refetch()}>
            Tentar de novo
          </Button>
        </div>
      )}
      {verified && tracks.isSuccess && list.length === 0 && (
        <p className="text-muted-foreground">
          Sua biblioteca está vazia. Envie um MP3 ou importe do YouTube.
        </p>
      )}
      {list.length > 0 && (
        <ul aria-label="Faixas" className="divide-y rounded-md border">
          {list.map((track) => {
            const status = trackStatus(track);
            return (
              <li
                key={track.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{track.title}</p>
                  <p className="truncate text-sm text-muted-foreground">
                    {track.artist}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  {status.label && (
                    <span>
                      {status.label}
                      {status.reason && ` · ${status.reason}`}
                    </span>
                  )}
                  <span className="tabular-nums text-muted-foreground">
                    {formatDuration(track.duration)}
                  </span>
                  <TrackActions track={track} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {list.length > 0 && list.length < total && (
        <Button
          variant="outline"
          className="justify-self-center"
          disabled={tracks.isFetchingNextPage}
          onClick={() => tracks.fetchNextPage()}
        >
          Carregar mais
        </Button>
      )}
    </main>
  );
}
