import type { BrowserContext, Page } from '@playwright/test';
import { expect, test } from './test';
import { createAccount, signIn } from './support';

const library = (page: Page) =>
  page.getByRole('heading', { name: 'Sua biblioteca' });

/** Every POST /auth/refresh of the context, with when it was sent and when it ended. */
function recordRefreshes(context: BrowserContext) {
  const spans: { start: number; end?: number; status?: number }[] = [];
  const open = new Map<object, (typeof spans)[number]>();
  context.on('request', (request) => {
    if (!request.url().endsWith('/auth/refresh')) return;
    const span = { start: performance.now() };
    spans.push(span);
    open.set(request, span);
  });
  context.on('requestfinished', async (request) => {
    const span = open.get(request);
    if (!span) return;
    span.end = performance.now();
    span.status = (await request.response())?.status();
  });
  context.on('requestfailed', (request) => {
    const span = open.get(request);
    if (span) span.end = performance.now();
  });
  return spans;
}

test('SESS-03 two tabs renewing at the same time never overlap their refreshes and stay signed in', async ({
  context,
  request,
}) => {
  const { email } = await createAccount(request);
  const first = await context.newPage();
  await signIn(first, email);
  await expect(library(first)).toBeVisible();
  const second = await context.newPage();
  await second.goto('/');
  await expect(library(second)).toBeVisible();
  const spans = recordRefreshes(context);

  for (let round = 0; round < 3; round++) {
    await Promise.all([first.reload(), second.reload()]);
    await expect(library(first)).toBeVisible();
    await expect(library(second)).toBeVisible();
  }

  await expect.poll(() => spans.every((s) => s.end !== undefined)).toBe(true);
  expect(spans).toHaveLength(6);
  expect(spans.map((s) => s.status)).toEqual(Array(6).fill(200));
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  for (let i = 1; i < sorted.length; i++) {
    // Each one starts after the previous one got its answer.
    expect(sorted[i].start).toBeGreaterThanOrEqual(sorted[i - 1].end as number);
  }
  // The sign-in was never revoked as a reuse: a new tab still gets in.
  const third = await context.newPage();
  await third.goto('/');
  await expect(library(third)).toBeVisible();
});

test('SESS-04 no token is written to localStorage, sessionStorage, IndexedDB or document.cookie', async ({
  page,
  request,
}) => {
  const { email } = await createAccount(request);
  await signIn(page, email);
  await expect(library(page)).toBeVisible();
  await page.reload();
  await expect(library(page)).toBeVisible();

  const stored = await page.evaluate(async () => ({
    local: localStorage.length,
    session: sessionStorage.length,
    databases: (await indexedDB.databases()).length,
    cookie: document.cookie,
  }));

  expect(stored).toEqual({ local: 0, session: 0, databases: 0, cookie: '' });
});

test('SESS-06 signing out in one tab shows the login screen in the other within 2 seconds', async ({
  context,
  request,
}) => {
  const { email } = await createAccount(request);
  const first = await context.newPage();
  await signIn(first, email);
  await expect(library(first)).toBeVisible();
  const second = await context.newPage();
  await second.goto('/');
  await expect(library(second)).toBeVisible();

  await first.getByRole('button', { name: 'Sair' }).click();

  await expect(second.getByRole('heading', { name: 'Entrar' })).toBeVisible({
    timeout: 2_000,
  });
  await expect(second).toHaveURL(/\/login$/);
  await expect(library(second)).toHaveCount(0);
});
