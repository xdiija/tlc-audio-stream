# User Library Specification

**Approved**: 2026-12-29 - user: "aprovado, pode seguir para o design"

## Problem Statement

fakeSpotify is a personal audio cloud (AD-001), and the user's own words for it are: "como se fosse um cloud proprio com seus audios, ele vai poder ouvir seus audios quando e onde quiser, e também poderá baixar os audios." After `accounts`, a track still belongs to nobody: any verified user can stream any audio by its id, nobody can list their tracks, download one or delete one, and a browser's `<audio src>` cannot play at all, because it sends no bearer token. This feature gives every track an owner (AD-003), a listing of the user's own tracks, signed links that play, download and show a cover without a token, track deletion, and the removal of a user's tracks with the account.

## Goals

- [ ] A verified user sees only their own tracks, newest first, one page at a time.
- [ ] A browser plays (with seeking), downloads and shows the cover of the user's track through links that need no token and last 1 hour.
- [ ] Deleting a track, or the account, removes it from the database and its files from storage; no link to it works afterwards.
- [ ] No response reveals a storage key, the MinIO address or its credentials.

## Out of Scope

| Feature | Reason |
| --- | --- |
| YouTube import | Feature `youtube-import` (AD-001) |
| Editing a track's title or artist | Q3: delete only |
| Search or filters in the listing | Q4: "Sem busca por enquanto" |
| Sharing a track with another user, public tracks | Not asked; a link works for whoever holds it until it expires (Q2) |
| Storage quota | AD-004 |
| Cleaning the files of the ownerless dev tracks out of the bucket | Q12: the migration deletes the rows only |
| Revoking a link before its hour is up, other than by deleting the track or the account | Q2: a link is like an S3 presigned URL |
| Front-end player and pages | No front exists yet |

---

## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | "Um usuário lista, vê, toca, baixa ou apaga uma faixa de outro, ou descobre que ela existe." | LIB-01, LIB-06, OWN-01 |
| N2 | "Um link assinado funciona depois de 1 hora, para outro arquivo que não o assinado, ou depois de a faixa ou a conta ser apagada." | LINK-07, LINK-08 |
| N3 | "Depois de apagar a conta, alguma faixa dela continua no banco ou tocável." | ACCDEL-01, LINK-08 |
| N4 | "Uma resposta da API revela a chave interna do arquivo, credenciais ou um endereço direto do MinIO." | RESP-02 |

## External behavior

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| `serveFile()` answers a `Range` request with 206 and `Content-Range`, a whole request with 200, and a missing key with `NotFoundException` (404) | sandbox | 2026-12-29: `InMemoryDisk` + `short.mp3`: `bytes=0-99` → 206 `bytes 0-99/16690`; missing key → `NotFoundException` 404. Also `src/__test__/audio-streaming.e2e-spec.ts` (test) |
| `serveFile()` with `disposition: 'attachment', filename` sends `attachment; filename="<ASCII fallback>"; filename*=UTF-8''<percent-encoded>`, keeping accents in `filename*` | sandbox | 2026-12-29: `"Artista - Título ção.mp3"` → `filename="Artista - T_tulo __o.mp3"; filename*=UTF-8''Artista%20-%20T%C3%ADtulo%20%C3%A7%C3%A3o.mp3` |
| `serveFile()` keeps only the part of `filename` after the last `/` | sandbox | 2026-12-29: `"Artista - Título/x:\"y\".mp3"` → `filename*=UTF-8''x%3A%22y%22.mp3` |
| `serveFile()` with `disposition: 'inline'` sends `inline` for `audio/mpeg` (and images other than SVG) | sandbox / doc | 2026-12-29: `inline; filename="x.mp3"`; `http-options.interface.d.ts`: "only for types that can't run script in your origin (images other than SVG, PDF, audio, video, plain text)" |
| The package's app-served signed URLs (`signedUrls`, `serveSignedUrl()`) are for `LocalDisk` and `InMemoryDisk`; `S3Disk` presigns with MinIO itself (`S3DiskOptions` omits `signedUrls`), which Q1 refused | doc | `@nestjs/storage` `dist/interfaces/disk-options.interface.d.ts` (`S3DiskOptions extends Omit<StorageDiskOptions, 'signedUrls'>`), `dist/http/serve-file.util.d.ts` |
| `StorageDisk.delete(keys)` ignores keys that do not exist | test | `MediaStorageService.delete` comment and the audio-tracks e2e clean-up tests |

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| A track id that is not a UUID | 400, as every UUID route here does (`ParseUUIDPipe`) | Existing convention; it reveals nothing about other users' tracks | y - code default (`ParseUUIDPipe` on the existing routes) |
| Where the links point | An absolute URL under a new `API_URL` variable (`.env.example`: `http://localhost:3000`) | The front-end lives at another origin (`FRONTEND_URL`), so `<audio src>` needs an absolute URL | y - code default (the app has no other public base URL) |

