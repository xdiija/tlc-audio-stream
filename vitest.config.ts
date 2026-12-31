import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Resolves the path aliases declared in tsconfig.json, including the ones
  // added by `nest g library`. Requires Vite 8, which ships this option.
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    // Tests never read a developer's .env for these.
    env: {
      JWT_SECRET: 'test-secret-that-is-at-least-32-bytes-long',
      FRONTEND_URL: 'http://localhost:5173',
      API_URL: 'http://api.test',
      MEDIA_LINK_SECRET: 'test-media-link-secret-at-least-32-characters',
      AUTH_PASSWORD_LOG_N: '10',
      // Overridden by an InMemoryMailTransport in the e2e tests: nothing is sent.
      SMTP_HOST: 'localhost',
      SMTP_PORT: '1025',
      MAIL_FROM: 'fakeSpotify <no-reply@fakespotify.local>',
    },
    include: ['**/*.spec.ts'],
    // The front-end (`web/`) has its own Vitest and Playwright.
    exclude: ['**/node_modules/**', 'web/**'],
  },
});
