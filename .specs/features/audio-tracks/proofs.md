# audio-tracks proofs

**HEAD**: c5788e1
**Tree**: clean
**Shell**: /usr/bin/bash -o pipefail
**Result**: 29 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| TRK-01 | `run e2e` | pass |
| TRK-02 | `run e2e` | pass |
| TRK-03 | `run e2e` | pass |
| TRK-04 | `run unit` | pass |
| TRK-05 | `run e2e` | pass |
| TRK-06 | `run unit` | pass |
| TRK-07 | `run e2e` | pass |
| TRK-08 | `run e2e` | pass |
| TRK-09 | `run e2e` | pass |
| TRK-10 | `run e2e` | pass |
| TRK-11 | `run e2e` | pass |
| TRK-12 | `run unit` | pass |
| TRK-13 | `run e2e` | pass |
| TRK-14 | `run unit` | pass |
| TRK-15 | `run unit` | pass |
| TRK-16 | `run unit` | pass |
| PLAY-01 | `run unit` | pass |
| PLAY-02 | `run e2e` | pass |
| PLAY-03 | `run unit` | pass |
| PLAY-04 | `run e2e` | pass |
| MIG-01 | `run e2e` | pass |
| MIG-02 | `run e2e` | pass |
| REN-01 | `run unit` | pass |
| REN-02 | `run unit` | pass |
| Build | `yarn build` | pass |
| Build | `yarn tsc --noEmit -p tsconfig.json` | pass |
| Build | `yarn lint` | pass |
| Build | `yarn test` | pass |
| Build | `yarn test:e2e` | pass |

## Output

`Run unit` - exit 0

```
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-04 rounds a duration of 26.12 s to 26 with Math.round 10ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-04 rounds a duration of 26.6 s to 27 with Math.round 1ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-04 rounds a duration of 26.5 s to 27 with Math.round 1ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-15 stores 417010 bytes as 408 KB 1ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-15 stores 1024 bytes as 1 KB 2ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-15 stores 1025 bytes as 2 KB 1ms
 ✓ src/http/rest/controller/media-player.controller.spec.ts > MediaPlayerController > PLAY-01 streams the audio stored under its url 251ms
 ✓ src/http/rest/controller/media-player.controller.spec.ts > MediaPlayerController > PLAY-03 throws 404 when the audio does not exist 10ms
 ✓ src/http/rest/controller/media-player.controller.spec.ts > MediaPlayerController > rethrows errors that are not domain exceptions 6ms
 ✓ src/http/rest/controller/track.controller.spec.ts > TrackController > TRK-12 keeps the original error and logs the keys when deleting the files also fails 32ms

 Test Files  6 passed (6)
      Tests  39 passed (39)
   Start at  11:26:35
   Duration  2.53s (transform 805ms, setup 0ms, import 6.90s, tests 499ms, environment 2ms)
```

`Run e2e` - exit 0

```
      Tests  30 passed (30)
   Start at  11:26:39
   Duration  7.75s (transform 354ms, setup 0ms, import 3.77s, tests 3.30s, environment 1ms)

[Nest] 105080  - 12/31/2022, 9:00:00 PM   ERROR [ExceptionsHandler] Error: database down
    at /home/djalma-leandro/Documents/codes/fakeSpotify/src/__test__/track-upload.e2e-spec.ts:397:9
    at file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:302:11
    at file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:1903:26
    at file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:2326:20
    at new Promise (<anonymous>)
    at runWithCancel (file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:2323:10)
    at file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:2305:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:2272:10)
    at file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:2956:64   Trace ID: 01856aa0-c814-79b5-a5d8-93c078e12b4b
```
