# Accounts Specification

**Approved**: 2026-12-29 - user: "Sim, trim + NFC + minúsculas (Recommended) — É a mesma normalização que o pacote faz, usada no cadastro, no login e nas buscas. Para e-mails comuns, sem acento, nada muda." (re-approval after review R4; first approval: "aprovado, pode seguir para o design")

## Problem Statement

fakeSpotify becomes a personal audio cloud: each person keeps their own tracks (AD-001). Today there are no users, so anyone can upload or stream. This feature adds accounts: sign-up, sign-in by email and password (AD-002), email verification, password reset and change, account deletion, and attempt limits. `POST /tracks` and `GET /stream/:audioId` start requiring a signed-in, verified user. Owning tracks is the next feature (`user-library`).

## Goals

- [ ] A person creates an account, verifies the email and uses the existing track routes while signed in.
- [ ] A session survives on several devices (15-minute access token, 30-day refresh token) and ends on logout, on a password change or reset, and when the account is deleted.
- [ ] No route reveals a password or its hash, and none lets one user act as another.

## Out of Scope

| Feature | Reason |
| --- | --- |
| Track ownership, listing, download, deleting a user's tracks | Feature `user-library` (AD-001, AD-003) |
| YouTube import | Feature `youtube-import` (AD-001) |
| Sign-in with Google or another provider | AD-002 |
| Changing the account's email address | Not asked for; a later feature |
| Second factor (TOTP), magic links, passkeys | Not asked for |
| Front-end pages `/verify-email` and `/reset-password` | No front exists yet; the links point at `FRONTEND_URL` (Q10) |
| Storage quota per user | AD-004 |
| CORS | Belongs with the first front-end |

---

## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | "A senha é guardada em texto puro, ou a senha ou o hash aparecem em alguma resposta ou log." | AUTH-07, SEC-01, SEC-02 |
| N2 | "Um usuário lê, altera ou apaga a conta de outro, ou um token de um usuário age como outro." | SEC-03 |
| N3 | "Um refresh token continua valendo depois do logout, da troca ou recuperação de senha, ou de a conta ser apagada. Ou um link de reset ou de verificação funciona duas vezes ou depois de expirar." | AUTH-11, AUTH-12, PWD-06, PWD-08, ACC-01, VER-03, PWD-04 |
| N4 | "Um usuário com o e-mail não verificado consegue enviar ou ouvir uma faixa." | VER-05 |

## External behavior

