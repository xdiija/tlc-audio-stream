# Accounts Design

**Spec**: `.specs/features/accounts/spec.md`
**Status**: Draft
**Reviewed**: review.md

---

## Architecture Overview

`@nestjs/authentication` does the security work: hashing, JWT, refresh-token rotation, the email-token flows and the global guard. The app adds the parts the package leaves out: the `User` table, three Prisma stores, the handlers that look up users and send mail, and the routes. The user chose stores in Postgres through Prisma over Redis ("Stores no Postgres via Prisma (Recommended)", 2026-12-29).

```mermaid
sequenceDiagram
    participant C as Client
    participant TG as IpThrottlerGuard (APP_GUARD)
    participant AG as AuthenticationGuard (module, global)
    participant RG as AccountThrottlerGuard (route)
    participant Ctl as AuthController / MeController
    participant S as AccountService (core)
    participant P as @nestjs/authentication services
    participant DB as Postgres (Prisma)
    participant M as Mailer (SMTP)
    C->>TG: request
    TG->>AG: under 100/min per IP
    AG->>AG: @Public()? else JwtAuth.validate(sub) -> UserRepository
    AG->>RG: req.user set
    RG->>Ctl: under 5/15 min per email-or-user + IP
    Ctl->>S: signup / login / changePassword / deleteAccount
    S->>P: PasswordHasher, TokenService
    P->>DB: Prisma stores (RefreshToken, EmailToken, ResetCode)
    P->>M: handlers send verification / reset mail
```

