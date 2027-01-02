# Web Frontend Specification

**Approved**: 2026-12-31 - user: "aceito a recomendação do UP-03, spec aprovada" (first approval: "pode manter a stack, spec aprovada")

## Problem Statement

A API do fakeSpotify (contas, biblioteca pessoal de faixas, links assinados de stream e download e, com `youtube-import`, a importação pelo link do YouTube) não tem cliente. Os e-mails de verificação e de redefinição de senha já apontam para `FRONTEND_URL/verify-email` e `FRONTEND_URL/reset-password`, telas que ainda não existem. Esta feature entrega o front web que cobre essas jornadas, no mesmo repositório (AD-005), e passa o refresh token para um cookie httpOnly (AD-006).

## Goals

- [ ] Um usuário cria a conta, verifica o e-mail, entra, recupera a senha, troca a senha e apaga a conta, tudo pelo navegador.
- [ ] Um usuário verificado envia um MP3, importa um vídeo do YouTube (AD-007), vê as faixas com o status de cada uma, toca na barra do rodapé, baixa e apaga.
- [ ] Nenhum código JavaScript do front consegue ler o refresh token (AD-006), e duas abas abertas nunca derrubam a sessão uma da outra.

## Out of Scope

| Feature | Reason |
| --- | --- |
| Etapa 2 do AD-005 (mover a API para `apps/api` e o front para `apps/web`) | PR só de reorganização, depois do merge do backend (AD-005) |
| Deploy, hospedagem e domínio de produção | Q11 |
| Outros idiomas e estrutura de tradução | Q5: só pt-BR |
| Shuffle, repeat, fila editável e playlists | Q7: anterior e próxima seguem a ordem da lista |
| Busca, filtro e ordenação da lista | Q9: a API não oferece |
| Atualização em tempo real por WebSocket | Q8: polling a cada 3 s |
| Progresso em porcentagem do upload e da importação | Não foi pedido; o status basta |
| `refreshToken` no corpo de `/auth/refresh` (compatibilidade) | Q4: só cookie; ainda não existe cliente |
| Editar título ou artista | A API não tem essa rota (user-library) |
| Safari como navegador de desenvolvimento | Cookies `Secure` em `http://localhost` (External behavior) |

---

## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | Algum código JavaScript do front consegue ler o refresh token. | COOK-01, COOK-02 |
| N2 | Duas abas renovando a sessão ao mesmo tempo deslogam o usuário. | SESS-03 |
| N3 | Depois do logout ou da exclusão da conta, os dados da biblioteca continuam visíveis em cache ou em outra aba. | SESS-05, SESS-06, ACC-12 |
| N4 | Uma faixa ou a conta são apagadas sem confirmação. | LIB-08, ACC-11 |
| N5 | Um upload ou uma importação que falhou aparece como se tivesse dado certo. | UP-03, UP-04, IMPW-03, IMPW-05 |