All rows ran on 2026-12-29 in a throwaway worktree with `@nestjs/authentication` 1.1.0, `@nestjs/throttler` 6.8.0 and `@nestjs/mail` 1.0.1 (an e2e spike printing each result). The README and type declarations in each package's `dist/` are the reference.

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| The module's global guard answers 401 with `WWW-Authenticate: Bearer realm="api"` to a route without a valid token; `@Public()` opts a route out | sandbox | 2026-12-29: `GET /me` with no token → `401 Bearer realm="api"` |
| `PasswordHasher.hash()` returns `$scrypt$ln=…`; `verify(pw, undefined)` checks a dummy hash and returns false | sandbox | 2026-12-29: signup hash began `$scrypt$ln=10,r=8,p=`; login of an unknown email returned false |
| `TokenService.issue(userId)` returns `{ accessToken, refreshToken, expiresIn }`, `expiresIn` 900 for `ttl: '15m'` | sandbox | 2026-12-29: keys `accessToken, refreshToken, expiresIn`, `expiresIn` 900 |
| `TokenService.refresh()` rotates; presenting a spent token answers 401 "Refresh token reused" and revokes the family, so its successor fails too | sandbox | 2026-12-29: refresh 200; reuse 401 `{"message":"Refresh token reused"}`; successor 401 |
| `TokenService.revokeAll(userId)` makes every refresh token of the user fail with 401; an access token already issued stays valid until it expires | sandbox | 2026-12-29: refresh after `revokeAll` 401; `GET /me` with the old access token 200 |
| A `JwtBearerProvider` whose `validate()` returns `null` rejects the token (a deleted user) | doc | `jwt/jwt-bearer.provider.d.ts`: "`null` (a deleted user) rejects the token." |
| `@Authenticate({ verifiedEmail: true })` answers an unverified user with 403 `{"message":"Email address not verified","error":"email_unverified","statusCode":403,"errorCode":"email_unverified"}` | sandbox | 2026-12-29: exact body printed |
| `EmailVerificationService.send()` calls the handler with `<url>?token=…`; `verify(token)` returns `{ userId, email }` once, then `null` | sandbox | 2026-12-29: verify1 returned the user, verify2 `null` |
| `PasswordResetService.request(email)` returns before the lookup, sets the `__Host-password_reset_tx` cookie for known and unknown addresses alike, and sends the link and a 6-digit code to a known address only | sandbox | 2026-12-29: both answered 202 with the cookie; one link sent, code `576840` |
| `resetWithCode()` without the transaction cookie answers 401 `not_this_browser`; with it, the reset succeeds | sandbox | 2026-12-29: 401 `"errorCode":"not_this_browser"`, then 200 with the cookie |
| A successful reset revokes every refresh family of the user and the old password stops working | sandbox | 2026-12-29: refresh after reset 401; old-password login failed |
| `reset()` and `resetWithCode()` return `null` for an unknown, used or expired token and for a password `PasswordHasher` refuses, leaving the link usable | doc | `account/password-reset.service.d.ts`, `reset()` and `resetWithCode()` comments |
| Reset links last 1 h, verification links 24 h by default | doc | `interfaces/password-reset.interface.d.ts` "Default `'1h'`"; `interfaces/email-verification.interface.d.ts` "Default `'24h'`" |
| `ThrottlerModule` with a second named throttler whose `getTracker` is email + IP answers 429 from the 6th request when `limit: 5` | sandbox | 2026-12-29: statuses `200,200,200,200,200,429,429` |
| `@nestjs/mail` `SmtpTransport({ host, port, startTls: 'never' })` delivers to Mailpit (`axllent/mailpit`, pullable from Docker Hub) | sandbox | 2026-12-29: `250 2.0.0 Ok: queued`; Mailpit API listed the message |
| `InMemoryMailTransport` keeps sent mail for tests | doc | `@nestjs/mail` `dist/index.d.ts` exports `InMemoryMailTransport` and `SentMail` |

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Test hashing cost | Tests configure `password: { logN: 10 }`; the app keeps the package default | The package docs recommend a cheaper `PasswordHasher` in tests; production strength is unchanged | y - code default (package docs) |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 dividir em features: "3 features, em ordem (Recommended) — Cada uma tem spec, aprovação e PR próprios. A importação do YouTube depende das duas primeiras, então fica por último." - AD-001, Out of Scope
- Q2 método de login: "E-mail e senha + JWT (Recommended) — Não depende de terceiros e é o mais simples de testar. A senha é guardada com hash e o login devolve um token Bearer." - AD-002, AUTH-07, AUTH-08
- Q3 faixas antigas: "Apagar (Recommended) — São dados de teste. A migration apaga as faixas e o dono vira obrigatório desde o início." - AD-003, Out of Scope
- Q4 cota: "Sem cota por enquanto (Recommended) — Vale só o limite por arquivo. Uma cota pode entrar depois." - AD-004, Out of Scope
- Q5 tokens: "Access 15 min + refresh 30 dias (Recommended) — É o padrão do pacote. Mantém o login em vários aparelhos, tem logout por aparelho e detecta roubo de token. Os refresh tokens ficam numa tabela no Postgres." - AUTH-08, AUTH-10, AUTH-11, AUTH-12, AUTH-15
- Q6 cadastro: "E-mail, senha e nome (Recommended) — O nome é o que aparece no front. A senha precisa ter de 8 a 128 caracteres. O e-mail é único, sem diferença entre maiúsculas e minúsculas." - AUTH-01, AUTH-02, AUTH-03, AUTH-04, AUTH-05, AUTH-06
- Q7 rotas atuais: "Exigir login já (Recommended) — Só quem tem conta envia e ouve. A separação por dono chega na feature 2. Nunca fica uma janela com upload aberto ao público." - AUTH-16
- Q8 extras: "Limite de tentativas de login (Recommended) — Usa o `@nestjs/throttler`, com 5 tentativas a cada 15 minutos por e-mail e IP, e responde 429 quando passa. Protege contra ataque de força bruta à senha.,Verificação de e-mail — Precisa de um serviço de envio de e-mail (SMTP), que o projeto ainda não tem.,Recuperar senha por e-mail — Também precisa de envio de e-mail.,Trocar senha e apagar conta — Trocar a senha exige a senha atual. Apagar a conta remove também as faixas do usuário, quando elas tiverem dono." - LIM-01, VER-01, VER-02, PWD-01, PWD-02, PWD-08, ACC-01, ACC-02, Out of Scope
- Q9 envio de e-mail: "SMTP; Mailpit no dev (Recommended) — No dev, um container Mailpit no docker compose recebe tudo, com uma caixa de entrada em `localhost:8025`. Em produção é só trocar o `SMTP_*` do `.env`. Os testes usam o transporte em memória." - MAIL-01, MAIL-02
- Q10 links: "Link pro front + código de 6 dígitos (Recommended) — O link usa o `FRONTEND_URL` do `.env` (`/verify-email?token=` e `/reset-password?token=`), e as páginas ficam para quando houver front. O e-mail de recuperação traz também um código que funciona direto na API, o que serve para app mobile e para testar sem front." - VER-01, PWD-01, PWD-03, Out of Scope
- Q11 não verificado: "Entra, mas não envia nem ouve (Recommended) — Ele faz login, vê o próprio perfil e pede o reenvio do e-mail. `POST /tracks` e `GET /stream` respondem 403 até a verificação. Isso evita contas falsas enchendo o storage." - VER-04, VER-05, AUTH-14
- Q12 segurança: "Desloga tudo; apagar pede a senha (Recommended) — Trocar ou recuperar a senha revoga todos os refresh tokens. Na troca, o aparelho atual recebe tokens novos. Apagar a conta exige a senha atual e é definitivo." - PWD-06, PWD-08, ACC-01, ACC-02
- Q13 must never: "Senha exposta (Recommended) — A senha é guardada em texto puro, ou a senha ou o hash aparecem em alguma resposta ou log.,Acesso a conta alheia (Recommended) — Um usuário lê, altera ou apaga a conta de outro, ou um token de um usuário age como outro.,Token velho ainda vale (Recommended) — Um refresh token continua valendo depois do logout, da troca ou recuperação de senha, ou de a conta ser apagada. Ou um link de reset ou de verificação funciona duas vezes ou depois de expirar.,Faixas para não verificado (Recommended) — Um usuário com o e-mail não verificado consegue enviar ou ouvir uma faixa." - N1, N2, N3, N4: AUTH-07, SEC-01, SEC-02, SEC-03, AUTH-11, AUTH-12, PWD-06, PWD-08, ACC-01, VER-03, PWD-04, VER-05
- Q14 e-mail repetido: "409 "e-mail já cadastrado" (Recommended) — É o mais claro para o usuário. Revela que o e-mail existe, mas o limite de tentativas freia quem tentar varrer e-mails." - AUTH-05, AUTH-09, PWD-01
- Q16 cadastro já loga: "Sim, já loga (Recommended) — O front não precisa chamar o login logo depois do cadastro. O usuário entra e vê o aviso de "verifique seu e-mail"." - AUTH-01
- Q17 access token após logout: "Aceitável, até 15 min (Recommended) — É o comportamento do pacote e o padrão com JWT. Os refresh tokens, que são o que o seu Must never cita, caem na hora." - AUTH-17, ACC-01
- Q18 padrões menores: "Nome com 1 a 100 caracteres — O tamanho é contado depois do `trim()`. Fora disso, a resposta é 400.,Senha atual errada dá 403 — Vale para trocar a senha e para apagar a conta, com a mensagem "Current password is incorrect.". É 403 e não 401 porque o front tomaria um 401 como sessão expirada.,Reenvio com e-mail já verificado dá 409 — Responde "Email already verified." e não envia nenhum e-mail.,Limite do reenvio por usuário e IP — São 5 a cada 15 minutos, contados pelo id do usuário logado, porque essa rota não recebe e-mail no corpo." - AUTH-04, PWD-09, ACC-02, VER-04, LIM-01
- Q19 normalização do e-mail (revisão R4): "Sim, trim + NFC + minúsculas (Recommended) — É a mesma normalização que o pacote faz, usada no cadastro, no login e nas buscas. Para e-mails comuns, sem acento, nada muda." - AUTH-06
- Q20 idioma dos e-mails: "Português (Recommended) — Por exemplo: "Confirme seu e-mail" e "Seu código para redefinir a senha é 123456"." - MAIL-03
- Q15 limites: "Rotas que recebem um e-mail + geral (Recommended) — 5 a cada 15 minutos por e-mail e IP no login, no esqueci a senha, no reset por código e no reenvio da verificação. Também 100 por minuto por IP em todas as rotas. Passou do limite, recebe 429." - LIM-01, LIM-02