Guard order is fixed by Nest: global guards (`APP_GUARD` throttler, then the module's `AuthenticationGuard`), then route guards. Both run before interceptors, so multer never stores a file for a request the guards refuse (AUTH-16, VER-05). The spike showed that a global `ThrottlerGuard` runs before `req.user` exists and a route-level one sees it.

---

## Code Reuse Analysis

### Existing Components to Leverage

| Component | Location | How to Use |
| --- | --- | --- |
| `BaseEntity`, `createNew`/`createFrom` pattern | `src/core/entity/base.entity.ts`, `track.entity.ts` | `UserEntity` follows it; `createNew` validates email and name like `TrackEntity.checkText` |
| `DomainException` | `src/core/exception/domain.exception.ts` | Base of the new account exceptions; controllers map them to HTTP, like `TrackController` |
| `RestResponseInterceptor` | `src/http/rest/interceptor/rest-response.interceptor.ts` | Strips response bodies to `UserResponseDto` / `TokensResponseDto`: a `passwordHash` field can never leave (SEC-01) |
| `PrismaService` | `src/persistence/prisma/prisma.service.ts` | Used by `UserRepository` and the three stores |
| `ConfigModule` (global) | `src/app.module.ts` | `forRootAsync` of the auth and mail modules read `JWT_SECRET`, `FRONTEND_URL`, `SMTP_*`, `MAIL_FROM` |
| `PasswordHasher`, `TokenService`, `EmailVerificationService`, `PasswordResetService`, `JwtBearerProvider`, `@Public`, `@Authenticate`, `@CurrentUser` | `@nestjs/authentication` | All hashing, tokens, links and codes (External behavior rows) |
| `authenticationStoreContract()` | `@nestjs/authentication/testing` | The store tests: each Prisma store runs the package's own contract cases, races included (`concurrent: true`) |
| `ThrottlerModule`, `ThrottlerGuard`, `getStorageToken()` | `@nestjs/throttler` | Two guard subclasses; tests swap in a fresh storage between cases |
| `Mailer`, `SmtpTransport`, `InMemoryMailTransport`, `html` | `@nestjs/mail` | SMTP in the app; the in-memory transport overrides the `MailTransport` provider in tests |

### Integration Points

| System | Integration Method |
| --- | --- |
| `TrackController`, `MediaPlayerController` | `@Authenticate({ verifiedEmail: true })` on each class (VER-05). The guard then covers AUTH-16 |
| Existing e2e specs (`track-upload`, `audio-streaming`) | Send a verified user's bearer token from a shared helper; their assertions stay as they are |
| Database | New migration `accounts`: `User`, `RefreshToken`, `RevokedRefreshFamily`, `EmailToken`, `ResetCode`. `Track` is untouched (ownership is `user-library`) |
| `docker-compose.yml` | New `mailpit` service, `axllent/mailpit`, ports `1025` and `8025` (MAIL-02) |
| `.env.example`, `vitest.config*.ts` | New variables; the vitest configs set test values in `test.env`, so tests never need `.env` |
| Observe | `redaction.keys` gains `password`, `currentPassword`, `newPassword`, `passwordHash`; request-body capture stays off (its default) |

---

## Components

### UserEntity

- **Purpose**: An account and its rules: email and name normalization and bounds (AUTH-02, AUTH-04, AUTH-06), password bounds (AUTH-03).
- **Location**: `src/core/entity/user.entity.ts`
- **Interfaces**:
  - `static createNew({ email, name, passwordHash }): UserEntity`. Throws `InvalidAccountException`; email is trimmed and lowercased, name trimmed.
  - `static normalizeEmail(email: unknown): string`. Returns `email.trim().normalize('NFC').toLowerCase()`, the package's own normalization (`account/email.util.js`), which `findUser` and `markVerified` receive. Throws `InvalidAccountException` unless it is a string that is a valid address of at most 254 characters after normalization. Signup, forgot and reset-code use it, and login uses it as described under `AccountService.login`.
  - `static checkPassword(password: unknown): string`. Throws `InvalidAccountException` unless it is a string of 8 to 128 characters (not trimmed). It is called before any hash or token work.
  - `static createFrom(row): UserEntity`, `serialize(): { id, email, name, emailVerified, createdAt }`. The hash stays in a private field with a getter used only by the service, and `serialize()` never includes it.
- **Dependencies**: none
- **Reuses**: `BaseEntity`

The email check is a single regex, `^[^\s@]+@[^\s@]+\.[^\s@]+$`, plus the length bound. It matches what `PasswordResetService` treats as "well-formed" closely enough for PWD-01 (unit-tested against the same list of inputs).

### AccountService

- **Purpose**: The account use cases, with no HTTP.
- **Location**: `src/core/service/account.service.ts`
- **Interfaces**:
  - `signup({ email, password, name }): Promise<{ user, tokens }>`. Order: check the password (AUTH-03), then `createNew` (AUTH-02/04), then `findByEmail` (409 when found, AUTH-05), then hash, then `create`. A unique violation (P2002) from a race also becomes `EmailAlreadyRegisteredException`. Then `emailVerification.send(user)` runs. The handler's `send` starts `AccountMailer.sendVerification` without awaiting it and logs a failure with the user id, so neither signup nor resend waits on SMTP. Then `tokens.issue(id)`.
  - `login({ email, password }): Promise<TokenPair>`. Unknown email and wrong password both throw `InvalidCredentialsException` (AUTH-09). An email that fails `normalizeEmail`, or a non-string password, counts as an unknown email: no 400. `hasher.verify(password, user?.passwordHash)` always runs (with `undefined` when there is no user, and with `''` for a non-string password). After success, `needsRehash()` makes it update the hash.
  - `changePassword(userId, { currentPassword, newPassword }): Promise<TokenPair>`. Order: `checkPassword(newPassword)`, verify current (`WrongCurrentPasswordException`, PWD-09), hash, `updatePasswordHash`, `tokens.revokeAll(userId)`, then `tokens.issue(userId)`. The revoke comes before the issue so the new pair survives (PWD-08).
  - `deleteAccount(userId, password): Promise<void>`. Verify (`WrongCurrentPasswordException`, ACC-02), `tokens.revokeAll(userId)`, `userRepository.delete(userId)`, which deletes the user with its refresh tokens and email tokens in one transaction, and `JwtAuth.validate` then returns `null` (ACC-01).
  - `resendVerification(user): Promise<void>`. Throws `EmailAlreadyVerifiedException` when verified (VER-04), else calls `emailVerification.send`.
- **Dependencies**: `UserRepository`, `PasswordHasher`, `TokenService`, `EmailVerificationService`
- **Reuses**: the service pattern of `TrackManagementService`

The package services are injected into a core service. The core layer depends on their TypeScript types only, the same way `TrackManagementService` depends on `AudioMetadataService`.

### Exceptions

- **Location**: `src/core/exception/`
- **Classes**: `InvalidAccountException` (400), `EmailAlreadyRegisteredException` (409, AUTH-05 message), `InvalidCredentialsException` (401, AUTH-09 message), `WrongCurrentPasswordException` (403, PWD-09 message), `EmailAlreadyVerifiedException` (409, VER-04 message), `InvalidEmailTokenException` (400, VER-03/PWD-04 message). Each extends `DomainException`, and the controllers map each one to its HTTP exception.

### AuthController and MeController

- **Purpose**: The routes of the spec.
- **Location**: `src/http/rest/controller/auth.controller.ts` (`/auth/*`), `src/http/rest/controller/me.controller.ts` (`/me`)
- **Interfaces**:
  - `AuthController`:
    - `@Public()` on `signup`, `login`, `refresh`, `verifyEmail`, `forgot`, `reset`, `resetCode`. This is exactly AUTH-13's list.
    - `logout` and `resendVerification` are not public.
    - `@UseGuards(AccountThrottlerGuard)` on `login`, `forgot`, `resetCode` and `resendVerification` (LIM-01).
  - `refresh` calls `TokenService.refresh()`. It maps `RefreshTokenError` to 401, and so does `TokenService` already.
  - `logout` calls `TokenService.revoke(refreshToken)` and returns 204.
  - `verifyEmail` calls `EmailVerificationService.verify(token)`. A `null` result throws `InvalidEmailTokenException`; otherwise it answers `{ emailVerified: true }`.
  - `forgot` calls `UserEntity.normalizeEmail`, then `PasswordResetService.request(email)`, and answers 202 with `{}`.
  - `reset` calls `UserEntity.checkPassword` first (PWD-05), then `PasswordResetService.reset(token, password)`. A `null` result means 400 `InvalidEmailTokenException`.
  - `resetCode` does the same with `resetWithCode(email, code, password)`. A `PasswordResetError` (`not_this_browser`, spike: 401) is mapped to the same 400 (PWD-04).
  - `MeController`:
    - `GET /me` returns `@CurrentUser()`, serialized.
    - `PUT /me/password` calls `changePassword(user.id, body)`.
    - `DELETE /me` calls `deleteAccount(user.id, body.password)` and returns 204.
    - No route reads an id from the path or the body (SEC-03).
- **Dependencies**: `AccountService`, `TokenService`, `EmailVerificationService`, `PasswordResetService`
- **Reuses**: `RestResponseInterceptor` with `UserResponseDto`, `TokensResponseDto` and `SignupResponseDto` (`src/http/rest/dto/response/`)

### Authentication glue (`src/auth/`)

- **Purpose**: Wiring for the package and the throttler. It is the only place that knows the package's handler and registry API.
- **Location**: `src/auth/`
- **Files**:
  - `auth.config.ts`: `createAuthenticationOptions(config)` returns:
    - `accessToken: { key: JWT_SECRET, issuer: 'fakespotify', audience: 'fakespotify', ttl: '15m' }`
    - `refreshToken: { ttl: '30d', absoluteTtl: '30d' }`
    - `emailVerification: { url: FRONTEND_URL + '/verify-email' }`
    - `passwordReset: { url: FRONTEND_URL + '/reset-password', code: true }`
    - `session: { trustedOrigins: [FRONTEND_URL] }`
    - `password: { logN }`, set only when `AUTH_PASSWORD_LOG_N` is given (tests: 10)
    - `allowInMemoryStorage: false`
  - `jwt-auth.provider.ts`: `JwtAuth extends JwtBearerProvider<AuthUser>`. Its `validate({ sub })` calls `userRepository.findById(sub)`, which returns the serialized user or `null`, so a deleted user's token fails (ACC-01). The user is read on every request, which makes verification take effect at once (VER-02, then VER-05).
  - `email-verification.handler.ts`:
    - `send(link)` mails the link.
    - `markVerified(userId, email)` is one `updateMany({ where: { id, email }, data: { emailVerifiedAt: now } })` and returns `count === 1`.
    - `isVerified` keeps the default, `user.emailVerified === true`.
  - `password-reset.handler.ts`:
    - `findUser(email)` returns `{ id, email, passwordHash }` or `null`.
    - `send(link)` mails the link and the code.
    - `updatePassword(id, hash)`.
  - `auth-storage.registrar.ts`: an `@Injectable()` whose **constructor** injects `AuthenticationStorage` and the three Prisma stores and calls `registerSource({ refreshTokens, emailTokens, magicLinkCodes, sessions: new InMemorySessionStore() })`. It must be the constructor: `AuthenticationModule.onModuleInit` locks the storage before `AppModule`'s own hooks run, and a later `registerSource` throws (package `storage/authentication.storage.d.ts`: "Call it from the constructor of a singleton provider"). `sessions` is required because `passwordReset` uses the `sessions` contract (`CONTRACTS_BY_FEATURE.passwordReset: ['sessions', 'emailTokens']`), and with `NODE_ENV=production` a missing source refuses startup. The app never creates a session, so the package's `InMemorySessionStore`, registered explicitly, is enough. A boot test compiles `AppModule` with `NODE_ENV=production` and checks that it initializes.
  - `throttler.config.ts`: two throttlers.
    - `default` (`ttl: 60_000, limit: 100`), with a `generateKey` that drops the route, so the count is per IP across the whole API (spike: the default key is per route).
    - `account` (`ttl: 900_000, limit: 5`), keyed per route.
  - `ip-throttler.guard.ts`: `IpThrottlerGuard extends ThrottlerGuard`, registered as `APP_GUARD`. `handleRequest` skips the `account` throttler (spike).
  - `account-throttler.guard.ts`: `AccountThrottlerGuard extends ThrottlerGuard`, a route guard. `handleRequest` skips `default`. `getTracker(req)` returns `<subject>:${req.ip}` (spike: 6th call 429). On `resendVerification` the subject is `req.user.id`. On the public routes it is `UserEntity.normalizeEmail(req.body.email)` when `typeof req.body?.email === 'string'` and normalization succeeds, the raw lowercased string when it is a string that fails, and the fixed `'-'` otherwise (no body, a non-JSON body, a non-string email). It never throws, so a bad body still reaches validation and gets its 400 or 401.
- **Dependencies**: `@nestjs/authentication`, `@nestjs/throttler`, `UserRepository`, `AccountMailer`

The global guard order is fixed. `ThrottlerModule` and `AuthenticationModule` are imported in `AppModule`, and `IpThrottlerGuard` is listed in `providers` as `APP_GUARD`. The spike ran this same arrangement.

### AccountMailer (`src/mail/`)

- **Purpose**: Builds and sends the two account emails.
- **Location**: `src/mail/account.mailer.ts`, `src/mail/mail.config.ts`
- **Interfaces**:
  - `sendVerification({ email, url, expiresAt })`
  - `sendPasswordReset({ email, url, code, expiresAt })`

  Each sends plain text plus HTML built with `@nestjs/mail`'s `html` template tag, which escapes the HTML. The text holds the link, and for a reset also the code (VER-01, PWD-01). Subjects and text are in Portuguese (MAIL-03).
- `mail.config.ts`: `createMailOptions(config)` builds the transport and sender:
  - transport: `new SmtpTransport({ host: SMTP_HOST, port: SMTP_PORT, auth: SMTP_USER ? { user, pass } : undefined })`. `startTls` stays unset: the package picks `opportunistic` for localhost (Mailpit) and `required` everywhere else, so production mail cannot be downgraded to plaintext;
  - `from: MAIL_FROM` (MAIL-01).
- **Dependencies**: `Mailer`

### UserRepository

- **Purpose**: Maps `User` rows to `UserEntity` and the serialized `AuthUser`.
- **Location**: `src/persistence/repository/user.repository.ts`
- **Interfaces**: `create(entity)`, `findById(id): AuthUser | null`, `findByEmail(email): UserEntity | null`, `updatePasswordHash(id, hash)`, `markVerified(id, email): boolean`, `delete(id)`, `clear()` (tests).

### Prisma stores (`src/persistence/auth-store/`)

Each store is an `@Injectable()` on `PrismaService`, with a constructor argument `maxPending` (default 10 000 rows per store; the contract test uses a small one). Each store runs the package contract against the dev database, naming its own contract, because by default the suite expects six stores and never checks `magicLinkCodes`:

- `authenticationStoreContract(() => ({ refreshTokens: store }), { contracts: ['refreshTokens'], concurrent: true })`
- `authenticationStoreContract(() => ({ emailTokens: store }), { contracts: ['emailTokens'], concurrent: true, maxPending: 5 })`
- `authenticationStoreContract(() => ({ magicLinkCodes: store }), { contracts: ['magicLinkCodes'], concurrent: true, codePurposes: true, maxPending: 5 })`

Atomic steps:

- **`PrismaRefreshTokenStore`**:
  - `markRefreshTokenUsed` is `updateMany({ where: { id, usedAt: null }, data: { usedAt } })` and returns `count === 1`.
  - `revokeRefreshTokenFamily` is an upsert into `RevokedRefreshFamily`.
  - `isRefreshTokenFamilyRevoked` looks the family up in that table.
  - `revokeUserRefreshTokens` inserts every distinct `familyId` of the user with `skipDuplicates`.
  - `saveRefreshToken` inserts, then deletes the tokens and revocations whose `familyExpiresAt` has passed.
  - Optional fields come back as `undefined`, never `null`.
- **`PrismaEmailTokenStore`**:
  - `consumeEmailToken` is `delete({ where: { id, purpose } })`, a unique filter plus a non-unique one. `P2025` returns `undefined`.
  - `saveEmailToken` inserts, then deletes the rows whose `expiresAt <= createdAt` of the new one, then, past `maxPending` rows, deletes those that expire first (the contract's bound).
- **`PrismaResetCodeStore`** (the `magicLinkCodes` source):
  - `attemptMagicLinkCodes` is one `$queryRaw` statement, `UPDATE "ResetCode" SET attempts = attempts + 1 WHERE key = $1 RETURNING *`.
  - `saveMagicLinkCode` inserts, then deletes the expired rows, then, past `maxPending` rows, deletes those that expire first, then counts by `email` and `purpose` (`IS NULL` when absent), then deletes the new row again when over `maxPerEmail`.

---

## Data Models

```prisma
model User {
  id              String    @id @default(uuid())
  email           String    @unique            // stored trimmed + lowercased (AUTH-06)
  name            String
  passwordHash    String
  emailVerifiedAt DateTime?
  createdAt       DateTime  @default(now())
  updatedAt       DateTime  @updatedAt
}

model RefreshToken {
  id              String    @id                // SHA-256 of the token, from the package
  familyId        String
  userId          String                       // no foreign key: see below
  createdAt       DateTime
  expiresAt       DateTime
  familyExpiresAt DateTime
  usedAt          DateTime?
  claims          Json?
  @@index([userId])
  @@index([familyId])
}

model RevokedRefreshFamily {
  familyId        String    @id
  familyExpiresAt DateTime?                    // for clean-up; null when revoked before any token of it was seen
  revokedAt       DateTime  @default(now())
}

model EmailToken {
  id          String   @id                     // SHA-256 of the token
  purpose     String                           // 'password-reset' | 'email-verification'
  userId      String                           // no foreign key: see below
  email       String
  fingerprint String?
  createdAt   DateTime
  expiresAt   DateTime
  @@index([userId, purpose])
}

model ResetCode {
  id        String   @id
  key       String
  hash      String
  linkId    String
  purpose   String?
  email     String
  attempts  Int
  createdAt DateTime
  expiresAt DateTime
  @@index([key])
  @@index([email, purpose])
}
```

The store tables carry `userId` with no foreign key to `User`: `authenticationStoreContract()` saves records for ids like `user-<uuid>` that are no users (found in S1, `@nestjs/authentication/dist/testing/index.js` `uid()`). `UserRepository.delete(id)` therefore deletes the user, its `RefreshToken` rows and its `EmailToken` rows in one transaction (ACC-01), instead of a cascade.

`AuthUser` (what `validate()` returns and `@CurrentUser()` injects) is `{ id, email, name, emailVerified: boolean, createdAt }`. It has no hash, so the hash can never be handed to the controllers.

---

## Error Handling

- Every input check (AUTH-02/03/04) runs before hashing, before a token is touched, and before any write. A reset whose password fails AUTH-03 never reaches the package, so the link stays usable (PWD-05).
- A mail failure never fails or delays a request. `EmailVerificationHandler.send` and `PasswordResetHandler.send` start the mail without awaiting it, and log a failure with the user id, never the address or a token. The user can resend. `PasswordResetService.request()` already returns before the lookup. The Mailer keeps its retries (3 attempts), because they now run off the request path. `onModuleDestroy` of `AccountMailer` awaits the sends still in flight, so a test or a shutdown never cuts one off.
- `RefreshTokenError` and `AuthenticationError` from the package keep the package's own 401/403 bodies (External behavior), except `PasswordResetError`, which is mapped to 400 (PWD-04).

---

## Must never

| # | Mechanism |
| --- | --- |
| N1 | Only `PasswordHasher` output is written to `User.passwordHash` (AUTH-07). Every route answers through `RestResponseInterceptor` with a DTO that has no hash field. `AuthUser` has no hash, so `@CurrentUser()` cannot leak it. No log line takes a request body. Observe `redaction.keys` masks `password`, `currentPassword`, `newPassword` and `passwordHash`, and its body capture stays off. SEC-01 scans every response body of the e2e suite for the password and `$scrypt$`. SEC-02 spies on `Logger` and `console` during the suite. |
| N2 | Every `/me` route and `logout`/`resend` takes the user only from `@CurrentUser()`, which comes from the verified token's `sub`. No DTO has an id field (SEC-03). The e2e uses two users and checks that A's actions never change B. |
| N3 | Refresh-token rotation and reuse detection are the package's (`markRefreshTokenUsed` is one conditional `updateMany`). `revokeAll` runs on change, reset and delete. `UserRepository.delete` removes the user's tokens in the same transaction. Email tokens are consumed by one atomic `delete`. Expiry is the package's check against the stored `expiresAt`. The store contract tests prove the atomic steps. |
| N4 | `@Authenticate({ verifiedEmail: true })` on `TrackController` and `MediaPlayerController`. `JwtAuth.validate` reads `emailVerified` from the database on each request. Guards run before multer, so nothing is stored (VER-05). |

---

## Risks & Concerns

| Concern | Location (file:line) | Impact | Mitigation |
| --- | --- | --- | --- |
| A browser `<audio src>` cannot send a bearer header, so `GET /stream` becomes unusable from a plain `<audio>` tag | `src/http/rest/controller/media-player.controller.ts` | No web player until `user-library` | Accepted for this feature (Q7). `user-library` adds a short signed stream URL |
| The throttler counts in process memory | `src/auth/throttler.config.ts` | With several instances, each counts alone | Single instance today. A Redis storage is a later change |
| The e2e suite shares one throttler storage, so 100/min per IP could trip unrelated tests | `src/__test__/*` | Flaky 429s | Every e2e file overrides `getStorageToken()` with `ResettableThrottlerStorage` (`src/__test__/support/throttler.ts`) and resets it between tests. Clearing `storage` is not enough: `ThrottlerStorageService` keeps the hits in a second, private map (found in S8) |
| Existing e2e files use fake timers set to 2023-01-01, while JWT `exp` uses `Date.now()` | `src/__test__/track-upload.e2e-spec.ts:44` | None if tokens are issued inside the fake clock | The auth helper issues tokens after the fake clock is set. Expiry tests advance the fake clock |
| The `__Host-password_reset_tx` cookie is `Secure`. Browsers accept it on `http://localhost` and supertest sends it as given, but a non-localhost HTTP origin would drop it | package option `passwordReset.cookie` | Code reset fails outside HTTPS or localhost | Documented in README. Production runs on HTTPS |
| The code flow refuses another origin unless it is in `session.trustedOrigins` | package `PasswordResetService.request` comment | A front on another origin gets 403 | `trustedOrigins: [FRONTEND_URL]` |
| `JWT_SECRET` shorter than 32 bytes refuses startup | package README | App fails to boot | `.env.example` shows `openssl rand -base64 32`. Test configs set a 40-char value |
| Scrypt at the default `logN 17` costs about 128 MiB per hash and makes tests slow | `PasswordHasher` | Slow suite | `AUTH_PASSWORD_LOG_N=10` in the vitest configs only |

---

## Tech Decisions

| Decision | Choice | Rationale |
| --- | --- | --- |
| Where package glue lives | `src/auth/` (provider, handlers, registrar, throttler) and `src/mail/` | Keeps `core/` free of the package's handler API. `persistence/auth-store/` holds the Prisma stores, next to the repositories |
| Refresh family lifetime | `refreshToken.absoluteTtl: '30d'` | Q5 says 30 days. With the default 90d, a rotating family would outlive it (AUTH-15) |
| Throttle keys | IP limit global across routes; account limit per route | Q15 counts 100 per IP across the API, and each email route has its own 5 |
| Verification state | `emailVerifiedAt DateTime?` rather than a boolean | Keeps when it happened. `emailVerified` is derived |
| Env for tests | `test.env` in both vitest configs | Tests never read a developer's `.env` |
