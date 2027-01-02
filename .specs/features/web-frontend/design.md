# Web Frontend Design

**Spec**: `.specs/features/web-frontend/spec.md`
**Status**: Draft
**Reviewed**: review.md

---

## Architecture Overview

The SPA in `web/` calls the API directly, cross-origin, through the CORS setup that already exists (`src/http/http-app.config.ts`). It sends `credentials: 'include'` so the refresh cookie and the reset-code cookie travel with each request. Signed media links go straight to `API_URL/media/...` from `<audio>` and from the download navigation, with no token. The API's only change is how the refresh token travels (COOK-*), plus OpenAPI metadata so the front's types come from the controllers.

```mermaid
sequenceDiagram
    participant Tab as Tab (web app)
    participant Lock as navigator.locks "fs-refresh"
    participant API as API
    Tab->>API: GET /tracks (Bearer, expired)
    API-->>Tab: 401
    Tab->>Lock: request (waits for any other tab)
    Lock-->>Tab: granted
    Tab->>API: POST /auth/refresh (cookie __Host-refresh_token)
    API-->>Tab: 200 { accessToken, expiresIn } + Set-Cookie (rotated)
    Tab->>Lock: release
    Tab->>API: GET /tracks (new Bearer)
    API-->>Tab: 200
```

```mermaid
flowchart LR
    subgraph web/src
      boot[main.tsx: boot refresh SESS-01] --> router[TanStack Router + guards ACC-14]
      router --> pages[pages: auth, library, account]
      pages --> query[TanStack Query cache]
      query --> client[api/client.ts: openapi-fetch + auth middleware]
      client --> session[session/session.ts: token in memory, refresh under lock]
      session --> bc[session/broadcast.ts: BroadcastChannel]
      layout[RootLayout] --> player[player/PlayerProvider: one audio element]
    end
    client --> API[(API)]
    player --> media[(API_URL/media/...)]
```

---

## Code Reuse Analysis

### Existing Components to Leverage

| Component | Location | How to Use |
| --- | --- | --- |
| `TokenService.issue/refresh/revoke` | `@nestjs/authentication` (`dist/jwt/token.service.d.ts`) | Unchanged. Only the transport of its `refreshToken` changes |
| `PrismaRefreshTokenStore.getRefreshToken(hash)` | `src/persistence/auth-store/prisma-refresh-token.store.ts` | Reads the new token's `expiresAt` for the cookie's `Max-Age` (COOK-01). Already used by `logout` with the SHA-256 base64url key (`auth.controller.ts:105-107`) |
| `RestResponseInterceptor` | `src/http/rest/interceptor/rest-response.interceptor.ts` | Strips any field the DTO does not declare, so dropping `refreshToken` from the DTO also keeps it out of the body (COOK-02) |
| `corsOptions` | `src/http/http-app.config.ts` | Already allows `FRONTEND_URL` with credentials. No change |
| `signedInUser()` / signup helper | `src/__test__/support/auth.ts` | Updated to read the refresh token from `Set-Cookie` |
| `InMemoryMailTransport`, `ResettableThrottlerStorage` | e2e support | Unchanged, for the COOK e2e |
| Mailpit API | `http://localhost:8025/api/v1/messages` | Browser e2e reads the verification link and the reset code from it |

### Integration Points

| System | Integration Method |
| --- | --- |
| `/auth/*`, `/me` | `openapi-fetch` client typed by `web/src/api/schema.d.ts` |
| `/tracks`, `/tracks/import` | Same client. Upload as `FormData` through the client's `bodySerializer` |
| `/media/:token` | `<audio src>` and `window.location.assign(url)`, with no client and no token |
| Yarn workspaces | Root `package.json` gets `"workspaces": ["web"]`. The API stays the root package |

---

## Components

### Backend: `RefreshCookie`

- **Purpose**: The only code that writes, reads and expires `__Host-refresh_token`.
- **Location**: `src/http/rest/auth/refresh-cookie.ts` (injectable)
- **Interfaces**:
  - `async attach(res: Response, pair: TokenPair): Promise<AccessTokenResponseDto>`: reads the token's record (`sha256` base64url → `getRefreshToken`), then calls `res.cookie(NAME, pair.refreshToken, { httpOnly: true, secure: true, sameSite: 'strict', path: '/', maxAge: record.expiresAt - now })` and returns `{ accessToken, expiresIn }`
  - `read(req: Request): string | undefined`: parses `req.headers.cookie` (RFC 6265, first occurrence wins), with no `cookie-parser`
  - `clear(res: Response): void`: `res.cookie(NAME, '', { ...same attributes, maxAge: 0 })`, which sends `Max-Age=0` (COOK-04, COOK-05, COOK-06)
