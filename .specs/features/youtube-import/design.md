# YouTube Import Design

**Spec**: `.specs/features/youtube-import/spec.md`
**Status**: Approved
**Reviewed**: review.md

---

## Architecture Overview

`POST /tracks/import` validates the link and the texts, saves the track as `importing` and answers 202. The import itself runs in the same process (AD-008), as a promise held by `YoutubeImportService`. The database status is the truth: every write that ends an import is conditional on the row still being `importing`, so a delete, a timeout or a restart that got there first wins.

The audio goes `yt-dlp` (stdout) → `ffmpeg` (stdin → MP3 on stdout) → `MediaStorageService.put` → MinIO, and never touches the local disk (AGENTS.md "File storage"). The pipe was run in the spike: a valid 19 s MP3 starting with `ID3`.

```mermaid
flowchart TD
    A[POST /tracks/import] --> B{parseYoutubeVideoId}
    B -- no --> E400[400 IMP-06, YouTube never called]
    B -- id --> C{title/artist sent are valid?}
    C -- no --> E400b[400 IMP-03]
    C -- yes --> D[TrackRepository.createImport: tx, User FOR UPDATE]
    D -- same video importing/ready --> E409[409 IMP-08]
    D -- 3 importing --> E429[429 IMP-11]
    D -- user gone --> E401[401]
    D -- saved importing --> R[202 + YoutubeImportService.start]
    R --> F[YoutubeSource.fetchInfo]
    F -- unavailable / live --> X1[failImport unavailable]
    F -- estimate > 50 MB --> X2[failImport too_large]
    F -- ok --> M[applyMetadata: only omitted fields]
    M --> P[openMp3 → guard: detectMp3 + byte count → put audio/uuid.mp3]
    P -- > 50 MB --> X3[delete key, failImport too_large]
    P -- error / not MP3 / 10 min --> X4[delete key, failImport source_error]
    P -- stored --> Q[readDurationInSeconds]
    Q -- undefined --> X4
    Q -- ok --> S[TrackRepository.completeImport: tx, User FOR SHARE, Track FOR UPDATE, status importing?]
    S -- true --> OK[ready]
    S -- false: deleted/failed meanwhile --> DK[delete key]
```

---

## Code Reuse Analysis

### Existing Components to Leverage

| Component | Location | How to Use |
| --- | --- | --- |
| `TrackEntity.checkText` | `src/core/entity/track.entity.ts:67` | Validates a `title`/`artist` the user sent (IMP-03); `createImport` calls it only for the fields present |
| `AudioEntity.MAX_AUDIO_BYTES` | `src/core/entity/audio.entity.ts:16` | The 50 MB bound of the byte guard and of the size estimate |
| `detectMp3` | `src/http/rest/upload/audio-upload.options.ts:25` | Moved to `src/core/entity/mp3.ts` (the core may not import from `http/`); `audio-upload.options.ts` imports it from there |
| `AudioMetadataService.readDurationInSeconds` | `src/persistence/storage/audio-metadata.service.ts:16` | Reads the stored MP3's duration, as the upload does |
| `MediaStorageService` | `src/persistence/storage/media-storage.service.ts` | Gains `put(key, body, { signal })`; still the only class that touches the disk |
| `UserRepository.delete` (User `FOR UPDATE`) | `src/persistence/repository/user.repository.ts:63` | Unchanged. `completeImport` takes `FOR SHARE` on the same row, so the two serialize (N2) |
| `TrackController` error mapping, `ownTrack`, `toTrackResponse` | `src/http/rest/controller/track.controller.ts` | The new route lives here, under the same `@Authenticate({ verifiedEmail: true })` (IMP-07) |
| `RestResponseInterceptor` + `TrackResponseDto` | `src/http/rest/interceptor/`, `src/http/rest/dto/response/track-response.dto.ts` | The DTO gains the nullable fields; the interceptor validates them as today |
| `InMemoryDisk` override, `signedInUser()` | `src/__test__/user-library.e2e-spec.ts:55`, `src/__test__/support/auth.ts` | e2e setup of the new spec file |

### Integration Points

