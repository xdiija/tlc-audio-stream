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

## Layout

A light take on clean architecture:

- `src/core/`: business logic, with no HTTP or storage details.
  - `entity/`: domain entities (`User`; `Track` → `Audio` + optional `Cover`), built with `createNew()` (new) or `createFrom()` (loaded). `TrackEntity.createNew` validates title and artist (non-blank strings, at most 200 characters after `trim()`) and throws `InvalidTrackException`. `AudioEntity` holds the upload limits (`MAX_AUDIO_BYTES` 50 MB, `MAX_COVER_BYTES` 10 MB). `UserEntity.normalizeEmail` (trim, NFC, lowercase: the same as `@nestjs/authentication`) is the only way an email is stored or compared; `checkPassword` bounds a password to 8..128 characters.
  - `service/`: use cases (`AccountService`, `TrackManagementService`, `MediaPlayerService`).
  - `exception/`: domain errors (`DomainException`, `AudioNotFoundException`, `InvalidTrackException`, `AudioDurationUnreadableException`, and the account ones: `InvalidAccountException`, `EmailAlreadyRegisteredException`, `InvalidCredentialsException`, `WrongCurrentPasswordException`, `EmailAlreadyVerifiedException`, `InvalidEmailTokenException`). Controllers translate them to HTTP errors.
- `src/http/rest/`: controllers (`controller/`), response DTOs (`dto/response/`), `RestResponseInterceptor` (validates and strips responses against a DTO), exception filters (`filter/`) and upload rules (`upload/`).
- `src/auth/`: glue for `@nestjs/authentication` and `@nestjs/throttler`: the options, `JwtAuth` (loads the user on every request), the email-verification and password-reset handlers, `AuthStorageRegistrar` and the two throttler guards.
- `src/mail/`: `AccountMailer` (the account emails, in Portuguese, sent without holding up the request) and the SMTP options.
- `src/persistence/`: infrastructure: `prisma/` (client), `repository/` (map Prisma rows to and from entities; services use these, never Prisma directly), `auth-store/` (the Prisma stores `@nestjs/authentication` keeps refresh tokens, email tokens and reset codes in) and `storage/` (MinIO, plus `AudioMetadataService`, which reads the duration of a stored MP3 with `music-metadata`).
- `database/`: `schema.prisma` and `migrations/`. After changing the schema, run `yarn prisma migrate dev --name <change>`. A migration that drops data stops for confirmation; in a non-interactive shell use `--create-only`, review the SQL, then `yarn prisma migrate deploy`.
- Tests: unit specs sit next to the file they test (`*.spec.ts`), and e2e specs live in `src/__test__/` (`*.e2e-spec.ts`). They share the dev database and run one file at a time, so start it first (`docker compose up -d db`, then `yarn prisma migrate deploy`). Fixtures are in `test/fixtures/`.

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
- Tests: e2e files override `MailTransport` with an `InMemoryMailTransport` (mail is sent without being awaited: `vi.waitFor` it) and `getStorageToken()` with `ResettableThrottlerStorage`, reset between tests (clearing `ThrottlerStorageService.storage` leaves hits behind). `src/__test__/support/auth.ts` signs a verified user up. The vitest configs set `JWT_SECRET`, `FRONTEND_URL`, `SMTP_*` and `AUTH_PASSWORD_LOG_N=10` in `test.env`.

