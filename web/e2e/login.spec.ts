import { expect, test } from '@playwright/test';
import { createAccount, signIn } from './support';

test('MONO-02 the dev server serves the app, which signs in against the API', async ({
  page,
  request,
}) => {
  const { email } = await createAccount(request);

  await signIn(page, email);

  await expect(
    page.getByRole('heading', { name: 'Sua biblioteca' }),
  ).toBeVisible();
});

test('SESS-01 reopening the app keeps the user signed in through the refresh cookie', async ({
  page,
  request,
}) => {
  const { email } = await createAccount(request);
  await signIn(page, email);
  await expect(
    page.getByRole('heading', { name: 'Sua biblioteca' }),
  ).toBeVisible();
  const refreshes: string[] = [];
  page.on('request', (r) => {
    if (r.url().endsWith('/auth/refresh')) refreshes.push(r.method());
  });

  await page.reload();

  await expect(
    page.getByRole('heading', { name: 'Sua biblioteca' }),
  ).toBeVisible();
  expect(refreshes).toEqual(['POST']);
  // The token is HttpOnly: the page cannot read it.
  expect(await page.evaluate(() => document.cookie)).not.toContain(
    'refresh_token',
  );
});

test('SESS-01 opening the app with no cookie shows the login screen', async ({
  page,
}) => {
  await page.goto('/');

  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});

test('SESS-05 "Sair" ends the sign-in: reopening the app shows the login screen', async ({
  page,
  request,
}) => {
  const { email } = await createAccount(request);
  await signIn(page, email);
  await expect(
    page.getByRole('heading', { name: 'Sua biblioteca' }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Sair' }).click();

  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});