| System | Integration Method |
| --- | --- |
| Postgres | New columns on `Track`. An importing or failed track has no `Audio` row (the relation is already optional: `Audio Audio?`) |
| MinIO | `MediaStorageService.put` with an `AsyncIterable<Uint8Array>` body (`StorageBody` in `@nestjs/storage` `dist/interfaces/storage-disk.interface.d.ts:7`) and an `AbortSignal` |
| YouTube | `yt-dlp` and `ffmpeg` child processes, behind the `YoutubeSource` port |
| `AccountService.deleteAccount` | Calls `YoutubeImportService.cancelForOwner(userId)` after `userRepository.delete` |
| `web-frontend` (other feature, AD-007) | Consumes `POST /tracks/import`, `status` and `failureReason` as this spec defines them |

---

## Components

### `parseYoutubeVideoId`

- **Purpose**: Turns the request's `url` into an 11-character video id, or `undefined` (IMP-05, IMP-06, N3).
- **Location**: `src/core/entity/youtube-video.ts`
- **Interfaces**:
  - `parseYoutubeVideoId(url: unknown): string | undefined`. `undefined` unless all of these hold: `url` is a string of at most 2048 characters; `new URL(url)` parses; the protocol is `http:` or `https:`; no username, password or port; and one of:
    - the host is `youtube.com`, `www.youtube.com`, `m.youtube.com` or `music.youtube.com`, the path is `/watch` and the query has exactly one `v`;
    - the host is `youtube.com` or `www.youtube.com` and the path is `/shorts/<id>`;
    - the host is `youtu.be` and the path is `/<id>`.

    `<id>` must match `^[A-Za-z0-9_-]{11}$`. Other query parameters (`list`, `t`, `si`) are ignored.
  - `youtubeWatchUrl(id: string): string`, which returns `https://www.youtube.com/watch?v=<id>`: the only URL ever passed to `yt-dlp`.
- **Reuses**: nothing; pure function, unit-tested.

### `TrackEntity` (changed)

- **Purpose**: A track that can be importing, ready or failed.
- **Location**: `src/core/entity/track.entity.ts`
- **Interfaces**:
  - New props: `status: TrackStatus` (`'importing' | 'ready' | 'failed'`), `failureReason: TrackFailureReason | null` (`'unavailable' | 'too_large' | 'source_error' | 'interrupted'`), `sourceVideoId: string | null`. `audio` becomes `AudioEntity | undefined`, and `getAudio()` returns `AudioEntity | undefined`.
  - `createNew(...)` (upload) sets `status: 'ready'`, `failureReason: null`, `sourceVideoId: null`.
  - `static createImport({ ownerId, videoId, title?: unknown, artist?: unknown }): TrackEntity`. A field that is present (not `undefined`) goes through `checkText` (IMP-03). A field that is omitted gets `"YouTube <videoId>"` / `"YouTube"` (IMP-12). The track is `importing` with no audio.
  - `static videoText(value: unknown): string | undefined` takes the video's title or channel, trims it and cuts it to 200 UTF-16 units, dropping a trailing lone high surrogate. Blank or not a string gives `undefined`, and the provisional value stays (IMP-04).
  - `isReady(): boolean`.
- **Reuses**: `checkText`, `MAX_TEXT_LENGTH`.

### Domain exceptions (new)

- **Location**: `src/core/exception/`
- `InvalidYoutubeUrlException` (`"Invalid YouTube URL."`), `TrackAlreadyImportedException` (`"Track already imported."`), `TooManyImportsException` (`"Too many imports in progress."`), `TrackNotReadyException` (`"Track is not ready."`), all extending `DomainException`.
- `YoutubeVideoUnavailableException` and `YoutubeSourceException`: the two failures a `YoutubeSource` throws.

### `YoutubeSource` (port)

- **Purpose**: Everything the core needs from YouTube, so tests replace it.
- **Location**: `src/core/port/youtube-source.ts`. It is an abstract class, so it can serve as the DI token.
- **Interfaces**:
  - `fetchInfo(videoId: string, signal: AbortSignal): Promise<YoutubeVideoInfo>`, where `YoutubeVideoInfo` is `{ title: unknown; channel: unknown; durationSeconds: number | null; isLive: boolean; unavailable: boolean }`.
  - `openMp3(videoId: string, signal: AbortSignal): AsyncIterable<Uint8Array>`, the MP3 bytes. The iterable throws one of the two exceptions above when the source fails, and stops when `signal` aborts.
- **Dependencies**: none.

