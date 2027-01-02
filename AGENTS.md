# AGENTS.md

fakeSpotify: a personal music library (upload MP3s, import from YouTube, stream and download through signed links). NestJS API in `apps/api`, React + Vite SPA in `apps/web`, Yarn workspaces (ADR 0001).

## Where things live

| What | Source of truth |
| --- | --- |
| Tickets | Jira, project **FSP** (`djalmaleandro1991.atlassian.net`). Branch = the key in lowercase (`fsp-12`). |
| PRDs and design docs (TDD) | Confluence, space **DDS**, under the page `fakeSpotify`: `fakeSpotify · PRDs` (children `PRD · <initiative>`) and `fakeSpotify · Design docs` (children `Design · <initiative>`, each linking its PRD and Jira epic). https://djalmaleandro1991.atlassian.net/wiki/spaces/DDS/pages/458753. They do not live in the repository: local drafts in `.prd/` and `.design/` are in `.gitignore`. |
| Plan of the feature in progress | `.specs/features/<key>-<slug>/` (`tlc-spec-lean` or `tlc-spec-driven`). Removed from `main` after the merge; git history keeps it. |
| Decisions for the whole system | `docs/adr/` (read before an architecture change). A feature decision starts as `AD-xxx` in `.specs/STATE.md` and becomes an ADR when it outlives the feature. |
| Map of the code and the rules of each part | `docs/architecture.md`, imported below. |
| Lessons from past features | `.specs/LESSONS.md` (machine-owned, written by the `tlc-spec-*` scripts). |

## Workflow

Skills are versioned in `.claude/skills/`; this repository's copy wins over any copy in the user's home.

1. **Idea to documents:** `tlc-prd` (writes `.prd/<slug>.md`) and `tlc-discover` (writes `.design/<slug>.md`). Publish both to Confluence after the user approves; the page becomes the truth.
2. **Documents to tickets:** `tlc-tickets` into Jira FSP, under an epic that links the design doc.
3. **Ticket to merge:** `feature-delivery` runs without being named when a ticket starts ("começa a FSP-12"), when a PR is opened or updated, and at the merge. In between, the code follows `tlc-spec-lean` (default) or `tlc-spec-driven` (large or risky work), one slice and one commit at a time.
4. **Git:** `git-workflow` for branches and commits (Conventional Commits in Portuguese). PRs are merged with **squash**, titled `FSP-12: <behavior>`. The PR body is `feature-delivery`'s format: criteria, decisions, differences from the ticket, pending items; never a list of files.

Nothing leaves the repository (push, PR, Confluence edit, Jira comment, merge) without the user's explicit "ok". Moving a ticket's status is pre-authorized.

## Commands (from the root)

- API: `yarn build`, `yarn lint`, `yarn test`, `yarn test:e2e`, `yarn start:dev`, `yarn prisma <command>`, `yarn openapi`.
- Web: `yarn workspace web dev`, `check`, `test`, `e2e` (ports 3000 and 5173 free).
- Infra: `docker compose up -d` (Postgres, MinIO, Mailpit); e2e needs `docker compose up -d db` and `yarn prisma migrate deploy` first.

## Rules that are easy to break

- Every route requires a signed-in user unless `@Public()`. Take the user only from `@CurrentUser()`, never from an id in the request; pass the owner into the repository query.
- Services use repositories, never Prisma directly. Atomic steps are single statements (no Prisma `upsert`).
- Files live in MinIO only, through `MediaStorageService`; reached only by `MediaLinkSigner` links. No response carries a storage key or MinIO's address. Don't add the AWS SDK.
- File types are checked from the bytes, never from the declared type.
- Delete database first, storage second; a handler that rejects an upload deletes the stored files.
- Entities assign their own fields in their constructors (ES2023 resets subclass fields after `super()`).
- ESM: relative imports end in `.js`; tests are Vitest (`vi.fn()`).

## Before finishing a task

- `yarn build`, `yarn lint`, `yarn test` and `yarn test:e2e` pass; if `apps/web` changed, `yarn workspace web check`, `test` and `e2e` too.
- Changed a route? Run `yarn openapi` and commit `apps/web/src/api/openapi.json` with it.
- Changed the Prisma schema? A migration (`yarn prisma migrate dev --name <change>`; see `docs/architecture.md` for non-interactive shells).
- New decision for the whole system? An ADR in `docs/adr/`. New folder, module or rule? Update `docs/architecture.md`.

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

## Architecture

@docs/architecture.md
