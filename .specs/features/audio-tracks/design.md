# Audio Tracks Design

**Spec**: `.specs/features/audio-tracks/spec.md`
**Status**: Draft
**Reviewed**: review.md

---

## Architecture Overview

The video domain is replaced, not extended. The layers stay the same: controller → core service → repository/storage. The audio duration is read after the upload by streaming the stored file back out of the disk. User: "Reler do storage (Recommended)". The alternatives were a tee during the upload or buffering in memory.

```mermaid
sequenceDiagram
    participant C as Client
    participant M as FileFieldsInterceptor + uploadToDisk
    participant TC as TrackController
    participant TS as TrackManagementService
    participant AM as AudioMetadataService
    participant S as MediaStorageService
    participant R as TrackRepository
    C->>M: POST /tracks (audio, cover?, title, artist)
    M->>M: sniff bytes (detectContentType, then detectMp3), limit 50 MB
    M->>S: (disk) put audio/<uuid>.mp3, covers/<uuid>.jpg
    M->>TC: StoredUpload[] + body
    TC->>TC: field checks: audio present, types per field, cover <= 10 MB
    TC->>TS: createTrack({ title, artist, audioKey, audioBytes, coverKey? })
    TS->>AM: readDurationInSeconds(audioKey)
    AM->>S: open(audioKey) → Readable
    AM-->>TS: seconds | undefined
    TS->>TS: TrackEntity.createNew (rejects blank title/artist)
    TS->>R: create(track)
    TC-->>C: 201 TrackResponseDto
    Note over TC: any error after upload → S.delete(stored keys), rethrow
```

Stream: `GET /stream/:audioId` → `MediaPlayerController` → `MediaPlayerService.prepareStreaming(audioId)` (`AudioRepository.findById`) → `MediaStorageService.stream(key)`. The shape is today's, with `Audio` in place of `Video`.

---

## Code Reuse Analysis

### Existing Components to Leverage

| Component | Location | How to Use |
| --- | --- | --- |
| `MediaStorageService` | `src/persistence/storage/media-storage.service.ts` | Keep `delete`/`stream`; add `open(key): Promise<Readable>` (`disk.get(key).body`) |
| `storage.config.ts` | `src/persistence/storage/storage.config.ts` | Rename `VIDEOS_DISK` → `MEDIA_DISK`. The disk name becomes `media`; the bucket and env vars stay |
| `uploadToDisk` options | `src/http/rest/upload/video-upload.options.ts` | Becomes `audio-upload.options.ts`: `detectMp4` → `detectMp3`, fields `audio`/`cover`, key prefixes `audio/`/`covers/`, `limits.fileSize` 50 MB |
| Upload controller flow | `src/http/rest/controller/content.controller.ts` | Becomes `track.controller.ts`, with the same try/catch that deletes stored keys |
| `MediaPlayerController` / `MediaPlayerService` | `src/http/rest/controller/media-player.controller.ts`, `src/core/service/media-player.service.ts` | Same code, with the param `audioId`, `AudioRepository` and `AudioNotFoundException` |
| `BaseEntity`, `createNew`/`createFrom` | `src/core/entity/base.entity.ts` | `TrackEntity`, `AudioEntity`, `CoverEntity` follow it, each assigning its own fields |
| `ThumbnailEntity` | `src/core/entity/thumbnail.entity.ts` | Renamed to `CoverEntity`, same shape |
| `VideoEntity` | `src/core/entity/video.entity.ts` | Becomes `AudioEntity` (url, sizeInKb, duration) with the limits `MAX_AUDIO_BYTES` and `MAX_COVER_BYTES` |
| `RestResponseInterceptor` | `src/http/rest/interceptor/rest-response.interceptor.ts` | Used as is, with `TrackResponseDto` and its nested DTOs (`@ValidateNested` + `@Type`) |
| Repository pattern | `src/persistence/repository/*.ts` | `TrackRepository` (create, findById, clear) and `AudioRepository` (findById, clear) copy the error handling |
| `DomainException` | `src/core/exception/domain.exception.ts` | Base for `AudioNotFoundException`, `InvalidTrackException`, `AudioDurationUnreadableException` |
| e2e harness | `src/__test__/*.e2e-spec.ts` | `InMemoryDisk` override of `STORAGE_MODULE_OPTIONS`, plus the clean-up in `afterEach` |

