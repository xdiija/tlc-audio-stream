verified_sha: 9e3e70a907d36aea4774ee091bcfb3421d8c0f64

# Review: monorepo-apps

**Verdict:** it does what the request and the plan ask. I found no confirmed problem. The API runs from `apps/api` and the SPA from `apps/web`, every root command still works, and no `## Must never` row is broken on any path I checked.

Scope: commits `288ae05..9e3e70a` (every commit after `f2e13d5`), plus the uncommitted one-line change to `plan.md` (`**Review:** sent at 9e3e70a`).

## How it was checked

- The request ("separação das pastas do back e front end dentro do monorepo") and each reply in `## Answers`, read sentence by sentence against the tree and the diffs:
  - Q1: `database/` is in `apps/api/database`.
  - Q2: `.env` and `.env.example` are in `apps/api/`, the `.env` is still untracked, and Nest reads it from the API's folder (see criterion 4 below).
  - Q3: the work was done as lean slices, each with a commit.
  - Q5: the workspaces are `api` and `web`, and the root is still `fakespotify`.
  - Q6: there is one `AGENTS.md`, at the root, with the new paths.
  - Q7: every Must-never row was checked below.
  - Q8: `minio` and `createbuckets` read `apps/api/.env` through `env_file` with today's defaults, and `volumes:` is unchanged.
  - Q4: the branch is `refactor/monorepo-apps`.
- The two "rename only" commits (`7c6027c`, `ce47644`) contain only R100 renames. `git log --follow` on `apps/api/src/main.ts`, `apps/web/src/app.tsx` and `apps/api/database/schema.prisma` reaches commits from before the move (for example `f539c31 first commit`).
- The dependencies before and after: every dependency and devDependency of `f2e13d5:package.json` is in `apps/api/package.json` or the root, at the same range. None is missing, changed or added. The `yarn.lock` diff changes only the workspace entries; no version moved. Every old script still exists at the root.
- Run from the root on the working tree:

  | Command | Result |
  | --- | --- |
  | `yarn build` | pass |
  | `yarn lint` | pass, with only the known `require-array-sort-compare` warning |
  | `yarn test` | 191/191 |
  | `yarn test:e2e` | 256/256 (254 on `main`, plus 2 new layout tests) |
  | `yarn workspace web check` | pass |
  | `yarn workspace web test` | 111/111 on a rerun (see Notes) |
  | `yarn workspace web e2e` | 20/20, including the import that ends at the fake `yt-dlp`'s 0:26 |
  | `yarn prisma migrate deploy` | "No pending migrations to apply." |

- Criterion 4: `yarn start:dev` at the root started the API. `GET /me` answered 401, and `Access-Control-Allow-Origin: http://localhost:5173` came from `FRONTEND_URL`, so it read `apps/api/.env`. I stopped the process afterwards.
- Criterion 10: after the runs, `git status --ignored` shows the following as ignored: `apps/api/.env`, `apps/api/dist/`, `apps/api/coverage/`, `apps/api/tsconfig.build.tsbuildinfo`, `apps/web/dist/`, `apps/web/test-results/`, and every `node_modules/`. `git ls-files` lists none of them, and `git log --all -- .env apps/api/.env` is empty.
- Criterion 12 probe. The Must-never row "quiet fallback to `minioadmin`/`fakeflix`" cannot be seen with the real `.env`, because it uses the default values. So I ran a throwaway compose project in `/tmp/monorepo-review/compose/`:
  - Setup: a copy of `docker-compose.yml` with project `reviewscratch`, no `container_name`, ports moved up by 10000 and its own `.minio` volume, next to a throwaway `apps/api/.env` holding `STORAGE_S3_BUCKET=otherbucket`, `STORAGE_S3_ACCESS_KEY=reviewkey` and `STORAGE_S3_SECRET_KEY="review-secret-123"` (quoted on purpose).
  - Result: `createbuckets` logged "Bucket created successfully `local/otherbucket`". `mc` logged in with `reviewkey`/`review-secret-123` and listed `otherbucket/`. `minioadmin`/`minioadmin` was refused ("The Access Key Id you provided does not exist"). I took the project down afterwards.
  - The real `fakeflix-minio` runs the new entrypoint, and `.minio/fakeflix/audio` still holds 173 files.
- Criterion 14 probe: a `git clone` of the repository checked out at `9e3e70a`, in `/tmp/monorepo-review/clone`.
  - `yarn install` exited 0 and generated `node_modules/.prisma/client` from the schema, with the `Track` model in it.
  - `yarn build` passed, and `yarn test` passed 191/191.
  - Criterion 5: with `.env.example` copied to `apps/api/.env` in the clone, `yarn openapi` exited 0 and `git status` in the clone was empty, so it writes to `apps/web/src/api/openapi.json` with no drift.
- Screens: none were changed, and the plan says "no capture, frame or live site comes with the request". `captures/` does not exist, so there is no capture inventory.

## Findings

None. No probe confirmed a problem, and there are no capture rows.

## Notes

- `yarn workspace web test` failed 2 of 111 on its first run, while the clean clone's install, build and tests ran on the same machine; it passed 111/111 on an immediate rerun. This looks like a timing flake under load, not a path problem.
- `env_file: apps/api/.env` puts the whole API `.env` (`JWT_SECRET`, `MEDIA_LINK_SECRET`, `DATABASE_URL`, SMTP) into the `minio` and `createbuckets` containers. Before, only the three `STORAGE_S3_*` values went in. This is local development only, but `docker inspect` now shows those secrets.
- Compose expands `$` inside `env_file` values, and Node's dotenv does not. A MinIO key containing `$` would differ between MinIO and the API. This was already true when the values came from the root `.env`, so it is not new.
- `createbuckets` sets a shell variable named `USER`, which shadows the usual one. It is harmless in that one-shot container.
- `node apps/api/dist/openapi.js` (and so `yarn openapi`) exits 1 with no message when `apps/api/.env` is missing, because `logger: false` hides the error. This is old behaviour, now met on a fresh clone before `cp apps/api/.env.example apps/api/.env`.
- `apps/web/.prettierignore` lists `web/src/api/openapi.json` and `web/src/api/schema.d.ts`. That matches neither the root nor `apps/web`, so the generated files are not ignored. This was already stale before the move (it is the same file, only renamed).
- Criterion 9 (the same bytes as the root `.env`) cannot be compared after the fact. `apps/api/.env` keeps its mtime of Dec 29, which fits a `mv`, and it has the 13 expected keys.
- The plan's `Changes underneath` row still says compose reads from "the root `.env`". It describes the state before the change; the Must-never and Assumptions rows say `env_file`, and that is what was built.
- Before the move, the root `package.json` had `main: index.js` and `directories.test`; they are now in `apps/api/package.json`. This is harmless.
- `yarn install` reports "all build scripts have been disabled" for `@prisma/client`, `@prisma/engines` and `prisma`. Generation works only through the `api` workspace's `postinstall`, which is the mechanism the plan chose.
