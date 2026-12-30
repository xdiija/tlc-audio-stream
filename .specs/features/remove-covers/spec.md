# Remove Covers Specification

**Approved**: 2026-12-30 - user: "aprovado, pode seguir para a implementação"

## Problem Statement

The user decided the product has no cover art: "quero remover tudo sobre capa, nao teremos capa, apenas nos das musicas e artistas". Today a track can carry a JPEG cover (`audio-tracks` TRK-01 to TRK-03, TRK-08 to TRK-10; `user-library` RESP-01, LINK-06). This feature removes the cover from the upload, the database, the responses and the signed links, leaving a track as its title, its artist and its audio. It is built on the unpushed `feat/user-library` branch, so the library ships without covers.

## Goals

- [ ] A track is only title, artist and audio, in the database and in every response.
- [ ] No cover file is ever stored again, and no cover link works.

## Out of Scope

| Feature | Reason |
| --- | --- |
| Deleting the existing `covers/*.jpg` files from the local bucket | Q2: the migration removes the table only |
| Refusing a request that still sends `cover` | Q1: it is ignored |
| Any other change to upload, listing, links or deletion | Not asked |
| A branch of its own | Q3: built on `feat/user-library`, one PR for both |

---

## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | "Apagar a tabela de capas apaga ou corrompe alguma faixa ou áudio." | NOCOV-03 |
| N2 | "Um upload com o campo cover deixa algum arquivo de capa no MinIO." | NOCOV-02 |
| N3 | "Um link de capa emitido antes da mudança ainda devolve a imagem." | NOCOV-05 |

## External behavior

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| A multer `fileFilter` that answers `cb(null, false)` for a field listed in `.fields()` skips that file: the storage engine never receives it, the request goes on, and the file is absent from `req.files` | sandbox | 2026-12-30: express + multer from `node_modules`, a storage that records each field: `audio`+`cover` → 200, stored `["audio"]`, `req.files` keys `["audio"]` |
| A file field not listed in `.fields()` still fails with `LIMIT_UNEXPECTED_FILE` when a `fileFilter` is set | sandbox | 2026-12-30: same spike, `audio`+`other` → 400 `LIMIT_UNEXPECTED_FILE` |

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| The tests of the superseded cover criteria | Removed with the behavior they test, each file or case named in its commit; the criteria that change (TRK-01, RESP-01) are asserted in their new shape | The behavior is gone by the user's decision; a test of it would fail or test nothing | y - code default (check_commit `Test deleted:` rule) |

**Open questions:** none - all resolved or logged above.

## Answers

- Q0 pedido: "quero remover tudo sobre capa, nao teremos capa, apenas nos das musicas e artistas" - NOCOV-01, NOCOV-02, NOCOV-03, NOCOV-05
- Q1 campo cover: "Ignorar a capa — Salva a faixa só com o áudio e descarta o arquivo da capa (apagado do storage)." - NOCOV-02
- Q2 capas atuais: "Migration apaga a tabela; arquivos ficam (Recommended) — A migration remove a tabela Cover. Os arquivos covers/*.jpg no bucket local ficam órfãos (dados de dev; dá para apagar no console do MinIO), como fizemos com as faixas sem dono." - NOCOV-03, Out of Scope
- Q3 branch: "Nova feature na mesma branch (Recommended) — Spec curta `remove-covers` e commits em cima da feat/user-library; um PR só leva biblioteca já sem capa. As specs da user-library ficam como histórico, e a nova diz o que ela substitui." - Out of Scope, NOCOV-01, NOCOV-02, NOCOV-05
- Q4 mensagem: "\"Only audio/mpeg is supported.\" (Recommended) — A mensagem passa a ser \"Invalid file type. Only audio/mpeg is supported.\", sem citar JPEG." - NOCOV-04
- Q5 must never: "Faixa perdida na migration (Recommended) — Apagar a tabela de capas apaga ou corrompe alguma faixa ou áudio.,Capa guardada (Recommended) — Um upload com o campo cover deixa algum arquivo de capa no MinIO.,Link de capa ainda funciona (Recommended) — Um link de capa emitido antes da mudança ainda devolve a imagem." - N1, N2, N3: NOCOV-03, NOCOV-02, NOCOV-05

## User Stories

### P1: A track without a cover ⭐ MVP

**User Story**: As a user, I want my library to be just songs and artists.

**Why P1**: Q0.

**Acceptance Criteria**:

1. **NOCOV-01** The system SHALL answer a track, in `POST /tracks`, `GET /tracks` and `GET /tracks/:id`, as `{ id, title, artist, duration, audio: { id, sizeInKb }, createdAt, updatedAt }`, with no `cover` field (supersedes `user-library` RESP-01 and `audio-tracks` TRK-01's cover)
2. **NOCOV-02** WHEN `POST /tracks` carries a `cover` file besides a valid `audio` THEN the system SHALL answer 201 with the track and store no file but the audio (supersedes `audio-tracks` TRK-02's cover key, TRK-03, TRK-08 to TRK-10)
3. **NOCOV-03** WHEN the feature's migration runs THEN the system SHALL drop the `Cover` table and keep every track and audio row unchanged
4. **NOCOV-04** IF the `audio` file is not an MP3 by its bytes THEN the system SHALL answer 400 with the message `"Invalid file type. Only audio/mpeg is supported."` and store nothing (supersedes the message of `audio-tracks` TRK-07)
5. **NOCOV-05** IF a client sends `GET` to a cover link, unexpired and correctly signed, issued before this change THEN the system SHALL answer 403 `"Invalid or expired link."` and send no file (supersedes `user-library` LINK-06)

**Independent Test**: upload with a cover and read the response and the disk keys; run the migration on a database holding a track with a cover; follow a cover link signed with the test secret.

## Sources

- `.specs/features/audio-tracks/spec.md` - TRK-01 to TRK-03, TRK-08 to TRK-10, superseded in part
- `.specs/features/user-library/spec.md` - RESP-01, LINK-06, superseded in part

**Slice gate**: `yarn vitest run --reporter=verbose; yarn vitest run --config ./vitest.config.e2e.ts --reporter=verbose`
**Run unit**: `yarn vitest run --reporter=verbose`
**Run e2e**: `yarn vitest run --config ./vitest.config.e2e.ts --reporter=verbose`
**Build**: `yarn build; yarn tsc --noEmit -p tsconfig.json; yarn lint; yarn test; yarn test:e2e`
