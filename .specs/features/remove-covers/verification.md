# Remove Covers verification

verified_sha: 317612b3be1a18ec753689eb13485a6cfc0c707c
**Verdict**: PASS
**Proofs**: `proofs.md` at e852102
**Verifier**: independent sub-agent (author != verifier)

## Findings

None - probes on `POST /tracks` at HEAD (InMemoryDisk): `cover` sent before `audio` -> 201, disk holds only `audio/<uuid>.mp3`, 1 track; two `cover` files with an audio -> 201, only the audio stored; audio + cover with a blank title -> 400, disk empty, 0 tracks; audio + an unlisted file field `other` -> 400 `Unexpected file field - other`, disk empty, 0 tracks.

## Notes

- N3 / NOCOV-05: read, not probed. `MediaLinkSigner.verify` maps the kind through `KINDS_BY_CODE` (a `Map` with only `s` and `d`), so a correctly signed, unexpired `k: "c"` token returns `null` and `MediaController` answers 403 `"Invalid or expired link."` before any track read or storage call.
- N1 / NOCOV-03: the migration only drops `Cover_trackId_fkey` and the `Cover` table, with no statement on `Track` or `Audio`. In the dev database (fakeflix-db), `"Cover"` no longer exists.
- N2 / NOCOV-02: multer's `fileFilter` skips the file before it reaches `uploadToDisk`, so a cover is never written, whatever its bytes, size or position in the form. Its stream is drained without the `fileSize` limit, so an oversized cover is read and thrown away, not refused. That fits Q1 ("ignored").
- Two `cover` files are accepted even though `maxCount: 1`, because skipped files do not count toward it. This fits Q1. It is not a refusal the spec sets.
- `MediaController`'s class comment still says links are for `<img src>`. That is a stale comment and changes no behavior.
- `TRACK_UPLOAD_FIELDS` still lists `cover` on purpose, so an older client's upload is not refused with `LIMIT_UNEXPECTED_FILE` (External behavior row 2).
