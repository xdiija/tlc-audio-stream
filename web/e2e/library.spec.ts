import { expect, test } from '@playwright/test';
import { createVerifiedAccount, FIXTURES, signIn } from './support';

test('UP-01 uploads a real MP3 to the API and shows it on top of the list', async ({
  page,
  request,
}) => {
  const { email } = await createVerifiedAccount(request);
  await signIn(page, email);
  await expect(
    page.getByText(
      'Sua biblioteca está vazia. Envie um MP3 ou importe do YouTube.',
    ),
  ).toBeVisible();

  await page.getByLabel('Arquivo MP3').setInputFiles(`${FIXTURES}sample.mp3`);
  await page.getByLabel('Título').fill('Amostra');
  await page.getByLabel('Artista').fill('Fixture');
  await page.getByRole('button', { name: 'Enviar' }).click();

  const first = page
    .getByRole('list', { name: 'Faixas' })
    .getByRole('listitem')
    .first();
  await expect(first).toContainText('Amostra');
  await expect(first).toContainText('Fixture');
  await expect(first).toContainText('0:26');
});

test('UP-03 the API refusing a file that is not an MP3 shows "O arquivo não é um MP3 válido."', async ({
  page,
  request,
}) => {
  const { email } = await createVerifiedAccount(request);
  await signIn(page, email);

  await page
    .getByLabel('Arquivo MP3')
    .setInputFiles(`${FIXTURES}not-audio.mp3`);
  await page.getByLabel('Título').fill('Falsa');
  await page.getByLabel('Artista').fill('Fixture');
  await page.getByRole('button', { name: 'Enviar' }).click();

  await expect(page.getByText('O arquivo não é um MP3 válido.')).toBeVisible();
  await expect(page.getByLabel('Título')).toHaveValue('Falsa');
  await expect(page.getByRole('list', { name: 'Faixas' })).toHaveCount(0);
});
