# youtube-import proofs

**HEAD**: f1800f4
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
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-15 stores 1024 bytes as 1 KB 0ms
 ✓ src/core/service/track-management.service.spec.ts > TrackManagementService > TRK-15 stores 1025 bytes as 2 KB 1ms
 ✓ src/youtube/yt-dlp-youtube.source.spec.ts > YtDlpYoutubeSource > fetchInfo > STAT-05 stops yt-dlp when the import is aborted 210ms
 ✓ src/youtube/yt-dlp-youtube.source.spec.ts > YtDlpYoutubeSource > openMp3 > IMP-02 yields the audio yt-dlp downloads, through ffmpeg 78ms
 ✓ src/youtube/yt-dlp-youtube.source.spec.ts > YtDlpYoutubeSource > openMp3 > STAT-03 throws unavailable when yt-dlp fails on the video 70ms
 ✓ src/youtube/yt-dlp-youtube.source.spec.ts > YtDlpYoutubeSource > openMp3 > STAT-05 throws a source error when ffmpeg fails 70ms
 ✓ src/youtube/yt-dlp-youtube.source.spec.ts > YtDlpYoutubeSource > openMp3 > STAT-05 throws a source error when ffmpeg is not installed 52ms
 ✓ src/youtube/yt-dlp-youtube.source.spec.ts > YtDlpYoutubeSource > openMp3 > STAT-05 stops both programs when the import is aborted 222ms
 ✓ src/youtube/yt-dlp-youtube.source.spec.ts > YtDlpYoutubeSource > start-up > STAT-05 logs an error at start-up when a program cannot run 68ms
 ✓ src/youtube/yt-dlp-youtube.source.spec.ts > YtDlpYoutubeSource > start-up > STAT-05 logs nothing when both programs run 113ms

 Test Files  14 passed (14)
      Tests  188 passed (188)
   Start at  08:54:18
   Duration  3.05s (transform 1.14s, setup 0ms, import 7.97s, tests 2.58s, environment 4ms)
```

`Run e2e` - exit 0

```
[Nest] 502832  - 12/31/2026, 8:54:49 AM   ERROR [YtDlpYoutubeSource] ffmpeg cannot run (ffmpeg): every YouTube import will fail with source_error. spawn ffmpeg ENOENT
[Nest] 502832  - 12/31/2026, 8:54:50 AM   ERROR [YtDlpYoutubeSource] yt-dlp cannot run (yt-dlp): every YouTube import will fail with source_error. spawn yt-dlp ENOENT
[Nest] 502832  - 12/31/2026, 8:54:50 AM   ERROR [YtDlpYoutubeSource] ffmpeg cannot run (ffmpeg): every YouTube import will fail with source_error. spawn ffmpeg ENOENT
[Nest] 502862  - 12/31/2026, 8:54:51 AM   ERROR [YtDlpYoutubeSource] yt-dlp cannot run (yt-dlp): every YouTube import will fail with source_error. spawn yt-dlp ENOENT
[Nest] 502862  - 12/31/2026, 8:54:51 AM   ERROR [YtDlpYoutubeSource] ffmpeg cannot run (ffmpeg): every YouTube import will fail with source_error. spawn ffmpeg ENOENT
[Nest] 502914  - 12/31/2026, 8:54:54 AM   ERROR [YtDlpYoutubeSource] yt-dlp cannot run (yt-dlp): every YouTube import will fail with source_error. spawn yt-dlp ENOENT
[Nest] 502914  - 12/31/2026, 8:54:54 AM   ERROR [YtDlpYoutubeSource] ffmpeg cannot run (ffmpeg): every YouTube import will fail with source_error. spawn ffmpeg ENOENT
[Nest] 502914  - 12/31/2026, 8:54:54 AM   ERROR [YtDlpYoutubeSource] yt-dlp cannot run (yt-dlp): every YouTube import will fail with source_error. spawn yt-dlp ENOENT
[Nest] 502914  - 12/31/2026, 8:54:54 AM   ERROR [YtDlpYoutubeSource] ffmpeg cannot run (ffmpeg): every YouTube import will fail with source_error. spawn ffmpeg ENOENT
[Nest] 502914  - 12/31/2026, 8:54:55 AM   ERROR [YtDlpYoutubeSource] yt-dlp cannot run (yt-dlp): every YouTube import will fail with source_error. spawn yt-dlp ENOENT
[Nest] 502914  - 12/31/2026, 8:54:55 AM   ERROR [YtDlpYoutubeSource] ffmpeg cannot run (ffmpeg): every YouTube import will fail with source_error. spawn ffmpeg ENOENT
[Nest] 502914  - 12/31/2026, 8:54:55 AM   ERROR [YtDlpYoutubeSource] yt-dlp cannot run (yt-dlp): every YouTube import will fail with source_error. spawn yt-dlp ENOENT
[Nest] 502914  - 12/31/2026, 8:54:55 AM   ERROR [YtDlpYoutubeSource] ffmpeg cannot run (ffmpeg): every YouTube import will fail with source_error. spawn ffmpeg ENOENT
[Nest] 503067  - 12/31/2026, 8:55:00 AM   ERROR [YtDlpYoutubeSource] yt-dlp cannot run (yt-dlp): every YouTube import will fail with source_error. spawn yt-dlp ENOENT
[Nest] 503067  - 12/31/2026, 8:55:00 AM   ERROR [YtDlpYoutubeSource] ffmpeg cannot run (ffmpeg): every YouTube import will fail with source_error. spawn ffmpeg ENOENT
```
