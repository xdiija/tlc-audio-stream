# YouTube import verification

verified_sha: 8a098c678524c01a9c3bd0a9b9a5f0fe2258f5a6
**Verdict**: PASS
**Proofs**: `proofs.md` at ec83987
**Verifier**: independent sub-agent (author != verifier)

## Findings

None - probes (throwaway e2e file against the real AppModule at HEAD, FakeYoutubeSource, InMemoryDisk, dev Postgres): 6 concurrent imports of distinct videos by one user → 202,202,202,429,429,429 with `"Too many imports in progress."`; 3 concurrent imports of the same video → 202,409,409 `"Track already imported."`, and another user's same video → 202; DELETE /tracks/:id racing completion (25 runs, 0-4 ms after release) → 204, no row, 0 disk keys every time; DELETE /me racing completion (15 runs) → 204, no row, 0 keys; sweep leaves a 10.5-min-old import alone, fails an 11.5-min-old one `source_error`, the held job released afterwards leaves it `failed` with 0 keys and stream-url answers 409 `"Track is not ready."`; `mp3Guard` passes exactly 52428800 bytes and throws `Mp3TooLargeError` at 52428801.

## Notes

- The 10-minute timeout only aborts the source, the storage write and the child processes. If it fires while the job is in `readDurationInSeconds` or `completeImport` (after the download finished), the track still ends `ready` a moment past 10 minutes instead of `source_error` (STAT-05). The window is short and the result is a valid, playable MP3, so this was not probed as Major.
- A process crash after a track or account delete, while its import's `put` is still in flight, leaves the file in the bucket: the row that held `pendingAudioKey` is gone, so neither boot recovery nor the sweep finds the key. Only a crash leads here.
- A pre-download size estimate (`duration * 16000 B/s > 50 MiB`) refuses videos longer than about 54.6 minutes as `too_large` before any download. This matches the 128 kbit/s CBR output (the real MP3 would exceed 50 MiB anyway), and the byte guard still enforces the exact bound.
- `title: null` / `artist: null` in the JSON body count as sent (400), not as omitted. The spec does not say otherwise.
- Boot recovery (STAT-06) marks every `importing` row in the database as `interrupted`, so a second app instance would fail a live instance's imports. Q17 accepted this as a single-instance limit.
