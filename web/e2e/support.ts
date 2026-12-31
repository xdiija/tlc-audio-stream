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