## User Stories

### P1: Create an account and sign in ⭐ MVP

**User Story**: As a person, I want to create an account and sign in on any device so that my audio cloud is mine alone.

**Why P1**: Every later feature hangs tracks off a user.

**Acceptance Criteria**:

1. **AUTH-01** WHEN a client sends `POST /auth/signup` with a valid `email`, `password` and `name` THEN the system SHALL answer 201 with `{ user: { id, email, name, emailVerified: false, createdAt }, accessToken, refreshToken, expiresIn: 900 }`
2. **AUTH-02** IF the sign-up `email` is not a string holding a valid email address of at most 254 characters THEN the system SHALL answer 400 and create no account
3. **AUTH-03** IF the `password` sent to sign-up, password reset or password change is not a string of 8 to 128 characters THEN the system SHALL answer 400 and change nothing
4. **AUTH-04** IF the sign-up `name` is not a string of 1 to 100 characters after `trim()` THEN the system SHALL answer 400 and create no account
5. **AUTH-05** IF the sign-up `email`, trimmed and lowercased, belongs to an existing account THEN the system SHALL answer 409 with the message `"Email already registered."`
6. **AUTH-06** WHEN an account is created THEN the system SHALL store its email trimmed, in Unicode NFC and lowercased, and its name trimmed; sign-up, login, forgot and reset-code SHALL compare emails in that same form
7. **AUTH-07** The system SHALL store a password only as a `PasswordHasher` scrypt hash (a value starting with `$scrypt$`), never the password itself
8. **AUTH-08** WHEN a client sends `POST /auth/login` with an account's email (in any letter case) and its password THEN the system SHALL answer 200 with `{ accessToken, refreshToken, expiresIn: 900 }`
9. **AUTH-09** IF the login email has no account or the password is wrong THEN the system SHALL answer 401 with the same body, `"Invalid email or password."`, in both cases
10. **AUTH-10** WHEN a client sends `POST /auth/refresh` with an unspent refresh token THEN the system SHALL answer 200 with a new `{ accessToken, refreshToken, expiresIn }` and the token sent SHALL be spent
11. **AUTH-11** IF a spent refresh token is sent to `POST /auth/refresh` THEN the system SHALL answer 401 and every refresh token of that sign-in, its successors included, SHALL answer 401 afterwards
12. **AUTH-12** WHEN a signed-in client sends `POST /auth/logout` with its refresh token THEN the system SHALL answer 204, that refresh token SHALL answer 401 afterwards, and refresh tokens of the user's other sign-ins SHALL keep working
13. **AUTH-13** IF a request to any route outside `/auth/signup`, `/auth/login`, `/auth/refresh`, `/auth/verify-email`, `/auth/password/forgot`, `/auth/password/reset` and `/auth/password/reset-code` carries no valid access token THEN the system SHALL answer 401
14. **AUTH-14** WHEN a signed-in user sends `GET /me` THEN the system SHALL answer 200 with `{ id, email, name, emailVerified, createdAt }` of the token's user, verified or not
15. **AUTH-15** The system SHALL issue access tokens that expire 15 minutes after issue and refresh tokens that expire 30 days after issue
16. **AUTH-16** IF a request to `POST /tracks` or `GET /stream/:audioId` carries no valid access token THEN the system SHALL answer 401 and store no file
17. **AUTH-17** WHILE an access token issued before a logout or a password change has not expired the system SHALL accept it (at most 15 minutes, AUTH-15)

