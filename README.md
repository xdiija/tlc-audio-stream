# fakeSpotify

API para armazenar e reproduzir músicas: cada pessoa cria a sua conta, envia MP3 com título, artista e capa opcional, e ouve com suporte a seek (`Range` / `206 Partial Content`).

Stack: NestJS 12 (ESM), Prisma sobre PostgreSQL, MinIO (S3) via `@nestjs/storage`, `@nestjs/authentication` (senha com scrypt, JWT e refresh tokens), `@nestjs/mail` (SMTP), `@nestjs/throttler`, `music-metadata` para ler a duração do áudio e Vitest nos testes.

## Configuração

```bash
yarn install
cp .env.example .env        # banco, MinIO, JWT_SECRET, SMTP e chaves do Observe
docker compose up -d        # Postgres, MinIO, o bucket privado e o Mailpit
yarn prisma migrate deploy  # aplica as migrations
```

Troque o `JWT_SECRET` do `.env` pela saída de `openssl rand -base64 32` (pelo menos 32 bytes; com menos, a app não sobe).

Em desenvolvimento, todo e-mail que a app envia cai no Mailpit: caixa de entrada em http://localhost:8025. Em produção, aponte `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` e `MAIL_FROM` para um servidor real (TLS obrigatório fora do localhost).

O Docker Hub não distribui mais as imagens do MinIO. `minio/minio:latest` e `minio/mc:latest` precisam já estar em cache na máquina.

Os nomes da infra (projeto do compose, banco e bucket) continuam `fakeflix`, de antes da mudança para áudio.

## Rodando

```bash
yarn start:dev    # modo watch
yarn start        # desenvolvimento
yarn start:prod   # produção (depois de yarn build)
```

## API

Toda rota exige `Authorization: Bearer <accessToken>`, exceto as de cadastro, login, refresh, verificação de e-mail e recuperação de senha. Sem token válido, a resposta é `401`.

### Contas

| Rota | Corpo | Resposta |
| --- | --- | --- |
| `POST /auth/signup` | `email`, `password` (8 a 128), `name` (1 a 100) | `201` `{ user, accessToken, refreshToken, expiresIn }`; envia o e-mail de verificação. `409` se o e-mail já existe |
| `POST /auth/login` | `email`, `password` | `200` `{ accessToken, refreshToken, expiresIn }`; `401` "Invalid email or password." |
| `POST /auth/refresh` | `refreshToken` | `200` com um par novo; o token enviado é gasto. Reusar um token gasto derruba o login inteiro dele (`401`) |
| `POST /auth/logout` | `refreshToken` | `204`; encerra só aquele aparelho |
| `GET /me` | | `200` `{ id, email, name, emailVerified, createdAt }` |
| `POST /auth/verify-email` | `token` (do link) | `200` `{ emailVerified: true }`; `400` se inválido, usado ou com mais de 24 h |
| `POST /auth/verify-email/resend` | | `202`; `409` se já verificado |
| `POST /auth/password/forgot` | `email` | `202` sempre igual; só contas existentes recebem o link e um código de 6 dígitos |
| `POST /auth/password/reset` | `token` (do link), `password` | `204`; desloga todos os aparelhos |
| `POST /auth/password/reset-code` | `email`, `code`, `password` | `204`; só funciona no cliente que pediu o reset (cookie `__Host-password_reset_tx`) |
| `PUT /me/password` | `currentPassword`, `newPassword` | `200` com um par novo; desloga os outros aparelhos. `403` se a senha atual estiver errada |
| `DELETE /me` | `password` | `204`; apaga a conta. `403` se a senha estiver errada |

- O access token dura 15 minutos e continua valendo até expirar, mesmo depois de um logout ou troca de senha. O refresh token dura 30 dias, contando a rotação.
- Os links dos e-mails apontam para o front (`FRONTEND_URL/verify-email?token=` e `FRONTEND_URL/reset-password?token=`), que deve fazer o POST com o token.
- Limites: 100 requisições por minuto por IP, e 5 a cada 15 minutos por e-mail (ou usuário) e IP em login, esqueci a senha, reset por código e reenvio da verificação. Acima disso, `429`.