### `YtDlpYoutubeSource` (adapter)

- **Purpose**: The real `YoutubeSource`, built on child processes.
- **Location**: `src/youtube/yt-dlp-youtube.source.ts`, with `src/youtube/yt-dlp-errors.ts` and `src/youtube/youtube.config.ts`.
- **Interfaces**:
  - `fetchInfo` spawns `YT_DLP_PATH` with `--ignore-config --js-runtimes node:<process.execPath> --no-playlist --no-warnings -J --skip-download -- <youtubeWatchUrl(id)>`. It uses `spawn(file, args, { signal })` with no shell. Stdout is capped at 16 MB and stderr at 64 KB. From the JSON it reads:
    - `title`;
    - `channel ?? uploader`;
    - `duration`;
    - `isLive`, true when `live_status` is `is_live`, `is_upcoming` or `post_live`;
    - `unavailable`, true when `availability` is `private`, `premium_only`, `subscriber_only` or `needs_auth`.

    A non-zero exit throws `classifyYtDlpError(stderr)`: the spike saw removed, age-restricted and finished-live videos fail here, at `-J`, with exit 1 (STAT-03). JSON that does not parse, or stdout over the cap, throws `YoutubeSourceException`.
  - `openMp3` spawns `yt-dlp ... -f bestaudio/best -o - --quiet -- <url>` and pipes its stdout into `FFMPEG_PATH -hide_banner -loglevel error -i pipe:0 -vn -f mp3 -b:a 128k pipe:1`. It yields ffmpeg's stdout chunks. After the last chunk it awaits both exits, and a non-zero exit throws `classifyYtDlpError(stderr)`. An ffmpeg failure throws `YoutubeSourceException`. Abort, or a consumer that stops early (`return()`), kills both processes.
  - `classifyYtDlpError(stderr: string): YoutubeVideoUnavailableException | YoutubeSourceException` checks the rate-limit and block texts first, and those are `YoutubeSourceException` ("try again later", "Your IP is likely being blocked", "captcha"). Then `YoutubeVideoUnavailableException` when the `ERROR:` line contains "Video unavailable", "This video is unavailable", "Private video", "confirm your age", "not available in your country", "has been removed", "live stream recording is not available", "This live event" or "Premieres in". Anything else is `YoutubeSourceException`. This is a pure function, unit-tested with the spike's exact strings.
  - Config: `YT_DLP_PATH` (default `yt-dlp`), `FFMPEG_PATH` (default `ffmpeg`) in `.env.example`.
- **Dependencies**: `ConfigService`.

### `YoutubeImportService`

