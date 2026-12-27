# Audio Tracks Tasks

**Approved**: 2026-12-27 - user: "aprovado, pode seguir para a implementação"
**Slice gate**: `yarn vitest run --reporter=verbose; yarn vitest run --config ./vitest.config.e2e.ts --reporter=verbose`
**Run unit**: `yarn vitest run --reporter=verbose`
**Run e2e**: `yarn vitest run --config ./vitest.config.e2e.ts --reporter=verbose`
**Build**: `yarn build; yarn tsc --noEmit -p tsconfig.json; yarn lint; yarn test; yarn test:e2e`

## Slices

- [x] **S1** Upload a track end to end, next to the video domain (still intact) - TRK-01, TRK-02, TRK-04, TRK-15
  Where: `database/schema.prisma` + migration `audio_tracks` (adds `Track`, `Audio`, `Cover`), `src/core/entity/{track,audio,cover}.entity.ts`, `src/core/service/track-management.service.ts`, `src/persistence/repository/track.repository.ts`, `src/persistence/storage/audio-metadata.service.ts` (+ `MediaStorageService.open`), `src/http/rest/upload/audio-upload.options.ts` (`detectMp3`, minimal), `src/http/rest/controller/track.controller.ts`, `src/http/rest/dto/response/track-response.dto.ts`, `src/__test__/track-upload.e2e-spec.ts`. Adds `music-metadata`. `test/fixtures/sample.mp3` becomes a real MP3; the old text moves to `test/fixtures/not-audio.mp3`, and `content.e2e-spec.ts` points its "non mp4" case at it
- [x] **S2** Stream audio by its id - PLAY-01..04, TRK-13
  Where: `MediaPlayerService`/`MediaPlayerController` switch to `AudioRepository` + `AudioNotFoundException`; `src/__test__/audio-streaming.e2e-spec.ts` and `media-player.controller.spec.ts` rewritten. The commit message body carries `Test deleted: src/__test__/video-streaming.e2e-spec.ts - the video stream is replaced by PLAY-01..04`
- [x] **S3** Remove the video domain - MIG-01, MIG-02
  Where: migration `drop_video` (drops `Content`, `Movie`, `TvShow`, `episode`, `Video`, `Thumbnail`, `Content_type_enum`); deletes `ContentController`, `ContentManagementService`, `ContentRepository`, `VideoRepository`, the Content/Movie/Video/Thumbnail entities, `video-upload.options.ts`; `VIDEOS_DISK` → `MEDIA_DISK`. `src/__test__/video-removed.e2e-spec.ts`. The commit body lists each deleted test file with `Test deleted: <path> - the video domain is removed (MIG-01, MIG-02)`
- [x] **S4** Optional cover and type gates - TRK-03, TRK-05, TRK-07, TRK-08, TRK-14
  Where: `audio-upload.options.spec.ts` (`detectMp3`), `src/http/rest/filter/upload-error.filter.ts`, `track.controller.ts`, `track-upload.e2e-spec.ts`
- [x] **S5** Title and artist rules - TRK-06, TRK-16
  Where: `track.entity.spec.ts`, `track-upload.e2e-spec.ts`
- [x] **S6** Size limits and failure clean-up - TRK-09, TRK-10, TRK-11, TRK-12
  Where: `audio-upload.options.ts` (`limits.fileSize`), `track.controller.ts` (cover size, delete wrapped and logged), `track.controller.spec.ts` (TRK-12 with a failing `createTrack`), `test/fixtures/no-duration.mp3` (an `ID3` header followed by junk), `track-upload.e2e-spec.ts`
- [x] **S7** Rename to fakespotify - REN-01, REN-02
  Where: `package.json`, `src/observe.config.ts`, `src/app.module.ts`, `src/observe.config.spec.ts`

## Handoff

**Settled mid-build:** none
**Dispatched:** Verifier at c5788e1 (2026-12-27) - returned
**Walked:** none