### Integration Points

| System | Integration Method |
| --- | --- |
| Postgres | A new Prisma migration drops `Video`, `Movie`, `TvShow`, `episode`, `Thumbnail`, `Content` and `Content_type_enum`, and creates `Track`, `Audio` and `Cover` |
| MinIO | Same bucket; new key prefixes `audio/` and `covers/` |
| `music-metadata` 13.x | New dependency, used only in `AudioMetadataService` |
| Observe | `serviceId` changes to `fakespotify` (REN-02) |

---

## Components

### `detectMp3`

- **Purpose**: Classifies the sniffed prefix as `audio/mpeg` (TRK-14).
- **Location**: `src/http/rest/upload/audio-upload.options.ts`
- **Interfaces**: `detectMp3(bytes: Buffer): 'audio/mpeg' | undefined`. Returns `audio/mpeg` when the file starts with `ID3`, or when `b0 === 0xFF && (b1 & 0xE0) === 0xE0`, the version bits `(b1 >> 3) & 3` are not `01` and the layer bits `(b1 >> 1) & 3` equal `01` (Layer III).
- **Reuses**: the `detectMp4` hook.

### `audioUploadOptions`

- **Purpose**: Multer options: streams each file to the `media` disk with type and size checked.
- **Location**: `src/http/rest/upload/audio-upload.options.ts`
- **Interfaces**: `AUDIO_CONTENT_TYPE`, `COVER_CONTENT_TYPE`, `INVALID_FILE_TYPE_MESSAGE`, `TRACK_UPLOAD_FIELDS`, `audioUploadOptions`. It sets `contentTypes: [audio/mpeg, image/jpeg]`, `detectContentType: detectMp3`, `limits.fileSize = AudioEntity.MAX_AUDIO_BYTES` and no `fileFilter`: the declared type is never trusted, so only the byte gates decide (review R2). The key is `audio/<uuid>.mp3` for the `audio` field and `covers/<uuid>.jpg` for `cover`, built from `file.extension`.

### `UploadErrorFilter`

- **Purpose**: `uploadToDisk` rejects an undetected or disallowed type with `415 File type not allowed…`; the spec wants `400` with `INVALID_FILE_TYPE_MESSAGE` (TRK-07).
- **Location**: `src/http/rest/filter/upload-error.filter.ts`, bound with `@UseFilters` on `TrackController` only.
- **Interfaces**: `@Catch(UnsupportedMediaTypeException)` → responds `{ statusCode: 400, message: INVALID_FILE_TYPE_MESSAGE, error: 'Bad Request' }`.
- **Dependencies**: `transformException` passes `HttpException`s through unchanged (`node_modules/@nestjs/platform-express/multer/multer/multer.utils.js:234`).

### `TrackController`

- **Purpose**: `POST /tracks`.
- **Location**: `src/http/rest/controller/track.controller.ts`
- **Interfaces**: `uploadTrack(body: { title?: unknown; artist?: unknown }, files: { audio?: StoredUpload[]; cover?: StoredUpload[] }): Promise<TrackResponseDto>`
- **Order** (all inside one `try`, whose `catch` calls `mediaStorageService.delete(storedKeys)` and rethrows):
  1. `audio` missing → `BadRequestException('The audio file is required.')` (TRK-05)
  2. `audio.contentType !== audio/mpeg` or `cover.contentType !== image/jpeg` → `BadRequestException(INVALID_FILE_TYPE_MESSAGE)` (TRK-07, TRK-08)
  3. `cover.size > AudioEntity.MAX_COVER_BYTES` → `PayloadTooLargeException` (TRK-10)
  4. `trackManagementService.createTrack(...)`. `InvalidTrackException` and `AudioDurationUnreadableException` map to `BadRequestException(error.message)`; anything else is rethrown and ends as a 500 (TRK-06, TRK-11, TRK-12).
- **Reuses**: `ContentController`.

### `TrackManagementService`

