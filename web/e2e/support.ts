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
  return { email, password: PASSWORD };
}

/** Signs in through the login screen. */
export async function signIn(page: Page, email: string, password = PASSWORD) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}

const MAILPIT = 'http://localhost:8025/api/v1';

/** The text of the newest email to `to` with `subject`, waiting up to 10 s for it to arrive. */
export async function mailText(
  request: APIRequestContext,
  to: string,
  subject: string,
): Promise<string> {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const search = await request.get(`${MAILPIT}/search`, {
      params: { query: `to:"${to}" subject:"${subject}"`, limit: '1' },
    });
    const { messages } = (await search.json()) as {
      messages: { ID: string }[];
    };
    if (messages.length > 0) {
      const message = await request.get(`${MAILPIT}/message/${messages[0].ID}`);
      return ((await message.json()) as { Text: string }).Text;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`no email "${subject}" to ${to}`);
}
