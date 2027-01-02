import type { Page } from '@playwright/test';
import { expect, test } from './test';
import { API, createVerifiedAccount, FIXTURES, signIn } from './support';

const WIDTHS = [360, 1280] as const;

/**
 * UI-03 on the screen as it is now: no horizontal scroll, and every control, once scrolled to,
 * lies inside the window's width.
 */
async function fitsWidth(
  page: Page,
  screen: string,
  { hasControls = true, within = page.locator('body') } = {},
) {
  const width = page.viewportSize()!.width;
  const scroll = await page.evaluate(() => ({
    page: document.documentElement.scrollWidth,
    window: document.documentElement.clientWidth,
  }));
  expect(scroll.page, `${screen}: horizontal scroll`).toBeLessThanOrEqual(
    scroll.window,
  );
  const controls = within.locator(
    'a[href], button, input, label[for], [role="slider"], [role="button"]',
  );
  const count = await controls.count();
  if (hasControls) expect(count, `${screen}: no controls`).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const control = controls.nth(i);
    if (!(await control.isVisible()) || (await control.isDisabled())) continue;
    // A visually hidden input (the file picker's) is reached through its label, checked too.
    const size = await control.boundingBox();
    expect(size, `${screen}: control #${i} left the page`).not.toBeNull();
    if (size!.width < 2 && size!.height < 2) continue;
    // Scrolls to it and checks a click would land on it (nothing, like the player bar, covers it).
    const name =
      (await control.getAttribute('aria-label')) ??
      (await control.textContent()) ??
      `#${i}`;
    await test.step(`${screen}: reach "${name}"`, () =>
      control.click({ trial: true, timeout: 2_000 }));
    const box = (await control.boundingBox())!;
    // A control in a list row stays inside the row (a long status must not push it out).
    const row = await control.evaluate((el) => {
      const li = el.closest('li');
      if (!li) return null;
      // Its content box: a control pushed into the row's padding already looks broken.
      const r = li.getBoundingClientRect();
      const style = getComputedStyle(li);
      return {
        left: r.left + parseFloat(style.paddingLeft),
        right: r.right - parseFloat(style.paddingRight),
      };
    });
    if (row) {
      expect(
        box.x,
        `${screen}: "${name}" leaves its row`,
      ).toBeGreaterThanOrEqual(row.left);
      expect(
        box.x + box.width,
        `${screen}: "${name}" leaves its row`,
      ).toBeLessThanOrEqual(row.right + 0.5);
    }
    expect(
      box.x,
      `${screen}: "${name}" starts off-screen`,
    ).toBeGreaterThanOrEqual(0);
    expect(
      box.x + box.width,
      `${screen}: "${name}" ends off-screen`,
    ).toBeLessThanOrEqual(width + 0.5);
  }
}

for (const width of WIDTHS) {
  test(`UI-03 every screen fits ${width} px with every control reachable`, async ({
    page,
    request,
    clientIp,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 800 });

    const guest = [
      ['/login', 'Entrar'],
      ['/signup', 'Criar conta'],
      ['/forgot-password', 'Recuperar a senha'],
      ['/reset-password?token=invalido', 'Nova senha'],
      ['/verify-email?token=invalido', null],
    ] as const;
    for (const [path, heading] of guest) {
      await page.goto(path);
      if (heading) {
        await expect(
          page.getByRole('heading', { name: heading }),
        ).toBeVisible();
      } else {
        await expect(page.getByText('Link inválido ou vencido.')).toBeVisible();
      }
      // Signed out, a bad verification link shows only its message (ACC-06).
      await fitsWidth(page, path, { hasControls: heading !== null });
    }

    const { email } = await createVerifiedAccount(request);
    await signIn(page, email);
    // Each screen is checked once it has settled: a locator by index moves with the DOM.
    await expect(page.getByText(/Sua biblioteca está vazia/)).toBeVisible();
    await expect(page.getByRole('link', { name: 'Criar conta' })).toHaveCount(
      0,
    );
    await fitsWidth(page, 'empty library');

    // The longest row: a failed import with its reason. The fake yt-dlp never fails, so the
    // list the API sends gets one at the end (the request itself still goes to the API).
    const trackList = (url: URL) =>
      url.origin === API && url.pathname === '/tracks';
    await page.route(trackList, async (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      const response = await route.fetch({
        headers: { ...route.request().headers(), 'x-forwarded-for': clientIp },
      });
      const body = await response.json();
      body.items.push({
        id: '00000000-0000-4000-8000-00000000f41d',
        title: 'Vídeo que sumiu',
        artist: 'Ninguém',
        duration: null,
        audio: null,
        status: 'failed',
        failureReason: 'source_error',
        createdAt: '2026-12-31T00:00:00.000Z',
        updatedAt: '2026-12-31T00:00:00.000Z',
      });
      body.total += 1;
      await route.fulfill({ response, json: body });
    });

    await page.getByLabel('Arquivo MP3').setInputFiles(`${FIXTURES}sample.mp3`);
    await page
      .getByLabel('Título', { exact: true })
      .fill(
        'Um título bem comprido para ver se a linha quebra sem empurrar a tela',
      );
    await page.getByLabel('Artista', { exact: true }).fill('Fixture');
    await page.getByRole('button', { name: 'Enviar' }).click();
    const play = page.getByRole('button', { name: /^Tocar Um título/ });
    await expect(play).toBeVisible();
    // The list read again from the API, with the failed track added on the way.
    await page.reload();
    await play.click();
    await expect(page.getByRole('region', { name: 'Player' })).toBeVisible();
    await expect(
      page.getByText(/Falhou · Não foi possível baixar/),
    ).toBeVisible();
    await fitsWidth(page, 'library with the player');

    await page.getByRole('button', { name: /^Apagar Um título/ }).click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    // Behind a modal dialog the page is inert by design: only the dialog's controls count.
    await fitsWidth(page, 'delete dialog', {
      within: page.getByRole('alertdialog'),
    });
    await page.getByRole('button', { name: 'Cancelar' }).click();
    await expect(page.getByRole('alertdialog')).toHaveCount(0);

    await page.getByRole('link', { name: 'Conta' }).click();
    await expect(
      page.getByRole('heading', { name: 'Sua conta' }),
    ).toBeVisible();
    await fitsWidth(page, 'account');
  });
}

test('UI-02 a dark theme of its own, named fakeSpotify, with no logo or image', async ({
  page,
}) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();

  await expect(page).toHaveTitle('fakeSpotify');
  await expect(page.locator('html')).toHaveClass(/\bdark\b/);
  expect(await page.locator('html').getAttribute('lang')).toBe('pt-BR');
  // The background is dark and the text light: Tailwind's theme from index.css is applied.
  const colors = await page.evaluate(() => {
    const probe = document.createElement('canvas').getContext('2d')!;
    const rgb = (css: string) => {
      probe.fillStyle = css;
      probe.fillRect(0, 0, 1, 1);
      const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
      return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    };
    const body = getComputedStyle(document.body);
    return { background: rgb(body.backgroundColor), text: rgb(body.color) };
  });
  expect(colors.background).toBeLessThan(0.2);
  expect(colors.text).toBeGreaterThan(0.8);
  // Its own name, written out; no image or logo of any product.
  await expect(page.getByText('fakeSpotify').first()).toBeVisible();
  await expect(page.locator('img, picture, link[rel~="icon"]')).toHaveCount(0);
});
