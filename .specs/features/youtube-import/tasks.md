# YouTube Import Tasks

**Approved**: 2026-12-31 - user: "aprovado, pode seguir para a implementação"

**Slice gate**: `yarn vitest run --reporter=verbose; yarn vitest run --config ./vitest.config.e2e.ts src/__test__/youtube-import.e2e-spec.ts --reporter=verbose`
**Run unit**: `yarn vitest run --reporter=verbose`
**Run e2e**: `yarn vitest run --config ./vitest.config.e2e.ts --reporter=verbose`
**Build**: `yarn build; yarn tsc --noEmit -p tsconfig.json; yarn lint; yarn test; yarn test:e2e`

Before any e2e run: `docker compose up -d db` and `yarn prisma migrate deploy` (STATE.md `## Testing`). The e2e file overrides `YoutubeSource` with a fake in `src/__test__/support/youtube.ts`. The fake serves `test/fixtures/sample.mp3` and `short.mp3`, fails on demand, and holds a job open until the test releases it. No test reaches YouTube.

## Slices

- [x] **S1** Import a video through a fake source until it is ready and plays - IMP-01, IMP-02, STAT-01, STAT-02
  Where:
  - Migration `youtube_import` (columns only, no data dropped).
  - `TrackEntity` (`status`, `failureReason`, `sourceVideoId`, optional `audio`, `createImport` with the provisional texts).
  - `parseYoutubeVideoId` for the `watch?v=` form only.
  - `YoutubeSource` port, `YoutubeImportService.startImport`/`run` (happy path), `MediaStorageService.put`.
  - `TrackRepository.createImport` (no checks yet), `setPendingKey`, `completeImport`, reads that keep tracks without `Audio`.
  - `TrackController.importTrack`, `toTrackResponse` and DTO nullables.
  - `detectMp3` moved to `src/core/entity/mp3.ts`.
  - The three `toEqual` assertions gain `status: 'ready', failureReason: null` (review R1). AGENTS.md documents the new track shape.

  Gate also runs: `yarn vitest run --config ./vitest.config.e2e.ts src/__test__/track-upload.e2e-spec.ts src/__test__/user-library.e2e-spec.ts --reporter=verbose`
- [x] **S2** Only a YouTube video link is accepted, only from a verified user - IMP-05, IMP-06, IMP-07
  Where: the rest of `parseYoutubeVideoId` (unit table). The e2e test checks that the fake source received no call.
- [x] **S3** Title and artist from the request, or the provisional ones replaced by the video's - IMP-03, IMP-04, IMP-12
  Where: `TrackEntity.videoText`, `TrackRepository.applyMetadata`, `run` step 3.
- [x] **S4** One active import per video and at most 3 in progress per user - IMP-08..11
  Where: `createImport`'s transaction (User `FOR UPDATE`, duplicate, count), with a concurrent double request in e2e. Exceptions mapped in `TrackController`.
- [x] **S5** The real source: yt-dlp and ffmpeg, and unavailable videos - STAT-03
  Where:
  - `src/youtube/` (`YtDlpYoutubeSource`, `classifyYtDlpError` pinned to the spike's strings, `youtube.config.ts`, the boot `--version` log).
  - Bound to `YoutubeSource` in `AppModule`.
  - `YT_DLP_PATH`/`FFMPEG_PATH` in `.env.example`.
  - The source unit spec runs fake executables (Node scripts in `test/fixtures/bin/`) to cover arguments, the piping, exit codes, abort and the caps.
  - README and AGENTS.md: the server needs `yt-dlp`, `ffmpeg` and Node.
- [x] **S6** Too large, source errors, the 10-minute limit and the one-minute sweep - STAT-04, STAT-05
  Where:
  - `mp3Guard` (unit), the pre-download size estimate and the timeout.
  - Add `@nestjs/schedule` (`ScheduleModule.forRoot()`), `sweepStaleImports`, `failStaleImports`, `failImport`.
  - The stored key is deleted on every failure.
- [x] **S7** Restart, links of a track that is not ready, and the listing - STAT-06, STAT-07, STAT-08
  Where: `onApplicationBootstrap` with `failAllImporting` (and its keys), `getReadyTrack`, and the 409 on `stream-url`/`download-url`.
- [x] **S8** Deleting the track or the account while it imports - DEL-01, DEL-02
  Where:
  - `deleteForOwner` as a locking transaction that returns `pendingAudioKey`, and `UserRepository.delete` collecting it.
  - `cancel`/`cancelForOwner`, wired into `TrackManagementService.deleteTrack` and `AccountService.deleteAccount`.
  - e2e tests where the fake finishes after the delete, then the listing and `disk.keys()` are checked.

  Gate also runs: `yarn vitest run --config ./vitest.config.e2e.ts src/__test__/user-library.e2e-spec.ts src/__test__/accounts.e2e-spec.ts --reporter=verbose`

## Checks

**C1** - One real import against YouTube: a public video ends `ready` and plays through its stream link (IMP-02)
Proof: walk - `yarn build`, then `YT_DLP_PATH=/tmp/yt-spike/yt-dlp FFMPEG_PATH=/tmp/yt-spike/ffmpeg PORT=3111 node dist/main` with `docker compose up -d`; sign up, verify the user, `POST /tracks/import` for `https://youtu.be/jNQXAC9IVRw`, poll `GET /tracks/:id` until `ready`, fetch the stream link

## Handoff

**Settled mid-build:** branch e STATE.md (2026-12-31): "Deixar como está (minha recomendação). São três entradas só de documentação, que não interferem no backend. Elas entram no PR do youtube-import, são do front." - trabalho na própria pasta, na branch `feat/youtube-import`; AD-005..AD-007 entram no PR junto com AD-008; `.specs/features/web-frontend/` fica fora dos commits
**Dispatched:** Verifier at `ec839876cb0f38453d02c6ab9dee3b8c0480ce67` (diff `fe54365..ec839876cb0f38453d02c6ab9dee3b8c0480ce67`) - returned PASS (verification.md)
**Walked:** C1, 2026-12-31, at `7cbd861`, against the real YouTube with the spike's `yt-dlp` 2026.12.12 and `ffmpeg` 7.0.2 and MinIO from `docker compose up -d`. The boot logged no "cannot run". A throwaway user signed up through `/auth/signup` was verified in the database. `POST /tracks/import` `{"url":"https://youtu.be/jNQXAC9IVRw"}` answered 202 `importing` with title `"YouTube jNQXAC9IVRw"` and artist `"YouTube"`. About 12 s later `GET /tracks/:id` showed `ready`, title "Me at the zoo", artist "jawed", duration 19, sizeInKb 298. The stream link answered 200 `audio/mpeg` with 304556 bytes starting `ID3`, and `Range: bytes=0-99` answered 206. `watch?v=aaaaaaaaaaa` ended `failed`/`unavailable` in about 3 s, logging "This video is unavailable". `DELETE /me` (204) removed the user, the tracks and the files.
