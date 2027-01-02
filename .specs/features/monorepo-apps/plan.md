# Monorepo apps

**Approved**: 2027-01-02 - user: "plano aprovado, pode começar"
**Settled mid-build:** none
**Review:** <written when the review is sent>
**Fix pass:** <written when the fix pass is made>
**Break the plan:** round 1 - critical: 0, high: 2 - (1) a fresh clone would install with no Prisma client, because `@prisma/client`'s postinstall generates from the repository root: `Must never` row, `External behavior` row, `postinstall` in the `api` workspace, criterion 14 on a clean clone; (2) Compose would quietly fall back to `minioadmin`/`fakeflix` once `.env` leaves the root: `Must never` row, `External behavior` row, `env_file` on `minio`/`createbuckets`, criterion 12 widened. Also taken from its notes: `/coverage` unanchored (criterion 10), `observe link` run from `apps/api` (criterion 13)

## Problem

The API lives at the repository root, beside a `web/` workspace. Its code, tests, Prisma schema, Nest configs and `.env` sit in the same folder as the monorepo's own files (`yarn.lock`, `docker-compose.yml`, `.specs/`, `AGENTS.md`). Nothing tells a reader which file belongs to which app. A root-level config such as `vitest.config.ts` has to exclude `web/**` by hand, and the web's browser tests reach the API through `cd ..` and `../test/fixtures`. AD-005 decided this layout was stage 1 of two, and stage 2 would be "um PR só de reorganização para `apps/api` + `apps/web`". The source gives no other evidence.

When this ships, each app sits in its own folder under `apps/`. The root holds only what the whole repository shares, and every command a developer runs today from the root still works unchanged.

## Must never

| Must never | Mechanism | Criterion |
| --- | --- | --- |
| The developer's local `.env` (MinIO, SMTP and Observe keys) is lost, emptied or committed | moved with `mv` (not copied then deleted), ignored by the unanchored `.env` pattern in `.gitignore` | 9, 10 |
| Build output or dependencies get committed from the new folders (`apps/api/dist`, `apps/api/coverage`, `apps/*/node_modules`) | the anchored `/dist`, `/node_modules` and `/coverage` in `.gitignore` become unanchored (`dist/`, `node_modules/`, `coverage/`) | 10 |
| A file's git history stops following it | every move is a `git mv` in a commit that renames without editing, so `git log --follow` finds the old path | 11 |
| The local Postgres and MinIO data (`.data/`, `.minio/`) are lost or orphaned | `docker-compose.yml` and both folders stay at the root; its `volumes:` lines do not change | 12 |
| Compose starts MinIO or creates the bucket with other credentials or another name than the API signs with (a quiet fallback to `minioadmin`/`fakeflix` once the root `.env` is gone) | `minio` and `createbuckets` read `apps/api/.env` through `env_file` (`required: false`) and expand `STORAGE_S3_*` in their own shell, with today's defaults | 12 |
| A fresh clone installs without a generated Prisma client, so the API cannot start for anyone but the current machine | the `api` workspace runs `prisma generate` in its `postinstall`, from `apps/api` where the schema is | 14 |
| The browser tests reach the real YouTube | Playwright keeps starting the API with the fake `yt-dlp` of the moved fixtures (`apps/api/test/fixtures/bin/`), by absolute path | 7 |

## External behavior

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| Yarn 4 (`nodeLinker: node-modules`) runs a workspace's scripts with the workspace folder as the working directory (`yarn workspace <name> <script>`), and `yarn workspaces foreach` is not needed for one named workspace | test | `yarn workspace web test` already runs `web/`'s Vitest from `web/` (web-frontend proofs, 2026-12-31) |
| `@nestjs/config` reads `.env` from the process's working directory | doc | https://docs.nestjs.com/techniques/configuration - "By default, the package looks for a `.env` file in the root directory of the application" (the working directory) |
| Prisma finds the schema from the `prisma.schema` field of the `package.json` in the working directory | doc | https://www.prisma.io/docs/orm/prisma-schema/overview/location - "the `prisma.schema` property in `package.json`" |
| `@prisma/client`'s own postinstall runs `prisma generate` from the package root above the hoisted `prisma`, which becomes the repository root once the API moves, and generates nothing there | test | break round, 2027-01-02: `node_modules/@prisma/client/scripts/postinstall.js:30-79`; criterion 14 runs a clean clone |
| Compose interpolates `${...}` only from the `.env` beside `docker-compose.yml`; `env_file` sets a container's environment, and the `minio/minio:latest` and `minio/mc:latest` images have `/bin/sh` to expand it | sandbox | 2027-01-02: `docker compose version` → v5.8.1 (supports `env_file` with `path`/`required`); `docker run --rm --entrypoint sh minio/minio:latest -c 'echo sh-ok'` → `sh-ok` |

