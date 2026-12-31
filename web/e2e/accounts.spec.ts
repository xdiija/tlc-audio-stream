import { expect, test } from '@playwright/test';
import {
  askReset,
  createAccount,
  mailText,
  resendVerification,
  signIn,
} from './support';

const NEW_PASSWORD = 'outra senha bem longa';
const library = 'Sua biblioteca';

test('ACC-09 resets the password with the emailed code in the browser that asked, then signs in with it', async ({
  page,
  request,
}) => {
  const { email } = await createAccount(request);
  await page.goto('/forgot-password');
  await page.getByLabel('E-mail').fill(email);
  await page.getByRole('button', { name: 'Enviar link e código' }).click();
  await expect(
    page.getByText(
      'Se houver uma conta com este e-mail, enviamos um link e um código.',
    ),
  ).toBeVisible();
  // Asking again from the page keeps the transaction cookie in this browser.
  const text = await mailText(request, email, 'Redefina sua senha', () =>
    page.evaluate(
      (address) =>
        fetch('http://localhost:3000/auth/password/forgot', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: address }),
        }),
      email,
    ),
  );
  const code = /é (\d{6})/.exec(text)?.[1] as string;

  await page.getByLabel('Código').fill(code);
  await page.getByLabel('Nova senha').fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Alterar senha' }).click();

  await expect(
    page.getByText('Senha alterada. Entre com a nova senha.'),
  ).toBeVisible();
  await signIn(page, email, NEW_PASSWORD);
  await expect(page.getByRole('heading', { name: library })).toBeVisible();
});

test('ACC-10 resets the password from the emailed link', async ({
  page,
  request,
}) => {
  const { email } = await createAccount(request);
  await askReset(request, email);
  const text = await mailText(request, email, 'Redefina sua senha', () =>
    askReset(request, email),
  );
  const link = /(http:\/\/localhost:5173\/reset-password\?token=\S+)/.exec(
    text,
  )?.[1] as string;

  await page.goto(link);
  await page.getByLabel('Nova senha').fill(NEW_PASSWORD);
  await page.getByRole('button', { name: 'Alterar senha' }).click();

  await expect(
    page.getByText('Senha alterada. Entre com a nova senha.'),
  ).toBeVisible();
  await signIn(page, email, NEW_PASSWORD);
  await expect(page.getByRole('heading', { name: library })).toBeVisible();
});

test('ACC-06 the emailed verification link confirms the email in the browser', async ({
  page,
  request,
}) => {
  const account = await createAccount(request);
  const { email } = account;
  const text = await mailText(request, email, 'Confirme seu e-mail', () =>
    resendVerification(request, account),
  );
  const link = /(http:\/\/localhost:5173\/verify-email\?token=\S+)/.exec(
    text,
  )?.[1] as string;
  await signIn(page, email);
  await expect(
    page.getByText('Confirme seu e-mail para usar a biblioteca.'),
  ).toBeVisible();

  await page.goto(link);

  await expect(page.getByText('E-mail confirmado.')).toBeVisible();
  await page.getByRole('link', { name: 'Ir para a biblioteca' }).click();
  await expect(
    page.getByText(
      'Sua biblioteca está vazia. Envie um MP3 ou importe do YouTube.',
    ),
  ).toBeVisible();
});
