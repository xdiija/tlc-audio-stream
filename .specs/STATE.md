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

## Testing

> From `AGENTS.md`, `package.json`, `vitest.config.ts`, `vitest.config.e2e.ts` and the existing specs. Confirmed by the user with the audio-tracks tasks.

| Code layer | Test type | Depth | Location | Command |
| --- | --- | --- | --- | --- |
| Entity / pure helper (e.g. `detectMp3`) | unit (Vitest) | every rule and edge case, 1:1 to criteria | next to the file, `*.spec.ts` | `yarn vitest run <file> --reporter=verbose` |
| Controller | unit, with `MediaStorageService` and the services mocked (`vi.fn()`) | error mapping and clean-up branches | next to the file, `*.spec.ts` | same |
| Route + DB + storage | e2e: `AppModule` with an `InMemoryDisk` override, on the shared dev DB | every route: happy, edge, error; `disk.keys()` after each rejection | `src/__test__/*.e2e-spec.ts` | `yarn vitest run --config ./vitest.config.e2e.ts --reporter=verbose` |
| Store for `@nestjs/authentication` (`src/persistence/auth-store/`) | `authenticationStoreContract()` cases from `@nestjs/authentication/testing`, against the dev DB, each case a test named with the criterion it backs | every case of the store's contract, `concurrent: true` | `src/__test__/*.e2e-spec.ts` | the e2e command |
| Prisma schema / config | build gate, plus the e2e that reads `information_schema` | - | - | - |

Before any e2e run: `docker compose up -d db` and `yarn prisma migrate deploy`. The e2e files share one database and run one at a time (`fileParallelism: false`).

Fixtures in `test/fixtures/` are real files of their type (detection reads the bytes).

## Handoff

None.