## Shape

This reuses every existing file: nothing is rewritten, only moved, and the configs that name a path get the new one. `.prettierrc` stays at the root (prettier looks upward, both apps share it); `.oxlintrc.json` moves to `apps/api` (oxlint reads it from the working directory, and only the API's `lint` uses it). The rules that decide an outcome do not change; the existing suites (API unit and e2e, web unit and browser) are the proof, run from the root before and after.

1. a developer runs `yarn <script>` at the root -> root `package.json` (exists) - delegates with `yarn workspace api <script>` or `yarn workspace web <script>`
2. `apps/api` (door 1) - the Nest app with `src/`, `test/`, `database/`, `nest-cli.json`, `tsconfig*.json`, `vitest.config*.ts`, `.oxlintrc.json`, `.env`, `.env.example`; runs with `apps/api` as its working directory
3. `apps/web` (door 1) - the SPA, unchanged inside; its Playwright config starts the API from `../api`
4. out: the same builds, tests and lint results as before, and `yarn openapi` writes `apps/web/src/api/openapi.json`

```mermaid
flowchart LR
    root["1. root package.json (exists): yarn build / test / lint / start:dev / prisma / openapi"] -->|yarn workspace api| api["2. apps/api (door 1): Nest, Prisma, Vitest, .env"]
    root -->|yarn workspace web| web["3. apps/web (door 1): Vite, Vitest, Playwright"]
    web -->|Playwright webServer: cd ../api| api
    api -->|4. yarn openapi writes| json["openapi.json in apps/web (exists, moved by door 1)"]
```

**Changes underneath**

| Front | What changes |
| --- | --- |
| domain | none - no term changes meaning |
| stored data | nothing to migrate: the database, the bucket and `.data/`/`.minio/` are untouched; `database/migrations/` moves as files |
| readers | `README.md`, `AGENTS.md` and `.specs/STATE.md` `## Testing` name paths and commands: each gets the new paths (criterion 13) |
| readers | `docker-compose.yml` reads `STORAGE_S3_ACCESS_KEY`, `STORAGE_S3_SECRET_KEY` and `STORAGE_S3_BUCKET` from the root `.env` (and `.env.example` says so): criterion 12 |
| readers | `npx @nestjs/observe link` writes the key pair into the `.env` of the folder it runs in: AGENTS.md says to run it in `apps/api` (criterion 13) |
| shared code | root `package.json` (`workspaces`, `scripts`, `prisma.schema`, the dependencies) - read by Yarn, by `src/observe.config.spec.ts` (REN-01 reads `./package.json`) and by `src/__test__/monorepo.e2e-spec.ts` (MONO-01, MONO-02); both tests move with the API and read the root's file by its new relative path (criteria 1, 2) |
| shared code | paths relative to the root in the API's tests - `grep -rn "test/fixtures\|database/\|'web'" src`: `src/__test__/{track-upload,accounts,user-library,youtube-import,video-removed}.e2e-spec.ts`, `src/__test__/support/youtube.ts`, `src/youtube/yt-dlp-youtube.source.spec.ts` (all `./test/fixtures/...`, which keep working with `apps/api` as the working directory), `src/__test__/user-library.e2e-spec.ts` (`../../database/migrations` from `import.meta.dirname`, unchanged inside `apps/api`), `src/openapi.ts` and `src/__test__/openapi.e2e-spec.ts` (`web/src/api/openapi.json`, criterion 5) |
| shared code | `web/playwright.config.ts` (`cd .. && yarn build && node dist/main.js`, `../test/fixtures/`) and `web/e2e/support.ts` (`../../test/fixtures/`): criterion 7 |
| shared code | `src/mail/mail.config.spec.ts` (MAIL-02 reads `./docker-compose.yml`): it moves with the API and reads `../../docker-compose.yml` (found in S1) |
| shared code | the `format` script: Yarn's `node-modules` linker resolves a workspace's binaries from its own dependencies, so a `format` delegated to `api` would not find the root's `prettier`; the root runs `prettier --write "apps/api/src/**/*.ts"` itself, and `apps/api` no longer has a `format` script (found in S1) |
| shared code | `vitest.config.ts` and `vitest.config.e2e.ts` exclude `web/**`; inside `apps/api` that exclusion has nothing left to exclude and is dropped |

Data: none - no table, column or stored file changes.

States: none - nothing moves through states.

## Surface

None - no route, request or response changes.

## Landing

| One-way door | Literal shape | Alternative rejected |
| --- | --- | --- |
| 1. The folder layout and workspace names other people's scripts, docs and muscle memory bind to | `"workspaces": ["apps/*"]`; `apps/api/package.json` `"name": "api"`; `apps/web/package.json` `"name": "web"`; root `"name": "fakespotify"`, `"private": true` | `packages/` or `services/` (AD-005 named `apps/api` + `apps/web`); scoped names like `@fakespotify/api` (nothing publishes these packages, and `yarn workspace api` is shorter to type) |
| 2. Where each dependency is declared | the API's dependencies and devDependencies move to `apps/api/package.json`; the root keeps only `prettier` (shared by both apps through the root `.prettierrc`) | keeping everything in the root `package.json` (a reader could not tell which app needs which package, the thing this change exists to fix) |

- Nothing else in this change is hard to reverse

## Criteria

### S1: A API roda de `apps/api`, com os comandos da raiz iguais (P1)

The API, its tests, its schema and its `.env` live in `apps/api`, and every root command that ran the API still does.

**Acceptance Criteria**

1. The root `package.json` SHALL be named `fakespotify`, be `private`, list `"workspaces": ["apps/*"]`, and have the scripts `build`, `start`, `start:dev`, `start:debug`, `start:prod`, `deploy`, `format`, `lint`, `test`, `test:watch`, `test:cov`, `test:debug`, `test:e2e`, `openapi` and `prisma`, each delegating to the `api` workspace (`openapi` also to `web`)
   - `yarn build` at the root → `apps/api/dist/main.js` exists; `yarn prisma migrate deploy` at the root → "No pending migrations to apply" against the dev database
2. The `apps/api/package.json` SHALL be named `api`, hold the API's dependencies and `"prisma": { "schema": "database/schema.prisma" }`, and keep the API's scripts under the names they have today (`build` = `nest build`)
3. WHEN `yarn test`, `yarn test:e2e` and `yarn lint` run at the root THEN they SHALL pass with the same test count as on `main` before the move (191 unit, 254 e2e), and `yarn lint` SHALL report no warning other than the one `main` already has (`youtube-import.e2e-spec.ts` `require-array-sort-compare`)
4. WHEN `yarn start:dev` runs at the root THEN the API SHALL start, read `apps/api/.env`, and answer `GET /me` with 401
5. WHEN `yarn openapi` runs at the root THEN it SHALL write the document to the web's `src/api/openapi.json` with no difference from the committed file, and the MONO-02 drift test SHALL read it from the web's new folder

### S2: O front roda de `apps/web` (P1)

The SPA lives in `apps/web`, and its tests still run the real API from its new folder.

**Acceptance Criteria**

6. `apps/web/package.json` SHALL keep the name `web` and its scripts unchanged, and WHEN `yarn workspace web check` and `yarn workspace web test` run at the root THEN they SHALL pass with the same count as before the move (111)
7. WHEN `yarn workspace web e2e` runs at the root with ports 3000 and 5173 free THEN Playwright SHALL build and start the API from `apps/api` with `YT_DLP_PATH`, `FFMPEG_PATH` and `FAKE_AUDIO` pointing into `apps/api/test/fixtures/`, and the 20 browser tests SHALL pass
   - the import test's track ends with the fixture's 0:26 duration, which only the fake `yt-dlp` produces
8. The root SHALL hold no app file: `src/`, `test/`, `database/`, `web/`, `nest-cli.json`, `tsconfig*.json`, `vitest.config*.ts` and `.oxlintrc.json` SHALL no longer exist at the root

### S3: Nada se perde no caminho (P1)

**Acceptance Criteria**

9. WHEN the move is done THEN `apps/api/.env` SHALL have the same bytes as the root `.env` had before, and the root SHALL hold no `.env`
10. IF `git status --ignored` runs after `yarn build`, `yarn test:cov`, `yarn workspace web build` and the test runs THEN `apps/api/.env`, `apps/api/dist/`, `apps/api/coverage/`, `apps/web/dist/` and every `node_modules/` SHALL be ignored, and none of them SHALL be tracked (`git ls-files` lists none)
11. WHEN `git log --follow` runs on a moved file (`apps/api/src/main.ts`, `apps/web/src/app.tsx`, `apps/api/database/schema.prisma`) THEN it SHALL list that file's commits from before the move
12. The `docker-compose.yml`, `.data/` and `.minio/` SHALL stay at the root with the same `volumes:`, and WHEN `docker compose up -d` runs THEN Postgres SHALL still hold the migrations of `main` (`_prisma_migrations`), MinIO SHALL accept the `STORAGE_S3_ACCESS_KEY`/`STORAGE_S3_SECRET_KEY` of `apps/api/.env`, and `createbuckets` SHALL create the bucket `STORAGE_S3_BUCKET` names
    - with the current `.env` (default values) → the existing bucket and its files are still there; with a throwaway `.env` naming another key pair and bucket, in a scratch compose project with its own volumes → MinIO accepts that pair and the other bucket exists
13. The repository's docs (`README.md`, `AGENTS.md` and `.specs/STATE.md` `## Testing`) SHALL name the new paths (`apps/api/src/...`, `apps/api/database/`, `apps/api/test/fixtures/`, `apps/web/...`) and commands that run from the root, and no line in them SHALL name a root path that no longer exists
14. WHEN a clean clone of the branch (`git clone` into an empty folder, with the same Yarn cache) runs `yarn install` THEN the Prisma client SHALL be generated from `apps/api/database/schema.prisma`, and `yarn build` and `yarn test` SHALL pass there

## Out of scope

| Excluded | Why |
| --- | --- |
| Rewriting the paths inside earlier features' specs (`.specs/features/{accounts,audio-tracks,remove-covers,user-library,youtube-import,web-frontend}/`) | they record what was true when each feature was built; `STATE.md` and `AGENTS.md` carry the current paths |
| A shared `packages/` (types, config) between the apps | nothing is shared today except the generated OpenAPI file, which already has a path |
| Renaming the compose project, the database or the bucket (`fakeflix`) | AGENTS.md: renaming would orphan the existing local data |
| CI, Docker images or deploy for the apps | the repository has none today (`nest deploy` stays a delegated script) |

## Assumptions

| Assumption | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Workspace names | `api` and `web`, root stays `fakespotify` | short to type in `yarn workspace <name>`; REN-01 keeps the project's name on the root | y |
| `AGENTS.md` | one file at the root, with the API's sections pointing at `apps/api/` and the web's at `apps/web/` | agents read the root file first; splitting it would duplicate the shared rules (Nest, ESM, tests) | y |
| What must never happen | the five rows of `## Must never` | the harms of a move are losing local files, history or data, committing secrets, a broken fresh install, and the browser tests leaving the sandbox | y |
| How Compose reads the MinIO credentials | `env_file: apps/api/.env` (`required: false`) on `minio` and `createbuckets`, expanded in their shell with today's defaults | one `.env`, no duplicated values | y |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 onde fica o `database/`: "apps/api/database (Recommended) — Só a API usa o Prisma; o schema vai junto com o código que o lê." - criteria 2, 8, 11
- Q2 o `.env` da API: "Mover p/ apps/api (Recommended) — Eu movo o seu .env e o .env.example para apps/api/; o Nest lê do diretório da API. O .env continua fora do git." - criteria 4, 9, 10
- Q3 como conduzir: "tlc-spec-lean (Recommended) — Um plano curto com critérios (builds, testes e scripts iguais antes e depois), revisado por um sub-agente; depois as fatias com commit e uma revisão final." - criteria 1, 3, 6
- Q5 nomes dos workspaces: "api e web (Recommended) — Curtos. A raiz continua se chamando fakespotify, como o teste REN-01 exige." - criteria 1, 2, 6; door 1
- Q6 AGENTS.md: "Um só na raiz (Recommended) — Atualizo os caminhos para apps/api e apps/web. As regras comuns (Nest, ESM, testes) não ficam duplicadas." - criterion 13
- Q7 o que nunca pode acontecer: "Essa lista basta (Recommended) — Cada item tem um mecanismo e um critério no plano." - `## Must never`, criteria 7, 9, 10, 11, 12, 14
- Q8 compose e as credenciais do MinIO: "env_file: apps/api/.env (Recommended) — O minio e o createbuckets leem o apps/api/.env e usam os mesmos padrões de hoje. Os volumes não mudam, e o docker compose up -d continua igual." - criterion 12
- Q4 nome da branch: "refactor/monorepo-apps (Recommended) — Segue o padrão <tipo>/<descrição>." - Assumptions (branch `refactor/monorepo-apps`, not a product rule)

## Differences from the source

None - no capture, frame or live site comes with the request

## Sources

- `.specs/STATE.md` AD-005 - binding - the two-stage monorepo and the names `apps/api` + `apps/web`
- the user's request: "podemos fazer aquela separação das pastas do back e front end dentro do monorepo?" - binding - scope