## External behavior

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| Um cookie `HttpOnly` não aparece em `document.cookie` nem em nenhuma API de JavaScript | doc | https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie#httponly |
| Com `SameSite=Strict`, o navegador manda o cookie só em pedidos do mesmo site. A porta e o subdomínio não mudam o site, então `localhost:5173` → `localhost:3000` e `app.x.com` → `api.x.com` são do mesmo site | doc | https://developer.mozilla.org/en-US/docs/Glossary/Site e https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie#samesitesamesite-value |
| Chrome (89+) e Firefox (75+) aceitam cookies `Secure` e `__Host-` vindos de `http://localhost`. O Safari não aceita | doc | https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie#secure (nota sobre localhost e tabela de compatibilidade) |
| A Web Locks API (`navigator.locks.request`) dá uma trava exclusiva compartilhada entre as abas da mesma origem | doc | https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API |
| `BroadcastChannel` entrega mensagens às outras abas da mesma origem | doc | https://developer.mozilla.org/en-US/docs/Web/API/BroadcastChannel |
| Um `<audio>` cujo `src` passa a responder com erro (link vencido, 403) dispara o evento `error`, sem expor o status HTTP | doc | https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/error_event |

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Onde fica o access token no front | Só em memória. Ao abrir o app, ele chama `/auth/refresh` com o cookie | Consequência de AD-006: nada da sessão fica em `localStorage` | y - code default (AD-006) |
| Tamanho da página da lista | 20 faixas, o padrão de `GET /tracks` | Padrão da API | y - code default |
| Mensagens de erro da API | Cada código conhecido vira uma frase em pt-BR, definida nos critérios. Um erro inesperado mostra "Algo deu errado. Tente de novo." | Q5: só pt-BR. As mensagens da API são em inglês | y - Q5 |
| Rotas do front | `/login`, `/signup`, `/verify-email`, `/forgot-password`, `/reset-password`, `/` (biblioteca), `/account` | `/verify-email` e `/reset-password` são fixas: os e-mails já apontam para elas | y - code default (`auth.config.ts`) |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 estrutura do repositório: "monorepo em duas etapas" - AD-005, MONO-01, MONO-02, Out of Scope
- Q2 refresh token: "refresh token em cookie httpOnly" - AD-006, COOK-01, COOK-02, COOK-03, COOK-04, COOK-05
- Q3 escopo: "vamos incluir a tela do youtube import também" - AD-007, IMPW-01, IMPW-02, IMPW-03, IMPW-04, IMPW-05, IMPW-06
- Q4 cookie no backend (primeira fatia desta feature, depois do merge do `youtube-import`; `/auth/refresh` só aceita o cookie): "aceito as recomendações" - COOK-01, COOK-03, Out of Scope
- Q5 idioma (só pt-BR, sem tradução): "aceito as recomendações" - UI-01, Out of Scope
- Q6 visual (Tailwind + shadcn/ui, tema escuro, identidade própria): "aceito as recomendações" - UI-02
- Q7 player (barra fixa no rodapé que segue tocando ao navegar, anterior e próxima pela ordem da lista, sem shuffle e repeat): "aceito as recomendações" - PLAY-01, PLAY-02, PLAY-03, PLAY-04, Out of Scope
- Q8 status da importação (polling a cada 3 s enquanto houver faixa `importing`): "aceito as recomendações" - LIB-05, Out of Scope
- Q9 lista ("Carregar mais", sem busca nem filtro): "aceito as recomendações" - LIB-02, LIB-03, Out of Scope
- Q10 larguras (360 px e 1280 px): "aceito as recomendações" - UI-03
- Q11 deploy (fora do escopo; só desenvolvimento e build de produção): "aceito as recomendações" - MONO-02, Out of Scope
- Q12 must never (N1 a N5 como propostos): "aceito as recomendações" - COOK-01, COOK-02, SESS-03, SESS-05, SESS-06, ACC-11, ACC-12, LIB-08, UP-03, UP-04, IMPW-03, IMPW-05 (N1-N5)
- Q13 stack (React + Vite em SPA, TanStack Router + TanStack Query, tipos gerados do OpenAPI com `@nestjs/swagger` + `openapi-typescript`): "pode manter a stack, spec aprovada" - MONO-01, MONO-02, UI-02
- Q14 texto dos erros de título e artista no UP-03 (as frases pt-BR do UP-02, não a mensagem da API; review R6): "aceito a recomendação do UP-03, spec aprovada" - UP-02, UP-03


## User Stories

### P1: Refresh token em cookie httpOnly (backend) ⭐ MVP

**User Story**: Como usuário, quero que a minha sessão não possa ser roubada por um script na página, então o refresh token nunca passa pelo JavaScript.

**Why P1**: AD-006, N1. As outras histórias dependem dela.

**Acceptance Criteria**:

1. **COOK-01** WHEN `POST /auth/signup`, `POST /auth/login`, `POST /auth/refresh` or `PUT /me/password` succeeds THEN the API SHALL set the refresh token in a cookie `__Host-refresh_token` with `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/` and `Max-Age` equal to the family's remaining lifetime, and SHALL answer the body without a `refreshToken` field
2. **COOK-02** The API SHALL never return a refresh token in a response body or in any header other than `Set-Cookie`
3. **COOK-03** WHEN `POST /auth/refresh` is called THEN the API SHALL read the refresh token only from the cookie, ignore any `refreshToken` in the body, and answer 401 when the cookie is missing
4. **COOK-04** WHEN `POST /auth/logout` is called with the cookie THEN the API SHALL revoke that refresh token, answer 204 and expire the cookie (`Max-Age=0`)
5. **COOK-05** IF `POST /auth/refresh` receives a spent, revoked or expired refresh token THEN the API SHALL answer 401 and expire the cookie
6. **COOK-06** WHEN `DELETE /me` succeeds THEN the API SHALL expire the cookie

**Independent Test**: e2e com supertest: o login responde `Set-Cookie` com os atributos de COOK-01 e um corpo sem `refreshToken`. O refresh com o cookie gira o token, sem o cookie dá 401, e o logout expira o cookie.

---

### P1: Monorepo, etapa 1 ⭐ MVP

