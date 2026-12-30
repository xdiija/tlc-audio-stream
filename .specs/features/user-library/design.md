# User Library Design

**Spec**: `.specs/features/user-library/spec.md`
**Status**: Draft
**Reviewed**: review.md

---

## Architecture Overview

Tracks gain a required owner (`Track.userId`, FK to `User`, `ON DELETE CASCADE`). Every `/tracks` route takes the owner from `@CurrentUser()` and passes it into the repository query, so a foreign track is never loaded. Files are reached by stateless signed links, as the user chose: "HMAC sem estado (Recommended) — GET /media/<token>: o token leva { trackId, tipo, expira } e uma assinatura HMAC-SHA256 com um segredo novo (MEDIA_LINK_SECRET). A API confere assinatura e prazo, busca a faixa no banco (apagada = 404) e serve o arquivo com serveFile. Nada novo no banco; o link não contém a chave do MinIO." (2026-12-29). `GET /stream/:audioId` and its controller, service and repository go away (LINK-09).

```mermaid
sequenceDiagram
    participant B as Browser / client
    participant TG as IpThrottlerGuard (APP_GUARD, 100/min per IP)
    participant AG as AuthenticationGuard (global)
    participant TC as TrackController (/tracks, verified email)
    participant MC as MediaController (/media, @Public)
    participant L as MediaLinkSigner
    participant S as TrackManagementService
    participant R as TrackRepository
    participant D as MediaStorageService (MinIO)
    B->>TG: GET /tracks/:id/stream-url (Bearer)
    TG->>AG: under the limit
    AG->>TC: req.user (verified)
    TC->>S: getTrack(ownerId, id)
    S->>R: findForOwner(id, ownerId)  (miss or foreign -> TrackNotFound -> 404)
    TC->>L: sign(trackId, 'stream')
    TC-->>B: { url: API_URL/media/<token>, expiresAt }
    B->>TG: GET /media/<token> (no token header, maybe Range)
    TG->>MC: under the limit (counts, LINK-10)
    MC->>L: verify(token) (bad or expired -> 403)
    MC->>S: resolveMedia(trackId, kind)
    S->>R: findById(trackId)  (gone -> 404)
    MC->>D: serve(key, req, res, disposition, filename)
    D-->>B: 200 / 206
```

---

## Code Reuse Analysis

### Existing Components to Leverage

| Component | Location | How to Use |
| --- | --- | --- |
| `TrackController` upload path and its `try/catch` clean-up | `src/http/rest/controller/track.controller.ts` | Upload gains the owner; the catch already deletes stored files on any error, which covers OWN-03 |
| `TrackRepository`, `TrackEntity` | `src/persistence/repository/track.repository.ts`, `src/core/entity/track.entity.ts` | Entity gains `ownerId`; repository gains owner-scoped reads, listing and delete |
| `MediaStorageService.stream()` / `serveFile()` | `src/persistence/storage/media-storage.service.ts` | Generalized to take `disposition` and `filename`; Range/206 and 404 as the spike showed |
| `MediaStorageService.delete(keys)` | same | Track and account deletion remove files; missing keys are ignored |
| `RestResponseInterceptor` | `src/http/rest/interceptor/rest-response.interceptor.ts` | Strips every track body to the DTO, so a key-bearing field cannot leave (RESP-02) |
| `@Authenticate({ verifiedEmail: true })`, `@CurrentUser()` | `@nestjs/authentication` | Already on `TrackController`; covers every new `/tracks` route (LIB-07) |
| `IpThrottlerGuard` | `src/auth/ip-throttler.guard.ts` | Global; `/media` is counted with no change (LINK-10) |
| `UserRepository.delete` transaction | `src/persistence/repository/user.repository.ts:61` | Extended to lock the user, collect track keys and let the FK cascade the tracks |
| e2e support: `signedInAgent`, `InMemoryDisk` override, `ResettableThrottlerStorage` | `src/__test__/support/` | All new e2e files |

### Integration Points

