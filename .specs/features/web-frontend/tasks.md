# Web Frontend Tasks

**Approved**: 2026-12-31 - user: "fatias aprovadas, pode começar"

**Slice gate**: `yarn vitest run --config ./vitest.config.e2e.ts --reporter=verbose src/__test__/refresh-cookie.e2e-spec.ts src/__test__/openapi.e2e-spec.ts; yarn workspace web check; yarn workspace web test --reporter=verbose; yarn workspace web e2e --reporter=list`
**Run api**: `yarn vitest run --config ./vitest.config.e2e.ts --reporter=verbose src/__test__/refresh-cookie.e2e-spec.ts src/__test__/openapi.e2e-spec.ts src/__test__/monorepo.e2e-spec.ts`
**Run web**: `yarn workspace web check && yarn workspace web test --reporter=verbose`
**Run browser**: `yarn workspace web e2e --reporter=list`
**Build**: `yarn build; yarn lint; yarn test; yarn test:e2e`

The `web` workspace does not exist before S1, so its build, type check and lint (`yarn workspace web check` = `tsc --noEmit && oxlint src && vite build`) run inside `Run web` and the slice gate, not on the `Build` line.

## Slices

- [x] **S1** Login de ponta a ponta: o cookie no login e no refresh, o workspace `web/`, os tipos do OpenAPI, a sessão ao abrir o app e a tela de login - COOK-01, COOK-03, MONO-01, MONO-02, ACC-04, SESS-01
  Where: `src/http/rest/auth/refresh-cookie.ts`, `auth.controller.ts`, `me.controller.ts` (only `changePassword`'s `attach`), `account-response.dto.ts`, `src/http/openapi/`, `src/openapi.ts`, `src/__test__/support/auth.ts`, every e2e that read `refreshToken` from a body, root `package.json` (`workspaces`, `openapi` script), `vitest.config*.ts` (`exclude: ['web/**']`), `web/` (Vite, Tailwind, shadcn, router, Query, `api/client.ts`, `session/session.ts`, `main.tsx`, `/login`), `web/playwright.config.ts`
  Gate also runs: `yarn test:e2e` (the account e2e files whose `refreshToken` reads move to the cookie)
- [x] **S2** Resto do contrato do cookie e o logout no front - COOK-02, COOK-04, COOK-05, COOK-06, SESS-05
  Where: `auth.controller.ts` (`logout`, `refresh` errors), `me.controller.ts` (`deleteAccount`), `web/src/session/end-session.ts`, the header's "Sair"
- [x] **S3** Sessão robusta: renovar no 401 e repetir, trava entre abas, token só em memória, logout que alcança as outras abas - SESS-02, SESS-03, SESS-04, SESS-06
  Where: `web/src/api/client.ts` (middleware, clone and replay), `web/src/session/session.ts` (`withCookieLock`, three-state `refresh`), `web/src/session/broadcast.ts`, `web/e2e/session.spec.ts`
- [x] **S4** Biblioteca: lista, "Carregar mais", vazia, carregando e erro, o aviso de e-mail não verificado, os guardas de rota e a mensagem genérica - LIB-01, LIB-02, LIB-03, LIB-04, LIB-10, ACC-14, UI-01
  Where: `web/src/library/` (`useTracks`, `cache.ts` `flattenPages`, `format.ts`), `web/src/api/messages.ts`, route `beforeLoad`
- [x] **S5** Cadastro e verificação do e-mail - ACC-01, ACC-02, ACC-03, ACC-06, ACC-07
  Where: `web/src/forms/rules.ts`, `/signup`, `/verify-email`, the banner's resend, the `['me']` invalidation and focus refetch
- [x] **S6** Recuperação da senha por link e por código, e o 429 nos formulários de conta - ACC-05, ACC-08, ACC-09, ACC-10
  Where: `/forgot-password`, `/reset-password`; `web/e2e/accounts.spec.ts` reads the code and the link from Mailpit
- [x] **S7** Página da conta: trocar a senha e apagar a conta - ACC-11, ACC-12, ACC-13
  Where: `/account`, `ConfirmDialog`
- [x] **S8** Upload - UP-01, UP-02, UP-03, UP-04
  Where: `web/src/library/upload-form.tsx`, `cache.ts` insert, `messages.ts` (`POST /tracks` keyed by message)
- [x] **S9** Status, polling, download e exclusão - LIB-05, LIB-06, LIB-07, LIB-08
  Where: `web/src/library/status.ts`, `cache.ts` delete and invalidate, `ConfirmDialog` for tracks
- [x] **S10** Importar do YouTube - IMPW-01, IMPW-02, IMPW-03, IMPW-04, IMPW-05, IMPW-06
  Where: `web/src/library/import-form.tsx`, `messages.ts` (`/tracks/import` 400 and 429 keyed by message)
- [x] **S11** Player na barra do rodapé - PLAY-01, PLAY-02, PLAY-03, PLAY-04, PLAY-05, LIB-09
  Where: `web/src/player/` (`PlayerProvider`, `queue.ts` `nextReady`), `RootLayout`; `web/e2e/player.spec.ts` for PLAY-02 and PLAY-05
- [x] **S12** Visual e larguras - UI-02, UI-03
  Where: `web/e2e/layout.spec.ts` walks every screen at 360 px and 1280 px wide; UI-02's test checks the dark theme and the app name

## Handoff

**Settled mid-build:** S11 mounts `PlayerProvider` in the signed-in layout (`AuthedLayout`, around `/` and `/account`), not in `RootLayout`: it stays mounted between those routes (PLAY-02), and leaving the signed-in screens unmounts it, which pauses the `<audio>` (a detached element keeps playing), so `endSession()` needs no separate `player.stop()`.
**Dispatched:** none
**Walked:** none
