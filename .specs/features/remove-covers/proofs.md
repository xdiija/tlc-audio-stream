# remove-covers proofs

**HEAD**: e852102
**Tree**: clean
**Shell**: /usr/bin/bash -o pipefail
**Result**: 10 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| NOCOV-01 | `run e2e` | pass |
| NOCOV-02 | `run e2e` | pass |
| NOCOV-03 | `run e2e` | pass |
| NOCOV-04 | `run e2e` | pass |
| NOCOV-05 | `run unit` | pass |
| Build | `yarn build` | pass |
| Build | `yarn tsc --noEmit -p tsconfig.json` | pass |
| Build | `yarn lint` | pass |
| Build | `yarn test` | pass |
| Build | `yarn test:e2e` | pass |

## Output

`Run unit` - exit 0

```
 ✓ src/mail/mail.config.spec.ts > createMailOptions > MAIL-01 signs in with SMTP_USER and SMTP_PASSWORD when they are set 15ms
 ✓ src/mail/mail.config.spec.ts > docker-compose.yml > MAIL-02 runs Mailpit with SMTP on 1025 and the inbox on 8025 1ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-04 rounds a duration of 26.12 s to 26 with Math.round 5ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-04 rounds a duration of 26.6 s to 27 with Math.round 1ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-04 rounds a duration of 26.5 s to 27 with Math.round 0ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-15 stores 417010 bytes as 408 KB 1ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-15 stores 1024 bytes as 1 KB 1ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-15 stores 1025 bytes as 2 KB 0ms
 ✓ src/http/rest/controller/track.controller.spec.ts > TrackController > TRK-12 keeps the original error and logs the keys when deleting the files also fails 29ms
 ✓ src/http/rest/controller/track.controller.spec.ts > TrackController > OWN-03 answers 401 and deletes the uploaded files when the owner is gone at save time 4ms

 Test Files  9 passed (9)
      Tests  82 passed (82)
   Start at  07:31:30
   Duration  2.03s (transform 1.06s, setup 0ms, import 7.29s, tests 474ms, environment 2ms)
```

`Run e2e` - exit 0

```
      Tests  160 passed (160)
   Start at  07:31:33
   Duration  27.40s (transform 661ms, setup 0ms, import 9.43s, tests 16.07s, environment 1ms)

[Nest] 320752  - 12/31/2022, 9:00:00 PM   ERROR [ExceptionsHandler] Error: database down
    at /home/djalma-leandro/Documents/codes/fakeSpotify/src/__test__/track-upload.e2e-spec.ts:408:9
    at file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:302:11
    at file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:1903:26
    at file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:2326:20
    at new Promise (<anonymous>)
    at runWithCancel (file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:2323:10)
    at file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:2305:20
    at new Promise (<anonymous>)
    at runWithTimeout (file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:2272:10)
    at file:///home/djalma-leandro/Documents/codes/fakeSpotify/node_modules/@vitest/runner/dist/chunk-artifact.js:2956:64   Trace ID: 01856aa0-c828-7c1f-b782-e530ae29dc76
```