- **Purpose**: Starts, runs, cancels and recovers imports (IMP-01..12, STAT-03..06, DEL-01, DEL-02).
- **Location**: `src/core/service/youtube-import.service.ts`
- **Interfaces**:
  - `startImport(ownerId: string, body: { url?: unknown; title?: unknown; artist?: unknown }): Promise<TrackEntity>` runs, in order:
    1. `parseYoutubeVideoId`, else `InvalidYoutubeUrlException`;
    2. `TrackEntity.createImport` (may throw `InvalidTrackException`);
    3. `trackRepository.createImport(track)` (409 / 429 / owner gone);
    4. `run(...)` started without being awaited; it never rejects, because its own `catch` logs.

    It then returns the track.
  - `cancel(trackId: string): void` and `cancelForOwner(ownerId: string): void` abort the in-flight job(s) with reason `cancelled`. Neither writes a status.
  - `onApplicationBootstrap()` calls `trackRepository.failAllImporting()` (STAT-06).
  - `@Interval(60_000) sweepStaleImports()` calls `trackRepository.failStaleImports(new Date(Date.now() - 11 * 60_000))` and deletes the keys it returns (Q19, STAT-05). A live job is aborted by its own 10-minute timer first, so the sweep only ever finds rows whose last write failed. A failing sweep is logged and retried next minute.
  - `onModuleDestroy()` aborts every job with reason `shutdown` and writes no status, so the next boot marks them `interrupted`. This keeps `app.close()` in tests from leaving jobs running.
  - private `run(track, sentTitle: boolean, sentArtist: boolean)`. Jobs live in `Map<trackId, { ownerId, controller }>`, and a 10-minute `setTimeout` aborts with reason `timeout` (STAT-05). Steps:
    1. `fetchInfo`. If `unavailable` or `isLive`, the reason is `unavailable`.
    2. When `durationSeconds * 16000 > MAX_AUDIO_BYTES` (128 kbit/s), the reason is `too_large`, decided before any download.
    3. `applyMetadata` for the omitted fields, using `videoText`.
    4. key = `audio/<uuid>.mp3`. `trackRepository.setPendingKey(id, key)` (conditional on `importing`; `false` ends the job with no write). Then `mediaStorageService.put(key, mp3Guard(openMp3(...)), { signal })`.
    5. `readDurationInSeconds(key)`. `undefined` is `source_error`.
    6. `completeImport(id, ownerId, AudioEntity.createNew({ url: key, sizeInKb: Math.ceil(size / 1024), duration: Math.round(duration) }))`, where `size` is what `put` returned (IMP-02). `false` means the key is deleted.

    On any failure, it first deletes the key (when step 4 started; `delete` ignores missing keys) and logs the key if that fails. Then:
    - a `cancelled` or `shutdown` abort writes no status;
    - any other failure runs `failImport(id, reason)`. The reason is `unavailable` for `YoutubeVideoUnavailableException`, `too_large` for the guard's `Mp3TooLargeError`, and `source_error` for everything else, `timeout` included.

    The `finally` block clears the timer and the map entry.
  - `mp3Guard(source: AsyncIterable<Uint8Array>): AsyncIterable<Uint8Array>` (exported, unit-tested) holds bytes back until it has 3 of them. If `detectMp3` refuses them, it throws `YoutubeSourceException`. It counts every byte and throws `Mp3TooLargeError` at `MAX_AUDIO_BYTES + 1`. The rule runs in the core, so no `YoutubeSource` (fake or real) can make a track ready without it (N4).
- **Dependencies**: `TrackRepository`, `MediaStorageService`, `AudioMetadataService`, `YoutubeSource`.

### `TrackRepository` (changed)

- **Location**: `src/persistence/repository/track.repository.ts`
- **Interfaces**:
  - `createImport(track): Promise<TrackEntity>` runs in one `$transaction`:
    1. `SELECT 1 FROM "User" WHERE id = $owner FOR UPDATE`; no row throws `OwnerNotFoundException`;
    2. `findFirst({ userId, sourceVideoId, status: { in: ['importing', 'ready'] } })` throws `TrackAlreadyImportedException`;
    3. `count({ userId, status: 'importing' }) >= 3` throws `TooManyImportsException`;
    4. `track.create`.

    The user row lock serializes a user's concurrent imports, so a double click cannot pass steps 2 and 3 twice. 409 is checked before 429.
  - `applyMetadata(id, { title?, artist? })` is `updateMany({ where: { id, status: 'importing' } })`.
  - `completeImport(id, ownerId, audio: AudioEntity): Promise<boolean>` runs in one `$transaction`:
    1. `SELECT 1 FROM "User" WHERE id = $owner FOR SHARE`; no row returns `false`;
    2. `SELECT status FROM "Track" WHERE id = $id AND "userId" = $owner FOR UPDATE`; returns `false` unless the status is `importing`;
    3. update the status to `ready`, set `failureReason` to null and refresh `updatedAt`;
    4. `audio.create`.

    It returns `true`.
  - `failImport(id, reason)` is `updateMany({ where: { id, status: 'importing' }, data: { status: 'failed', failureReason } })`.
  - `setPendingKey(id, key): Promise<boolean>` is `updateMany({ where: { id, status: 'importing' }, data: { pendingAudioKey: key } })`, and `count === 1`.
  - `failAllImporting(): Promise<string[]>` is one statement: `UPDATE "Track" SET status = 'failed', "failureReason" = 'interrupted', "pendingAudioKey" = NULL WHERE status = 'importing' RETURNING` the old `pendingAudioKey` (read through a CTE). `onApplicationBootstrap` deletes the returned keys and logs them if storage fails.
  - `failStaleImports(cutoff: Date): Promise<string[]>` is the same statement as `failAllImporting` with `failureReason = 'source_error'` and `AND "createdAt" < cutoff`.
  - `completeImport` and `failImport` also set `pendingAudioKey` to null. `deleteForOwner` returns `pendingAudioKey` with the `Audio` key, and `UserRepository.delete` collects it with each track's `Audio` key. A `put` that finishes after such a delete is caught by `completeImport` returning `false`.
  - `deleteForOwner` becomes a `$transaction`:
    1. `SELECT id FROM "Track" WHERE id AND "userId" FOR UPDATE`; no row returns `undefined`;
    2. read its `Audio`;
    3. `track.delete`.

    It returns the keys. The current single `delete` with `include` reads `Audio` before deleting, which could miss an `Audio` committed in between (N2). Of two concurrent deletes, the second finds no row, which keeps DEL-03 from `user-library`.
  - `findForOwner`, `findById` and `listForOwner` return tracks without `Audio` too. Today all three drop them (`track.repository.ts:62`, `:77`, `:106`). `mapToEntity` takes `Audio | null`.
  - `create` (upload) writes `status: 'ready'`.

