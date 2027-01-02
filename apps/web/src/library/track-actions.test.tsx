import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { session } from '@/session/session';
import { ME, track } from '@/test/fixtures';
import { API, server } from '@/test/server';
import { renderApp } from '@/test/render';
import type { Track } from './types';

/** `GET /tracks` answers `pages[n]` on its n-th call (the last one after that). */
function scriptedTracks(pages: Track[][]) {
  let calls = 0;
  server.use(
    http.get(`${API}/me`, () => HttpResponse.json(ME)),
    http.get(`${API}/tracks`, () => {
      const items = pages[Math.min(calls, pages.length - 1)];
      calls++;
      return HttpResponse.json({
        items,
        page: 1,
        limit: 20,
        total: items.length,
      });
    }),
  );
  return { calls: () => calls };
}

function row(title: string) {
  const list = screen.getByRole('list', { name: 'Faixas' });
  return within(list)
    .getAllByRole('listitem')
    .find((item) => item.textContent?.includes(title))!;
}

describe('track status and actions', () => {
  beforeEach(() => session.setToken('access-1'));
  afterEach(() => vi.useRealTimers());

  it('LIB-05 reloads every 3 s while a track is importing, and stops when none is', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const importing = track({
      title: 'Vindo',
      status: 'importing',
      duration: null,
      audio: null,
    });
    const ready = {
      ...importing,
      status: 'ready' as const,
      duration: 60,
      audio: track().audio,
    };
    const api = scriptedTracks([[importing], [importing], [ready]]);

    renderApp('/');
    expect(await screen.findByText('Importando…')).toBeInTheDocument();
    expect(api.calls()).toBe(1);

    await vi.advanceTimersByTimeAsync(3_000);
    await waitFor(() => expect(api.calls()).toBe(2));
    await vi.advanceTimersByTimeAsync(3_000);
    await waitFor(() => expect(api.calls()).toBe(3));
    await waitFor(() => expect(screen.queryByText('Importando…')).toBeNull());

    await vi.advanceTimersByTimeAsync(10_000);
    expect(api.calls()).toBe(3);
  });

  it('LIB-05 IMPW-05 a polled import that fails shows "Falhou" with its reason, never ready', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const importing = track({
      title: 'Vindo',
      status: 'importing',
      duration: null,
      audio: null,
    });
    const failed = {
      ...importing,
      status: 'failed' as const,
      failureReason: 'unavailable' as const,
    };
    scriptedTracks([[importing], [failed]]);

    renderApp('/');
    await screen.findByText('Importando…');
    await vi.advanceTimersByTimeAsync(3_000);

    await waitFor(() =>
      expect(row('Vindo')).toHaveTextContent('Falhou · Vídeo indisponível'),
    );
    expect(row('Vindo')).not.toHaveTextContent('Importando…');
    expect(
      within(row('Vindo')).getByRole('button', { name: 'Baixar Vindo' }),
    ).toBeDisabled();
  });

  it('LIB-06 labels importing and failed tracks with every reason, and disables their download', async () => {
    const tracks = [
      track({ title: 'Imp', status: 'importing', duration: null, audio: null }),
      track({
        title: 'F1',
        status: 'failed',
        failureReason: 'unavailable',
        duration: null,
        audio: null,
      }),
      track({
        title: 'F2',
        status: 'failed',
        failureReason: 'too_large',
        duration: null,
        audio: null,
      }),
      track({
        title: 'F3',
        status: 'failed',
        failureReason: 'source_error',
        duration: null,
        audio: null,
      }),
      track({
        title: 'F4',
        status: 'failed',
        failureReason: 'interrupted',
        duration: null,
        audio: null,
      }),
      track({ title: 'Pronta' }),
    ];
    scriptedTracks([tracks]);

    renderApp('/');
    await screen.findByRole('list', { name: 'Faixas' });

    expect(row('Imp')).toHaveTextContent('Importando…');
    expect(row('F1')).toHaveTextContent('Vídeo indisponível');
    expect(row('F2')).toHaveTextContent('Áudio maior que 50 MB');
    expect(row('F3')).toHaveTextContent('Não foi possível baixar do YouTube');
    expect(row('F4')).toHaveTextContent('Importação interrompida');
    for (const title of ['Imp', 'F1', 'F2', 'F3', 'F4']) {
      expect(row(title)).toHaveTextContent(
        title === 'Imp' ? 'Importando…' : 'Falhou',
      );
      expect(
        screen.getByRole('button', { name: `Baixar ${title}` }),
      ).toBeDisabled();
    }
    expect(screen.getByRole('button', { name: 'Baixar Pronta' })).toBeEnabled();
  });

  it('LIB-07 "Baixar" asks for the download link and opens it', async () => {
    const t = track({ title: 'Canção' });
    scriptedTracks([[t]]);
    const asked: string[] = [];
    server.use(
      http.get(`${API}/tracks/:id/download-url`, ({ params }) => {
        asked.push(String(params.id));
        return HttpResponse.json({
          url: 'http://api.test/media/abc.def',
          expiresAt: '2026-12-31T01:00:00.000Z',
        });
      }),
    );
    const assign = vi.fn();
    vi.spyOn(window, 'location', 'get').mockReturnValue({
      ...window.location,
      assign,
    });

    renderApp('/');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Baixar Canção' }),
    );

    await waitFor(() =>
      expect(assign).toHaveBeenCalledWith('http://api.test/media/abc.def'),
    );
    expect(asked).toEqual([t.id]);
    vi.restoreAllMocks();
  });

  it('LIB-08 N4 "Apagar" confirms with the title, deletes only after confirming, and drops the track', async () => {
    const keep = track({ title: 'Fica' });
    const gone = track({ title: 'Some' });
    let tracks = [gone, keep];
    const deleted: string[] = [];
    server.use(
      http.get(`${API}/me`, () => HttpResponse.json(ME)),
      http.get(`${API}/tracks`, () =>
        HttpResponse.json({
          items: tracks,
          page: 1,
          limit: 20,
          total: tracks.length,
        }),
      ),
      http.delete(`${API}/tracks/:id`, ({ params }) => {
        deleted.push(String(params.id));
        tracks = tracks.filter((t) => t.id !== params.id);
        return new HttpResponse(null, { status: 204 });
      }),
    );

    renderApp('/');
    expect(await screen.findByText('2 faixas')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Apagar Some' }));

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Apagar "Some"?');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Cancelar' }),
    );
    expect(deleted).toEqual([]);

    await userEvent.click(screen.getByRole('button', { name: 'Apagar Some' }));
    await userEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Apagar',
      }),
    );

    await waitFor(() => expect(screen.queryByText('Some')).toBeNull());
    expect(deleted).toEqual([gone.id]);
    expect(screen.getByText('Fica')).toBeInTheDocument();
    expect(await screen.findByText('1 faixa')).toBeInTheDocument();
  });

  it('LIB-08 a 404 on delete drops the track all the same', async () => {
    const gone = track({ title: 'Já foi' });
    scriptedTracks([[gone], []]);
    server.use(
      http.delete(`${API}/tracks/:id`, () =>
        HttpResponse.json(
          { statusCode: 404, message: 'Track not found.' },
          { status: 404 },
        ),
      ),
    );

    renderApp('/');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Apagar Já foi' }),
    );
    await userEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', {
        name: 'Apagar',
      }),
    );

    await waitFor(() => expect(screen.queryByText('Já foi')).toBeNull());
  });
});
