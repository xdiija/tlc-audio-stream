# youtube-import proofs

**HEAD**: ec83987
**Tree**: clean
**Shell**: /usr/bin/bash -o pipefail
**Result**: 28 pass, 0 fail

| Check | Proof | Result |
| --- | --- | --- |
| C1 | `walk - yarn build, then YT_DLP_PATH=/tmp/yt-spike/yt-dlp FFMPEG_PATH=/tmp/yt-spike/ffmpeg PORT=3111 node dist/` | pass (Walked) |
| IMP-01 | `run e2e` | pass |
| IMP-02 | `run unit` | pass |
| IMP-03 | `run unit` | pass |
| IMP-04 | `run unit` | pass |
| IMP-05 | `run unit` | pass |
| IMP-06 | `run unit` | pass |
| IMP-07 | `run e2e` | pass |
| IMP-08 | `run e2e` | pass |
| IMP-09 | `run e2e` | pass |
| IMP-10 | `run e2e` | pass |
| IMP-11 | `run e2e` | pass |
| IMP-12 | `run unit` | pass |
| STAT-01 | `run e2e` | pass |
| STAT-02 | `run e2e` | pass |
| STAT-03 | `run unit` | pass |
| STAT-04 | `run unit` | pass |
| STAT-05 | `run unit` | pass |
| STAT-06 | `run e2e` | pass |
| STAT-07 | `run e2e` | pass |
| STAT-08 | `run e2e` | pass |
| DEL-01 | `run e2e` | pass |
| DEL-02 | `run e2e` | pass |
| Build | `yarn build` | pass |
| Build | `yarn tsc --noEmit -p tsconfig.json` | pass |
| Build | `yarn lint` | pass |
| Build | `yarn test` | pass |
| Build | `yarn test:e2e` | pass |

## Output

`Run unit` - exit 0

```
 ✓ src/youtube/yt-dlp-youtube.source.spec.ts > YtDlpYoutubeSource > openMp3 > STAT-05 throws a source error when ffmpeg is not installed 117ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-04 rounds a duration of 26.12 s to 26 with Math.round 8ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-04 rounds a duration of 26.6 s to 27 with Math.round 1ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-04 rounds a duration of 26.5 s to 27 with Math.round 1ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-15 stores 417010 bytes as 408 KB 1ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-15 stores 1024 bytes as 1 KB 1ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-15 stores 1025 bytes as 2 KB 1ms
 ✓ src/youtube/yt-dlp-youtube.source.spec.ts > YtDlpYoutubeSource > openMp3 > STAT-05 stops both programs when the import is aborted 224ms
 ✓ src/youtube/yt-dlp-youtube.source.spec.ts > YtDlpYoutubeSource > start-up > STAT-05 logs an error at start-up when a program cannot run 111ms
 ✓ src/youtube/yt-dlp-youtube.source.spec.ts > YtDlpYoutubeSource > start-up > STAT-05 logs nothing when both programs run 179ms

 Test Files  14 passed (14)
      Tests  188 passed (188)
   Start at  08:46:45
   Duration  5.02s (transform 1.68s, setup 0ms, import 14.07s, tests 4.48s, environment 5ms)
```

`Run e2e` - exit 0

```
[Nest] 498933  - 12/31/2026, 8:47:25 AM   ERROR [YtDlpYoutubeSource] ffmpeg cannot run (ffmpeg): every YouTube import will fail with source_error. spawn ffmpeg ENOENT
[Nest] 499036  - 12/31/2026, 8:47:29 AM   ERROR [YtDlpYoutubeSource] yt-dlp cannot run (yt-dlp): every YouTube import will fail with source_error. spawn yt-dlp ENOENT
[Nest] 499036  - 12/31/2026, 8:47:29 AM   ERROR [YtDlpYoutubeSource] ffmpeg cannot run (ffmpeg): every YouTube import will fail with source_error. spawn ffmpeg ENOENT
[Nest] 499036  - 12/31/2026, 8:47:29 AM   ERROR [YtDlpYoutubeSource] yt-dlp cannot run (yt-dlp): every YouTube import will fail with source_error. spawn yt-dlp ENOENT
[Nest] 499036  - 12/31/2026, 8:47:29 AM   ERROR [YtDlpYoutubeSource] ffmpeg cannot run (ffmpeg): every YouTube import will fail with source_error. spawn ffmpeg ENOENT
[Nest] 499036  - 12/31/2026, 8:47:30 AM   ERROR [YtDlpYoutubeSource] yt-dlp cannot run (yt-dlp): every YouTube import will fail with source_error. spawn yt-dlp ENOENT
[Nest] 499036  - 12/31/2026, 8:47:30 AM   ERROR [YtDlpYoutubeSource] ffmpeg cannot run (ffmpeg): every YouTube import will fail with source_error. spawn ffmpeg ENOENT
[Nest] 499036  - 12/31/2026, 8:47:30 AM   ERROR [YtDlpYoutubeSource] yt-dlp cannot run (yt-dlp): every YouTube import will fail with source_error. spawn yt-dlp ENOENT
[Nest] 499036  - 12/31/2026, 8:47:30 AM   ERROR [YtDlpYoutubeSource] ffmpeg cannot run (ffmpeg): every YouTube import will fail with source_error. spawn ffmpeg ENOENT
[Nest] 499076  - 12/31/2026, 8:47:33 AM   ERROR [YtDlpYoutubeSource] yt-dlp cannot run (yt-dlp): every YouTube import will fail with source_error. spawn yt-dlp ENOENT
[Nest] 499076  - 12/31/2026, 8:47:33 AM   ERROR [YtDlpYoutubeSource] ffmpeg cannot run (ffmpeg): every YouTube import will fail with source_error. spawn ffmpeg ENOENT
[Nest] 499076  - 12/31/2026, 8:47:34 AM   ERROR [YtDlpYoutubeSource] yt-dlp cannot run (yt-dlp): every YouTube import will fail with source_error. spawn yt-dlp ENOENT
[Nest] 499076  - 12/31/2026, 8:47:34 AM   ERROR [YtDlpYoutubeSource] ffmpeg cannot run (ffmpeg): every YouTube import will fail with source_error. spawn ffmpeg ENOENT
[Nest] 499286  - 12/31/2026, 8:47:43 AM   ERROR [YtDlpYoutubeSource] yt-dlp cannot run (yt-dlp): every YouTube import will fail with source_error. spawn yt-dlp ENOENT
[Nest] 499286  - 12/31/2026, 8:47:43 AM   ERROR [YtDlpYoutubeSource] ffmpeg cannot run (ffmpeg): every YouTube import will fail with source_error. spawn ffmpeg ENOENT
```
