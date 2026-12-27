# Project State

## Decisions

None yet.

## Testing

> From `AGENTS.md`, `package.json`, `vitest.config.ts`, `vitest.config.e2e.ts` and the existing specs. Confirmed by the user with the audio-tracks tasks.

| Code layer | Test type | Depth | Location | Command |
| --- | --- | --- | --- | --- |
| Entity / pure helper (e.g. `detectMp3`) | unit (Vitest) | every rule and edge case, 1:1 to criteria | next to the file, `*.spec.ts` | `yarn vitest run <file> --reporter=verbose` |
| Controller | unit, with `MediaStorageService` and the services mocked (`vi.fn()`) | error mapping and clean-up branches | next to the file, `*.spec.ts` | same |
| Route + DB + storage | e2e: `AppModule` with an `InMemoryDisk` override, on the shared dev DB | every route: happy, edge, error; `disk.keys()` after each rejection | `src/__test__/*.e2e-spec.ts` | `yarn vitest run --config ./vitest.config.e2e.ts --reporter=verbose` |
| Prisma schema / config | build gate, plus the e2e that reads `information_schema` | - | - | - |

Before any e2e run: `docker compose up -d db` and `yarn prisma migrate deploy`. The e2e files share one database and run one at a time (`fileParallelism: false`).

Fixtures in `test/fixtures/` are real files of their type (detection reads the bytes).

## Handoff

None.