### `TrackManagementService` (changed)

- `getReadyTrack(ownerId, id)` is `getTrack` plus `TrackNotReadyException` when the track is not ready (STAT-07).
- `resolveMedia` throws `TrackNotFoundException` when the track has no audio. A link is only issued for a ready track, so this is a guard, not a path users take.
- `deleteTrack` calls `youtubeImportService.cancel(id)` after the repository delete.

### `TrackController` (changed)

- `@Post('import') @HttpCode(202)` `importTrack(@CurrentUser() user, @Body() body)` calls `startImport(user.id, body ?? {})`. It maps `InvalidYoutubeUrlException` and `InvalidTrackException` to 400, `TrackAlreadyImportedException` to `ConflictException`, `TooManyImportsException` to `HttpException(…, 429)` and `OwnerNotFoundException` to 401. The response is `TrackResponseDto`.
- `streamUrl` and `downloadUrl` use `getReadyTrack`, and `TrackNotReadyException` maps to `ConflictException` (STAT-07).
- `toTrackResponse` adds `status` and `failureReason`, and sends `duration` and `audio` as `null` when there is no audio (STAT-01, STAT-02).

### `MediaStorageService.put` (new method)

- `put(key: string, body: AsyncIterable<Uint8Array>, { signal }): Promise<{ size: number }>` calls `mediaDisk.put(key, body, { contentType: 'audio/mpeg', signal })` and returns its `StorageWriteResult.size` (`@nestjs/storage` `storage-disk.interface.d.ts:22-27`).

---

## Data Models

```prisma
enum TrackStatus {
  importing
  ready
  failed
}

model Track {
  // ...existing fields
  status        TrackStatus @default(ready)
  /// unavailable | too_large | source_error | interrupted; null unless failed.
  failureReason String?     @db.VarChar
  /// The YouTube video id of an imported track; null for an upload.
  sourceVideoId String?     @db.VarChar(11)
  /// The key an import is writing to, until it is ready or failed: found and deleted after a crash.
  pendingAudioKey String?   @db.VarChar

  @@index([userId, status])
  @@index([userId, sourceVideoId])
}
```

The migration is `youtube_import`. It only adds columns, so it drops no data. Existing rows become `ready` through the default. There is no partial unique index: Prisma's schema cannot express one, and a later `migrate dev` would drop it as drift. The user row lock in `createImport` is what prevents duplicates.

```typescript
type TrackStatus = 'importing' | 'ready' | 'failed';
type TrackFailureReason = 'unavailable' | 'too_large' | 'source_error' | 'interrupted';
```

`TrackResponseDto`:
- `status` is `@IsIn([...])`.
- `failureReason`, `duration` and `audio` are each `@ValidateIf((_, v) => v !== null)` plus their current validators.

---

## Error Handling

- **Order of checks in `POST /tracks/import`:** url, then texts, then (inside the transaction) owner, duplicate and limit. Nothing is written and YouTube is not called before all of them pass (IMP-03, IMP-06).
- **Background failures:** they never reach an HTTP response. Each one ends in `failImport` with a reason, or in no write when the job was cancelled or shut down. If `failImport` or `completeImport` throws (database down), the error is logged, and `sweepStaleImports` fails the row within about 12 minutes of its creation.
- **Cleanup:** storage deletion after a failure or a `false` from `completeImport` is logged by key when it fails, as `TrackController.deleteStoredFiles` does.

---

## Must never

