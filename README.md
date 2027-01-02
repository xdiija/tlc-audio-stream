# fakeSpotify

Monorepo com a API (`apps/api`) e o front-end web (`apps/web`) de um app para armazenar e reproduzir músicas: cada pessoa cria a sua conta, envia MP3 com título e artista (ou importa o áudio de um vídeo do YouTube pelo link), lista as próprias faixas, ouve com suporte a seek (`Range` / `206 Partial Content`), baixa e apaga. Tocar e baixar usam links assinados de 1 hora, que funcionam direto num `<audio src>` ou `<a href>`.

Stack da API: NestJS 12 (ESM), Prisma sobre PostgreSQL, MinIO (S3) via `@nestjs/storage`, `@nestjs/authentication` (senha com scrypt, JWT e refresh tokens), `@nestjs/mail` (SMTP), `@nestjs/throttler`, `music-metadata` para ler a duração do áudio e Vitest nos testes. O front é uma SPA em React + Vite (TanStack Router e Query, Tailwind, shadcn/ui), com os tipos gerados do OpenAPI da API.

Os comandos abaixo rodam na raiz: os da API delegam ao workspace `api`, e os do front são `yarn workspace web <script>`.

## Configuração

```bash
yarn install                # também gera o client do Prisma (apps/api)
cp apps/api/.env.example apps/api/.env  # banco, MinIO, JWT_SECRET, SMTP e chaves do Observe
docker compose up -d        # Postgres, MinIO, o bucket privado e o Mailpit (o MinIO lê as credenciais do apps/api/.env)
yarn prisma migrate deploy  # aplica as migrations
```

Troque o `JWT_SECRET` e o `MEDIA_LINK_SECRET` do `apps/api/.env` pela saída de `openssl rand -base64 32` (cada um com pelo menos 32 caracteres; com menos, a app não sobe). `API_URL` é o endereço da API visto pelo navegador: os links assinados apontam para ele. Trocar o `MEDIA_LINK_SECRET` invalida todos os links já emitidos.

Em desenvolvimento, todo e-mail que a app envia cai no Mailpit: caixa de entrada em http://localhost:8025. Em produção, aponte `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` e `MAIL_FROM` para um servidor real (TLS obrigatório fora do localhost).

