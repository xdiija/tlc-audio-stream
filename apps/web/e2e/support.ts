import { randomUUID } from 'node:crypto';
import type { APIRequestContext, Page } from '@playwright/test';

export const API = 'http://localhost:3000';
export const PASSWORD = 'uma senha bem longa';

/** A new account, made straight on the API. */
export async function createAccount(request: APIRequestContext) {
  const email = `web-${randomUUID()}@example.com`;
  const response = await request.post(`${API}/auth/signup`, {
    data: { email, password: PASSWORD, name: 'Pessoa Teste' },
  });
  if (response.status() !== 201) {
    throw new Error(`signup answered ${response.status()}`);
  }
  const { accessToken } = (await response.json()) as { accessToken: string };
  return { email, password: PASSWORD, accessToken };
}

/** Asks the API to send the verification email again. */
export const resendVerification = (
  request: APIRequestContext,
  account: { accessToken: string },
) =>
  request.post(`${API}/auth/verify-email/resend`, {
    headers: { Authorization: `Bearer ${account.accessToken}` },
  });

/** Signs in through the login screen. */
export async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

const MAILPIT = 'http://localhost:8025/api/v1';

/**
 * The text of the newest email to `to` with `subject`. When none arrives within 4 s, `again` asks
 * for it once more, up to 3 times: the API drops some account emails (an `@nestjs/observe`
 * instrumentation bug in `SmtpTransport.acquire`, outside this feature), and a test must not
 * depend on it.
 */
export async function mailText(
  request: APIRequestContext,
  to: string,
  subject: string,
  again?: () => Promise<unknown>,
): Promise<string> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const deadline = Date.now() + 4_000;
    while (Date.now() < deadline) {
      const search = await request.get(`${MAILPIT}/search`, {
        params: { query: `to:"${to}" subject:"${subject}"`, limit: '1' },
      });
      const { messages } = (await search.json()) as {
        messages: { ID: string }[];
      };
      if (messages.length > 0) {
        const message = await request.get(
          `${MAILPIT}/message/${messages[0].ID}`,
        );
        return ((await message.json()) as { Text: string }).Text;
      }
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    if (!again) break;
    await again();
  }
  throw new Error(`no email "${subject}" to ${to}`);
}

/** Asks the API for a password-reset email. */
export const askReset = (request: APIRequestContext, email: string) =>
  request.post(`${API}/auth/password/forgot`, { data: { email } });

/** A new account whose email is verified through the emailed link's token. */
export async function createVerifiedAccount(request: APIRequestContext) {
  const account = await createAccount(request);
  const text = await mailText(
    request,
    account.email,
    'Confirme seu e-mail',
    () => resendVerification(request, account),
  );
  const token = /verify-email\?token=(\S+)/.exec(text)?.[1] as string;
  const verified = await request.post(`${API}/auth/verify-email`, {
    data: { token: decodeURIComponent(token) },
  });
  if (verified.status() !== 200) {
    throw new Error(`verify-email answered ${verified.status()}`);
  }
  return account;
}

export const FIXTURES = new URL('../../apps/api/test/fixtures/', import.meta.url)
  .pathname;