| # | Mechanism |
| --- | --- |
| N1 | The owner comes only from `@CurrentUser()`. `createImport`'s duplicate query and count are both scoped to `userId`, and there is no cross-user uniqueness, so another user's track can neither block nor be revealed (IMP-10). Every read stays `findForOwner`/`listForOwner` |
| N2 | `completeImport` makes the job's last write conditional, in one transaction: User `FOR SHARE` (waits for or loses to `UserRepository.delete`'s `FOR UPDATE`), Track `FOR UPDATE`, and status `importing`. `false` deletes the stored key. `deleteForOwner` locks the Track row before reading its `Audio`, so it cannot miss one committed concurrently. `cancel`/`cancelForOwner` only save work; correctness does not depend on them |
| N3 | `parseYoutubeVideoId` allow-lists hosts and paths and returns only an `[A-Za-z0-9_-]{11}` id. The port takes the id, never a URL. The adapter builds `youtubeWatchUrl(id)` itself and spawns with no shell, with `--ignore-config` and `--no-playlist` |
| N4 | `mp3Guard` (in the core) refuses non-MP3 bytes and anything over 50 MB while streaming. The duration must read before `completeImport`. A 10-minute abort, `failImport` on every error path, the one-minute `sweepStaleImports` (rows older than 11 minutes) and `failAllImporting` at boot ensure nothing stays `importing` |

---

## Risks & Concerns

| Concern | Location (file:line) | Impact | Mitigation |
| --- | --- | --- | --- |
| `unavailable` vs `source_error` is told apart by `yt-dlp`'s error text, which can change between versions | `src/youtube/yt-dlp-errors.ts` | A new message shows as `source_error` | Unknown text defaults to `source_error`, never to a wrong `unavailable`. A unit test pins the spike's strings |
| YouTube blocks an IP that downloads too much; the threshold is not published | spec External behavior | Imports fail with `source_error` for up to an hour | IMP-11's 3 per user. A global limit is out of scope; noted for the README |
| `yt-dlp`, `ffmpeg` and Node must be installed on the server; a missing binary makes every import `source_error` | `src/youtube/youtube.config.ts` | Silent breakage in a new environment | `YtDlpYoutubeSource.onApplicationBootstrap` runs `--version` on both and logs an error when either fails; README and `.env.example` document them |
| One instance only | AD-008 | A second instance's boot would fail the first's imports | Recorded as AD-008 |
| No global bound on concurrent imports (3 × active users child-process pairs) | `YoutubeImportService` | CPU from many `ffmpeg` encodes | Acceptable for a personal cloud; follow-up if needed |
| Listing and detail drop tracks without `Audio` today | `src/persistence/repository/track.repository.ts:62,77,106` | Importing/failed tracks would be invisible | Changed in this feature (STAT-08) |
| The existing tests compare whole track bodies with `toEqual`, so STAT-01's new fields break them | `src/__test__/user-library.e2e-spec.ts:349-359`, `:367-375`; `src/__test__/track-upload.e2e-spec.ts:126-138` | Three assertions fail | Each one gains `status: 'ready', failureReason: null`: an assertion added, none removed. AGENTS.md "Library" documents the new track shape |

---

## Tech Decisions

| Decision | Choice | Rationale |
| --- | --- | --- |
| MP3 bitrate | 128 kbit/s CBR | The 50 MB bound then means about 54 minutes, the figure the user chose from (Q3), and makes the pre-download estimate exact enough |
| Where the MP3 is produced | `yt-dlp` stdout piped into `ffmpeg`, streamed into MinIO | No local disk (AGENTS.md); verified in the spike |
| How the core reaches YouTube | `YoutubeSource` port, adapter in `src/youtube/` | Tests replace it with a fake; core keeps no process details |
| Duplicate prevention | User row `FOR UPDATE` in `createImport` | Atomic per user without a partial index Prisma would drop |
| `detectMp3` location | Moved to `src/core/entity/mp3.ts` | The core's guard needs it; the core may not import from `http/` |
| Recovery when the job's last write fails | `@nestjs/schedule` `@Interval` every minute, `ScheduleModule.forRoot()` in `AppModule` | Q19; first-party package (AGENTS.md) |
| Cancel on delete | In-process abort, plus the conditional `completeImport` | The abort saves bandwidth; the transaction is what guarantees N2 |
