# User Library Tasks

**Approved**: 2026-12-29 - user: "aprovado, pode seguir para a implementação"
**Slice gate**: `yarn vitest run --reporter=verbose; yarn vitest run --config ./vitest.config.e2e.ts --reporter=verbose`
**Run unit**: `yarn vitest run --reporter=verbose`
**Run e2e**: `yarn vitest run --config ./vitest.config.e2e.ts --reporter=verbose`
**Build**: `yarn build; yarn tsc --noEmit -p tsconfig.json; yarn lint; yarn test; yarn test:e2e`

Before any e2e run: `docker compose up -d db` and `yarn prisma migrate deploy` (STATE.md `## Testing`).

## Slices

- [x] **S1** An upload belongs to its user, who lists it with a signed cover link - OWN-01, OWN-02, LIB-01, LIB-02, RESP-01
  Where:
  - Migration `user_library` (`--create-only`, `DELETE FROM "Track"` before the `ALTER`, then `migrate deploy`).
  - `TrackEntity.ownerId`; `TrackRepository.create` (writes `userId`) and `listForOwner`; `TrackManagementService.createTrack` (owner) and `listTracks`.
  - `src/http/rest/media/media-link.signer.ts` (`sign` only); `MEDIA_LINK_SECRET` and `API_URL` in `.env.example`, the local `.env` and both vitest `test.env`.
  - `TrackController`: `GET /tracks`, `toTrackResponse`; DTOs per design.md Data Models.
  - `track-upload` e2e: owner assertions; the `audio.url` assertions read the key from the database row.
  Gate also runs: `yarn vitest run --config ./vitest.config.e2e.ts src/__test__/track-upload.e2e-spec.ts --reporter=verbose`
- [x] **S2** Play and show the cover through `/media` - LINK-01, LINK-02, LINK-03, LINK-06, LINK-07
  Where: `MediaLinkSigner.verify`, `src/http/rest/controller/media.controller.ts`, `TrackManagementService.resolveMedia`, `MediaStorageService.serve` (disposition and filename), `GET /tracks/:id/stream-url`, `MediaLinkResponseDto`. Unit tests for the signer (edited last character, inserted `*`, expiry by fake `Date`).
- [x] **S3** Track detail, not-found, pagination bounds and the verified-email rule on every route - LIB-03, LIB-04, LIB-05, LIB-06, LIB-07
  Where: `parsePage`, `GET /tracks/:id`, `TrackNotFoundException`, `TrackRepository.findForOwner`; LIB-04 includes a 20-digit `page`.
- [x] **S4** Download with the track's file name - LINK-04, LINK-05
  Where: `GET /tracks/:id/download-url`, `TrackEntity.downloadFileName()` with its unit test.
- [x] **S5** Delete a track - DEL-01, DEL-02, DEL-03, LINK-08
  Where: `DELETE /tracks/:id`, `TrackRepository.deleteForOwner`, `TrackManagementService.deleteTrack`; DEL-02 with a disk whose `delete` throws.
- [x] **S6** An account deletion takes its tracks and files; an upload of a deleted account saves nothing - ACCDEL-01, ACCDEL-02, OWN-03
  Where: `UserRepository.delete` (transaction, `FOR UPDATE`, returns keys), `AccountService.deleteAccount`, `OwnerNotFoundException` from `TrackRepository.create` (P2003); OWN-03 as a unit test of the controller with the repository's FK error.
- [x] **S7** `/stream` goes away; nothing leaks; links count toward the IP limit; docs - LINK-09, RESP-02, LINK-10
  Where: remove `MediaPlayerController` (+ spec), `MediaPlayerService`, `AudioRepository`, `src/__test__/audio-streaming.e2e-spec.ts` (`Test deleted:` lines in the commit); RESP-02 scans the bodies of upload, list, detail, stream-url and download-url; `AGENTS.md` and `README.md`.
  Gate also runs: `yarn build; yarn tsc --noEmit -p tsconfig.json; yarn lint`

## Handoff

**Settled mid-build:** none
**Dispatched:** Verifier at aab314d (2026-12-29) - returned
**Walked:** none