```bash
curl -X POST http://localhost:3000/auth/signup -H 'Content-Type: application/json' \
     -d '{"email":"ana@example.com","password":"uma senha longa","name":"Ana"}'
```

### `POST /tracks`

Exige um usuário com o e-mail verificado (senão `403` `email_unverified`). Envia uma faixa (multipart):

| Campo | Obrigatório | Regra |
| --- | --- | --- |
| `audio` | sim | MP3, verificado pelos bytes; até 50 MB |
| `cover` | não | JPEG, verificado pelos bytes; até 10 MB |
| `title` | sim | texto não vazio, até 200 caracteres |
| `artist` | sim | texto não vazio, até 200 caracteres |

```bash
curl -H "Authorization: Bearer $ACCESS_TOKEN" \
     -F "audio=@musica.mp3;type=audio/mpeg" \
     -F "cover=@capa.jpg;type=image/jpeg" \
     -F "title=Minha música" -F "artist=Alguém" \
     http://localhost:3000/tracks
```

Resposta `201`:

```json
{
  "id": "…",
  "title": "Minha música",
  "artist": "Alguém",
  "duration": 26,
  "audio": { "id": "…", "url": "audio/<uuid>.mp3", "sizeInKb": 408 },
  "cover": { "id": "…", "url": "covers/<uuid>.jpg" },
  "createdAt": "…",
  "updatedAt": "…"
}
```

- `duration` é lida do próprio MP3, em segundos inteiros.
- `cover` vem `null` quando nenhuma capa é enviada.
- `url` é a chave do arquivo no bucket, não uma URL pública.

Erros:

- `400` para: áudio ausente, arquivo que não é MP3 (ou capa que não é JPEG), título ou artista inválido, MP3 sem duração legível.
- `413` para arquivo acima do limite.

Em qualquer rejeição, os arquivos já enviados são apagados do storage.

### `GET /stream/:audioId`

Transmite o MP3 pelo `audio.id` da resposta acima (não pelo `id` da faixa). Exige um usuário com o e-mail verificado.

- Responde `200` com `Content-Type: audio/mpeg`, ou `206` quando o pedido traz `Range`.
- Exige o header `Authorization`, que um `<audio src>` no navegador não envia: o player web depende da próxima feature (link de stream assinado).
- Responde `404` para um id que não existe e `400` para um id que não é UUID.

## Testes

```bash
yarn test        # unitários
yarn test:e2e    # e2e: precisam do Postgres (docker compose up -d db) e das migrations aplicadas
yarn test:cov    # cobertura
yarn lint
```

- Os e2e não precisam do MinIO nem de SMTP: usam um `InMemoryDisk` e um `InMemoryMailTransport`.
- As stores de autenticação são testadas com o contrato do próprio `@nestjs/authentication`, contra o Postgres.
- Os e2e compartilham o banco de dev e rodam um arquivo por vez.
- As fixtures em `test/fixtures/` são arquivos reais do seu tipo, porque a detecção lê os bytes.

## Estrutura

- `src/core/`: entidades (`User`, `Track`, `Audio`, `Cover`), casos de uso e exceções de domínio.
- `src/http/rest/`: controllers, DTOs de resposta, filtros e regras de upload.
- `src/auth/`: integração com o `@nestjs/authentication` e os limites de tentativas.
- `src/mail/`: os e-mails da conta (em português) e a configuração do SMTP.
- `src/persistence/`: Prisma, repositórios, stores de autenticação e storage (MinIO).
- `database/`: `schema.prisma` e migrations.

As convenções do projeto estão em [`AGENTS.md`](AGENTS.md). As specs das features estão em `.specs/`.

## Observabilidade

A app envia traces, erros, logs e métricas para o [NestJS Observe](https://observe.nestjs.com), com o `serviceId` `fakespotify`.

Para conectar, rode o comando abaixo e aprove o código em [observe.nestjs.com/link](https://observe.nestjs.com/link). Ele grava `OBSERVE_APP_KEY` e `OBSERVE_APP_SECRET` no `.env`.

```bash
npx @nestjs/observe link
```

Em produção, defina essas duas variáveis no ambiente. Senhas, tokens e códigos são mascarados nos dados enviados (`redaction.keys`), e o corpo das requisições não é capturado.
