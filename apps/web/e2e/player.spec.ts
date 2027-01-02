import type { Page } from '@playwright/test';
import { expect, test } from './test';
import { API, createVerifiedAccount, FIXTURES, signIn } from './support';

const audio = (page: Page) => page.getByTestId('player-audio');

/** Where the <audio> is, and whether it is playing. */
const playback = (page: Page) =>
  audio(page).evaluate((el: HTMLAudioElement) => ({
    paused: el.paused,
    time: el.currentTime,
    src: el.currentSrc,
  }));

async function uploadAndPlay(page: Page, title: string) {
  await page.getByLabel('Arquivo MP3').setInputFiles(`${FIXTURES}sample.mp3`);
  await page.getByLabel('Título', { exact: true }).fill(title);
  await page.getByLabel('Artista', { exact: true }).fill('Fixture');
  await page.getByRole('button', { name: 'Enviar' }).click();
  await page.getByRole('button', { name: `Tocar ${title}` }).click();
  await expect
    .poll(async () => (await playback(page)).time)
    .toBeGreaterThan(0.5);
}

test('PLAY-02 the track keeps playing while moving between / and /account', async ({
  page,
  request,
}) => {
  const { email } = await createVerifiedAccount(request);
  await signIn(page, email);
  await uploadAndPlay(page, 'Viagem');
  const before = await playback(page);

  await page.getByRole('link', { name: 'Conta' }).click();
  await expect(page.getByRole('heading', { name: 'Sua conta' })).toBeVisible();
  await expect
    .poll(async () => (await playback(page)).time)
    .toBeGreaterThan(before.time + 0.5);
  const there = await playback(page);
  expect(there.paused).toBe(false);
  expect(there.src).toBe(before.src);
  await expect(page.getByRole('region', { name: 'Player' })).toContainText(
    'Viagem',
  );

  await page.getByRole('link', { name: 'fakeSpotify' }).click();
  await expect
    .poll(async () => (await playback(page)).time)
    .toBeGreaterThan(there.time + 0.5);
  expect((await playback(page)).paused).toBe(false);
});

test('PLAY-05 a stream link that stops working gets one new link and resumes at the same point', async ({
  page,
  request,
}) => {
  const { email } = await createVerifiedAccount(request);
  await signIn(page, email);
  await uploadAndPlay(page, 'Expira');
  await expect
    .poll(async () => (await playback(page)).time, { timeout: 10_000 })
    .toBeGreaterThan(4);
  const first = await playback(page);

  // The link "expires": the API answers 403 for it from now on, as for an expired token.
  await page.route(first.src, (route) => route.fulfill({ status: 403 }));
  const renewed = page.waitForResponse(
    (response) => response.url().endsWith('/stream-url') && response.ok(),
  );
  // The element fetches the dead link again, as after a long pause emptied its buffer.
  const at = await audio(page).evaluate((el: HTMLAudioElement) => {
    const time = el.currentTime;
    el.load();
    return time;
  });
  await renewed;

  await expect.poll(async () => (await playback(page)).src).not.toBe(first.src);
  // Read once, at the first moment it moves on the new link: from 0 it would still be near 0.
  await expect
    .poll(async () => (await playback(page)).time, { intervals: [50] })
    .toBeGreaterThan(0);
  expect((await playback(page)).time).toBeGreaterThanOrEqual(at - 0.5);
  expect((await playback(page)).paused).toBe(false);
  await expect(
    page.getByText('Não foi possível tocar esta faixa.'),
  ).toHaveCount(0);
  expect(first.src.startsWith(`${API}/media/`)).toBe(true);
});
