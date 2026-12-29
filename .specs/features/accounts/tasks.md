# Accounts Tasks

**Approved**: 2026-12-29 - user: "aprovado, pode seguir para a implementação"
**Slice gate**: `yarn vitest run --reporter=verbose; yarn vitest run --config ./vitest.config.e2e.ts --reporter=verbose`
**Run unit**: `yarn vitest run --reporter=verbose`
**Run e2e**: `yarn vitest run --config ./vitest.config.e2e.ts --reporter=verbose`
**Build**: `yarn build; yarn tsc --noEmit -p tsconfig.json; yarn lint; yarn test; yarn test:e2e`

Before any e2e run: `docker compose up -d db` and `yarn prisma migrate deploy` (STATE.md `## Testing`).

## Slices

- [x] **S1** Sign up and read `/me`; the global guard protects the track routes - AUTH-01, AUTH-06, AUTH-07, AUTH-13, AUTH-14, AUTH-16
  Where:
  - Dependencies: `@nestjs/authentication@1.1.0`, `@nestjs/throttler@6.8.0` (installed now, wired in S8), `@nestjs/mail@1.0.1` (wired in S5).
  - Migration `accounts`: `User`, `RefreshToken`, `RevokedRefreshFamily`.
  - Core: `src/core/entity/user.entity.ts`, `src/core/service/account.service.ts` (`signup`), the exceptions.
  - Auth glue: `src/auth/{auth.config,jwt-auth.provider,auth-storage.registrar}.ts`.
  - Persistence: `src/persistence/repository/user.repository.ts`, `src/persistence/auth-store/prisma-refresh-token.store.ts` with its contract test.
  - HTTP: `auth.controller.ts` (`signup`), `me.controller.ts` (`GET /me`), the response DTOs.
  - Config: `JWT_SECRET`, `FRONTEND_URL` and `AUTH_PASSWORD_LOG_N` in `.env.example` and in `test.env` of both vitest configs.
  - Shared e2e helper `src/__test__/support/auth.ts`.
  - `track-upload` and `audio-streaming` e2e send the helper's bearer token.
  Gate also runs: `yarn vitest run --config ./vitest.config.e2e.ts src/__test__/track-upload.e2e-spec.ts src/__test__/audio-streaming.e2e-spec.ts --reporter=verbose`
- [x] **S2** Sign-up validation and duplicate email - AUTH-02, AUTH-03, AUTH-04, AUTH-05
  Where: `UserEntity.normalizeEmail` and `checkPassword`. The P2002 race maps to 409.
- [x] **S3** Log in, token lifetimes - AUTH-08, AUTH-09, AUTH-15
  Where: `AccountService.login` (a malformed email counts as unknown, `needsRehash`), `POST /auth/login`. `refreshToken.absoluteTtl: '30d'`.
- [x] **S4** Refresh and logout - AUTH-10, AUTH-11, AUTH-12, AUTH-17
  Where: `POST /auth/refresh`, `POST /auth/logout`.
- [x] **S5** Email verification, SMTP and Mailpit - VER-01, VER-02, VER-03, VER-04, VER-05, MAIL-01, MAIL-02
  Where:
  - Migration `email_tokens`: `EmailToken`.
  - `src/persistence/auth-store/prisma-email-token.store.ts` with its contract test (`maxPending: 5`).
  - `src/auth/email-verification.handler.ts`.
  - `src/mail/{mail.config,account.mailer}.ts`: the verification email in Portuguese, and in-flight sends drained on shutdown.
  - `@Authenticate({ verifiedEmail: true })` on `TrackController` and `MediaPlayerController`.
  - `mailpit` service in `docker-compose.yml`; `SMTP_*` and `MAIL_FROM` in `.env.example` and in `test.env`.
  - e2e overrides `MailTransport` with `InMemoryMailTransport`.
  - The auth helper now verifies its user.
  Gate also runs: the same `track-upload` / `audio-streaming` line as S1.
- [x] **S6** Password reset by link and by code - PWD-01, PWD-02, PWD-03, PWD-04, PWD-05, PWD-06, PWD-07, MAIL-03
  Where:
  - Migration `reset_codes`: `ResetCode`.
  - `src/persistence/auth-store/prisma-reset-code.store.ts` with its contract test (`codePurposes: true`, `maxPending: 5`).
  - `src/auth/password-reset.handler.ts`.
  - The reset email in Portuguese.
  - The registrar adds `magicLinkCodes`.
  - `PasswordResetError` maps to 400.
- [x] **S7** Change password and delete the account - PWD-08, PWD-09, ACC-01, ACC-02
  Where: `AccountService.changePassword`, `deleteAccount`; `PUT /me/password`, `DELETE /me`.
- [x] **S8** Attempt limits - LIM-01, LIM-02
  Where:
  - `src/auth/{throttler.config,ip-throttler.guard,account-throttler.guard}.ts`.
  - `IpThrottlerGuard` as `APP_GUARD`.
  - `AccountThrottlerGuard` on `login`, `forgot`, `resetCode` and `resendVerification`.
  - Every e2e file resets a `ResettableThrottlerStorage` between tests.
  Gate also runs: the whole e2e suite (every file now shares the IP limit).
- [x] **S9** Nothing leaks, nobody acts as another; production boot - SEC-01, SEC-02, SEC-03
  Where:
  - `src/__test__/account-security.e2e-spec.ts`: every route of the spec, with two users. It scans each body for the password and `$scrypt$`, and spies on `Logger` and `console`.
  - Observe `redaction.keys`.
  - A boot test with `NODE_ENV=production` (design R2).
  - `AGENTS.md` and `README.md` describe accounts.

## Handoff

**Settled mid-build:** none
**Dispatched:** Verifier at befce59 (2026-12-29) - returned
**Walked:** none
