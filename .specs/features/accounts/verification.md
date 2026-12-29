# Accounts verification

verified_sha: 9803f174a58e0e0e28ef504a212f72ca518e01bd
fix_pass_sha: 716249ba57a0e62d58f736d602cf6e000c6b6d49
**Verdict**: FAIL
**Proofs**: `proofs.md` at befce59
**Verifier**: independent sub-agent (author != verifier)

## Findings

| Finding | Probe | Fix | Closed |
| --- | --- | --- | --- |
| The per-user limit on `POST /auth/verify-email/resend` can be bypassed: `AccountThrottlerGuard.subjectOf` (`src/auth/account-throttler.guard.ts`) keys on `req.body.email` whenever it is a string, before it looks at `req.user.id`, so a signed-in user who sends a different `email` in the body each time gets a new counter on every request (LIM-01, Q18 "contados pelo id do usuário logado"; design: "On `resendVerification` the subject is `req.user.id`") | one unverified user, same IP, 8 resends with bodies `{ email: "x0@example.com" }` … `{ email: "x7@example.com" }`: statuses `202,202,202,202,202,202,202,202`, 9 verification emails in the mailbox (expected the 6th to answer 429 and 6 emails in total) | on `resendVerification`, key on the signed-in user's id alone and ignore the body (for example, use `req.user.id` first when a user is set, or pick the subject per route) | 716249b - the guard keys on `req.user.id` whenever a user is signed in; test `LIM-01 counts resends per user even when each body carries another email` |

## Notes

- `POST /auth/logout` revokes whatever refresh token is in the body, without checking that it belongs to the access token's user: probe, user A's bearer token with B's refresh token answered 204, and B's refresh then answered 401. This adds nothing beyond what holding B's refresh token already allows (sending it twice to the public `POST /auth/refresh` revokes the family too), so it is a note, not a finding. Checking `userId` before `revoke` would match SEC-03's wording more closely. Resolved afterwards: logout revokes only a token of the signed-in user, and answers 204 to another's (the SEC-03 test sends B's refresh token with A's access token, and B's refresh still works).
- `POST /auth/password/reset-code` with a malformed `email` answers 400 with the email validation message, not `"Invalid or expired token."`. It is still a 400 that changes nothing, so only the message differs from PWD-04. Resolved afterwards: a malformed email answers `"Invalid or expired token."` (PWD-04 test).
- Checked by reading, with nothing wrong found: the guard order (IP throttler, then the authentication guard, then the route throttler; the LIM-02 test counts unauthenticated requests); `@Authenticate({ verifiedEmail: true })` on both track controllers, and `JwtAuth.validate` reading the user from the database on every request (N4, ACC-01); `revokeAll` before `issue` on a password change, and `revokeAll` plus a single-transaction delete of the user's refresh tokens, email tokens and reset codes on account deletion (N3); email normalization (trim, NFC, lowercase) used on signup, login, forgot, reset-code and the throttler key (AUTH-06); the stores against their interface rules: a conditional `updateMany` for `markRefreshTokenUsed`, a family revocation table that covers tokens saved later, an atomic `delete` for `consumeEmailToken`, insert then count for `saveMagicLinkCode`, `UPDATE … RETURNING` for `attemptMagicLinkCodes`, and a cap on both email-token and code stores; no response DTO or `AuthUser` carries the hash, and the mailer logs only the user id and the error name (N1).
