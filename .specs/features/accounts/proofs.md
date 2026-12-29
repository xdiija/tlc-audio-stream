# accounts proofs

**HEAD**: c19d22d
**Tree**: clean
**Shell**: /usr/bin/bash -o pipefail
**Result**: 46 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| AUTH-01 | `run e2e` | pass |
| AUTH-02 | `run unit` | pass |
| AUTH-03 | `run unit` | pass |
| AUTH-04 | `run unit` | pass |
| AUTH-05 | `run e2e` | pass |
| AUTH-06 | `run unit` | pass |
| AUTH-07 | `run e2e` | pass |
| AUTH-08 | `run e2e` | pass |
| AUTH-09 | `run e2e` | pass |
| AUTH-10 | `run e2e` | pass |
| AUTH-11 | `run e2e` | pass |
| AUTH-12 | `run e2e` | pass |
| AUTH-13 | `run e2e` | pass |
| AUTH-14 | `run e2e` | pass |
| AUTH-15 | `run e2e` | pass |
| AUTH-16 | `run e2e` | pass |
| AUTH-17 | `run e2e` | pass |
| VER-01 | `run e2e` | pass |
| VER-02 | `run e2e` | pass |
| VER-03 | `run e2e` | pass |
| VER-04 | `run e2e` | pass |
| VER-05 | `run e2e` | pass |
| PWD-01 | `run e2e` | pass |
| PWD-02 | `run e2e` | pass |
| PWD-03 | `run e2e` | pass |
| PWD-04 | `run e2e` | pass |
| PWD-05 | `run e2e` | pass |
| PWD-06 | `run e2e` | pass |
| PWD-07 | `run e2e` | pass |
| PWD-08 | `run e2e` | pass |
| PWD-09 | `run e2e` | pass |
| ACC-01 | `run e2e` | pass |
| ACC-02 | `run e2e` | pass |
| LIM-01 | `run e2e` | pass |
| LIM-02 | `run e2e` | pass |
| MAIL-01 | `run unit` | pass |
| MAIL-02 | `run unit` | pass |
| MAIL-03 | `run e2e` | pass |
| SEC-01 | `run e2e` | pass |
| SEC-02 | `run unit` | pass |
| SEC-03 | `run e2e` | pass |
| Build | `yarn build` | pass |
| Build | `yarn tsc --noEmit -p tsconfig.json` | pass |
| Build | `yarn lint` | pass |
| Build | `yarn test` | pass |
| Build | `yarn test:e2e` | pass |

## Output

`Run unit` - exit 0

```
 ✓ src/http/rest/upload/audio-upload.options.spec.ts > detectMp3 > TRK-14 does not recognize an MP4 1ms
 ✓ src/http/rest/upload/audio-upload.options.spec.ts > detectMp3 > TRK-14 does not recognize text 0ms
 ✓ src/http/rest/upload/audio-upload.options.spec.ts > detectMp3 > TRK-14 does not recognize an empty or too short prefix 0ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-04 rounds a duration of 26.12 s to 26 with Math.round 4ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-04 rounds a duration of 26.6 s to 27 with Math.round 1ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-04 rounds a duration of 26.5 s to 27 with Math.round 0ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-15 stores 417010 bytes as 408 KB 0ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-15 stores 1024 bytes as 1 KB 1ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-15 stores 1025 bytes as 2 KB 1ms
 ✓ src/http/rest/controller/track.controller.spec.ts > TrackController > TRK-12 keeps the original error and logs the keys when deleting the files also fails 25ms

 Test Files  9 passed (9)
      Tests  68 passed (68)
   Start at  10:07:47
   Duration  1.98s (transform 960ms, setup 0ms, import 7.14s, tests 642ms, environment 2ms)
```

`Run e2e` - exit 0

```
      Tests  115 passed (115)
   Start at  10:07:50
   Duration  25.47s (transform 639ms, setup 0ms, import 10.31s, tests 13.16s, environment 2ms)

[Nest] 239991  - 12/31/2022, 9:00:00 PM   ERROR [ExceptionsHandler] Error: database down
    at /home/djalma-leandro/Documents/codes/fakeSpotify/src/__test__/track-upload.e2e-spec.ts:414:9
    at file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:302:11
    at file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:1903:26
    at file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:2326:20
    at new Promise (<anonymous>)
    at runWithCancel (file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:2323:10)
    at file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:2305:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:2272:10)
    at file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:2956:64   Trace ID: 01856aa0-c828-7446-9348-eb0eedcedef6
```