**User Story**: Como desenvolvedor, quero o front no mesmo repositório sem mexer no layout da API, para não conflitar com o trabalho do backend.

**Why P1**: AD-005.

**Acceptance Criteria**:

1. **MONO-01** The repository SHALL hold the front in a Yarn workspace at `web/`, listed in the root `package.json` `workspaces`, while the API keeps its files and every root script (`build`, `start:dev`, `test`, `test:e2e`, `lint`) working as before
2. **MONO-02** The repository SHALL build the front with `yarn workspace web build` into static files, and run it in development with `yarn workspace web dev` on `http://localhost:5173` against the API on `http://localhost:3000`

**Independent Test**: na raiz, `yarn build`, `yarn test` e `yarn workspace web build` passam.

---

### P1: Sessão ⭐ MVP

**User Story**: Como usuário, quero continuar logado entre visitas e entre abas, sem ser derrubado.

**Why P1**: N1, N2, N3.

**Acceptance Criteria**:

1. **SESS-01** WHEN the web app loads THEN it SHALL call `POST /auth/refresh` once, and show the library when it answers 200, or the login screen when it answers 401
2. **SESS-02** WHEN a request answers 401 and the user is signed in THEN the web app SHALL refresh the access token once and repeat the request, and show the login screen when the refresh answers 401
3. **SESS-03** WHILE a refresh is in flight in one tab, the web app SHALL make every other refresh, in that tab and in other tabs of the same origin, wait for it and start afterwards, so no two `POST /auth/refresh` calls are in flight at once
4. **SESS-04** The web app SHALL keep the access token only in memory and SHALL write no token to `localStorage`, `sessionStorage`, IndexedDB or `document.cookie`
5. **SESS-05** WHEN the user signs out THEN the web app SHALL call `POST /auth/logout`, clear every cached response and stop the player, and show the login screen
6. **SESS-06** WHEN the user signs out or deletes the account in one tab THEN every other open tab of the web app SHALL clear its cached responses, stop its player and show the login screen within 2 seconds

**Independent Test**: com duas abas abertas e o access token vencido, as duas pedem dados ao mesmo tempo, e a API recebe dois `POST /auth/refresh` em sequência, nunca sobrepostos. O usuário continua logado. Logout numa aba leva a outra ao login.

---

### P1: Conta ⭐ MVP

**User Story**: Como visitante, quero criar a conta, verificar o e-mail, entrar e recuperar a senha. Como usuário, quero trocar a senha e apagar a conta.

**Why P1**: Os links dos e-mails já apontam para estas telas.

**Acceptance Criteria**:

1. **ACC-01** WHEN a visitor submits name, email and password on `/signup` and the API answers 201 THEN the web app SHALL sign them in and show the library with the banner "Confirme seu e-mail para usar a biblioteca." and a "Reenviar e-mail" button
2. **ACC-02** IF `/signup` gets 409 THEN the web app SHALL show "Este e-mail já tem uma conta." and keep the form filled except the password
3. **ACC-03** IF a form on `/signup`, `/reset-password` or `/account` has a name outside 1..100 characters or a password outside 8..128 characters THEN the web app SHALL show the rule next to the field and send nothing
4. **ACC-04** WHEN a visitor submits email and password on `/login` and the API answers 200 THEN the web app SHALL show the library; IF it answers 401 THEN it SHALL show "E-mail ou senha incorretos."
5. **ACC-05** IF any account form gets 429 THEN the web app SHALL show "Muitas tentativas. Tente de novo em alguns minutos."
6. **ACC-06** WHEN `/verify-email?token=<t>` opens THEN the web app SHALL call `POST /auth/verify-email` once with `<t>`, and show "E-mail confirmado." with a link to the library on 200, or "Link inválido ou vencido." with the resend button (when signed in) on 400
7. **ACC-07** WHEN a signed-in, unverified user uses "Reenviar e-mail" THEN the web app SHALL call `POST /auth/verify-email/resend` and show "E-mail reenviado." on 202, and on 409 hide the banner and load the library
8. **ACC-08** WHEN a visitor submits an email on `/forgot-password` THEN the web app SHALL call `POST /auth/password/forgot` and show, on 202, "Se houver uma conta com este e-mail, enviamos um link e um código." with a form for the 6-digit code and a new password
9. **ACC-09** WHEN the visitor submits the code and the new password THEN the web app SHALL call `POST /auth/password/reset-code` with credentials, and show the login screen with "Senha alterada. Entre com a nova senha." on 204, or "Código inválido ou vencido." on 400
10. **ACC-10** WHEN a visitor submits a new password on `/reset-password?token=<t>` THEN the web app SHALL call `POST /auth/password/reset` and show the login screen with "Senha alterada. Entre com a nova senha." on 204, or "Link inválido ou vencido." on 400
11. **ACC-11** WHEN a user uses "Apagar conta" on `/account` THEN the web app SHALL ask for the password in a confirmation dialog stating that every track is deleted, and call `DELETE /me` only after "Apagar definitivamente" in that dialog
12. **ACC-12** WHEN `DELETE /me` answers 204 THEN the web app SHALL clear every cached response, stop the player and show the login screen with "Conta apagada."; IF it answers 403 THEN it SHALL show "Senha incorreta." and delete nothing
13. **ACC-13** WHEN a user submits current and new password on `/account` THEN the web app SHALL call `PUT /me/password`, keep the user signed in and show "Senha alterada." on 200, or "Senha atual incorreta." on 403
14. **ACC-14** WHILE no user is signed in, the web app SHALL send `/`, `/account` to `/login`; WHILE a user is signed in, it SHALL send `/login`, `/signup` and `/forgot-password` to `/`