**Independent Test**: Sign up, sign in on a second "device", call `GET /me` with each access token, refresh one, log it out, and see the other keep working.

---

### P1: Verify the email ⭐ MVP

**User Story**: As a new user, I want to confirm my email so that I can upload and listen.

**Why P1**: Q11 blocks tracks until the address is verified; without this story nobody can use tracks.

**Acceptance Criteria**:

1. **VER-01** WHEN an account is created THEN the system SHALL email its address a link `<FRONTEND_URL>/verify-email?token=<token>`
2. **VER-02** WHEN a client sends `POST /auth/verify-email` with an unused, unexpired token THEN the system SHALL answer 200 with `{ emailVerified: true }` and `GET /me` SHALL show `emailVerified: true`
3. **VER-03** IF the token sent to `POST /auth/verify-email` is unknown, already used or older than 24 hours THEN the system SHALL answer 400 with the message `"Invalid or expired token."` and change nothing
4. **VER-04** WHEN a signed-in user with an unverified email sends `POST /auth/verify-email/resend` THEN the system SHALL answer 202 and email a new link; IF the email is already verified THEN the system SHALL answer 409 `"Email already verified."` and send nothing
5. **VER-05** WHILE a signed-in user's email is unverified the system SHALL answer `POST /tracks` and `GET /stream/:audioId` with 403 and `errorCode` `"email_unverified"`, and store no file

