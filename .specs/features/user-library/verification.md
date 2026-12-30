# User library verification

verified_sha: aab314df50e9502b36979c264b21c26a55b9016f
**Verdict**: PASS
**Proofs**: `proofs.md` at aab314d
**Verifier**: independent sub-agent (author != verifier)

## Findings

None - probes run: missing storage object behind a valid link (404, no key in body); expiry at exactly 1 h (200) and 1 h + 1 ms (403 "Invalid or expired link."); 8 tampered tokens (kind, expiry, `=` padding, trailing char, upper-case track id, empty payload, extra segment, `%2F`), all 403; 14 pagination edges (0, 101, 100, 1.5, -1, " 1", repeated param, empty, 01, 1e2, 26-digit page); foreign vs random id on GET/stream-url/download-url/DELETE (identical 404 "Track not found.", foreign track kept); stream, download and cover links after `DELETE /me` (404); 8 rounds of 3 uploads racing `DELETE /me`, plus one upload forced to its insert while `UserRepository.delete` held the `FOR UPDATE` lock (0 rows, 0 objects left in every case).

## Notes

- `GET /media/<token>` for a live track whose object is missing from storage answers 404 `"Not Found"` (from `serveFile`), not `"Track not found."`; no key leaks. The spec fixes no message for links, so it is not a finding.
- A 26-digit `page` is echoed back as `1e+26` in the body (`page` is `Number(value)`), still 200 with empty `items` as LIB-04 asks; harmless but not an integer as written.
- `page[a]=1` is ignored rather than refused: Express's simple query parser treats it as a different parameter name, so `page` defaults to 1. Not a bad `page`, so LIB-03 holds.
- `page=01` is accepted as 1 (digits only); reasonable reading of "integer of at least 1".
- In the forced-interleaving probe the upload answered 401 and saved nothing; whether the 401 came from the FK failure (`OwnerNotFoundException`) or from the guard reloading a gone user was not isolated, but neither path left a row or a file.
- `LINK-05` replaces C0 controls and DEL (`\u0000-\u001f\u007f`) but not C1 controls (`\u0080-\u009f`); the spec says "control character" without naming a range.
- `UserRepository.delete` carries two stacked JSDoc blocks (the old one left above the new one).