**Independent Test**: no Mailpit, cadastre, abra o link de verificação, saia, entre, peça a recuperação, use o código, troque a senha e apague a conta.

---

### P1: Biblioteca ⭐ MVP

**User Story**: Como usuário verificado, quero ver as minhas faixas, o status de cada uma, baixar e apagar.

**Why P1**: É o produto.

**Acceptance Criteria**:

1. **LIB-01** WHILE the signed-in user's email is not verified, the library SHALL show the banner of ACC-01 instead of the list, upload and import, and SHALL call no `/tracks` route
2. **LIB-02** WHEN the library opens THEN the web app SHALL show the first 20 tracks of `GET /tracks`, newest first, each with title, artist, duration as `m:ss` (or `h:mm:ss` from one hour), and its status
3. **LIB-03** WHILE fewer tracks are shown than `total`, the library SHALL show "Carregar mais", which appends the next page
4. **LIB-04** WHEN the user has no track THEN the library SHALL show "Sua biblioteca está vazia. Envie um MP3 ou importe do YouTube." with the upload and import controls
5. **LIB-05** WHILE any shown track is `importing`, the web app SHALL reload the shown tracks every 3 seconds, and SHALL stop when none is `importing`
6. **LIB-06** The library SHALL show an `importing` track as "Importando…" and a `failed` one as "Falhou" with its reason: `unavailable` "Vídeo indisponível", `too_large` "Áudio maior que 50 MB", `source_error` "Não foi possível baixar do YouTube", `interrupted` "Importação interrompida"; and SHALL disable play and download for both
7. **LIB-07** WHEN the user uses "Baixar" on a `ready` track THEN the web app SHALL call `GET /tracks/:id/download-url` and open the returned `url`, so the browser saves `Artista - Título.mp3`
8. **LIB-08** WHEN the user uses "Apagar" on a track THEN the web app SHALL show a confirmation naming the track's title, and call `DELETE /tracks/:id` only after "Apagar" in it; on 204 or 404 the track SHALL leave the list and `total` SHALL drop by one
9. **LIB-09** WHEN the deleted track is the one in the player THEN the web app SHALL stop the player and empty it
10. **LIB-10** WHILE `GET /tracks` is loading, the library SHALL show a loading state; IF it fails THEN it SHALL show "Não foi possível carregar suas faixas." with "Tentar de novo"

**Independent Test**: com faixas gravadas pelo e2e da API, a lista mostra 20, "Carregar mais" traz o resto, apagar pede confirmação e tira a faixa.

---

### P1: Upload ⭐ MVP

**User Story**: Como usuário verificado, quero enviar um MP3 com título e artista.

**Why P1**: É a forma básica de encher a biblioteca.

**Acceptance Criteria**:

1. **UP-01** WHEN the user picks an MP3, fills title and artist and submits THEN the web app SHALL send `POST /tracks` as multipart, show "Enviando…" and disable the submit button until it answers, and on 201 add the track to the top of the list
2. **UP-02** IF the picked file is over 50 MB or title or artist is blank or over 200 characters after trimming THEN the web app SHALL show the rule next to the field and send nothing
3. **UP-03** IF `POST /tracks` answers 400 or 413 THEN the web app SHALL keep the form filled, add nothing to the list and show "O arquivo não é um MP3 válido." for a type or duration error, for a title or artist error the same pt-BR rule text UP-02 shows ("Informe o título.", "O título pode ter até 200 caracteres.", "Informe o artista.", "O artista pode ter até 200 caracteres."), or "O arquivo passa de 50 MB." for 413
4. **UP-04** IF `POST /tracks` fails by network or answers 5xx THEN the web app SHALL show "Não foi possível enviar. Tente de novo.", keep the form filled and add nothing to the list

