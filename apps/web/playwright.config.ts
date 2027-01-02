import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';

/** A file in the API's test/fixtures/, as an absolute path. */
const fixture = (name: string) =>
  fileURLToPath(new URL(`../apps/api/test/fixtures/${name}`, import.meta.url));

// Browser e2e against the real API (port 3000, its .env, `docker compose up -d`) and Vite (5173).
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'cd ../apps/api && yarn build && node dist/main.js',
      url: 'http://localhost:3000/me',
      // `/me` answers 401 without a token: the API is up.
      reuseExistingServer: true,
      timeout: 180_000,
      env: {
        FRONTEND_URL: 'http://localhost:5173',
        API_URL: 'http://localhost:3000',
        // e2e/test.ts gives every test its own X-Forwarded-For (its own per-IP budget).
        TRUST_PROXY: 'loopback',
        // Imports never reach YouTube: the fake yt-dlp streams sample.mp3 (IMPW).
        YT_DLP_PATH: fixture('bin/fake-yt-dlp.mjs'),
        FFMPEG_PATH: fixture('bin/fake-ffmpeg.mjs'),
        FAKE_AUDIO: fixture('sample.mp3'),
      },
    },
    {
      command: 'yarn dev',
      url: 'http://localhost:5173',
      reuseExistingServer: true,
      env: { VITE_API_URL: 'http://localhost:3000' },
    },
  ],
});
