# user-library proofs

**HEAD**: 6aeda60
**Tree**: clean
**Shell**: /usr/bin/bash -o pipefail
**Result**: 32 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| OWN-01 | `run e2e` | pass |
| OWN-02 | `run e2e` | pass |
| OWN-03 | `run unit` | pass |
| RESP-01 | `run e2e` | pass |
| RESP-02 | `run e2e` | pass |
| LIB-01 | `run e2e` | pass |
| LIB-02 | `run e2e` | pass |
| LIB-03 | `run e2e` | pass |
| LIB-04 | `run e2e` | pass |
| LIB-05 | `run e2e` | pass |
| LIB-06 | `run e2e` | pass |
| LIB-07 | `run e2e` | pass |
| LINK-01 | `run unit` | pass |
| LINK-02 | `run e2e` | pass |
| LINK-03 | `run e2e` | pass |
| LINK-04 | `run e2e` | pass |
| LINK-05 | `run unit` | pass |
| LINK-06 | `run e2e` | pass |
| LINK-07 | `run unit` | pass |
| LINK-08 | `run e2e` | pass |
| LINK-09 | `run e2e` | pass |
| LINK-10 | `run e2e` | pass |
| DEL-01 | `run e2e` | pass |
| DEL-02 | `run e2e` | pass |
| DEL-03 | `run e2e` | pass |
| ACCDEL-01 | `run e2e` | pass |
| ACCDEL-02 | `run e2e` | pass |
| Build | `yarn build` | pass |
| Build | `yarn tsc --noEmit -p tsconfig.json` | pass |
| Build | `yarn lint` | pass |
| Build | `yarn test` | pass |
| Build | `yarn test:e2e` | pass |

## Output

`Run unit` - exit 0

```
 ✓ src/http/rest/upload/audio-upload.options.spec.ts > detectMp3 > TRK-14 does not recognize text 0ms
 ✓ src/http/rest/upload/audio-upload.options.spec.ts > detectMp3 > TRK-14 does not recognize an empty or too short prefix 0ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-04 rounds a duration of 26.12 s to 26 with Math.round 3ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-04 rounds a duration of 26.6 s to 27 with Math.round 1ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-04 rounds a duration of 26.5 s to 27 with Math.round 0ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-15 stores 417010 bytes as 408 KB 0ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-15 stores 1024 bytes as 1 KB 1ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-15 stores 1025 bytes as 2 KB 1ms
 ✓ src/http/rest/controller/track.controller.spec.ts > TrackController > TRK-12 keeps the original error and logs the keys when deleting the files also fails 29ms
 ✓ src/http/rest/controller/track.controller.spec.ts > TrackController > OWN-03 answers 401 and deletes the uploaded files when the owner is gone at save time 4ms

 Test Files  9 passed (9)
      Tests  81 passed (81)
   Start at  15:39:38
   Duration  1.98s (transform 893ms, setup 0ms, import 6.24s, tests 451ms, environment 2ms)
```

`Run e2e` - exit 0

```
      Tests  160 passed (160)
   Start at  15:39:41
   Duration  25.14s (transform 707ms, setup 0ms, import 8.09s, tests 15.49s, environment 1ms)

[Nest] 297776  - 12/31/2022, 9:00:00 PM   ERROR [ExceptionsHandler] Error: database down
    at /home/djalma-leandro/Documents/codes/fakeSpotify/src/__test__/track-upload.e2e-spec.ts:446:9
    at file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:302:11
    at file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:1903:26
    at file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:2326:20
    at new Promise (<anonymous>)
    at runWithCancel (file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:2323:10)
    at file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:2305:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:2272:10)
    at file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:2956:64   Trace ID: 01856aa0-c828-755e-b454-ba99d7a6da08
```