- **Dependencies**: `PrismaRefreshTokenStore`
- **Reuses**: The hashing already in `AuthController.logout`, moved here so it exists once

### Backend: controller changes

- `AuthController.signup/login`: `@Res({ passthrough: true })`, return `refreshCookie.attach(res, tokens)` (signup adds `user`).
- `AuthController.refresh`: `refreshCookie.read(req)`. A missing cookie gives `clear` + 401. Otherwise `tokenService.refresh(token)` → `attach`. When it throws, `clear(res)` then rethrow, so the 401 stays the library's own (COOK-03, COOK-05). The body is no longer read.
- `AuthController.logout`: reads the cookie instead of the body, keeps the owner check, and always `clear(res)` (COOK-04).
- `MeController.changePassword`: `attach`. `MeController.deleteAccount`: `clear` after success (COOK-06).
- DTOs: `TokensResponseDto` becomes `AccessTokenResponseDto { accessToken, expiresIn }`. `SignupResponseDto` extends it.

### Backend: OpenAPI

- **Purpose**: The source of `web/src/api/schema.d.ts` (Q13).
- **Location**: `src/http/openapi/openapi.document.ts` (`buildOpenApiDocument(app)`), `src/openapi.ts` (entry that writes `web/src/api/openapi.json`)
- **Interfaces**: root script `yarn openapi` = `nest build && node dist/openapi.js && yarn workspace web openapi:types` (`openapi-typescript src/api/openapi.json -o src/api/schema.d.ts`)
- **Rules**: explicit `@ApiProperty` on response DTOs and `@ApiBody({ schema })` on routes whose body is a raw object. No CLI plugin, because Vitest would not run it and the drift test below would see another document.
- **Drift guard**: `src/__test__/openapi.e2e-spec.ts` builds the document from `AppModule` and compares it with the committed `web/src/api/openapi.json`.

### Front: `api/client.ts`

- **Purpose**: One typed client for every API call.
- **Interfaces**: `api` = `createClient<paths>({ baseUrl: import.meta.env.VITE_API_URL, credentials: 'include' })` with one middleware:
  - `onRequest`: adds `Authorization: Bearer <session.token()>` when there is a token, and keeps `request.clone()` for a possible replay. A body (`FormData` included) can be sent only once
  - `onResponse`: on a 401 from any route except the public ones (`/auth/signup`, `/auth/login`, `/auth/refresh`, `/auth/verify-email`, `/auth/password/*`), `await session.refresh()` once. `/auth/logout` and `/auth/verify-email/resend` need a token, so they are retried too. On `'ok'`, it replays the kept clone with the new token. On `'unauthorized'`, it calls `endSession('expired')` and returns the 401 (SESS-02). On `'error'`, it returns the 401 untouched, and the caller shows UI-01's fallback
- `apiError(route, status, message): string` in `api/messages.ts` maps each (route, status, API message) the spec names to its pt-BR text, and anything else to UI-01's fallback. The API's English `message` is only a key, never shown. It tells apart, for example, IMP-11's 429 `"Too many imports in progress."` from the throttler's 429, a file 400 from a title or artist 400 on `POST /tracks`, and the link 400 (`"Invalid YouTube URL."`) from a field 400 on `/tracks/import`

### Front: `session/`

- **`session.ts`**: `token()`, `setToken(t)`, `refresh(): Promise<'ok' | 'unauthorized' | 'error'>` (`'unauthorized'` only on a 401; a network error or 5xx is `'error'`), and `withCookieLock(fn)`. Every call whose response sets or clears the refresh cookie runs under `navigator.locks.request('fs-refresh', { mode: 'exclusive' }, fn)`: `refresh`, `login`, `signup`, `PUT /me/password` and `logout`. Otherwise a refresh's `clear` could land after another tab's new `Set-Cookie` and erase it. Refresh calls in the same tab share one in-flight promise. So SESS-03 holds across tabs (the lock) and within a tab (the promise). The token is a module variable only (SESS-04).
- **`end-session.ts`**: `endSession(reason)`: `queryClient.clear()`, `player.stop()`, `setToken(null)`, `broadcast('signed-out')` unless the reason came from a broadcast, then navigate to `/login` with the reason's message. SESS-05, SESS-06, ACC-12 all call it.
- **`broadcast.ts`**: `BroadcastChannel('fs-session')`. On `signed-out`, it calls `endSession('remote')` (SESS-06).
- **Boot (`main.tsx`)**: `await session.refresh()` before the router renders, then `GET /me` (SESS-01). On `'error'`, it shows UI-01's fallback with "Tentar de novo". The user is a Query (`['me']`), and the router context reads it. `beforeLoad` redirects implement ACC-14.
- **`emailVerified` is fresh**: a 200 from `POST /auth/verify-email` and a 409 from the resend invalidate `['me']`. While the user is unverified, `['me']` refetches on window focus (`refetchOnWindowFocus`), so the tab that shows LIB-01's banner picks up a verification done in another tab (ACC-06, ACC-07, LIB-01).

