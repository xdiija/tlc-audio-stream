# AGENTS.md

## NestJS

This app's version of NestJS is likely newer than what you know. https://docs.nestjs.com/llms.txt indexes its documentation, with a markdown page per chapter.

Nest has first-party packages for these, so check them before adding another library or writing your own:

- Databases: [`@nestjs/typeorm`](https://docs.nestjs.com/data/typeorm.md), [`@nestjs/drizzle`](https://docs.nestjs.com/data/drizzle.md), [`@nestjs/mongoose`](https://docs.nestjs.com/data/mongodb.md), [`@nestjs/sequelize`](https://docs.nestjs.com/data/sequelize.md).
- OpenAPI: [`@nestjs/swagger`](https://docs.nestjs.com/openapi/introduction.md). GraphQL: [`@nestjs/graphql`](https://docs.nestjs.com/graphql/quick-start.md). WebSockets: [`@nestjs/websockets`](https://docs.nestjs.com/websockets/gateways.md). Microservices: [`@nestjs/microservices`](https://docs.nestjs.com/microservices/basics.md).
- Sign-in: [`@nestjs/authentication`](https://docs.nestjs.com/security/authentication.md). Permissions: [`@nestjs/authorization`](https://docs.nestjs.com/security/authorization.md). Rate limiting: [`@nestjs/throttler`](https://docs.nestjs.com/security/rate-limiting.md).
- Configuration: [`@nestjs/config`](https://docs.nestjs.com/application/configuration.md). Caching: [`@nestjs/cache-manager`](https://docs.nestjs.com/data/caching.md). Health checks: [`@nestjs/terminus`](https://docs.nestjs.com/reliability/terminus.md). Events inside the app: [`@nestjs/event-emitter`](https://docs.nestjs.com/application/events.md).
- Email: [`@nestjs/mail`](https://docs.nestjs.com/application/mail.md). Files, S3 included: [`@nestjs/storage`](https://docs.nestjs.com/application/file-storage.md). Translations: [`@nestjs/i18n`](https://docs.nestjs.com/application/i18n.md).
- Retries, timeouts and circuit breakers: [`@nestjs/resilience`](https://docs.nestjs.com/reliability/resilience.md).
- Idempotency keys: [`@nestjs/idempotency`](https://docs.nestjs.com/reliability/idempotency.md). Transactional outbox: [`@nestjs/outbox`](https://docs.nestjs.com/reliability/outbox.md). Sending and receiving webhooks: [`@nestjs/webhooks`](https://docs.nestjs.com/http/webhooks.md).
- Queues: [`@nestjs/bullmq`](https://docs.nestjs.com/application/queues.md). Scheduled jobs: [`@nestjs/schedule`](https://docs.nestjs.com/application/task-scheduling.md).
- Running a scheduled job on one instance, and locks: [`@nestjs/locks`](https://docs.nestjs.com/reliability/locks.md). Processes that take days: [`@nestjs/workflows`](https://docs.nestjs.com/reliability/workflows.md).
- Language models, tools and agents: [`@nestjs/ai`](https://docs.nestjs.com/ai/overview.md). MCP servers: [`@nestjs/mcp`](https://docs.nestjs.com/mcp/overview.md).

Validation works with Zod, Valibot, ArkType or any other Standard Schema library, with no classes or decorator metadata: `StandardSchemaValidationPipe` with `@Body({ schema })` or `@Param('id', { schema })` (https://docs.nestjs.com/application/validation.md). `class-validator` still works, through `ValidationPipe`.

`NodeAdapter` from `@nestjs/platform-node` is the fastest HTTP adapter, ahead of Fastify (https://docs.nestjs.com/http/performance.md).

Nest's packages are ESM only, and this project is ESM too: relative imports end in `.js`, `__dirname` doesn't exist (use `import.meta.dirname`), and tests run on Vitest, so mocks are `vi.fn()`, not `jest.fn()`.

## Monorepo

Yarn workspaces (`"workspaces": ["apps/*"]`), one folder per app (AD-005):

- `apps/api` (workspace `api`): this NestJS app - everything below. It runs with `apps/api` as its working directory, so it reads `apps/api/.env`; `yarn install` generates the Prisma client from `apps/api/database/schema.prisma` (the workspace's `postinstall`).
- `apps/web` (workspace `web`): the React + Vite SPA (TanStack Router and Query, Tailwind, shadcn/ui), typed from the API's OpenAPI document (`apps/web/src/api/openapi.json`, written by `yarn openapi`). Its tests are `*.test.ts(x)` with Vitest and MSW, and `apps/web/e2e/*.spec.ts` with Playwright against the real API.
- The root holds only what both share: `package.json`, `yarn.lock`, `docker-compose.yml` (its MinIO services read `apps/api/.env`), `.prettierrc`, `.specs/`, this file and `README.md`.

Run everything from the root: `yarn build`, `yarn lint`, `yarn test`, `yarn test:e2e`, `yarn start:dev`, `yarn prisma <command>` and `yarn openapi` run in the `api` workspace; the front's are `yarn workspace web dev`, `check`, `test` and `e2e` (ports 3000 and 5173 free: Playwright starts the API, with the fake `yt-dlp`, and Vite).

## Layout

A light take on clean architecture (paths under `apps/api/`):

- `apps/api/src/core/`: business logic, with no HTTP or storage details.
  - `entity/`: domain entities (`User`; `Track` → `Audio`, owned by a `User` through `ownerId`), built with `createNew()` (new) or `createFrom()` (loaded). `TrackEntity.createNew` validates title and artist (non-blank strings, at most 200 characters after `trim()`) and throws `InvalidTrackException`; `TrackEntity.downloadFileName()` is the download's `<artist> - <title>.mp3`, with the characters a file name cannot hold replaced by `_`. `AudioEntity` holds the upload limits (`MAX_AUDIO_BYTES` 50 MB). `UserEntity.normalizeEmail` (trim, NFC, lowercase: the same as `@nestjs/authentication`) is the only way an email is stored or compared; `checkPassword` bounds a password to 8..128 characters.
  - `service/`: use cases (`AccountService`, `TrackManagementService`).
  - `exception/`: domain errors (`DomainException`, `TrackNotFoundException`, `OwnerNotFoundException`, `InvalidTrackException`, `AudioDurationUnreadableException`, and the account ones: `InvalidAccountException`, `EmailAlreadyRegisteredException`, `InvalidCredentialsException`, `WrongCurrentPasswordException`, `EmailAlreadyVerifiedException`, `InvalidEmailTokenException`). Controllers translate them to HTTP errors.
- `apps/api/src/http/http-app.config.ts`: `configureHttpApp(app)`, called by `main.ts` (and by `apps/api/src/__test__/http-edge.e2e-spec.ts`; other e2e files skip it): CORS for `FRONTEND_URL`'s origin only (a one-item list, so `cors` answers only a matching `Origin`), with credentials (the reset-code cookie), and Express's `trust proxy` from `TRUST_PROXY` (`parseTrustProxy`: unset → none, a whole number → hops, else Express's list; `true` throws, since it lets a client pick its IP and dodge the per-IP limits).
- `apps/api/src/http/rest/`: controllers (`controller/`), response DTOs (`dto/response/`), `MediaLinkSigner` (`media/`, the signed links), `RestResponseInterceptor` (validates and strips responses against a DTO), exception filters (`filter/`) and upload rules (`upload/`).
- `apps/api/src/auth/`: glue for `@nestjs/authentication` and `@nestjs/throttler`: the options, `JwtAuth` (loads the user on every request), the email-verification and password-reset handlers, `AuthStorageRegistrar` and the two throttler guards.
- `apps/api/src/mail/`: `AccountMailer` (the account emails, in Portuguese, sent without holding up the request) and the SMTP options.
- `apps/api/src/persistence/`: infrastructure: `prisma/` (client), `repository/` (map Prisma rows to and from entities; services use these, never Prisma directly), `auth-store/` (the Prisma stores `@nestjs/authentication` keeps refresh tokens, email tokens and reset codes in) and `storage/` (MinIO, plus `AudioMetadataService`, which reads the duration of a stored MP3 with `music-metadata`).
- `apps/api/database/`: `schema.prisma` and `migrations/`. After changing the schema, run `yarn prisma migrate dev --name <change>`. A migration that drops data stops for confirmation; in a non-interactive shell use `--create-only`, review the SQL, then `yarn prisma migrate deploy`.
- Tests: unit specs sit next to the file they test (`*.spec.ts`), and e2e specs live in `apps/api/src/__test__/` (`*.e2e-spec.ts`). They share the dev database and run one file at a time, so start it first (`docker compose up -d db`, then `yarn prisma migrate deploy`). Fixtures are in `apps/api/test/fixtures/`.

Entities assign their own fields in their constructors, never with `Object.assign(this, data)` in `BaseEntity`. With the ES2023 target, a subclass's declared fields are reset to `undefined` after `super()` returns.

## Accounts: `@nestjs/authentication`

The module's global guard makes every route require a signed-in user; mark public routes with `@Public()`. `@CurrentUser()` injects the `AuthUser` that `JwtAuth.validate` loaded (no password hash in it). Take the user only from it, never from an id in the request.

- Tokens: `TokenService` issues a 15-minute access token and a 30-day refresh-token family (`absoluteTtl: '30d'`). A revocation ends refresh tokens at once; an access token already issued lives until it expires.
- Stores: register every store in the **constructor** of a provider (`AuthStorageRegistrar`). `AuthenticationModule.onModuleInit` locks the storage before `AppModule`'s hooks run. With `NODE_ENV=production`, startup fails for any contract a feature uses without a registered store (`passwordReset` uses `sessions` too: an explicit `InMemorySessionStore` is enough, since the app creates no sessions).
- A store must pass `authenticationStoreContract()` from `@nestjs/authentication/testing`, with `contracts: [<its own>]` (by default the suite expects six stores) and `concurrent: true`. The store tables have no foreign key to `User`: the contract saves ids that are not users, so `UserRepository.delete` removes a user's tokens itself.
- Atomic steps are single statements: a conditional `updateMany`, `createMany({ skipDuplicates })` (Prisma's `upsert` is not atomic and races), `delete` with a unique filter, `UPDATE … RETURNING`.
- `@Authenticate({ verifiedEmail: true })` guards the track routes (403 `email_unverified`).
- Limits: `IpThrottlerGuard` (`APP_GUARD`, 100/min per IP across routes, before authentication) and `AccountThrottlerGuard` (route guard, 5 per 15 min per email or user and IP). A guard that must see `req.user` has to be a route guard.
- Mail: `SmtpTransport` from `SMTP_*`; leave `startTls` unset (the package requires TLS off localhost). Mailpit (`docker compose up -d`) catches development mail at http://localhost:8025.
- Tests: e2e files override `MailTransport` with an `InMemoryMailTransport` (mail is sent without being awaited: `vi.waitFor` it) and `getStorageToken()` with `ResettableThrottlerStorage`, reset between tests (clearing `ThrottlerStorageService.storage` leaves hits behind). `apps/api/src/__test__/support/auth.ts` signs a verified user up. The vitest configs set `JWT_SECRET`, `FRONTEND_URL`, `SMTP_*` and `AUTH_PASSWORD_LOG_N=10` in `test.env`.

Routes: `POST /auth/signup`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/verify-email`, `/auth/verify-email/resend`, `/auth/password/forgot`, `/auth/password/reset`, `/auth/password/reset-code`; `GET /me`, `PUT /me/password`, `DELETE /me` (see the README for bodies and answers).

## Library: tracks and signed links

Every track has an owner (`Track.userId`, FK to `User`, `ON DELETE CASCADE`). The `/tracks` routes (`POST`, `GET /tracks?page&limit`, `GET /tracks/:id`, `GET /tracks/:id/stream-url`, `GET /tracks/:id/download-url`, `DELETE /tracks/:id`) need a verified user, take the owner from `@CurrentUser()` and pass it into the repository query (`findForOwner`, `listForOwner`, `deleteForOwner`): another user's track is never loaded, and answers the same 404 `"Track not found."` as a missing one. A track is answered as `{ id, title, artist, duration, audio: { id, sizeInKb }, status, failureReason, createdAt, updatedAt }` (`TrackController.toTrackResponse`): `status` is `importing`, `ready` or `failed` (an upload is `ready`), `failureReason` is null unless `failed`, and `duration` and `audio` are null until the track is ready (feature `youtube-import`): no response carries a storage key or MinIO's address. Tracks have no cover (feature `remove-covers`): the `Cover` table was dropped (`drop_covers`, old cover files stay in the bucket), the signer knows only the kinds `s` (stream) and `d` (download), so an old cover link (`k: 'c'`) is a 403.

- Files are reached only by signed links: `MediaLinkSigner` (`apps/api/src/http/rest/media/`) signs `{ trackId, kind, expiry in ms }` with HMAC-SHA256 (`MEDIA_LINK_SECRET`) into `API_URL/media/<payload>.<signature>`, valid 1 hour. `GET /media/:token` (`MediaController`, `@Public()`) checks the token's exact shape before the signature (Node's base64url decoder is lenient), compares base64url text with `timingSafeEqual`, then reads the track on every request (a deleted track is a 404) and serves the file with `MediaStorageService.stream` (`inline`, or `attachment` with the file name for downloads). `@nestjs/storage`'s own signed URLs do not apply: `S3Disk` presigns through MinIO, which would expose it. A bad or expired link is a 403.
- Deleting goes database first, storage second: a track (`deleteForOwner`, one `delete` with the owner in the filter) or an account (`UserRepository.delete`: one transaction that locks the user `FOR UPDATE`, collects the tracks' keys and lets the FK cascade) is gone even when MinIO fails; the keys left behind are logged. An upload whose owner disappeared meanwhile fails the FK (`P2003` → `OwnerNotFoundException`, a 401) and its files are deleted.
- `GET /tracks` counts first and returns an empty page past the end without an `OFFSET`, so any `page` is safe.
- `POST /tracks` (multipart: `audio` (MP3, required), `title`, `artist`; a `cover` file from an older client is still accepted as a field and skipped by `fileFilter` before any byte is stored): `duration` is whole seconds (`Math.round`) and `sizeInKb` is `Math.ceil(bytes / 1024)`.
- Tests: `apps/api/src/__test__/user-library.e2e-spec.ts` saves tracks straight through `TrackRepository` with their files in the `InMemoryDisk`, follows links with no `Authorization` header, and moves `Date` with `vi.useFakeTimers({ toFake: ['Date'] })` (sign in after setting the clock, and stay within the access token's 15 minutes). `signedInUser()` in `support/auth.ts` returns the agent and the user.

## YouTube import

`POST /tracks/import` (`{ url, title?, artist? }`) answers 202 with the track `importing`. `YoutubeImportService` (`apps/api/src/core/service/`) then runs the import in this process (AD-008: one instance only) and ends the track `ready` or `failed` with a `failureReason`. The database row is the truth: every write that ends an import is conditional on the row still being `importing` (`TrackRepository.completeImport`, `failImport`), so a delete wins over an import that finishes later.

- `parseYoutubeVideoId` (`apps/api/src/core/entity/youtube-video.ts`) allow-lists the hosts and paths. The `YoutubeSource` port (`apps/api/src/core/port/`) takes only the checked id, never a URL.
- `YtDlpYoutubeSource` (`apps/api/src/youtube/`) spawns `yt-dlp` piped into `ffmpeg` (128 kbit/s MP3) with no shell and `--ignore-config`. The MP3 streams into MinIO through `MediaStorageService.put`, never to the local disk. `classifyYtDlpError` reads `unavailable` from yt-dlp's error text, and unknown text is `source_error`. `YT_DLP_PATH` and `FFMPEG_PATH` locate the programs, and Node (`process.execPath`) is yt-dlp's JavaScript runtime.
- Tests never reach YouTube. The e2e tests override `YoutubeSource` with `FakeYoutubeSource` (`apps/api/src/__test__/support/youtube.ts`: scripted per video id, `hold: true` keeps a job open until `release()`), and wait for a status with `vi.waitFor`. The source's own spec runs the fake executables in `apps/api/test/fixtures/bin/`.

## File storage: MinIO

Audio files are stored in MinIO (S3-compatible), never on the local disk, through `@nestjs/storage` (https://docs.nestjs.com/application/file-storage.md). Don't add the AWS SDK.

- `apps/api/src/persistence/storage/storage.config.ts` defines the `media` disk (`MEDIA_DISK`), an `S3Disk` configured from the `STORAGE_S3_*` variables in `apps/api/.env` (see `apps/api/.env.example`).
- `apps/api/src/persistence/storage/media-storage.service.ts` (`MediaStorageService`) is the only class that touches the disk: `delete(keys)`, `open(key)` (the body as a `Readable`, for reading on the server) and `stream(key, req, res, { disposition, filename })` (inline by default). `stream` uses `serveFile()`, which answers `Range` with `206 Partial Content`. Don't pipe streams by hand.
- `apps/api/src/http/rest/upload/audio-upload.options.ts` holds the multer options. Uploads stream straight into the bucket through `uploadToDisk()`, with `limits.fileSize` set to the audio limit. Types are checked from the file's bytes only; the declared type is never trusted. Only MP3 is accepted, and MP3 detection isn't built in, so `detectMp3` handles it (an `ID3` tag or an MPEG Layer III frame sync). `uploadToDisk()` refuses other bytes with a 415, which `UploadErrorFilter` turns into the API's 400 (`"Invalid file type. Only audio/mpeg is supported."`). Keys look like `audio/<uuid>.mp3`. `Audio.url` holds these keys, not paths or URLs.
- Files are stored before the handler runs, so a handler that rejects a request must delete them (`MediaStorageService.delete`). `TrackController` does this in one `try/catch` around every step. If the delete itself fails, it logs the keys and rethrows the original error. `@UploadedFiles()` is `undefined` when the request isn't multipart, so give it a `{}` default.
- Local infra: `docker compose up -d` starts Postgres, MinIO (API `localhost:9000`, console `localhost:9001`) and a one-shot `createbuckets` that creates the private bucket. The compose project, the database and the bucket are still named `fakeflix` from before the move to audio; renaming them would orphan the existing local data. Docker Hub no longer serves MinIO images, so `minio/minio:latest` and `minio/mc:latest` must already be cached locally.
- Tests don't need MinIO: e2e tests override `STORAGE_MODULE_OPTIONS` with an `InMemoryDisk` (put files in it with `disk.put()` to stream them), and unit tests mock `MediaStorageService`. Fixtures must be real files of their type, because detection reads the bytes: `sample.mp3` is a real MP3 (about 26 s), `short.mp3` a real 1-second one (small enough that a request refused by a guard is answered before its body is sent), `sample.jpg` is a real JPEG (sent as a wrong audio, or as an ignored cover), `not-audio.mp3` is text and `no-duration.mp3` is an `ID3` header followed by junk.

## Production data: NestJS Observe

This app reports its traces, errors, logs and metrics to [NestJS Observe](https://observe.nestjs.com) through `ObserveModule` in `apps/api/src/app.module.ts`. Its key pair comes from `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in `apps/api/.env`, which `npx @nestjs/observe link` writes when run in `apps/api` (run from the root, it writes a `.env` the API does not read).

When a task depends on how the app behaves in production - an error users hit, a slow endpoint, a failing job, whether a release made things worse - work from that data, not from the code alone:

- The Observe MCP server answers those questions directly: errors with their traces and logs, slow operations, jobs, and what a release changed (`find_regressions`, `diff_release`). It is included on the Pro plan and above. In Claude Code: `claude mcp add observe --transport http https://observe-api.nestjs.com/mcp`, and the client opens a browser to approve. Other clients: https://www.observe.nestjs.com/documentation/mcp
- Without it, the user can open the request or error in the Observe dashboard and click **Copy agent prompt**, which hands over that page's trace, stack and logs as text.
