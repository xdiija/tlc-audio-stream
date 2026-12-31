import { randomInt } from 'node:crypto';
import { test as base, expect } from '@playwright/test';
import { API } from './support';

/**
 * Every test talks to the API from its own client address, so the API's 100 requests a minute per
 * IP (LIM-02) count each test apart instead of the whole suite from 127.0.0.1. The API trusts
 * `X-Forwarded-For` only from loopback (`TRUST_PROXY=loopback` in playwright.config.ts).
 */
export const test = base.extend<{ clientIp: string }>({
  // Playwright reads a fixture's dependencies from its first parameter's pattern: none here.
  // oxlint-disable-next-line no-empty-pattern
  clientIp: async ({}, use) => {
    await use(`10.${randomInt(256)}.${randomInt(256)}.${randomInt(1, 255)}`);
  },
  context: async ({ context, clientIp }, use) => {
    // Added below CORS: the page's own requests carry no such header.
    await context.route(`${API}/**`, (route) =>
      route.continue({
        headers: { ...route.request().headers(), 'x-forwarded-for': clientIp },
      }),
    );
    await use(context);
  },
  request: async ({ playwright, clientIp }, use) => {
    const request = await playwright.request.newContext({
      extraHTTPHeaders: { 'x-forwarded-for': clientIp },
    });
    await use(request);
    await request.dispose();
  },
});

export { expect };