- **Purpose**: The upload use case.
- **Location**: `src/core/service/track-management.service.ts`
- **Interfaces**: `createTrack(data: { title: string; artist: string; audioKey: string; audioBytes: number; coverKey?: string }): Promise<TrackEntity>`
- **Order**: `readDurationInSeconds` first (`undefined` → `AudioDurationUnreadableException`), then `Math.round` (TRK-04) and `sizeInKb = Math.ceil(bytes / 1024)` (TRK-15), then one `TrackEntity.createNew` with the complete `AudioEntity` (it validates title/artist, TRK-06/TRK-16), then `trackRepository.create`. Entities stay immutable and are built once (review R1).
- **Dependencies**: `AudioMetadataService`, `TrackRepository`.

### `AudioMetadataService`

- **Purpose**: The duration of a stored MP3.
- **Location**: `src/persistence/storage/audio-metadata.service.ts`
- **Interfaces**: `readDurationInSeconds(key: string): Promise<number | undefined>`. It opens the file through `MediaStorageService.open`, calls `parseStream(body, { mimeType: 'audio/mpeg' }, { duration: true })`, returns `format.duration`, or `undefined` when `parseStream` throws or finds no duration, and always destroys the body. An `open()` error (MinIO down, `StorageFileNotFoundError`) is not caught: it propagates as a 500 and the controller deletes the files (review R4).
- **Dependencies**: `MediaStorageService`, `music-metadata`.

### `MediaPlayerService` / `MediaPlayerController`

- **Purpose**: `GET /stream/:audioId` (PLAY-01 to PLAY-04).
- **Interfaces**: `prepareStreaming(audioId: string): Promise<string>`. It throws `AudioNotFoundException`; the controller maps it to `NotFoundException`. `ParseUUIDPipe` gives the 400.

### Entities and repositories

- `TrackEntity` (`title`, `artist`, `audio: AudioEntity`, `cover?: CoverEntity`). `createNew` takes `title: unknown, artist: unknown`. It throws `InvalidTrackException('title and artist are required.')` when either one is missing or blank after `trim()`, and `InvalidTrackException('title and artist must be single strings of at most 200 characters.')` when either one is not a `string` or is longer than `TrackEntity.MAX_TEXT_LENGTH = 200` after `trim()` (TRK-06, TRK-16). It stores the trimmed values.
- `AudioEntity` (`url`, `sizeInKb`, `duration`), with the static `MAX_AUDIO_BYTES = 50 * 1024 * 1024` and `MAX_COVER_BYTES = 10 * 1024 * 1024`.
- `CoverEntity` (`url`).
- `TrackRepository.create` writes the track with nested `Audio` and `Cover` creates in one Prisma call, which is atomic. `findById` maps the rows back. `AudioRepository.findById` backs the stream.

### `TrackResponseDto`

- **Location**: `src/http/rest/dto/response/track-response.dto.ts`
- **Shape**: per TRK-01 and TRK-03. `cover` is `CoverResponseDto | null` (`@IsOptional() @ValidateNested() @Type(() => CoverResponseDto)`). `audio` is `AudioResponseDto` (`id`, `url`, `sizeInKb`).

### `observe.config.ts`

- **Purpose**: REN-02 needs a value a unit test can read.
- **Location**: `src/observe.config.ts`, exporting `OBSERVE_SERVICE_ID = 'fakespotify'`, which `app.module.ts` passes to `ObserveModule.forRoot`.

---

## Data Models

```prisma
model Track {
  id        String    @id @db.Uuid
  createdAt DateTime  @default(now()) @db.Timestamp(6)
  updatedAt DateTime  @default(now()) @db.Timestamp(6)
  deletedAt DateTime? @db.Timestamp(6)
  title     String    @db.VarChar
  artist    String    @db.VarChar
  Audio     Audio?
  Cover     Cover?
}

model Audio {
  id        String    @id @db.Uuid
  createdAt DateTime  @default(now()) @db.Timestamp(6)
  updatedAt DateTime  @default(now()) @db.Timestamp(6)
  deletedAt DateTime? @db.Timestamp(6)
  url       String    @db.VarChar
  sizeInKb  Int
  duration  Int
  trackId   String    @unique @db.Uuid
  Track     Track     @relation(fields: [trackId], references: [id], onDelete: Cascade, onUpdate: Cascade)
}

model Cover {
  id        String    @id @db.Uuid
  createdAt DateTime  @default(now()) @db.Timestamp(6)
  updatedAt DateTime  @default(now()) @db.Timestamp(6)
  deletedAt DateTime? @db.Timestamp(6)
  url       String    @db.VarChar
  trackId   String    @unique @db.Uuid
  Track     Track     @relation(fields: [trackId], references: [id], onDelete: Cascade, onUpdate: Cascade)
}
```

