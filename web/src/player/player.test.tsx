import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { session } from '@/session/session';
import { signedInApi, track } from '@/test/fixtures';
import { API, server } from '@/test/server';
import { renderApp } from '@/test/render';
import type { Track } from '@/library/types';

/** `stream-url` answers a new link per call: `<id>#<n>`. Returns the ids asked for. */
function streamLinks(fail = false) {
  const asked: string[] = [];
  server.use(
    http.get(`${API}/tracks/:id/stream-url`, ({ params }) => {
      const id = String(params.id);
      asked.push(id);
      if (fail) return new HttpResponse(null, { status: 500 });
      return HttpResponse.json({
        url: `http://api.test/media/${id}.${asked.length}`,
        expiresAt: '2026-12-31T01:00:00.000Z',
      });
    }),
  );
  return asked;
}

const audio = () => screen.getByTestId('player-audio') as HTMLAudioElement;
const bar = () => screen.getByRole('region', { name: 'Player' });

async function start(tracks: Track[], title: string) {
  signedInApi({ tracks });
  const asked = streamLinks();
  renderApp('/');
  await userEvent.click(
    await screen.findByRole('button', { name: `Tocar ${title}` }),
  );
  await waitFor(() => expect(audio().paused).toBe(false));
  return asked;
}

