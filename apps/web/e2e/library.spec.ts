import { expect, test } from './test';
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
  await page.getByLabel('Título', { exact: true }).fill('Amostra');
  await page.getByLabel('Artista', { exact: true }).fill('Fixture');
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
  await page.getByLabel('Título', { exact: true }).fill('Falsa');
  await page.getByLabel('Artista', { exact: true }).fill('Fixture');
  await page.getByRole('button', { name: 'Enviar' }).click();

  await expect(page.getByText('O arquivo não é um MP3 válido.')).toBeVisible();
  await expect(page.getByLabel('Título', { exact: true })).toHaveValue('Falsa');
  await expect(page.getByRole('list', { name: 'Faixas' })).toHaveCount(0);
});

test('LIB-07 LIB-08 downloads a ready track as "Artista - Título.mp3", then deletes it after confirming', async ({
  page,
  request,
}) => {
  const { email } = await createVerifiedAccount(request);
  await signIn(page, email);
  await page.getByLabel('Arquivo MP3').setInputFiles(`${FIXTURES}short.mp3`);
  await page.getByLabel('Título', { exact: true }).fill('Curta');
  await page.getByLabel('Artista', { exact: true }).fill('Fixture');
  await page.getByRole('button', { name: 'Enviar' }).click();
  const list = page.getByRole('list', { name: 'Faixas' });
  await expect(list).toContainText('Curta');

  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar Curta' }).click();
  expect((await download).suggestedFilename()).toBe('Fixture - Curta.mp3');

  await page.getByRole('button', { name: 'Apagar Curta' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('Apagar "Curta"?');
  await dialog.getByRole('button', { name: 'Apagar' }).click();

  await expect(
    page.getByText(
      'Sua biblioteca está vazia. Envie um MP3 ou importe do YouTube.',
    ),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByText(
      'Sua biblioteca está vazia. Envie um MP3 ou importe do YouTube.',
    ),
  ).toBeVisible();
});
