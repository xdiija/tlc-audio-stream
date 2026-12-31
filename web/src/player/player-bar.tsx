import { Pause, Play, SkipBack, SkipForward } from 'lucide-react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { formatDuration } from '@/library/format';
import { usePlayer } from './player';

/** The bar fixed at the bottom of the window (PLAY-01); hidden while nothing is loaded. */
export function PlayerBar() {
  const player = usePlayer();
  if (!player.current && !player.error) return null;
  const { current } = player;
  return (
    <section
      aria-label="Player"
      className="fixed inset-x-0 bottom-0 z-40 border-t bg-card/95 px-4 py-3 backdrop-blur"
    >
      {player.error && !current ? (
        <Alert tone="error">{player.error}</Alert>
      ) : (
        current && (
          <div className="mx-auto grid max-w-4xl grid-cols-1 gap-2">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-medium">{current.title}</p>
                <p className="truncate text-sm text-muted-foreground">
                  {current.artist}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Anterior"
                  onClick={player.previous}
                >
                  <SkipBack />
                </Button>
                <Button
                  size="icon"
                  aria-label={player.playing ? 'Pausar' : 'Tocar'}
                  onClick={player.toggle}
                >
                  {player.playing ? <Pause /> : <Play />}
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Próxima"
                  onClick={player.next}
                >
                  <SkipForward />
                </Button>
              </div>
            </div>
            <div className="flex items-center gap-3 text-xs tabular-nums text-muted-foreground">
              <span aria-label="Tempo decorrido">
                {formatDuration(Math.floor(player.position))}
              </span>
              <input
                type="range"
                aria-label="Posição"
                className="h-1 flex-1 accent-primary"
                min={0}
                max={Math.max(1, Math.floor(player.duration))}
                step={1}
                value={Math.floor(player.position)}
                onChange={(event) => player.seek(Number(event.target.value))}
              />
              <span aria-label="Duração">
                {formatDuration(Math.floor(player.duration))}
              </span>
            </div>
          </div>
        )
      )}
    </section>
  );
}