**Open questions:** none - all resolved or logged above.

## Answers

- Q0 pedido: "sim, pode começar a user-library" (after the plan named: "cada faixa passa a ter dono, e as antigas sem dono são apagadas; listagem das faixas do próprio usuário e download; link de stream assinado, que funciona com o `<audio src>`; as faixas apagadas junto com a conta") - OWN-01, OWN-02, LIB-01, LINK-01, LINK-04, ACCDEL-01
- Q1 stream no navegador: "Link assinado pela API (Recommended) — GET /tracks/:id/stream-url (com login) devolve um link da própria API com assinatura e validade. O MinIO continua privado e só a API fala com ele. Range/206 continua funcionando." - LINK-01, LINK-02, LINK-03, RESP-02
- Q2 validade: "1 hora, quem tiver o link toca (Recommended) — Cobre uma sessão de escuta; quem receber o link toca até expirar, como num link pré-assinado de S3. O player pede outro link quando expira." - LINK-01, LINK-02, LINK-07, Out of Scope
- Q3 gerenciar: "Apagar a faixa (Recommended) — DELETE /tracks/:id apaga a faixa e os arquivos (áudio e capa) no MinIO. Sem isso o usuário não tem como limpar a nuvem dele." - DEL-01, Out of Scope
- Q4 listagem: "Mais novas primeiro, páginas de 20 (Recommended) — Ordem por data de envio decrescente, paginação por ?page=&limit= (limite máximo 100), com total. Sem busca por enquanto." - LIB-01, LIB-02, LIB-03, Out of Scope
- Q5 download: "Link assinado, \"Artista - Título.mp3\" (Recommended) — GET /tracks/:id/download-url devolve um link assinado de 1 hora que responde com Content-Disposition attachment e o nome \"Artista - Título.mp3\" (caracteres inválidos trocados). Funciona num <a href> do navegador." - LINK-04, LINK-05
- Q6 capa: "Link assinado da capa na listagem (Recommended) — Cada faixa da listagem e do detalhe traz cover.url como link assinado de 1 hora (ou null), pronto para um <img src>." - RESP-01, LINK-06, LIB-05
- Q7 rota antiga: "Substituir pelo link assinado (Recommended) — Remover GET /stream/:audioId; o único jeito de tocar passa a ser o link assinado de GET /tracks/:id/stream-url. Uma rota só para manter e testar." - LINK-09
- Q8 falha do MinIO: "Apaga no banco e loga as chaves (Recommended) — A conta/faixa some do banco na hora (o usuário não vê mais nada e os links param de funcionar); os arquivos que o MinIO não apagou ficam no log com as chaves, para limpeza manual. Igual ao que o upload já faz." - DEL-02, ACCDEL-02, LINK-08
- Q9 must never: "Ver faixa alheia (Recommended) — Um usuário lista, vê, toca, baixa ou apaga uma faixa de outro, ou descobre que ela existe.,Link além do prazo (Recommended) — Um link assinado funciona depois de 1 hora, para outro arquivo que não o assinado, ou depois de a faixa ou a conta ser apagada.,Faixa sobrevive à conta (Recommended) — Depois de apagar a conta, alguma faixa dela continua no banco ou tocável.,MinIO exposto (Recommended) — Uma resposta da API revela a chave interna do arquivo, credenciais ou um endereço direto do MinIO." - N1-N4: LIB-01, LIB-06, OWN-01, LINK-07, LINK-08, ACCDEL-01, RESP-02
- Q10 faixa alheia: "404, igual a inexistente (Recommended) — Mesma resposta de uma faixa que não existe: não revela que o id é de outra pessoa." - LIB-06
- Q11 não verificado: "Não, 403 como upload (Recommended) — Todas as rotas /tracks pedem e-mail verificado (403 email_unverified), como o upload já pede. Ele não consegue ter faixas mesmo." - LIB-07
- Q12 faixas sem dono: "Só o banco; arquivos ficam (Recommended) — A migration apaga as linhas. Os arquivos no bucket local ficam órfãos (são dados de dev; dá para limpar no console do MinIO). Nada de script extra." - OWN-02, Out of Scope
- Q13 formato da resposta: "Mesmo formato, sem chaves (Recommended) — { id, title, artist, duration, audio: { id, sizeInKb }, cover: { id, url: <link assinado 1h> } | null, createdAt, updatedAt } em todas as rotas. audio.url sai (o link de tocar vem de stream-url, sob demanda). Muda o contrato do upload." - RESP-01, RESP-02
- Q14 link ruim: "403 \"Invalid or expired link.\" (Recommended) — Mesma resposta para vencido e adulterado, como os links pré-assinados do S3. Link válido de faixa já apagada responde 404." - LINK-07, LINK-08
- Q15 paginação inválida: "400 com mensagem (Recommended) — page é inteiro ≥ 1, limit inteiro de 1 a 100; outro valor responde 400. Padrão page=1, limit=20. Página além do fim devolve lista vazia com o total." - LIB-02, LIB-03, LIB-04
- Q16 nome do arquivo: "Trocar por \"_\" (Recommended) — \"AC/DC - Back: In\" vira \"AC_DC - Back_ In.mp3\". Acentos ficam (o navegador recebe o nome em UTF-8)." - LINK-05
- Q17 apagar a conta: "Espera, depois responde 204 (Recommended) — Apaga o banco, depois os arquivos, e só então responde 204 (falha do MinIO é logada, não muda a resposta). Simples e testável." - ACCDEL-01, ACCDEL-02
- Q18 limite por IP nos links: "Sim, como as outras rotas (Recommended) — Protege a API. Um player faz poucas requisições por faixa (uma inicial e uma por seek), bem abaixo de 100/min." - LINK-10

