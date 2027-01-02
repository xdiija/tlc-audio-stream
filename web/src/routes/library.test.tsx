import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { session } from '@/session/session';
import { ME, signedInApi, track } from '@/test/fixtures';
import { API, server } from '@/test/server';
import { renderApp } from '@/test/render';

describe('library', () => {
  beforeEach(() => session.setToken('access-1'));

  it('LIB-01 an unverified user sees the banner and no /tracks call is made', async () => {
    const seen = signedInApi({ me: { ...ME, emailVerified: false } });

    renderApp('/');

    expect(
      await screen.findByText('Confirme seu e-mail para usar a biblioteca.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Faixas' })).toBeNull();
    expect(seen.trackPages).toEqual([]);
  });

  it('LIB-02 shows the first 20 tracks newest first, with title, artist, duration and status', async () => {
    const tracks = [
      track({ title: 'Mais nova', artist: 'Ana', duration: 26 }),
      track({ title: 'Longa', artist: 'Bia', duration: 3725 }),
      track({
        title: 'Vindo',
        status: 'importing',
        duration: null,
        audio: null,
      }),
      ...Array.from({ length: 22 }, () => track()),
    ];
    const seen = signedInApi({ tracks });

    renderApp('/');

    const list = await screen.findByRole('list', { name: 'Faixas' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(20);
    expect(seen.trackPages).toEqual([{ page: 1, limit: 20 }]);
    expect(items[0]).toHaveTextContent('Mais nova');
    expect(items[0]).toHaveTextContent('Ana');
    expect(items[0]).toHaveTextContent('0:26');
    expect(items[1]).toHaveTextContent('1:02:05');
    expect(items[2]).toHaveTextContent('Importando…');
  });

  it('LIB-03 "Carregar mais" appends the next page and goes away when all are shown', async () => {
    const tracks = Array.from({ length: 25 }, () => track());
    const seen = signedInApi({ tracks });
    renderApp('/');
    const list = await screen.findByRole('list', { name: 'Faixas' });

    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Carregar mais' }));

    await screen.findByText(tracks[24].title);
    expect(within(list).getAllByRole('listitem')).toHaveLength(25);
    expect(seen.trackPages).toEqual([
      { page: 1, limit: 20 },
      { page: 2, limit: 20 },
    ]);
    expect(screen.queryByRole('button', { name: 'Carregar mais' })).toBeNull();
  });

  it('LIB-04 an empty library shows how to fill it', async () => {
    signedInApi({ tracks: [] });

    renderApp('/');

    expect(
      await screen.findByText(
        'Sua biblioteca está vazia. Envie um MP3 ou importe do YouTube.',
      ),
    ).toBeInTheDocument();
  });

  it('LIB-10 shows a loading state while GET /tracks is in flight', async () => {
    signedInApi();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    server.use(
      http.get(`${API}/tracks`, async () => {
        await gate;
        return HttpResponse.json({ items: [], page: 1, limit: 20, total: 0 });
      }),
    );

    renderApp('/');

    expect(await screen.findByText('Carregando…')).toBeInTheDocument();
    release();
    expect(
      await screen.findByText(
        'Sua biblioteca está vazia. Envie um MP3 ou importe do YouTube.',
      ),
    ).toBeInTheDocument();
  });

  it('LIB-10 a failed load offers "Tentar de novo", which loads the list', async () => {
    signedInApi();
    let calls = 0;
    server.use(
      http.get(`${API}/tracks`, () => {
        calls++;
        return calls === 1
          ? HttpResponse.json({ statusCode: 500 }, { status: 500 })
          : HttpResponse.json({
              items: [track({ title: 'De volta' })],
              page: 1,
              limit: 20,
              total: 1,
            });
      }),
    );
    renderApp('/');

    expect(
      await screen.findByText('Não foi possível carregar suas faixas.'),
    ).toBeInTheDocument();
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Tentar de novo' }));

    expect(await screen.findByText('De volta')).toBeInTheDocument();
  });
});