A importação do YouTube roda o [`yt-dlp`](https://github.com/yt-dlp/yt-dlp) e o `ffmpeg` no servidor, e o Node que roda a API serve de runtime de JavaScript para o `yt-dlp`. Sem eles no `PATH`, aponte `YT_DLP_PATH` e `FFMPEG_PATH` para os executáveis. Se algum não rodar, a app sobe mesmo assim, registra o erro no log e toda importação termina em `source_error`. A app roda numa instância só: ao subir, ela marca como `interrupted` as importações que estavam em andamento (ADR 0002, `docs/adr/`).

O Docker Hub não distribui mais as imagens do MinIO. `minio/minio:latest` e `minio/mc:latest` precisam já estar em cache na máquina.

### Front-end e proxy

- **CORS:** só a origem do `FRONTEND_URL` pode chamar a API pelo navegador, com credenciais. O reset por código guarda a transação num cookie, então o front chama com `credentials: 'include'` (front e API precisam estar no mesmo site, como `app.exemplo.com` e `api.exemplo.com`, para o cookie seguir). O front consegue ler `Content-Disposition`, `Content-Range`, `Accept-Ranges` e `Content-Length` das respostas.
- **Proxy:** atrás de um load balancer ou proxy reverso, defina `TRUST_PROXY` com o número de proxies na frente da app (normalmente `1`), ou os endereços deles. Sem isso, os limites por IP contam o IP do proxy, e todo mundo divide o mesmo limite. Sem proxy, deixe sem definir: o `X-Forwarded-For` é ignorado. `TRUST_PROXY=true` é recusado na subida, porque deixaria qualquer cliente escolher o próprio IP.

Os nomes da infra (projeto do compose, banco e bucket) continuam `fakeflix`, de antes da mudança para áudio.

## Rodando

```bash
yarn start:dev    # modo watch
yarn start        # desenvolvimento
yarn start:prod   # produção (depois de yarn build)

yarn workspace web dev   # front em http://localhost:5173 (VITE_API_URL=http://localhost:3000)
```

## API

Toda rota exige `Authorization: Bearer <accessToken>`, exceto as de cadastro, login, refresh, verificação de e-mail, recuperação de senha e os links assinados (`GET /media/<token>`). Sem token válido, a resposta é `401`.

### Contas

| Rota | Corpo | Resposta |
| --- | --- | --- |
| `POST /auth/signup` | `email`, `password` (8 a 128), `name` (1 a 100) | `201` `{ user, accessToken, expiresIn }` e o cookie do refresh token; envia o e-mail de verificação. `409` se o e-mail já existe |
| `POST /auth/login` | `email`, `password` | `200` `{ accessToken, expiresIn }` e o cookie do refresh token; `401` "Invalid email or password." |
| `POST /auth/refresh` | (o cookie) | `200` `{ accessToken, expiresIn }` e um cookie novo; o token do cookie é gasto. Sem o cookie, `401`. Reusar um token gasto derruba o login inteiro dele (`401`) |
| `POST /auth/logout` | (o cookie) | `204`; encerra só aquele aparelho |
| `GET /me` | | `200` `{ id, email, name, emailVerified, createdAt }` |
| `POST /auth/verify-email` | `token` (do link) | `200` `{ emailVerified: true }`; `400` se inválido, usado ou com mais de 24 h |
| `POST /auth/verify-email/resend` | | `202`; `409` se já verificado |
| `POST /auth/password/forgot` | `email` | `202` sempre igual; só contas existentes recebem o link e um código de 6 dígitos |
| `POST /auth/password/reset` | `token` (do link), `password` | `204`; desloga todos os aparelhos |
| `POST /auth/password/reset-code` | `email`, `code`, `password` | `204`; só funciona no cliente que pediu o reset (cookie `__Host-password_reset_tx`) |
| `PUT /me/password` | `currentPassword`, `newPassword` | `200` `{ accessToken, expiresIn }` e um cookie novo; desloga os outros aparelhos. `403` se a senha atual estiver errada |
| `DELETE /me` | `password` | `204`; apaga a conta, as faixas dela e os arquivos no storage. `403` se a senha estiver errada |

- O refresh token nunca vem no corpo: ele fica no cookie `__Host-refresh_token` (`HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`), que o navegador manda sozinho com `credentials: 'include'`. Nenhum script da página consegue lê-lo.
- O access token dura 15 minutos e continua valendo até expirar, mesmo depois de um logout ou troca de senha. O refresh token dura 30 dias, contando a rotação.
- Os links dos e-mails apontam para o front (`FRONTEND_URL/verify-email?token=` e `FRONTEND_URL/reset-password?token=`), que deve fazer o POST com o token.
- Limites: 100 requisições por minuto por IP (os links assinados contam; atrás de proxy, veja `TRUST_PROXY`), e 5 a cada 15 minutos por e-mail (ou usuário) e IP em login, esqueci a senha, reset por código e reenvio da verificação. Acima disso, `429`.

```bash
curl -X POST http://localhost:3000/auth/signup -H 'Content-Type: application/json' \
     -d '{"email":"ana@example.com","password":"uma senha longa","name":"Ana"}'
```

### Faixas

Toda rota `/tracks` exige um usuário com o e-mail verificado (senão `403` `email_unverified`) e só enxerga as faixas dele. Uma faixa de outra pessoa responde como uma que não existe: `404` `"Track not found."`. Um id que não é UUID responde `400`.

| Rota | Resposta |
| --- | --- |
| `POST /tracks` (multipart, abaixo) | `201` com a faixa |
| `POST /tracks/import` (JSON, abaixo) | `202` com a faixa em `importing` |
| `GET /tracks?page=1&limit=20` | `200` `{ items, page, limit, total }`: as faixas do usuário, mais novas primeiro. `page` ≥ 1, `limit` de 1 a 100 (padrão 1 e 20); fora disso, `400`. Página além do fim vem com `items: []` |
| `GET /tracks/:id` | `200` com a faixa |
| `GET /tracks/:id/stream-url` | `200` `{ url, expiresAt }`: link para tocar, válido por 1 hora |
| `GET /tracks/:id/download-url` | `200` `{ url, expiresAt }`: link para baixar, válido por 1 hora |
| `DELETE /tracks/:id` | `204`; apaga a faixa e os arquivos dela |

Uma faixa, em todas as rotas:

```json
{
  "id": "…",
  "title": "Minha música",
  "artist": "Alguém",
  "duration": 26,
  "audio": { "id": "…", "sizeInKb": 408 },
  "status": "ready",
  "failureReason": null,
  "createdAt": "…",
  "updatedAt": "…"
}
```

- `duration` é lida do próprio MP3, em segundos inteiros.
- `status` é `importing`, `ready` ou `failed`. Uma faixa enviada por upload já nasce `ready`. Enquanto não está `ready`, `duration` e `audio` vêm `null`, e `stream-url` e `download-url` respondem `409` `"Track is not ready."`.
- `failureReason` vem `null`, a não ser que a faixa tenha falhado: `unavailable` (vídeo privado, removido, com restrição de idade ou de região, ou live), `too_large` (MP3 acima de 50 MB), `source_error` (falha do YouTube, do `yt-dlp` ou do `ffmpeg`, ou mais de 10 minutos de importação) ou `interrupted` (a app reiniciou no meio).
- Nenhuma resposta traz a chave do arquivo no bucket nem o endereço do MinIO.

#### Envio (`POST /tracks`)

| Campo | Obrigatório | Regra |
| --- | --- | --- |
| `audio` | sim | MP3, verificado pelos bytes; até 50 MB |
| `title` | sim | texto não vazio, até 200 caracteres |
| `artist` | sim | texto não vazio, até 200 caracteres |

As faixas não têm capa: um arquivo enviado num campo `cover` (de um cliente antigo) é ignorado e não chega ao storage.

```bash
curl -H "Authorization: Bearer $ACCESS_TOKEN" \
     -F "audio=@musica.mp3;type=audio/mpeg" \
     -F "title=Minha música" -F "artist=Alguém" \
     http://localhost:3000/tracks
```

Erros:

- `400` para: áudio ausente, arquivo que não é MP3 (`"Invalid file type. Only audio/mpeg is supported."`), título ou artista inválido, MP3 sem duração legível.
- `413` para arquivo acima do limite.

Em qualquer rejeição, os arquivos já enviados são apagados do storage.

#### Importação do YouTube (`POST /tracks/import`)

```bash
curl -H "Authorization: Bearer $ACCESS_TOKEN" -H "Content-Type: application/json" \
     -d '{"url": "https://youtu.be/jNQXAC9IVRw"}' \
     http://localhost:3000/tracks/import
```

| Campo | Obrigatório | Regra |
| --- | --- | --- |
| `url` | sim | link de um vídeo: `youtube.com/watch?v=`, `m.youtube.com/watch?v=`, `music.youtube.com/watch?v=`, `youtu.be/` ou `youtube.com/shorts/`. Num link com `list`, só o vídeo `v` é importado |
| `title` | não | as mesmas regras do upload. Sem ele, a faixa começa como `"YouTube <id>"` e passa a ter o título do vídeo quando os metadados chegam |
| `artist` | não | as mesmas regras do upload. Sem ele, a faixa começa como `"YouTube"` e passa a ter o nome do canal |

A resposta sai na hora, e o áudio é convertido para MP3 (128 kbps) em segundo plano. O front consulta `GET /tracks/:id` até o `status` sair de `importing`.

Erros:

- `400` `"Invalid YouTube URL."` para um link que não é de um vídeo do YouTube (playlist, canal, outro site). Nesse caso a API nem chega a chamar o YouTube.
- `400` para título ou artista inválido.
- `409` `"Track already imported."` quando o vídeo já está na biblioteca do usuário (importando ou pronto). Se a faixa anterior falhou ou foi apagada, o vídeo pode ser importado de novo.
- `429` `"Too many imports in progress."` quando o usuário já tem 3 importações em andamento.

Apagar uma faixa (ou a conta) no meio da importação cancela a importação, e nenhum arquivo fica para trás.

#### Links assinados (`GET /media/<token>`)

Os links de `stream-url` e `download-url` não pedem token: quem tem o link acessa o arquivo até ele vencer, como num link pré-assinado do S3.

- Tocar: `200` com `Content-Type: audio/mpeg` e `Content-Disposition: inline`, ou `206` quando o pedido traz `Range` (o que permite o seek no `<audio>`).
- Baixar: `200` como anexo chamado `Artista - Título.mp3`. Os caracteres `/ \ : * ? " < > |` e os de controle viram `_`; acentos ficam.
- Link vencido ou adulterado, e também um link de capa emitido antes da remoção das capas: `403` `"Invalid or expired link."`. Link de uma faixa já apagada (ou de uma conta apagada): `404`.

Se o MinIO falhar ao apagar os arquivos de uma faixa ou de uma conta, a faixa ou a conta sai do banco mesmo assim, e as chaves dos arquivos que ficaram vão para o log, para limpeza manual.

## Testes

```bash
yarn test        # unitários
yarn test:e2e    # e2e: precisam do Postgres (docker compose up -d db) e das migrations aplicadas
yarn test:cov    # cobertura
yarn lint

yarn workspace web check   # tipos, lint e build do front
yarn workspace web test    # unitários e de componentes do front
yarn workspace web e2e     # navegador (Playwright): sobe a API e o Vite; portas 3000 e 5173 livres
```

- Os e2e não precisam do MinIO nem de SMTP: usam um `InMemoryDisk` e um `InMemoryMailTransport`.
- As stores de autenticação são testadas com o contrato do próprio `@nestjs/authentication`, contra o Postgres.
- Os e2e compartilham o banco de dev e rodam um arquivo por vez.
- As fixtures em `apps/api/test/fixtures/` são arquivos reais do seu tipo, porque a detecção lê os bytes.

## Estrutura

- `apps/api/`: a API (NestJS). Dentro dela:
- `apps/api/src/core/`: entidades (`User`, `Track`, `Audio`), casos de uso e exceções de domínio.
- `apps/api/src/http/rest/`: controllers, DTOs de resposta, filtros, regras de upload e os links assinados (`media/`).
- `apps/api/src/auth/`: integração com o `@nestjs/authentication` e os limites de tentativas.
- `apps/api/src/mail/`: os e-mails da conta (em português) e a configuração do SMTP.
- `apps/api/src/persistence/`: Prisma, repositórios, stores de autenticação e storage (MinIO).
- `apps/api/database/`: `schema.prisma` e migrations.
- `apps/web/`: o front (React + Vite), com os testes em `*.test.ts(x)` e os de navegador em `apps/web/e2e/`.

As convenções do projeto estão em [`AGENTS.md`](AGENTS.md). As specs das features estão em `.specs/`.

## Observabilidade

A app envia traces, erros, logs e métricas para o [NestJS Observe](https://observe.nestjs.com), com o `serviceId` `fakespotify`.

Para conectar, rode o comando abaixo e aprove o código em [observe.nestjs.com/link](https://observe.nestjs.com/link). Ele grava `OBSERVE_APP_KEY` e `OBSERVE_APP_SECRET` no `.env` da pasta onde roda, então rode em `apps/api`.

```bash
cd apps/api && npx @nestjs/observe link
```

Em produção, defina essas duas variáveis no ambiente. Senhas, tokens e códigos são mascarados nos dados enviados (`redaction.keys`), e o corpo das requisições não é capturado.
