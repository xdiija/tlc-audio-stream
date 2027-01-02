import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { session } from '@/session/session';
import { ME, signedInApi, track } from '@/test/fixtures';
import { API, server } from '@/test/server';
import { renderApp } from '@/test/render';
import type { Track } from './types';

const LINK = 'https://www.youtube.com/watch?v=jNQXAC9IVRw';

/** `POST /tracks/import` answers `status` with `body`; returns the bodies it was sent. */
function importAnswers(status: number, body: object) {
  const sent: unknown[] = [];
  server.use(
    http.post(`${API}/tracks/import`, async ({ request }) => {
      sent.push(await request.json());
      return HttpResponse.json(body, { status });
    }),
  );
  return sent;
}

async function submit(url: string, title = '', artist = '') {
  const form = screen
    .getByRole('heading', { name: 'Importar do YouTube' })
    .closest('form')!;
  const scope = within(form);
  if (url) await userEvent.type(scope.getByLabelText('Link do YouTube'), url);
  if (title)
    await userEvent.type(scope.getByLabelText('Título (opcional)'), title);
  if (artist)
    await userEvent.type(scope.getByLabelText('Artista (opcional)'), artist);
  await userEvent.click(scope.getByRole('button', { name: 'Importar' }));
  return scope;
}

describe('YouTube import', () => {
  beforeEach(() => session.setToken('access-1'));
  afterEach(() => vi.useRealTimers());

  it('IMPW-01 sends the link with blank fields left out, puts the track on top as "Importando…" and clears the form', async () => {
    const old = track({ title: 'Antiga' });
    signedInApi({ tracks: [old] });
    const importing = track({
      title: 'Me at the zoo',
      artist: 'jawed',
      status: 'importing',
      duration: null,
      audio: null,
    });
    const sent = importAnswers(202, importing);

    renderApp('/');
    await screen.findByText('Antiga');
    const form = await submit(LINK, '', 'jawed');

    const first = await waitFor(() => {
      const items = within(
        screen.getByRole('list', { name: 'Faixas' }),
      ).getAllByRole('listitem');
      expect(items[0]).toHaveTextContent('Me at the zoo');
      return items[0];
    });
    expect(first).toHaveTextContent('Importando…');
    expect(sent).toEqual([{ url: LINK, artist: 'jawed' }]);
    expect(form.getByLabelText('Link do YouTube')).toHaveValue('');
    expect(form.getByLabelText('Artista (opcional)')).toHaveValue('');
  });

  it('IMPW-02 a blank link shows "Cole o link de um vídeo do YouTube." and sends nothing', async () => {
    signedInApi();
    const sent = importAnswers(202, track());

    renderApp('/');
    await screen.findByRole('heading', { name: 'Importar do YouTube' });
    await submit('');

    expect(
      await screen.findByText('Cole o link de um vídeo do YouTube.'),
    ).toBeInTheDocument();
    expect(sent).toEqual([]);
  });

  it('IMPW-03 N5 a 400 for the link shows the pt-BR text and adds nothing', async () => {
    signedInApi();
    importAnswers(400, {
      statusCode: 400,
      message: 'Invalid YouTube URL.',
      error: 'Bad Request',
    });

    renderApp('/');
    await screen.findByText(/Sua biblioteca está vazia/);
    await submit('https://example.com/video');

    expect(
      await screen.findByText(
        'Link do YouTube inválido. Use o link de um vídeo.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Faixas' })).toBeNull();
    expect(screen.getByLabelText('Link do YouTube')).toHaveValue(
      'https://example.com/video',
    );
  });

  it('IMPW-04 a 409 says the track is already there or importing', async () => {
    signedInApi();
    importAnswers(409, {
      statusCode: 409,
      message: 'Track already imported.',
      error: 'Conflict',
    });

    renderApp('/');
    await screen.findByRole('heading', { name: 'Importar do YouTube' });
    await submit(LINK);

    expect(
      await screen.findByText(
        'Você já tem esta faixa na biblioteca ou ela ainda está sendo importada.',
      ),
    ).toBeInTheDocument();
  });

  it('IMPW-04 a 429 for three imports asks to wait, and the per-IP 429 is the generic text', async () => {
    signedInApi();
    importAnswers(429, {
      statusCode: 429,
      message: 'Too many imports in progress.',
    });

    renderApp('/');
    await screen.findByRole('heading', { name: 'Importar do YouTube' });
    await submit(LINK);
    expect(
      await screen.findByText(
        'Você já tem 3 importações em andamento. Espere uma terminar.',
      ),
    ).toBeInTheDocument();

    importAnswers(429, {
      statusCode: 429,
      message: 'ThrottlerException: Too Many Requests',
    });
    await userEvent.click(screen.getByRole('button', { name: 'Importar' }));
    expect(
      await screen.findByText('Algo deu errado. Tente de novo.'),
    ).toBeInTheDocument();
  });

  it('IMPW-06 a polled import that ends ready shows its duration and enables download', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const importing = track({
      title: 'Zoo',
      status: 'importing',
      duration: null,
      audio: null,
    });
    const ready: Track = {
      ...importing,
      status: 'ready',
      duration: 19,
      audio: track().audio,
    };
    let calls = 0;
    server.use(
      http.get(`${API}/me`, () => HttpResponse.json(ME)),
      http.get(`${API}/tracks`, () => {
        const items = [calls++ === 0 ? importing : ready];
        return HttpResponse.json({ items, page: 1, limit: 20, total: 1 });
      }),
    );

    renderApp('/');
    expect(
      await screen.findByRole('button', { name: 'Baixar Zoo' }),
    ).toBeDisabled();
    await vi.advanceTimersByTimeAsync(3_000);

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Baixar Zoo' })).toBeEnabled(),
    );
    const row = within(screen.getByRole('list', { name: 'Faixas' })).getByRole(
      'listitem',
    );
    expect(row).toHaveTextContent('0:19');
    expect(row).not.toHaveTextContent('Importando…');
  });
});