Routes: `POST /auth/signup`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/verify-email`, `/auth/verify-email/resend`, `/auth/password/forgot`, `/auth/password/reset`, `/auth/password/reset-code`; `GET /me`, `PUT /me/password`, `DELETE /me` (see the README for bodies and answers). `POST /tracks` (multipart: `audio` (MP3, required), `cover` (JPEG, optional), `title`, `artist`) returns `{ id, title, artist, duration, audio: { id, url, sizeInKb }, cover: { id, url } | null, createdAt, updatedAt }`. `duration` is whole seconds (`Math.round`) and `sizeInKb` is `Math.ceil(bytes / 1024)`. `GET /stream/:audioId` streams an MP3 by the audio's own id (`audio.id`, a UUID), not the track id. Both need a verified user.

## File storage: MinIO

Audio files and covers are stored in MinIO (S3-compatible), never on the local disk, through `@nestjs/storage` (https://docs.nestjs.com/application/file-storage.md). Don't add the AWS SDK.

- `src/persistence/storage/storage.config.ts` defines the `media` disk (`MEDIA_DISK`), an `S3Disk` configured from the `STORAGE_S3_*` variables in `.env` (see `.env.example`).
- `src/persistence/storage/media-storage.service.ts` (`MediaStorageService`) is the only class that touches the disk: `delete(keys)`, `open(key)` (the body as a `Readable`, for reading on the server) and `stream(key, req, res)`. `stream` uses `serveFile()`, which answers `Range` with `206 Partial Content`. Don't pipe streams by hand.
- `src/http/rest/upload/audio-upload.options.ts` holds the multer options. Uploads stream straight into the bucket through `uploadToDisk()`, with `limits.fileSize` set to the audio limit (the cover's smaller limit is checked in the handler). Types are checked from the file's bytes only; the declared type is never trusted. JPEG detection is built in, but MP3 isn't, so `detectMp3` handles it (an `ID3` tag or an MPEG Layer III frame sync). `uploadToDisk()` refuses other bytes with a 415, which `UploadErrorFilter` turns into the API's 400. Keys look like `audio/<uuid>.mp3` and `covers/<uuid>.jpg`. `Audio.url` and `Cover.url` hold these keys, not paths or URLs.
- Files are stored before the handler runs, so a handler that rejects a request must delete them (`MediaStorageService.delete`). `TrackController` does this in one `try/catch` around every step. If the delete itself fails, it logs the keys and rethrows the original error. `@UploadedFiles()` is `undefined` when the request isn't multipart, so give it a `{}` default.
- Local infra: `docker compose up -d` starts Postgres, MinIO (API `localhost:9000`, console `localhost:9001`) and a one-shot `createbuckets` that creates the private bucket. The compose project, the database and the bucket are still named `fakeflix` from before the move to audio; renaming them would orphan the existing local data. Docker Hub no longer serves MinIO images, so `minio/minio:latest` and `minio/mc:latest` must already be cached locally.
- Tests don't need MinIO: e2e tests override `STORAGE_MODULE_OPTIONS` with an `InMemoryDisk` (put files in it with `disk.put()` to stream them), and unit tests mock `MediaStorageService`. Fixtures must be real files of their type, because detection reads the bytes: `sample.mp3` is a real MP3 (about 26 s), `short.mp3` a real 1-second one (small enough that a request refused by a guard is answered before its body is sent), `sample.jpg` is a real JPEG, `not-audio.mp3` is text and `no-duration.mp3` is an `ID3` header followed by junk.

## Production data: NestJS Observe

This app reports its traces, errors, logs and metrics to [NestJS Observe](https://observe.nestjs.com) through `ObserveModule` in `src/app.module.ts`. Its key pair comes from `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` in `.env`, which `npx @nestjs/observe link` writes.

When a task depends on how the app behaves in production - an error users hit, a slow endpoint, a failing job, whether a release made things worse - work from that data, not from the code alone:

- The Observe MCP server answers those questions directly: errors with their traces and logs, slow operations, jobs, and what a release changed (`find_regressions`, `diff_release`). It is included on the Pro plan and above. In Claude Code: `claude mcp add observe --transport http https://observe-api.nestjs.com/mcp`, and the client opens a browser to approve. Other clients: https://www.observe.nestjs.com/documentation/mcp
- Without it, the user can open the request or error in the Observe dashboard and click **Copy agent prompt**, which hands over that page's trace, stack and logs as text.