**Independent Test**: Sign up, see the upload refused with 403, post the token from the captured email, upload a track.

---

### P1: Recover and change the password ⭐ MVP

**User Story**: As a user, I want to reset a forgotten password and change my password so that I never lose my cloud and can lock out anyone who learned the old one.

**Why P1**: Asked for in Q8; sign-in by password needs a way back in.

**Acceptance Criteria**:

1. **PWD-01** WHEN a client sends `POST /auth/password/forgot` with a well-formed email THEN the system SHALL answer 202 with the same empty body whether or not an account has it, and only an existing account SHALL be emailed a link `<FRONTEND_URL>/reset-password?token=<token>` and a 6-digit code
2. **PWD-02** WHEN a client sends `POST /auth/password/reset` with an unused, unexpired reset token and a valid new `password` THEN the system SHALL answer 204, the new password SHALL sign in, and the old one SHALL fail with 401
3. **PWD-03** WHEN the client that called `POST /auth/password/forgot` sends `POST /auth/password/reset-code` with that `email`, the emailed `code` and a valid new `password` THEN the system SHALL answer 204 and the new password SHALL sign in
4. **PWD-04** IF the reset token or code is unknown, already used, older than 1 hour, or the code is sent by a client other than the one that requested it THEN the system SHALL answer 400 with the message `"Invalid or expired token."` and keep the password
5. **PWD-05** IF a reset carries a new password that breaks AUTH-03 THEN the system SHALL answer 400, keep the password, and the same token SHALL still reset it afterwards
6. **PWD-06** WHEN a password reset succeeds THEN every refresh token the user held before SHALL answer 401
7. **PWD-07** WHEN a password reset by link or code succeeds THEN the account's email SHALL be verified
8. **PWD-08** WHEN a signed-in user sends `PUT /me/password` with the correct `currentPassword` and a valid `newPassword` THEN the system SHALL answer 200 with a new `{ accessToken, refreshToken, expiresIn }`, the new password SHALL sign in, and every refresh token the user held before SHALL answer 401
9. **PWD-09** IF the `currentPassword` sent to `PUT /me/password` is wrong THEN the system SHALL answer 403 with the message `"Current password is incorrect."` and keep the password and the tokens