## User Stories

### P1: Every track has an owner ⭐ MVP

**User Story**: As a user, I want what I upload to be mine alone.

**Why P1**: AD-003; every other story reads the owner.

**Acceptance Criteria**:

1. **OWN-01** WHEN a verified user uploads a track with `POST /tracks` THEN the system SHALL save it as that user's track, taking the owner only from the access token and never from a field of the request
2. **OWN-02** WHEN the feature's migration runs THEN the system SHALL delete every track that has no owner, with its audio and cover rows, and SHALL refuse to store a track without an owner afterwards
3. **OWN-03** IF the owner's account no longer exists when the uploaded track is saved THEN the system SHALL save no track and SHALL delete the uploaded audio and cover from storage

**Independent Test**: upload as user A, then read the row's owner; run the migration on a database holding an ownerless track and check it is gone.

---

### P1: One shape for a track, with no storage details ⭐ MVP

**User Story**: As a front-end, I want every route to answer a track the same way, with a cover I can show directly.

**Why P1**: Q13 and N4.

**Acceptance Criteria**:

1. **RESP-01** The system SHALL answer a track, in `POST /tracks`, `GET /tracks` and `GET /tracks/:id`, as `{ id, title, artist, duration, audio: { id, sizeInKb }, cover: { id, url } | null, createdAt, updatedAt }`, where `cover.url` is a signed cover link valid for 1 hour
2. **RESP-02** The system SHALL never include in a response body, nor in a link's URL, a storage key (`audio/…`, `covers/…`), the MinIO endpoint, the bucket name or a storage credential

**Independent Test**: upload with a cover, then scan the bodies of upload, listing, detail and both link routes for `audio/`, `covers/`, `STORAGE_S3_ENDPOINT`, the bucket and the keys.

---

### P1: List my tracks ⭐ MVP

**User Story**: As a user, I want to see my tracks, newest first.

**Why P1**: The library itself (Q4).

**Acceptance Criteria**:

1. **LIB-01** WHEN a verified user sends `GET /tracks` THEN the system SHALL answer 200 with `{ items, page, limit, total }`, where `items` holds only that user's tracks, ordered by upload time, newest first (ties by id), and `total` counts all of that user's tracks
2. **LIB-02** WHEN `GET /tracks` has no `page` or no `limit` THEN the system SHALL use `page` 1 and `limit` 20
3. **LIB-03** IF `page` is not an integer of at least 1, or `limit` is not an integer from 1 to 100 THEN the system SHALL answer 400 and list nothing
4. **LIB-04** WHEN `page` is past the last page THEN the system SHALL answer 200 with an empty `items` and the user's `total`
5. **LIB-05** WHEN a verified user sends `GET /tracks/:id` for one of their tracks THEN the system SHALL answer 200 with the track
6. **LIB-06** IF `GET /tracks/:id`, `GET /tracks/:id/stream-url`, `GET /tracks/:id/download-url` or `DELETE /tracks/:id` names a track that does not exist or belongs to another user THEN the system SHALL answer 404 with the same body, `"Track not found."`, in both cases, and change nothing
7. **LIB-07** IF a user whose email is not verified calls any `/tracks` route THEN the system SHALL answer 403 `email_unverified`, and without an access token 401

**Independent Test**: two users upload; each lists only their own, in order, across pages; A asks for B's track by id and gets the same 404 as for a random id.

---

### P1: Play, download and show a cover in a browser ⭐ MVP

**User Story**: As a user on any device, I want links my browser can use directly: `<audio src>`, `<a href>`, `<img src>`.