### Front: `player/`

- **`PlayerProvider`** is mounted in `RootLayout`, outside `<Outlet/>`. It owns one `<audio>` element, so moving between routes never unmounts it (PLAY-02). State: `{ current: Track | null, playing, position }`. Methods: `play(track)`, `next()`, `previous()`, `seek(s)`, `stop()`.
- **Queue** = the tracks the library query has loaded, in list order. `nextReady(tracks, currentId, dir)` is a pure function in `player/queue.ts` (PLAY-03).
- **Expired link** (PLAY-05): on `error`, if `retried` is false, it sets `retried`, fetches `stream-url` again, sets `src`, restores `currentTime` and calls `play()`. Otherwise it stops with the message. `retried` resets on `play(track)` and when the new `src` fires `playing`, so each expiry gets its one retry.
- `LIB-09`: the delete mutation's `onSuccess` calls `player.stop()` when `current.id` matches.

### Front: `library/`

- `useTracks()` = `useInfiniteQuery(['tracks'], page → GET /tracks?page&limit=20)`. `getNextPageParam` is driven by `total` (LIB-03). `refetchInterval` is `3000` while any loaded track is `importing`, and `false` otherwise (LIB-05). A refetch reloads every loaded page.
- Inserts (UP-01, IMPW-01) put the server's returned track at the top of page 1 and raise `total`. Deletes (LIB-08) remove it from every page and lower `total`, then invalidate `['tracks']`, so the offset pages are read again and none is skipped. Building the list from the pages (`flattenPages`) drops a track whose `id` is already shown, so an insert that shifted the server's offsets never shows a track twice. All of this lives in `library/cache.ts` as pure functions, so tests reach it. There is no optimistic insert: the list changes only from a 201, a 202 or a 204/404 (N5).
- `trackStatus(track)` in `library/status.ts` gives the label and reason text of LIB-06, and whether play and download are enabled.
- `formatDuration(s)` in `library/format.ts` (LIB-02).
- `ConfirmDialog` (shadcn `AlertDialog`) is the only caller of the delete mutation for tracks and of `DELETE /me` (N4).

### Front: forms

- `forms/rules.ts`: zod schemas for signup, login, reset, change password, upload (file ≤ 50 MB = 52,428,800 bytes, title and artist trimmed 1..200), import (link not blank). Shared by the forms (react-hook-form + shadcn `Form`) and by their unit tests (ACC-03, UP-02, IMPW-02).

---

## Data Models

The generated types are the source. The shape the front relies on, after `youtube-import`:

```typescript
type TrackStatus = 'importing' | 'ready' | 'failed'
type FailureReason = 'unavailable' | 'too_large' | 'source_error' | 'interrupted'
interface Track {
  id: string
  title: string
  artist: string
  duration: number | null          // null unless ready (youtube-import STAT-02)
  audio: { id: string; sizeInKb: number } | null
  status: TrackStatus
  failureReason: FailureReason | null
  createdAt: string
  updatedAt: string
}
interface TrackPage { items: Track[]; page: number; limit: number; total: number }
```

---

## Error Handling

- API errors become text in one place (`api/messages.ts`). Components never read `message` from the API.
- An upload or import failure leaves the form state untouched and the cache untouched (UP-03, UP-04, IMPW-03, IMPW-04).
- A 404 on delete counts as deleted (LIB-08): the track is already gone.
- A failed boot refresh (network error, not 401) shows UI-01's fallback with "Tentar de novo" instead of the login screen, so a dropped connection does not look like a sign-out.

---

## Must never

