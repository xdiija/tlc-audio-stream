# Audio Tracks verification

verified_sha: c5788e1a2edf3de84337a0470a423b9fdd5a4509
fix_pass_sha: c442ab01faa7fe2a85379f51822824b34cc85e18
**Verdict**: FAIL
**Proofs**: `proofs.md` at c5788e1
**Verifier**: independent sub-agent (author != verifier)

## Findings

| Finding | Probe | Fix | Closed |
| --- | --- | --- | --- |
| `POST /tracks` that is not multipart (so no `audio` field comes) answers 500 instead of TRK-05's 400 `The audio file is required.`: multer leaves `req.files` undefined, and `files.audio?.[0]` in `TrackController.uploadTrack` throws `TypeError: Cannot read properties of undefined (reading 'audio')` before the `try` | temporary e2e at HEAD with `InMemoryDisk`: JSON body `{title:'a',artist:'b'}` → `500 {"statusCode":500,"message":"Internal server error"}`; urlencoded `title=a&artist=b` → `500`; multipart with the same fields and no files → `400 The audio file is required.` (expected 400 for all three, TRK-05) | read `files?.audio?.[0]` / `files?.cover?.[0]` (or default `files = {}`) so a missing files object is a missing audio | c442ab0 - `files = {}` default; probe kept as the TRK-05 JSON/urlencoded e2e tests |

## Notes

- N1 on the multer paths (cover of a disallowed type after a stored audio, file over 50 MB, unexpected file field) relies on multer's `_removeFile()`, which `uploadToDisk()` implements and `@nestjs/platform-express` calls; read in `node_modules`, not probed.
- TRK-11: `music-metadata` probed outside the repo with a bare 4-byte frame header, a frame header plus zeros (which throws `offset is out of bounds`, caught as `undefined`), an `ID3` header alone and a Layer II header: all end as `undefined`, so 400, never `NaN` reaching Prisma.
- Spec's External behavior cites `src/__test__/video-streaming.e2e-spec.ts` for `serveFile()`, a file this diff deletes; the behavior is now exercised by `audio-streaming.e2e-spec.ts`.
- A cover of exactly 10 MB or audio of exactly 50 MB is accepted (`>` comparison and busboy's truncation past the limit), matching "passa de".
