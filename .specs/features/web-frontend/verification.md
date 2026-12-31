# Web Frontend verification

verified_sha: f93bd2bcec122b3a71217e81755688638ecb7e8e
fix_pass_sha: c80eacca1ef8b99a5f0bb581c5c4da4efffb5702
**Verdict**: FAIL
**Proofs**: `proofs.md` at bb08ee17fa1566b312848809dac30af951700a19
**Verifier**: independent sub-agent (author != verifier)

## Findings

| Finding | Probe | Fix | Closed |
| --- | --- | --- | --- |
| A refresh cookie that is not valid percent-encoding gets a 500 from `POST /auth/refresh` and `POST /auth/logout`, with no `Set-Cookie` to expire it. `RefreshCookie.read` calls `decodeURIComponent` on it without catching the `URIError`. Before this diff, an unknown token got 401 (AUTH-11); COOK-03 and COOK-05 require a 401 that also expires the cookie. In the browser, boot gets `'error'`, so the app shows only "Algo deu errado. Tente de novo." and never reaches the login screen, and "Sair" cannot clear the cookie | `node dist/main.js` at HEAD, then `curl -X POST :3000/auth/refresh -H 'Cookie: __Host-refresh_token=%E0%A4%A'` answers `500 {"message":"Internal server error"}` with no Set-Cookie. `POST /auth/logout` with a valid Bearer and `Cookie: __Host-refresh_token=%zz` also answers 500 with no Set-Cookie. The same probe with `=abc` answers 401 with `Set-Cookie: __Host-refresh_token=; Max-Age=0; …` | in `read`, treat a value that fails `decodeURIComponent` as present but invalid (pass the raw value on, or return a marker), so `refresh` answers 401 + `clear` and `logout` clears the cookie | c80eacc: `read` passes an undecodable value on as it came (an unknown token); the probe is now `COOK-05 answers 401 to a cookie that is not valid percent-encoding and expires it` and `COOK-04 logout with a cookie that is not valid percent-encoding answers 204 and expires it` in `src/__test__/refresh-cookie.e2e-spec.ts` |

## Notes

- ACC-10 on a signed-in browser: the token check on `/reset-password` lets a signed-in user in. After a 204, `navigate('/login', { notice })` meets `requireGuest`, which redirects to `/` because the access token is still in memory. So the user sees the library, not "Senha alterada. Entre com a nova senha.". The refresh family is revoked, so the session ends at the next refresh. The flow is wrong, but it is a screen and message issue, not probed.
- `withCookieLock` skips the lock whenever this tab already holds it (`holding > 0`). A stale 401 that arrives after a refresh has finished, while `PUT /me/password` or `POST /auth/logout` is in flight under the lock, starts a second `POST /auth/refresh` in parallel with that cookie-setting call. It depends on timing and was not probed.
- A network error from `DELETE /tracks/:id` rejects inside `ConfirmDialog`'s click handler: the dialog stays open, shows no message, and the rejection is unhandled. A message issue only.
- Any other 400 from `POST /tracks` (for example multer's "Unexpected field") falls into `showTextError` and is shown as the title rule. Any 429 on upload is shown as UP-04's text, not UI-01's.
- After `proofs.md`, `bb08ee1..HEAD` touches `tasks.md` (only its `## Handoff`). The gate may count this as a change that requires a rerun.
- Probe cleanup: the user the probe signed up was deleted from the dev database. Its refresh-token rows stay, because the store tables have no FK. A `vite` on 5173 (pid 594742) was already running before the probe and was left alone. The API the probe started on 3000 was stopped.
