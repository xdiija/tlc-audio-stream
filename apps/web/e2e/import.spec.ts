import { expect, test } from './test';
import { createVerifiedAccount, signIn } from './support';

// The API runs with the fake yt-dlp (playwright.config.ts): any video is the 26 s sample.mp3.
test('IMPW-01 IMPW-06 IMPW-04 an imported link turns from "Importando…" into a playable track, and the same link again is a 409', async ({
  page,
  request,
}) => {
  const { email } = await createVerifiedAccount(request);
  await signIn(page, email);
  const link = 'https://youtu.be/jNQXAC9IVRw';

  await page.getByLabel('Link do YouTube').fill(link);
  await page.getByLabel('Título (opcional)').fill('Zoológico');
  await page.getByRole('button', { name: 'Importar' }).click();

  const first = page
    .getByRole('list', { name: 'Faixas' })
    .getByRole('listitem')
    .first();
  await expect(first).toContainText('Zoológico');
  await expect(page.getByLabel('Link do YouTube')).toHaveValue('');
  // Polling (every 3 s) brings the finished import in.
  await expect(first).toContainText('0:26', { timeout: 15_000 });
  await expect(first).not.toContainText('Importando…');
  await expect(
    page.getByRole('button', { name: 'Baixar Zoológico' }),
  ).toBeEnabled();

  await page.getByLabel('Link do YouTube').fill(link);
  await page.getByRole('button', { name: 'Importar' }).click();
  await expect(
    page.getByText(
      'Você já tem esta faixa na biblioteca ou ela ainda está sendo importada.',
    ),
  ).toBeVisible();
  await expect(
    page.getByRole('list', { name: 'Faixas' }).getByRole('listitem'),
  ).toHaveCount(1);
});

test('IMPW-03 a link that is not a YouTube video shows the pt-BR text from the API', async ({
  page,
  request,
}) => {
  const { email } = await createVerifiedAccount(request);
  await signIn(page, email);

  await page
    .getByLabel('Link do YouTube')
    .fill('https://example.com/watch?v=jNQXAC9IVRw');
  await page.getByRole('button', { name: 'Importar' }).click();

  await expect(
    page.getByText('Link do YouTube inválido. Use o link de um vídeo.'),
  ).toBeVisible();
  await expect(page.getByRole('list', { name: 'Faixas' })).toHaveCount(0);
});
