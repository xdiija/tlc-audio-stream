# web-frontend proofs

**HEAD**: bb08ee1
**Tree**: clean
**Shell**: /usr/bin/bash -o pipefail
**Result**: 60 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| COOK-01 | `run api` | pass |
| COOK-02 | `run api` | pass |
| COOK-03 | `run api` | pass |
| COOK-04 | `run api` | pass |
| COOK-05 | `run api` | pass |
| COOK-06 | `run api` | pass |
| MONO-01 | `run api` | pass |
| MONO-02 | `run api` | pass |
| SESS-01 | `run web` | pass |
| SESS-02 | `run web` | pass |
| SESS-03 | `run web` | pass |
| SESS-04 | `run browser` | pass |
| SESS-05 | `run web` | pass |
| SESS-06 | `run browser` | pass |
| ACC-01 | `run web` | pass |
| ACC-02 | `run web` | pass |
| ACC-03 | `run web` | pass |
| ACC-04 | `run web` | pass |
| ACC-05 | `run web` | pass |
| ACC-06 | `run web` | pass |
| ACC-07 | `run web` | pass |
| ACC-08 | `run web` | pass |
| ACC-09 | `run web` | pass |
| ACC-10 | `run web` | pass |
| ACC-11 | `run web` | pass |
| ACC-12 | `run web` | pass |
| ACC-13 | `run web` | pass |
| ACC-14 | `run web` | pass |
| LIB-01 | `run web` | pass |
| LIB-02 | `run web` | pass |
| LIB-03 | `run web` | pass |
| LIB-04 | `run web` | pass |
| LIB-05 | `run web` | pass |
| LIB-06 | `run web` | pass |
| LIB-07 | `run web` | pass |
| LIB-08 | `run web` | pass |
| LIB-09 | `run web` | pass |
| LIB-10 | `run web` | pass |
| UP-01 | `run web` | pass |
| UP-02 | `run web` | pass |
| UP-03 | `run web` | pass |
| UP-04 | `run web` | pass |
| IMPW-01 | `run web` | pass |
| IMPW-02 | `run web` | pass |
| IMPW-03 | `run web` | pass |
| IMPW-04 | `run web` | pass |
| IMPW-05 | `run web` | pass |
| IMPW-06 | `run web` | pass |
| PLAY-01 | `run web` | pass |
| PLAY-02 | `run web` | pass |
| PLAY-03 | `run web` | pass |
| PLAY-04 | `run web` | pass |
| PLAY-05 | `run web` | pass |
| UI-01 | `run web` | pass |
| UI-02 | `run browser` | pass |
| UI-03 | `run browser` | pass |
| Build | `yarn build` | pass |
| Build | `yarn lint` | pass |
| Build | `yarn test` | pass |
| Build | `yarn test:e2e` | pass |

## Output

`Run api` - exit 0

```
 ✓ src/__test__/refresh-cookie.e2e-spec.ts > Refresh-token cookie (e2e) > COOK-05 answers 401 to a revoked token and expires the cookie 32ms
 ✓ src/__test__/refresh-cookie.e2e-spec.ts > Refresh-token cookie (e2e) > COOK-05 answers 401 to an expired token and expires the cookie 38ms
 ✓ src/__test__/refresh-cookie.e2e-spec.ts > Refresh-token cookie (e2e) > COOK-06 deleting the account expires the cookie 67ms
 ✓ src/__test__/openapi.e2e-spec.ts > OpenAPI document (e2e) > MONO-02 the committed web/src/api/openapi.json matches the controllers (run `yarn openapi` after an API change) 97ms
 ✓ src/__test__/openapi.e2e-spec.ts > OpenAPI document (e2e) > COOK-02 no response schema in the document has a refreshToken field 8ms
 ✓ src/__test__/monorepo.e2e-spec.ts > Monorepo layout (AD-005, stage 1) > MONO-01 lists web/ as a workspace while the API stays the root package with its scripts 4ms
 ✓ src/__test__/monorepo.e2e-spec.ts > Monorepo layout (AD-005, stage 1) > MONO-02 the web workspace has dev on port 5173 and a static build 1ms

 Test Files  3 passed (3)
      Tests  17 passed (17)
   Start at  12:10:48
   Duration  4.42s (transform 540ms, setup 0ms, import 2.65s, tests 1.24s, environment 0ms)

[Nest] 609427  - 12/31/2026, 12:10:50 PM   ERROR [YtDlpYoutubeSource] yt-dlp cannot run (yt-dlp): every YouTube import will fail with source_error. spawn yt-dlp ENOENT
[Nest] 609427  - 12/31/2026, 12:10:50 PM   ERROR [YtDlpYoutubeSource] ffmpeg cannot run (ffmpeg): every YouTube import will fail with source_error. spawn ffmpeg ENOENT
```

`Run web` - exit 0

```
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
Not implemented: Window's scrollTo() method
```

`Run browser` - exit 0

```
  ✓  12 [chromium] › e2e/login.spec.ts:4:1 › MONO-02 the dev server serves the app, which signs in against the API (2.0s)
  ✓  13 [chromium] › e2e/login.spec.ts:17:1 › SESS-01 reopening the app keeps the user signed in through the refresh cookie (2.6s)
  ✓  14 [chromium] › e2e/login.spec.ts:43:1 › SESS-01 opening the app with no cookie shows the login screen (614ms)
  ✓  15 [chromium] › e2e/login.spec.ts:52:1 › SESS-05 "Sair" ends the sign-in: reopening the app shows the login screen (2.6s)
  ✓  16 [chromium] › e2e/player.spec.ts:26:1 › PLAY-02 the track keeps playing while moving between / and /account (12.2s)
  ✓  17 [chromium] › e2e/player.spec.ts:54:1 › PLAY-05 a stream link that stops working gets one new link and resumes at the same point (8.6s)
  ✓  18 [chromium] › e2e/session.spec.ts:31:1 › SESS-03 two tabs renewing at the same time never overlap their refreshes and stay signed in (5.5s)
  ✓  19 [chromium] › e2e/session.spec.ts:64:1 › SESS-04 no token is written to localStorage, sessionStorage, IndexedDB or document.cookie (2.5s)
  ✓  20 [chromium] › e2e/session.spec.ts:84:1 › SESS-06 signing out in one tab shows the login screen in the other within 2 seconds (2.7s)

  20 passed (2.1m)
[WebServer] [Nest] 609915  - 12/31/2026, 12:11:27 PM   ERROR [AccountMailer] Could not send an account email to user 868b3470-aae0-4733-98ee-10696822f37f: TypeError   Trace ID: 01a2cca7-e84c-7301-83e3-568454be145e
[WebServer] [Nest] 609915  - 12/31/2026, 12:12:29 PM   ERROR [AccountMailer] Could not send an account email to user 03d154a1-dba6-4d97-afb3-ba59871d96c0: TypeError   Trace ID: 01a2cca8-da18-7b2b-ae9d-9fe60062f1e1
[WebServer] [Nest] 609915  - 12/31/2026, 12:12:48 PM   ERROR [AccountMailer] Could not send an account email to user 6bb4857e-93f8-4f2f-a861-6a80d5ca0796: TypeError   Trace ID: 01a2cca9-282d-760e-8ef7-e37dd3212f29
[WebServer] [Nest] 609915  - 12/31/2026, 12:12:54 PM   ERROR [AccountMailer] Could not send an account email to user 73623d6a-3bf3-430e-be37-e58f4c6d76ec: TypeError   Trace ID: 01a2cca9-3edd-71ed-b9e8-24aad85ad7b0
```
