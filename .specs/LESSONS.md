# LESSONS - auto-maintained by scripts/lessons.py

> Machine-owned. Do NOT hand-edit. Changes are overwritten on the next `lessons.py` write.
> Canonical state lives in `.specs/lessons.json`. Edit lessons only via the script.
> promote_threshold=2 distinct features · window_days=45 · quarantine_threshold=2

## Confirmed (load these at Plan/Checks)

Corroborated across multiple features. Safe to apply as guidance.

_none_

## Candidates (under observation - do NOT load as guidance yet)

Seen once or not yet corroborated. Tracked, not trusted.

### L-001 - In a multer upload handler, @UploadedFiles() is undefined when the request is not multipart: default it to {} and test a JSON body for the missing-file criterion.
- signal: `ac_gap` · recurrence: 1 feature(s) · scope: `http/upload` · harmful: 0
- features: audio-tracks
- evidence: TRK-05 / src/http/rest/controller/track.controller.ts (http/upload)
- last seen: 2026-12-27T14:31:13Z

### L-002 - A throttler tracker that mixes keys (body email vs signed-in user) must prefer the signed-in user, or a client changes the body to get a fresh counter; test each limited route with a varying body.
- signal: `spec_deviation` · recurrence: 1 feature(s) · scope: `src/auth` · harmful: 0
- features: accounts
- evidence: src/auth/account-throttler.guard.ts:LIM-01 (src/auth)
- last seen: 2026-12-29T13:09:11Z

### L-003 - Parse every client-sent header or cookie value so a malformed one is refused with the route's own 4xx, and test it with a value that fails to decode, not only with a well-formed unknown one
- signal: `weak_test` · recurrence: 1 feature(s) · scope: `http-auth` · harmful: 0
- features: web-frontend
- evidence: src/http/rest/auth/refresh-cookie.ts:read (http-auth)
- last seen: 2026-12-31T15:25:14Z

## Quarantined (failed when applied - ignore)

A confirmed lesson that recurred alongside failure. Kept for the maintainer to review.

_none_
