import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { beforeEach, describe, expect, it } from 'vitest';
import { session } from '@/session/session';
import { signedInApi, track } from '@/test/fixtures';
import { API, server } from '@/test/server';
import { renderApp } from '@/test/render';

const mp3 = (size?: number) => {
  const file = new File([new Uint8Array([0x49, 0x44, 0x33])], 'musica.mp3', {
    type: 'audio/mpeg',
  });
  if (size !== undefined) Object.defineProperty(file, 'size', { value: size });
  return file;
};

async function fillAndSend({
  file = mp3(),
  title = 'Minha música',
  artist = 'Alguém',
} = {}) {
  const user = userEvent.setup();
  await user.upload(await screen.findByLabelText('Arquivo MP3'), file);
  if (title) await user.type(screen.getByLabelText('Título'), title);
  if (artist) await user.type(screen.getByLabelText('Artista'), artist);
  await user.click(screen.getByRole('button', { name: 'Enviar' }));
  return user;
}

describe('upload', () => {
  beforeEach(() => session.setToken('access-1'));

  it('UP-01 sends multipart, shows "Enviando…" while it waits, and puts the new track on top', async () => {
    const existing = track({ title: 'Antiga' });
    signedInApi({ tracks: [existing] });
    const created = track({ title: 'Minha música', artist: 'Alguém' });
    let fields: Record<string, unknown> = {};
    server.use(
      http.post(`${API}/tracks`, async ({ request }) => {
        const form = await request.formData();
        const audio = form.get('audio') as File;
        fields = {
          title: form.get('title'),
          artist: form.get('artist'),
          audio: audio.name,
        };
        await delay(50);
        return HttpResponse.json(created, { status: 201 });
      }),
    );
    renderApp('/');
    await screen.findByText('Antiga');

    await fillAndSend();

    expect(
      await screen.findByRole('button', { name: 'Enviando…' }),
    ).toBeDisabled();
    const list = screen.getByRole('list', { name: 'Faixas' });
    await within(list).findByText('Minha música');
    const items = within(list).getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('Minha música');
    expect(items[1]).toHaveTextContent('Antiga');
    expect(fields).toEqual({
      title: 'Minha música',
      artist: 'Alguém',
      audio: 'musica.mp3',
    });
    expect(screen.getByRole('button', { name: 'Enviar' })).toBeEnabled();
  });

  it.each([
    [
      'a file over 50 MB',
      { file: mp3(50 * 1024 * 1024 + 1) },
      'O arquivo passa de 50 MB.',
    ],
    ['a blank title', { title: '   ' }, 'Informe o título.'],
    [
      'a title over 200 characters',
      { title: 't'.repeat(201) },
      'O título pode ter até 200 caracteres.',
    ],
    ['a blank artist', { artist: '  ' }, 'Informe o artista.'],
    [
      'an artist over 200 characters',
      { artist: 'a'.repeat(201) },
      'O artista pode ter até 200 caracteres.',
    ],
  ])(
    'UP-02 %s shows the rule next to the field and sends nothing',
    async (_case, input, rule) => {
      signedInApi({ tracks: [] });
      let calls = 0;
      server.use(
        http.post(`${API}/tracks`, () => {
          calls++;
          return HttpResponse.json({}, { status: 201 });
        }),
      );
      renderApp('/');

      await fillAndSend(input);

      expect(await screen.findByText(rule)).toBeInTheDocument();
      expect(calls).toBe(0);
    },
  );

  it('UI-01 the file picker reads in pt-BR, shows the chosen file, and is empty again after sending', async () => {
    signedInApi();
    server.use(
      http.post(`${API}/tracks`, () =>
        HttpResponse.json(track({ title: 'Minha música' }), { status: 201 }),
      ),
    );
    renderApp('/');
    expect(await screen.findByText('Escolher arquivo')).toBeInTheDocument();
    expect(screen.getByText('Nenhum arquivo escolhido')).toBeInTheDocument();

    const user = userEvent.setup();
    const input = screen.getByLabelText('Arquivo MP3') as HTMLInputElement;
    await user.upload(input, mp3());
    expect(screen.getByText('musica.mp3')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Título'), 'Minha música');
    await user.type(screen.getByLabelText('Artista'), 'Alguém');
    await user.click(screen.getByRole('button', { name: 'Enviar' }));

    expect(
      await screen.findByText('Nenhum arquivo escolhido'),
    ).toBeInTheDocument();
    expect(input.value).toBe('');
  });

  it('UP-02 a file of exactly 50 MB is sent', async () => {
    signedInApi({ tracks: [] });
    let calls = 0;
    server.use(
      http.post(`${API}/tracks`, () => {
        calls++;
        return HttpResponse.json(track(), { status: 201 });
      }),
    );
    renderApp('/');

    await fillAndSend({ file: mp3(50 * 1024 * 1024) });

    await expect.poll(() => calls).toBe(1);
  });

  it.each([
    ['Invalid file type. Only audio/mpeg is supported.'],
    ['Could not read the audio duration.'],
  ])(
    'UP-03 a 400 "%s" shows "O arquivo não é um MP3 válido.", keeps the form and adds nothing',
    async (message) => {
      signedInApi({ tracks: [track({ title: 'Antiga' })] });
      server.use(
        http.post(`${API}/tracks`, () =>
          HttpResponse.json({ message, statusCode: 400 }, { status: 400 }),
        ),
      );
      renderApp('/');
      await screen.findByText('Antiga');

      await fillAndSend();

      expect(
        await screen.findByText('O arquivo não é um MP3 válido.'),
      ).toBeInTheDocument();
      expect(screen.getByLabelText('Título')).toHaveValue('Minha música');
      expect(screen.getByLabelText('Artista')).toHaveValue('Alguém');
      expect(
        within(screen.getByRole('list', { name: 'Faixas' })).getAllByRole(
          'listitem',
        ),
      ).toHaveLength(1);
    },
  );

  it('UP-03 a 400 about the title or artist shows the pt-BR rule, never the API text', async () => {
    signedInApi({ tracks: [] });
    server.use(
      http.post(`${API}/tracks`, () =>
        HttpResponse.json(
          {
            message:
              'title and artist must be single strings of at most 200 characters.',
            statusCode: 400,
          },
          { status: 400 },
        ),
      ),
    );
    renderApp('/');

    await fillAndSend();

    expect(
      await screen.findByText('O título pode ter até 200 caracteres.'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/single strings/)).toBeNull();
  });

  it('UP-03 a 413 shows "O arquivo passa de 50 MB." and keeps the form', async () => {
    signedInApi({ tracks: [] });
    server.use(
      http.post(`${API}/tracks`, () =>
        HttpResponse.json({ statusCode: 413 }, { status: 413 }),
      ),
    );
    renderApp('/');

    await fillAndSend();

    expect(
      await screen.findByText('O arquivo passa de 50 MB.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Título')).toHaveValue('Minha música');
  });

  it.each([
    ['a network failure', () => HttpResponse.error()],
    ['a 500', () => HttpResponse.json({ statusCode: 500 }, { status: 500 })],
  ])(
    'UP-04 %s shows "Não foi possível enviar. Tente de novo.", keeps the form and adds nothing',
    async (_case, answer) => {
      signedInApi({ tracks: [] });
      server.use(http.post(`${API}/tracks`, answer));
      renderApp('/');

      await fillAndSend();

      expect(await screen.findByRole('alert')).toHaveTextContent(
        'Não foi possível enviar. Tente de novo.',
      );
      expect(screen.getByLabelText('Título')).toHaveValue('Minha música');
      expect(screen.getByLabelText('Artista')).toHaveValue('Alguém');
      expect(screen.queryByRole('list', { name: 'Faixas' })).toBeNull();
    },
  );
});