**Why P1**: "ouvir seus audios quando e onde quiser, e também poderá baixar os audios" (Q1, Q2, Q5, Q6).

**Acceptance Criteria**:

1. **LINK-01** WHEN a verified user sends `GET /tracks/:id/stream-url` for one of their tracks THEN the system SHALL answer 200 with `{ url, expiresAt }`, where `url` is an absolute URL under `API_URL` and `expiresAt` is 1 hour after the request
2. **LINK-02** WHEN a client sends `GET` to a stream link before it expires, with no `Authorization` header THEN the system SHALL answer 200 with `Content-Type: audio/mpeg`, `Content-Disposition: inline` and the whole file
3. **LINK-03** WHEN a client sends `GET` to a stream link before it expires, with a `Range` header THEN the system SHALL answer 206 with the requested bytes and `Content-Range`
4. **LINK-04** WHEN a verified user sends `GET /tracks/:id/download-url` for one of their tracks THEN the system SHALL answer 200 with `{ url, expiresAt }` (1 hour), and a `GET` to that `url` with no `Authorization` header SHALL answer 200 with the file, `Content-Disposition: attachment` and the file name `<artist> - <title>.mp3` (UTF-8 in `filename*`)
5. **LINK-05** WHEN the download file name is built THEN the system SHALL replace each `/`, `\`, `:`, `*`, `?`, `"`, `<`, `>`, `|` and control character of the artist and the title with `_`, keeping every other character, accents included
6. **LINK-06** WHEN a client sends `GET` to a track's `cover.url` before it expires, with no `Authorization` header THEN the system SHALL answer 200 with `Content-Type: image/jpeg`, `Content-Disposition: inline` and the cover
7. **LINK-07** IF a client sends `GET` to a link more than 1 hour after it was issued, or to a link with any part changed (the track, the kind of file, the expiry or the signature) THEN the system SHALL answer 403 with the message `"Invalid or expired link."` and send no file
8. **LINK-08** IF a client sends `GET` to an unexpired, untouched link whose track has been deleted, by `DELETE /tracks/:id` or with its account THEN the system SHALL answer 404 and send no file
9. **LINK-09** WHEN a client sends `GET /stream/:audioId` THEN the system SHALL answer 404: the signed links replace that route (supersedes `audio-tracks` PLAY-01 to PLAY-04 and the stream clause of TRK-13)
10. **LINK-10** IF one IP sends more than 100 requests in a minute, signed-link requests counted with every other route THEN the system SHALL answer 429 to the requests past 100, as `accounts` LIM-02 does

**Independent Test**: get a stream link, play it with and without `Range` and with no token; get a download link for "AC/DC - Back: In" and read the file name; move the clock past 1 hour; change one character; delete the track.

---

### P1: Delete a track ⭐ MVP

**User Story**: As a user, I want to remove a track from my cloud.

**Why P1**: Q3.

**Acceptance Criteria**:

1. **DEL-01** WHEN a verified user sends `DELETE /tracks/:id` for one of their tracks THEN the system SHALL answer 204, the track SHALL no longer be listed or found, and its audio and cover SHALL be removed from storage
2. **DEL-02** IF storage fails to remove a deleted track's files THEN the system SHALL still delete the track from the database and answer 204, and SHALL log an error line naming the keys that were not removed
3. **DEL-03** WHEN two `DELETE /tracks/:id` for the same track arrive together THEN the system SHALL answer exactly one of them 204 and the other 404

**Independent Test**: upload, delete, then list, ask for the track and read the in-memory disk's keys; repeat with a disk whose `delete` throws and read the log.

---

### P1: An account leaves nothing behind ⭐ MVP

**User Story**: As a user who deletes the account, I want my audio gone too.

**Why P1**: N3, Q17.

**Acceptance Criteria**:

1. **ACCDEL-01** WHEN `DELETE /me` succeeds THEN the system SHALL delete every track of the user from the database and remove their audio and cover files from storage before answering 204
2. **ACCDEL-02** IF storage fails to remove the files of a deleted account THEN the system SHALL still delete the account and its tracks, answer 204, and log an error line naming the keys that were not removed

**Independent Test**: a user with two tracks deletes the account; no track row of theirs remains, the disk holds none of their keys, and their links answer 404.

---

## Sources

- `.specs/STATE.md` AD-001, AD-003, AD-004
- `.specs/features/accounts/spec.md` - `DELETE /me` (ACC-01), the verified-email guard (VER-05), the IP limit (LIM-02)
- `.specs/features/audio-tracks/spec.md` - PLAY-01 to PLAY-04 and TRK-13, superseded by LINK-09
- `@nestjs/storage`: `dist/http/serve-file.util.d.ts`, `dist/interfaces/http-options.interface.d.ts`, `dist/interfaces/disk-options.interface.d.ts`
