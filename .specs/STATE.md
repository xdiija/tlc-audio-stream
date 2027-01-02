# Project State

## Decisions

### AD-001: o produto é dividido em três features, em ordem

**Decided**: 2026-12-29. Q: "Contas, biblioteca pessoal com download e importação do YouTube cabem em uma feature só? [...] (1) contas e login, (2) faixas por dono, com listagem, player e download, (3) importar pelo link do YouTube." User: "3 features, em ordem (Recommended)".
Features: `accounts` → `user-library` → `youtube-import`. Each has its own spec, approval and PR.

### AD-002: login por e-mail e senha com JWT

**Decided**: 2026-12-29. Q: "Como o usuário cria a conta e entra no sistema?" User: "E-mail e senha + JWT (Recommended)". No third-party login.

### AD-003: faixas sem dono são apagadas; o dono é obrigatório (feature `user-library`)

**Decided**: 2026-12-29. Q: "Hoje as faixas não têm dono. [...] o que acontece com as que já estão no banco de dev?" User: "Apagar (Recommended)".

### AD-004: sem cota de armazenamento por usuário

**Decided**: 2026-12-29. Q: "Cada usuário terá um limite de armazenamento?" User: "Sem cota por enquanto (Recommended)". Only the 50 MB per-file limit applies.

### AD-005: o front entra no mesmo repositório, como monorepo em duas etapas

> Promovido a ADR: `docs/adr/0001-monorepo-com-apps.md`.

**Decided**: 2026-12-31. Q: "Estrutura: monorepo em duas etapas (agora um workspace `web/` ao lado da API, que continua na raiz; depois do merge do backend, um PR só de reorganização para `apps/api` + `apps/web`) ou repositório separado?" User: "monorepo em duas etapas".

### AD-006: o refresh token passa a viajar num cookie httpOnly

**Decided**: 2026-12-31. Q: "Refresh token: manter no corpo da resposta (front guarda em `localStorage`) ou pedir para mudar o backend e mandá-lo num cookie `httpOnly`?" User: "refresh token em cookie httpOnly". Muda o contrato de `/auth/signup`, `/auth/login`, `/auth/refresh` e `/auth/logout`.

### AD-007: o front inclui a tela de importação do YouTube

**Decided**: 2026-12-31. Q: "Escopo do primeiro front: só contas + biblioteca, ou já com a tela do `youtube-import`?" User: "vamos incluir a tela do youtube import também".

### AD-008: importações do YouTube rodam no processo do app, com uma instância só

> Promovido a ADR: `docs/adr/0002-importacao-no-processo-com-uma-instancia.md`.

**Decided**: 2026-12-31. Q: "Onde roda a importação depois do 202? [...]" User: "No próprio processo (Recommended) — Um serviço do app roda a importação em segundo plano. Ao subir, o app marca como interrupted o que ficou 'importando' (Q10). Não precisa de infra nova e os testes trocam o yt-dlp por um dublê. Limite: funciona com uma instância só do app, porque com duas, uma que reinicia marcaria como falhadas as importações da outra."
- **Reason**: no new infrastructure; resuming an import was declined (`youtube-import` Q10).
- **Trade-off**: the app runs as one instance. Running two needs this decision superseded (a queue, or an owner per import).
- **Scope**: `youtube-import` and any later background work.
- **Status**: active
### AD-009: a API fica em `apps/api` e o front em `apps/web` (feature `monorepo-apps`)

> Promovido a ADR: `docs/adr/0001-monorepo-com-apps.md`.

Segunda etapa do AD-005. Workspaces Yarn `api` e `web` (`"workspaces": ["apps/*"]`), a raiz se chama `fakespotify` e só guarda o que os dois compartilham. `database/`, `.env` e `.env.example` ficam em `apps/api`; o `docker-compose.yml` lê as credenciais do MinIO de `apps/api/.env` (`env_file`). Os comandos continuam saindo da raiz.

## Testing

> From `AGENTS.md`, `apps/api/package.json`, `apps/api/vitest.config.ts`, `apps/api/vitest.config.e2e.ts` and the existing specs. API commands run in `apps/api` (`yarn workspace api ...` from the root); front commands run from the root. Confirmed by the user with the audio-tracks tasks.

| Code layer | Test type | Depth | Location | Command |
| --- | --- | --- | --- | --- |
| Entity / pure helper (e.g. `detectMp3`) | unit (Vitest) | every rule and edge case, 1:1 to criteria | next to the file, `*.spec.ts` | `yarn workspace api vitest run <file> --reporter=verbose` (file relative to `apps/api`) |
| Controller | unit, with `MediaStorageService` and the services mocked (`vi.fn()`) | error mapping and clean-up branches | next to the file, `*.spec.ts` | same |
| Route + DB + storage | e2e: `AppModule` with an `InMemoryDisk` override, on the shared dev DB | every route: happy, edge, error; `disk.keys()` after each rejection | `apps/api/src/__test__/*.e2e-spec.ts` | `yarn test:e2e --reporter=verbose` (root) |
| Store for `@nestjs/authentication` (`apps/api/src/persistence/auth-store/`) | `authenticationStoreContract()` cases from `@nestjs/authentication/testing`, against the dev DB, each case a test named with the criterion it backs | every case of the store's contract, `concurrent: true` | `apps/api/src/__test__/*.e2e-spec.ts` | the e2e command |
| Prisma schema / config | build gate, plus the e2e that reads `information_schema` | - | - | - |

| Front pure rule (`apps/web/src/**`: forms, cache, status, queue, messages) | unit (Vitest, `apps/web/`) | every rule and edge case, 1:1 to criteria | next to the file, `*.test.ts` | `yarn workspace web test --reporter=verbose` |
| Front screen and hook | component (Vitest + jsdom + Testing Library, API mocked with MSW) | each criterion's states: happy, empty, loading, every named error | next to the file, `*.test.tsx` | same |
| Front in a real browser (cookie, cross-tab, player across routes, widths) | browser e2e (Playwright, Chromium) against the real API and the Vite dev server | the criteria jsdom cannot hold: real cookies, `navigator.locks`, `BroadcastChannel`, layout | `apps/web/e2e/*.spec.ts` | `yarn workspace web e2e --reporter=list` |

Front tests are named `*.test.ts(x)`; each app has its own Vitest config. Browser e2e needs `docker compose up -d` (Postgres, MinIO, Mailpit) and the migrations applied. Playwright starts the API and Vite itself.

Before any e2e run: `docker compose up -d db` and `yarn prisma migrate deploy`. The e2e files share one database and run one at a time (`fileParallelism: false`).

Fixtures in `apps/api/test/fixtures/` are real files of their type (detection reads the bytes).

## Handoff

None.