| # | Mechanism |
| --- | --- |
| N1 | `RefreshCookie` sets the token only as `HttpOnly`. `AccessTokenResponseDto` has no `refreshToken` field, and `RestResponseInterceptor` strips undeclared fields. The COOK-02 e2e asserts the body and headers of all four issuing routes |
| N2 | Every call that sets or clears the refresh cookie (`refresh`, `login`, `signup`, `PUT /me/password`, `logout`) runs inside `navigator.locks` `fs-refresh`, and in-tab refreshes share one promise. Only `'unauthorized'` ends a session, never a network error |
| N3 | The Query cache is memory only (no persister). `endSession()` clears it and stops the player, and `BroadcastChannel` runs it in every other tab |
| N4 | `ConfirmDialog` is the only caller of the delete-track mutation and of `DELETE /me` |
| N5 | `library/cache.ts` inserts only a track returned by a 201/202. The status shown comes only from the server's `status` through `trackStatus()` |

---

## Risks & Concerns

| Concern | Location (file:line) | Impact | Mitigation |
| --- | --- | --- | --- |
| The root Vitest picks up every `**/*.spec.ts`, which would include `web/` specs | `vitest.config.ts` (`include`) | API runs would execute front tests in a Node environment and fail | Add `exclude: ['web/**', 'node_modules/**']` to both root configs. Front tests use `*.test.ts(x)` |
| Root `tsconfig.json` includes only `src/**` and `test/**` | `tsconfig.json:39` | None for `web/`, which has its own tsconfig | `web/tsconfig.json` is independent (DOM lib, `jsx: react-jsx`) |
| 53 e2e references to `refreshToken` in the body | `src/__test__/*.e2e-spec.ts`, `support/auth.ts:25` | The COOK slice changes these tests' contract | Rewrite them to read and send the cookie. Each changed assertion keeps the same strength (old body field → cookie), and the commit message says so for `check_commit.py` |
| `logout` requires a valid access token | `auth.controller.ts:96-99` | When the access token has expired, logout gets a 401 from the guard before the handler runs | `/auth/logout` and `/auth/verify-email/resend` are not on the client's list of public routes, so a 401 refreshes and replays them (SESS-02). When the refresh answers 401, the cookie is already cleared (COOK-05) |
| Not confirmed whether `SwaggerModule.createDocument` works on an app that was not `init()`ed (Prisma connects in `onModuleInit`, `src/persistence/prisma/*.ts:6`) | `src/openapi.ts` | `yarn openapi` might need the database | The entry calls `NestFactory.create(AppModule, { logger: false })` with no `init()`. If the document comes out empty, it calls `init()`, which needs `docker compose up -d db` like every e2e. Checked in the first slice that generates it |
| Playwright browsers: `chromium-1228` is cached and installing others needs network | `~/.cache/ms-playwright` | Browser e2e cannot run offline with another Playwright version | Pin the `@playwright/test` version whose `browsers.json` lists chromium 1228. Checked before the first browser e2e |
| `youtube-import` is still in design (`.specs/features/youtube-import/design.md`, `**Reviewed**: dispatched`) | - | `status`, `failureReason` and `/tracks/import` don't exist yet | Q4: execution starts after its merge. The types come from the merged API through `yarn openapi` |
| Dev cookie on `http://localhost` needs a browser that accepts `Secure` there | External behavior | Safari won't keep the session in development | Out of Scope (Safari). Playwright runs Chromium |

---

## Tech Decisions

| Decision | Choice | Rationale |
| --- | --- | --- |
| Front to API | Direct cross-origin with CORS, no Vite proxy | CORS with credentials already exists and is tested (`http-edge.e2e-spec.ts`). A proxy would hide in development the same-site setup production needs |
| Typed client | `openapi-fetch` over `openapi-typescript` types | Same project as the generator. Middleware covers the token and the 401 retry |
| Routes | TanStack Router, code-based route tree | Seven routes. No codegen plugin to keep in step |
| Styling | Tailwind CSS v4 + shadcn/ui components copied into `web/src/components/ui` | Q6 |
| Forms | react-hook-form + zod | shadcn `Form` is built on them. The zod schemas are the unit-tested rules |
| Cookie read on the API | A small parser in `RefreshCookie`, not `cookie-parser` | The library reads its own cookies the same way. One cookie needs no middleware |
| Front tests | Vitest + jsdom + Testing Library + MSW in `web/` (`*.test.ts(x)`). Playwright for the cross-tab, cookie, player-across-routes and width criteria against the real API | jsdom has no `navigator.locks` and no real cookies. Those criteria need a browser |