| System | Integration Method |
| --- | --- |
| Postgres | Migration `user_library`: `DELETE FROM "Track"` (Audio and Cover cascade), then `ADD COLUMN "userId" uuid NOT NULL` with the FK and index. Created with `--create-only`, the `DELETE` added by hand, applied with `migrate deploy` (AGENTS.md) |
| `AccountService.deleteAccount` | After `userRepository.delete` returns the keys, calls `MediaStorageService.delete` and logs a failure (ACCDEL-01, ACCDEL-02) |
| Config | New `MEDIA_LINK_SECRET` (at least 32 characters, `getOrThrow`) and `API_URL`; in `.env.example`, the local `.env` and both vitest `test.env` |

---

## Components

### MediaLinkSigner

- **Purpose**: Issue and check the signed media links.
- **Location**: `src/http/rest/media/media-link.signer.ts`
- **Interfaces**:
  - `sign(trackId: string, kind: MediaKind): { url: string; expiresAt: Date }` - `kind` is `'stream' | 'download' | 'cover'`; `expiresAt` = `Date.now()` + 3600 000 ms, exactly
  - `verify(token: string): { trackId: string; kind: MediaKind } | null` - `null` for anything but an untouched, unexpired token
- **Token**: `<payload>.<signature>`, both base64url. `payload` is the JSON `{"t":trackId,"k":"s"|"d"|"c","e":<unix milliseconds>}`; `signature` is HMAC-SHA256 of the payload segment with `MEDIA_LINK_SECRET`. `verify` first requires the whole token to match `^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$` (Node's base64url decoder is lenient: an edited last character or an inserted `*` can decode to the same bytes). It then re-encodes the recomputed HMAC as base64url and compares the two ASCII strings with `timingSafeEqual`, lengths checked first; decoded bytes are never compared. Only then does it parse the JSON, requires a UUID `t`, a known `k` and an integer `e`, and refuses when `Date.now() > e`. The URL is `${API_URL}/media/${token}`: no key, bucket or endpoint (RESP-02).
- **Dependencies**: `ConfigService` (`MEDIA_LINK_SECRET`, `API_URL`), `node:crypto`
- **Reuses**: nothing; `@nestjs/storage` signed URLs do not apply to `S3Disk` (External behavior)

### MediaController

- **Purpose**: Serve a file behind a signed link, without a bearer token.
- **Location**: `src/http/rest/controller/media.controller.ts`
- **Interfaces**: `GET /media/:token`, `@Public()` - `verify` null → 403 `"Invalid or expired link."` (LINK-07); `TrackManagementService.resolveMedia` → `TrackNotFoundException` → 404 (LINK-08); then `MediaStorageService.serve(key, req, res, { disposition, filename })`: stream → `inline`; download → `attachment` with `downloadFileName(track)` (LINK-05); cover → `inline` (a track without a cover → 404)
- **Dependencies**: `MediaLinkSigner`, `TrackManagementService`, `MediaStorageService`

### TrackController (extended)

- **Purpose**: The owner's track routes.
- **Location**: `src/http/rest/controller/track.controller.ts`
- **Interfaces** (all under the class's `@Authenticate({ verifiedEmail: true })`, owner from `@CurrentUser()`):
  - `POST /tracks` - as today, with `ownerId: user.id`; the response through `toTrackResponse` (RESP-01)
  - `GET /tracks?page&limit` → `TrackListResponseDto` (LIB-01 to LIB-04); `parsePage(query)` refuses with 400 anything but a single string of digits with `page >= 1` and `1 <= limit <= 100` (LIB-03); `page` has no upper bound (it is parsed with `Number`; one past `Number.MAX_SAFE_INTEGER` is still past the end, LIB-04)
  - `GET /tracks/:id` (`ParseUUIDPipe`) → `TrackResponseDto` (LIB-05)
  - `GET /tracks/:id/stream-url`, `GET /tracks/:id/download-url` → `MediaLinkResponseDto` (LINK-01, LINK-04)
  - `DELETE /tracks/:id` → 204 (DEL-01)
  - `TrackNotFoundException` → 404 `"Track not found."` (LIB-06)
- `toTrackResponse(track)` builds the body once for every route: `audio: { id, sizeInKb }` and `cover: { id, url: signer.sign(track.id, 'cover').url } | null`.

### TrackManagementService (extended)

- **Location**: `src/core/service/track-management.service.ts`
- **Interfaces**:
  - `createTrack(data & { ownerId })` - unchanged otherwise; a missing owner surfaces as `OwnerNotFoundException` from the repository (OWN-03)
  - `listTracks(ownerId, page, limit): { items: TrackEntity[]; total: number }`
  - `getTrack(ownerId, id): TrackEntity` - throws `TrackNotFoundException`
  - `deleteTrack(ownerId, id): void` - `repository.deleteForOwner` returns the keys or `undefined` (→ `TrackNotFoundException`); then `MediaStorageService.delete(keys)`, a failure logged with the keys and swallowed (DEL-02)
  - `resolveMedia(trackId, kind): { key: string; track: TrackEntity }` - `repository.findById` (no owner: the signature is the authority); missing track, or `cover` on a track without one → `TrackNotFoundException`
- **Dependencies**: `TrackRepository`, `AudioMetadataService`, `MediaStorageService`, `Logger`

### TrackRepository (extended)

- **Location**: `src/persistence/repository/track.repository.ts`
- **Interfaces**:
  - `create(track)` - writes `userId`; Prisma `P2003` (FK) → `OwnerNotFoundException`, checked before `handleAndThrowError` flattens the error
  - `findForOwner(id, ownerId)` - `findFirst({ where: { id, userId } })`
  - `findById(id)` - as today
  - `listForOwner(ownerId, page, limit)` - `count({ where: { userId } })` first; when `(page - 1) * limit >= total` (any `page` past the end, however large) it returns `{ items: [], total }` without a second query, so no huge `OFFSET` reaches Postgres. Otherwise `findMany({ where: { userId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * limit, take: limit, include })`. Two reads, no transaction: an upload landing between them shifts `total` by one, which the next request corrects
  - `deleteForOwner(id, ownerId): string[] | undefined` - one `delete({ where: { id, userId }, include: { Audio: true, Cover: true } })`; `P2025` → `undefined`. A single statement, so of two concurrent deletes exactly one gets the row (DEL-03)

### UserRepository.delete (extended)

- **Interfaces**: `delete(id): Promise<string[]>` - the storage keys of the deleted user's tracks.
- **Order, in one interactive transaction**: `SELECT 1 FROM "User" WHERE id = $1 FOR UPDATE` (an upload's FK check takes `KEY SHARE` on that row, so an insert waits for this transaction and then fails the FK, which OWN-03 handles); read every `Audio.url` and `Cover.url` of the user's tracks; delete tokens and reset codes as today; delete the user (tracks, audio and cover rows cascade). An upload committed before the lock is in the key list.

### AccountService.deleteAccount (extended)

- After `userRepository.delete` returns the keys: `MediaStorageService.delete(keys)`; a failure is logged with the keys (error name and keys only) and the call still resolves (ACCDEL-02).

### downloadFileName

- **Location**: `src/core/entity/track.entity.ts` (`TrackEntity.downloadFileName()`)
- `${artist} - ${title}.mp3` with each of `/ \ : * ? " < > |` and U+0000–U+001F, U+007F replaced by `_` (LINK-05). Replacing `/` first also keeps `serveFile` from cutting the name (External behavior).

### Removed

`MediaPlayerController` (+ spec), `MediaPlayerService`, `AudioRepository`, `src/__test__/audio-streaming.e2e-spec.ts`: their behavior moves to `/media` (LINK-09). The commit names each deleted test file with `Test deleted: <path> - <why>`.

---

## Data Models

```prisma
model Track {
  // ...existing fields
  userId String @db.Uuid
  User   User   @relation(fields: [userId], references: [id], onDelete: Cascade, onUpdate: Cascade)

  @@index([userId, createdAt(sort: Desc), id(sort: Desc)])
}

model User {
  // ...existing fields
  Track Track[]
}
```

Response DTOs (`src/http/rest/dto/response/track-response.dto.ts`): `AudioResponseDto { id, sizeInKb }` (no `url`), `CoverResponseDto { id, url }`, `TrackResponseDto` as RESP-01, `TrackListResponseDto { items: TrackResponseDto[]; page; limit; total }` (`@ValidateNested({ each: true })`), `MediaLinkResponseDto { url; expiresAt }`.

---

## Error Handling

- New domain exceptions: `TrackNotFoundException` (→ 404 `"Track not found."`), `OwnerNotFoundException` (→ 401, the token's user no longer exists, the same answer `JwtAuth` gives a deleted user on the next request).
- Upload: the owner FK is checked by the insert itself; on `OwnerNotFoundException` the existing catch deletes the stored files before answering (OWN-03).
- Deletion order: database first, storage second, so a storage failure never leaves a track that points at missing files; orphan files are logged by key (DEL-02, ACCDEL-02, Q8).
- `/media`: signature and expiry are checked before any database read; the track is read before any storage call.

---

## Must never

| # | Mechanism |
| --- | --- |
| N1 | Every `/tracks` read and delete passes `ownerId` from `@CurrentUser()` into the query's `where` (`findForOwner`, `listForOwner`, `deleteForOwner`); a foreign and a missing id both raise `TrackNotFoundException`, mapped once to the same 404. The upload's owner is `user.id` only. |
| N2 | `MediaLinkSigner.verify`: HMAC-SHA256 over the payload that holds track, kind and expiry, compared in constant time, expiry checked against `Date.now()`; `/media` reads the track on every request, so a deleted track (or account) answers 404. |
| N3 | FK `Track.userId → User ON DELETE CASCADE` inside `UserRepository.delete`'s transaction with the user row locked `FOR UPDATE`; keys collected in the same transaction and removed from storage before the 204. |
| N4 | DTOs carry no key field; `cover.url` is only ever `MediaLinkSigner` output, whose token holds a track id, a kind and an expiry; `RestResponseInterceptor` drops anything else; the RESP-02 test scans every body and link. |

---

## Risks & Concerns

| Concern | Location (file:line) | Impact | Mitigation |
| --- | --- | --- | --- |
| `handleAndThrowError` turns every Prisma error into a plain `Error`, losing `P2003`/`P2025` | `src/persistence/repository/track.repository.ts` (`handleAndThrowError`) | FK and not-found cases would surface as 500 | The new methods test the Prisma code before calling it |
| A link's token appears in request URLs, which traces and access logs may keep | `src/app.module.ts` (`ObserveModule`) | A logged link plays for up to 1 hour | Accepted by Q2 ("quem tiver o link toca"); the token holds no key |
| `MEDIA_LINK_SECRET` has no rotation | `.env` | A leaked secret forges links until it changes; changing it voids every link | One secret now; rotation is not in the spec |
| The listing signs one cover link per item | `TrackController.list` | CPU per page | HMAC per item is microseconds; at most 100 per page |
| Adding a required column to a table with rows fails in `migrate dev` | `database/migrations/` | Migration stops | `--create-only`, the `DELETE FROM "Track"` added before the `ALTER`, then `migrate deploy` (OWN-02, AD-003) |
| Existing e2e (`track-upload`) asserts `audio.url` equals the stored key | `src/__test__/track-upload.e2e-spec.ts` | Breaks with RESP-01 | Those assertions read the key from the database row instead; no assertion dropped |

---

## Tech Decisions

| Decision | Choice | Rationale |
| --- | --- | --- |
| Link format | Stateless HMAC token in the path, `/media/<token>` | The user's choice (quoted above); no table, no clean-up |
| `expiresAt` precision | Milliseconds | A link then lasts exactly 1 hour (LINK-07), and the response shows what the token enforces |
| `/media` authority | The signature alone; the owner is not checked again | The link is meant for whoever holds it (Q2); deletion still ends it (LINK-08) |
| Account deletion and concurrent uploads | Row lock `FOR UPDATE` on the user | Closes the gap where a track inserted mid-deletion would leave orphan files without a key in the log |