**Independent Test**: Request a reset, use the code from the captured email, sign in with the new password, see an older refresh token refused.

---

### P1: Delete the account ⭐ MVP

**User Story**: As a user, I want to delete my account so that nothing of mine stays in the system.

**Why P1**: Asked for in Q8.

**Acceptance Criteria**:

1. **ACC-01** WHEN a signed-in user sends `DELETE /me` with the correct `password` THEN the system SHALL answer 204, remove the account and its refresh tokens, and afterwards its access token SHALL answer 401, its refresh tokens SHALL answer 401, and its email and password SHALL fail login with 401
2. **ACC-02** IF the `password` sent to `DELETE /me` is wrong THEN the system SHALL answer 403 with the message `"Current password is incorrect."` and keep the account

**Independent Test**: Delete an account, see its tokens and its login refused, sign up again with the same email.

---

### P1: Attempt limits ⭐ MVP

**User Story**: As the operator, I want attempt limits so that nobody can guess passwords or flood inboxes.

**Why P1**: Q8 and Q15.

**Acceptance Criteria**:

1. **LIM-01** WHEN a 6th request within 15 minutes reaches `POST /auth/login`, `POST /auth/password/forgot` or `POST /auth/password/reset-code` with the same email from the same IP, or `POST /auth/verify-email/resend` from the same user and IP, THEN the system SHALL answer 429 and do nothing else
2. **LIM-02** WHEN a 101st request within 1 minute reaches the API from the same IP THEN the system SHALL answer 429

---

### P1: Account email delivery ⭐ MVP

**User Story**: As the operator, I want account emails sent by SMTP so that the same code runs against Mailpit in development and a real server in production.

**Why P1**: Q9.

**Acceptance Criteria**:

1. **MAIL-01** The system SHALL send account emails through the SMTP server named by `SMTP_HOST` and `SMTP_PORT` (with `SMTP_USER`/`SMTP_PASSWORD` when set) from the address in `MAIL_FROM`
2. **MAIL-02** WHEN `docker compose up -d` runs THEN a Mailpit container SHALL accept SMTP on `localhost:1025` and show the inbox on `localhost:8025`
3. **MAIL-03** The system SHALL write account emails in Portuguese: the verification email with the subject `"Confirme seu e-mail"` and the reset email with the subject `"Redefina sua senha"`, the reset email's text containing `"Seu código para redefinir a senha é <code>"`

---

### P1: Nothing leaks, nobody acts as someone else ⭐ MVP

**User Story**: As a user, I want my password and my account kept to me.

**Why P1**: Q13 (N1, N2).

**Acceptance Criteria**:

1. **SEC-01** The system SHALL never include a password or a password hash in any response body of the routes in this spec
2. **SEC-02** The system SHALL never write a password or a password hash to a log line
3. **SEC-03** The system SHALL take the user of `GET /me`, `PUT /me/password`, `DELETE /me`, `POST /auth/logout` and `POST /auth/verify-email/resend` only from the access token, and no route of this spec SHALL accept a user id from the request

---

## Sources

- `@nestjs/authentication` 1.1.0: `README.md` and `dist/**/*.d.ts` - module options, `TokenService`, `PasswordHasher`, `EmailVerificationService`, `PasswordResetService`, handlers, stores
- https://docs.nestjs.com/security/authentication.md - throttler setup with `default` and `account` trackers
- `@nestjs/mail` 1.0.1: `dist/index.d.ts`, `dist/interfaces/smtp-transport-options.interface.d.ts`
- `.specs/STATE.md` AD-001 to AD-004