**Independent Test**: envie `sample.mp3` e veja a faixa no topo. Envie `not-audio.mp3` e veja o erro, com a lista igual.

---

### P1: Importar do YouTube ⭐ MVP

**User Story**: Como usuário verificado, quero colar um link do YouTube e ver a faixa entrar na biblioteca.

**Why P1**: AD-007.

**Acceptance Criteria**:

1. **IMPW-01** WHEN the user submits a link, with optional title and artist, THEN the web app SHALL call `POST /tracks/import` with `{ url, title?, artist? }` (blank optional fields omitted), and on 202 add the returned track to the top of the list as "Importando…" and clear the form
2. **IMPW-02** IF the link is blank THEN the web app SHALL show "Cole o link de um vídeo do YouTube." and send nothing
3. **IMPW-03** IF `POST /tracks/import` answers 400 for the link THEN the web app SHALL show "Link do YouTube inválido. Use o link de um vídeo." and add nothing to the list
4. **IMPW-04** IF it answers 409 THEN the web app SHALL show "Você já tem esta faixa na biblioteca ou ela ainda está sendo importada."; IF it answers 429 THEN "Você já tem 3 importações em andamento. Espere uma terminar."
5. **IMPW-05** WHEN a polled track changes from `importing` to `failed` THEN the library SHALL show it as "Falhou" with its reason (LIB-06), never as ready
6. **IMPW-06** WHEN a polled track changes from `importing` to `ready` THEN the library SHALL show its duration and enable play and download

**Independent Test**: com a API e o dublê do YouTube, importe um link e veja "Importando…" virar uma faixa tocável. Importe o mesmo link e veja a mensagem do 409.

---

### P1: Player ⭐ MVP

**User Story**: Como usuário, quero ouvir as minhas faixas numa barra que continua tocando enquanto navego.

**Why P1**: Q7.

**Acceptance Criteria**:

1. **PLAY-01** WHEN the user uses play on a `ready` track THEN the web app SHALL call `GET /tracks/:id/stream-url` and play it in a bar fixed at the bottom of the window, showing title, artist, elapsed and total time, a seek bar, play/pause, previous and next
2. **PLAY-02** WHILE a track plays, the player SHALL keep playing when the user moves between `/` and `/account`
3. **PLAY-03** WHEN the user uses next, or the track ends, THEN the player SHALL play the next `ready` track below it in the list, and stop after the last; WHEN the user uses previous THEN it SHALL play the previous `ready` track above it, or restart the track when it is the first
4. **PLAY-04** WHEN the user moves the seek bar THEN the player SHALL continue from that point
5. **PLAY-05** IF the `<audio>` element raises `error` for the current track (an expired link) THEN the player SHALL request a new stream URL once and resume at the same position; IF that also fails THEN it SHALL stop and show "Não foi possível tocar esta faixa."

**Independent Test**: toque uma faixa, mude de tela e ela segue tocando. "Próxima" pula as que não estão prontas. Com o relógio adiantado 1 hora, o player pega um link novo e continua do mesmo ponto.

---

### P1: Interface ⭐ MVP

**User Story**: Como usuário, quero usar o app em português, no celular e no computador.

**Why P1**: Q5, Q6, Q10.

**Acceptance Criteria**:

1. **UI-01** The web app SHALL show every label and message in pt-BR, and any API error the criteria do not name as "Algo deu errado. Tente de novo."
2. **UI-02** The web app SHALL use Tailwind CSS with shadcn/ui components and a dark theme, with its own name ("fakeSpotify"), and no logo, icon or color scheme copied from another product
3. **UI-03** The web app SHALL show every screen with no horizontal scroll and every control reachable at 360 px and at 1280 px wide

**Independent Test**: percorra as telas a 360 px e a 1280 px sem rolagem horizontal.

---

## Sources

- `.specs/STATE.md` AD-005, AD-006, AD-007
- `README.md` - rotas, corpos e respostas da API; CORS e o cookie `__Host-password_reset_tx`
- `src/auth/auth.config.ts` - URLs dos e-mails (`FRONTEND_URL/verify-email`, `/reset-password`), `trustedOrigins`
- `.specs/features/youtube-import/spec.md` - `POST /tracks/import`, `status`, `failureReason`, 202, 400, 409 e 429
