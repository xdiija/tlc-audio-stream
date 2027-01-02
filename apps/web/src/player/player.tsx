import { useQueryClient, type InfiniteData } from '@tanstack/react-query';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { api } from '@/api/client';
import { flattenPages, TRACKS_KEY } from '@/library/cache';
import type { Track, TrackPage } from '@/library/types';
import { nextReady } from './queue';

export const PLAY_ERROR = 'Não foi possível tocar esta faixa.';

type PlayerState = {
  current: Track | null;
  playing: boolean;
  position: number;
  duration: number;
  error: string | null;
};

type Player = PlayerState & {
  play: (track: Track) => Promise<void>;
  toggle: () => void;
  next: () => void;
  previous: () => void;
  seek: (seconds: number) => void;
  stop: () => void;
};

const PlayerContext = createContext<Player | null>(null);

export function usePlayer(): Player {
  const player = useContext(PlayerContext);
  if (!player) throw new Error('usePlayer outside PlayerProvider');
  return player;
}

const IDLE: PlayerState = {
  current: null,
  playing: false,
  position: 0,
  duration: 0,
  error: null,
};

/**
 * One `<audio>` element for the signed-in screens. It lives in the signed-in layout, outside the
 * route outlet, so moving between `/` and `/account` keeps it playing (PLAY-02).
 */
export function PlayerProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const audio = useRef<HTMLAudioElement>(null);
  const [state, setState] = useState<PlayerState>(IDLE);
  const current = useRef<Track | null>(null);
  // Each play() call; an answer for an older call is dropped.
  const ticket = useRef(0);
  // PLAY-05: one new link per expiry; reset when a link starts playing.
  const retried = useRef(false);
  // The last position media really played at: an emptied element reports 0 (PLAY-05).
  const lastPosition = useRef(0);

  const stop = useCallback(() => {
    ticket.current++;
    current.current = null;
    const el = audio.current;
    if (el) {
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
    setState(IDLE);
  }, []);

  const fail = useCallback(() => {
    stop();
    setState({ ...IDLE, error: PLAY_ERROR });
  }, [stop]);

  /** A fresh signed link for the track (they last an hour). */
  const streamUrl = useCallback(async (track: Track) => {
    const { data } = await api.GET('/tracks/{id}/stream-url', {
      params: { path: { id: track.id } },
    });
    return data?.url ?? null;
  }, []);

  const play = useCallback(
    async (track: Track) => {
      const mine = ++ticket.current;
      retried.current = false;
      lastPosition.current = 0;
      current.current = track;
      setState({
        current: track,
        playing: false,
        position: 0,
        duration: track.duration ?? 0,
        error: null,
      });
      const url = await streamUrl(track).catch(() => null);
      if (mine !== ticket.current) return;
      const el = audio.current;
      if (!url || !el) {
        fail();
        return;
      }
      el.src = url;
      await el.play().catch(() => undefined);
    },
    [fail, streamUrl],
  );

  const loaded = useCallback(
    () =>
      flattenPages(
        queryClient.getQueryData<InfiniteData<TrackPage>>(TRACKS_KEY),
      ).tracks,
    [queryClient],
  );

  const next = useCallback(() => {
    const now = current.current;
    if (!now) return;
    const following = nextReady(loaded(), now.id, 1);
    if (following) void play(following);
    else stop();
  }, [loaded, play, stop]);

  const previous = useCallback(() => {
    const now = current.current;
    const el = audio.current;
    if (!now || !el) return;
    const before = nextReady(loaded(), now.id, -1);
    if (before) {
      void play(before);
    } else {
      el.currentTime = 0;
      lastPosition.current = 0;
      setState((s) => ({ ...s, position: 0 }));
    }
  }, [loaded, play]);

  const toggle = useCallback(() => {
    const el = audio.current;
    if (!el || !current.current) return;
    if (el.paused) void el.play().catch(() => undefined);
    else el.pause();
  }, []);

  const seek = useCallback((seconds: number) => {
    const el = audio.current;
    if (!el) return;
    el.currentTime = seconds;
    lastPosition.current = seconds;
    setState((s) => ({ ...s, position: seconds }));
  }, []);

  /** PLAY-05: an expired link gets one new one, at the same position. */
  const onError = useCallback(async () => {
    const track = current.current;
    const el = audio.current;
    if (!track || !el || !el.getAttribute('src')) return;
    if (retried.current) {
      fail();
      return;
    }
    retried.current = true;
    const mine = ticket.current;
    const at = lastPosition.current;
    const url = await streamUrl(track).catch(() => null);
    if (mine !== ticket.current) return;
    if (!url) {
      fail();
      return;
    }
    el.src = url;
    el.addEventListener(
      'loadedmetadata',
      () => {
        el.currentTime = at;
      },
      { once: true },
    );
    await el.play().catch(() => undefined);
  }, [fail, streamUrl]);

  // A detached <audio> keeps playing: leaving the signed-in screens stops it.
  useEffect(() => () => audio.current?.pause(), []);

  const player = useMemo<Player>(
    () => ({ ...state, play, toggle, next, previous, seek, stop }),
    [state, play, toggle, next, previous, seek, stop],
  );

  return (
    <PlayerContext.Provider value={player}>
      {children}
      <audio
        ref={audio}
        data-testid="player-audio"
        preload="auto"
        onPlaying={() => {
          retried.current = false;
        }}
        onPlay={() => setState((s) => ({ ...s, playing: true }))}
        onPause={() => setState((s) => ({ ...s, playing: false }))}
        onTimeUpdate={(event) => {
          const el = event.currentTarget;
          // An element emptied by a failing link reports 0: not where the track was.
          if (el.readyState === HTMLMediaElement.HAVE_NOTHING) return;
          const position = el.currentTime;
          lastPosition.current = position;
          setState((s) => ({ ...s, position }));
        }}
        onDurationChange={(event) => {
          const duration = event.currentTarget.duration;
          if (Number.isFinite(duration)) {
            setState((s) => ({ ...s, duration }));
          }
        }}
        onEnded={next}
        onError={() => void onError()}
      />
    </PlayerContext.Provider>
  );
}