describe('player', () => {
  beforeEach(() => session.setToken('access-1'));

  it('PLAY-01 plays a ready track from its stream link in the bottom bar with every control', async () => {
    const a = track({ title: 'Primeira', artist: 'Ana', duration: 180 });
    const asked = await start([a], 'Primeira');

    expect(asked).toEqual([a.id]);
    expect(audio().src).toBe(`http://api.test/media/${a.id}.1`);
    const player = within(bar());
    expect(player.getByText('Primeira')).toBeInTheDocument();
    expect(player.getByText('Ana')).toBeInTheDocument();
    expect(player.getByLabelText('Tempo decorrido')).toHaveTextContent('0:00');
    expect(player.getByLabelText('Duração')).toHaveTextContent('3:00');
    expect(player.getByRole('slider', { name: 'Posição' })).toBeInTheDocument();
    for (const name of ['Pausar', 'Anterior', 'Próxima']) {
      expect(player.getByRole('button', { name })).toBeInTheDocument();
    }

    await userEvent.click(player.getByRole('button', { name: 'Pausar' }));
    expect(audio().paused).toBe(true);
    expect(player.getByRole('button', { name: 'Tocar' })).toBeInTheDocument();
  });

  it('PLAY-01 LIB-06 play is disabled for importing and failed tracks', async () => {
    signedInApi({
      tracks: [
        track({
          title: 'Vem',
          status: 'importing',
          duration: null,
          audio: null,
        }),
        track({
          title: 'Caiu',
          status: 'failed',
          failureReason: 'too_large',
          duration: null,
          audio: null,
        }),
      ],
    });
    renderApp('/');
    expect(
      await screen.findByRole('button', { name: 'Tocar Vem' }),
    ).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Tocar Caiu' })).toBeDisabled();
  });

  it('PLAY-02 keeps the same audio playing when moving to /account and back', async () => {
    const a = track({ title: 'Fundo' });
    await start([a], 'Fundo');
    const element = audio();

    await userEvent.click(screen.getByRole('link', { name: 'Conta' }));
    await screen.findByRole('heading', { name: 'Sua conta' });
    expect(audio()).toBe(element);
    expect(element.paused).toBe(false);
    expect(within(bar()).getByText('Fundo')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('link', { name: 'fakeSpotify' }));
    await screen.findByRole('heading', { name: 'Sua biblioteca' });
    expect(audio()).toBe(element);
    expect(element.paused).toBe(false);
  });

  it('PLAY-03 next and the end of a track skip to the next ready one, and stop after the last', async () => {
    const a = track({ title: 'A' });
    const skipped = track({
      title: 'Pula',
      status: 'importing',
      duration: null,
      audio: null,
    });
    const b = track({ title: 'B' });
    const asked = await start([a, skipped, b], 'A');

    await userEvent.click(
      within(bar()).getByRole('button', { name: 'Próxima' }),
    );
    await waitFor(() =>
      expect(within(bar()).getByText('B')).toBeInTheDocument(),
    );
    expect(asked).toEqual([a.id, b.id]);

    fireEvent.ended(audio());
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Player' })).toBeNull(),
    );
    expect(audio().paused).toBe(true);
  });

  it('PLAY-03 previous plays the ready track above, or restarts the first', async () => {
    const a = track({ title: 'A' });
    const b = track({ title: 'B' });
    await start([a, b], 'B');

    await userEvent.click(
      within(bar()).getByRole('button', { name: 'Anterior' }),
    );
    await waitFor(() =>
      expect(within(bar()).getByText('A')).toBeInTheDocument(),
    );

    audio().currentTime = 42;
    await userEvent.click(
      within(bar()).getByRole('button', { name: 'Anterior' }),
    );
    expect(audio().currentTime).toBe(0);
    expect(within(bar()).getByText('A')).toBeInTheDocument();
  });

  it('PLAY-04 moving the seek bar continues from that point', async () => {
    const a = track({ title: 'Longa', duration: 300 });
    await start([a], 'Longa');

    fireEvent.change(within(bar()).getByRole('slider', { name: 'Posição' }), {
      target: { value: '120' },
    });

    expect(audio().currentTime).toBe(120);
    expect(within(bar()).getByLabelText('Tempo decorrido')).toHaveTextContent(
      '2:00',
    );
    expect(audio().paused).toBe(false);
  });

  it('PLAY-05 an expired link gets one new link and resumes at the same position', async () => {
    const a = track({ title: 'Expira' });
    const asked = await start([a], 'Expira');
    audio().currentTime = 61;
    fireEvent.timeUpdate(audio());
    // The element empties before it fails: it reports 0, which is not where the track was.
    audio().load();
    audio().currentTime = 0;
    fireEvent.timeUpdate(audio());

    fireEvent.error(audio());
    await waitFor(() =>
      expect(audio().src).toBe(`http://api.test/media/${a.id}.2`),
    );
    fireEvent.loadedMetadata(audio());

    expect(asked).toEqual([a.id, a.id]);
    expect(audio().currentTime).toBe(61);
    expect(audio().paused).toBe(false);
  });

  it('PLAY-05 a second error in a row stops with "Não foi possível tocar esta faixa."', async () => {
    const a = track({ title: 'Quebrada' });
    const asked = await start([a], 'Quebrada');

    fireEvent.error(audio());
    await waitFor(() => expect(audio().src).toContain('.2'));
    fireEvent.error(audio());

    expect(
      await within(bar()).findByText('Não foi possível tocar esta faixa.'),
    ).toBeInTheDocument();
    expect(audio().paused).toBe(true);
    expect(asked).toHaveLength(2);
  });

  it('PLAY-05 a link that played and later expires gets its own new link', async () => {
    const a = track({ title: 'Duas vezes' });
    const asked = await start([a], 'Duas vezes');

    fireEvent.error(audio());
    await waitFor(() => expect(audio().src).toContain('.2'));
    fireEvent.playing(audio());
    fireEvent.error(audio());

    await waitFor(() => expect(audio().src).toContain('.3'));
    expect(asked).toHaveLength(3);
    expect(screen.queryByText('Não foi possível tocar esta faixa.')).toBeNull();
  });

  it('PLAY-05 a stream link the API refuses shows the message', async () => {
    signedInApi({ tracks: [track({ title: 'Sem link' })] });
    streamLinks(true);
    renderApp('/');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Tocar Sem link' }),
    );
    expect(
      await screen.findByText('Não foi possível tocar esta faixa.'),
    ).toBeInTheDocument();
  });

  it('LIB-09 deleting the track in the player stops it and empties the bar', async () => {
    const a = track({ title: 'Tocando' });
    const asked = await start([a], 'Tocando');
    expect(asked).toEqual([a.id]);
    server.use(
      http.delete(
        `${API}/tracks/:id`,
        () => new HttpResponse(null, { status: 204 }),
      ),
    );

    await userEvent.click(
      screen.getByRole('button', { name: 'Apagar Tocando' }),
    );
    await userEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Apagar',
      }),
    );

    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Player' })).toBeNull(),
    );
    expect(audio().paused).toBe(true);
    expect(audio().getAttribute('src')).toBeNull();
  });
});