**Relationships**: Track 1–1 Audio (always written together), Track 1–0..1 Cover. The foreign key lives on the child with `onDelete: Cascade`, so `track.deleteMany()` clears everything. The current `Thumbnail` does not cascade.

---

## Error Handling

- Every check runs after multer has stored the files, so the controller's single `try/catch` is the one place that deletes them. Nothing that can fail runs outside it.
- Multer already removes stored files when it fails mid-request (TRK-09 when the audio is too large: nothing is written).
- The repository's Prisma create is one statement; a failure leaves no row, and the controller deletes the files (TRK-12).

---

## Must never

| # | Mechanism |
| --- | --- |
| N1 | `TrackController.uploadTrack` wraps every step after the upload in one `try`, whose `catch` deletes every stored key before rethrowing. The delete has its own `try/catch`: a failure is logged with the keys (Nest `Logger.error`, which Observe collects) and the original error is always the one rethrown (review R3). Multer's `_removeFile()` covers failures before the handler runs. The e2e assertion is `disk.keys()` equal to `[]` after each rejection |
| N2 | Two gates by bytes: `uploadToDisk` refuses anything that is neither a JPEG nor a match for `detectMp3`, before writing; the controller refuses an `audio` field whose detected type is not `audio/mpeg`. The client's declared type is never trusted. `music-metadata` then has to find a duration (TRK-11) |
| N3 | The track row is written only after the audio is stored and read back (the duration read proves the key exists), and the stream reads that same key (TRK-13) |

---

## Risks & Concerns

| Concern | Location (file:line) | Impact | Mitigation |
| --- | --- | --- | --- |
| No upload size limit today | `src/http/rest/upload/video-upload.options.ts:34` | Unbounded uploads | `limits.fileSize` 50 MB (TRK-09) |
| `sizeInKb` stores bytes | `src/http/rest/controller/content.controller.ts:69` | Wrong data | `Math.ceil(bytes/1024)` in the service (TRK-15) |
| `Thumbnail` does not cascade, so test clean-up deletes it by hand | `database/schema.prisma:47` | Orphan rows | FK on `Cover.trackId` with cascade |
| The e2e tests share the dev DB, and `fakeflix-db` is stopped right now | `docker ps` 2026-12-27 | Tests fail to connect | `docker compose up -d db` before running; recorded in STATE.md `## Testing` |
| The data-loss migration: `prisma migrate dev` asks for confirmation in a TTY | `database/migrations` | A non-interactive run can stall | `prisma migrate dev --create-only --name audio_tracks`, review the SQL, then `prisma migrate deploy` |
| Reading the file back costs one extra read of up to 50 MB from MinIO per upload | `AudioMetadataService` | Upload latency | Accepted by the user; `music-metadata` reads only the frames it needs for CBR, and the body is destroyed after the parse |
| Infra names still say `fakeflix` (DB name, bucket, compose project) | `.env.example`, `docker-compose.yml` | Cosmetic | Left alone: renaming the bucket or DB would orphan the existing local data, and the spec only renames the package and `serviceId` |

---

## Tech Decisions

| Decision | Choice | Rationale |
| --- | --- | --- |
| Duration source | Re-read from the disk after the upload | user: "Reler do storage (Recommended)" |
| 415 → 400 for a bad type | A controller-scoped exception filter, keeping `contentTypes` in `uploadToDisk` | Keeps the "nothing written" guarantee for unknown bytes (N2) and still answers with the spec's 400 |
| Cover size | Checked in the controller with `StoredUpload.size` | The multer limit applies to every file alike; it is set to the larger (audio) limit |
| Disk name | `media` (`MEDIA_DISK`) | `videos` no longer describes the content; the bucket itself stays the same |
