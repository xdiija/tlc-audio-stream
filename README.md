# fakeSpotify

API para armazenar e reproduzir músicas: recebe um MP3 com título, artista e capa opcional, guarda o arquivo no MinIO e o transmite com suporte a seek (`Range` / `206 Partial Content`).

Stack: NestJS 12 (ESM), Prisma sobre PostgreSQL, MinIO (S3) via `@nestjs/storage`, `music-metadata` para ler a duração do áudio e Vitest nos testes.

## Configuração

```bash
yarn install
cp .env.example .env        # banco, MinIO e chaves do Observe
docker compose up -d        # Postgres, MinIO e o bucket privado
yarn prisma migrate deploy  # aplica as migrations
```

O Docker Hub não distribui mais as imagens do MinIO. `minio/minio:latest` e `minio/mc:latest` precisam já estar em cache na máquina.

Os nomes da infra (projeto do compose, banco e bucket) continuam `fakeflix`, de antes da mudança para áudio.

## Rodando

```bash
yarn start:dev    # modo watch
yarn start        # desenvolvimento
yarn start:prod   # produção (depois de yarn build)
```

## API

### `POST /tracks`

Envia uma faixa (multipart):

| Campo | Obrigatório | Regra |
| --- | --- | --- |
| `audio` | sim | MP3, verificado pelos bytes; até 50 MB |
| `cover` | não | JPEG, verificado pelos bytes; até 10 MB |
| `title` | sim | texto não vazio, até 200 caracteres |
| `artist` | sim | texto não vazio, até 200 caracteres |

```bash
curl -F "audio=@musica.mp3;type=audio/mpeg" \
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

Transmite o MP3 pelo `audio.id` da resposta acima (não pelo `id` da faixa).

- Responde `200` com `Content-Type: audio/mpeg`, ou `206` quando o pedido traz `Range`.
- Funciona direto num `<audio src="http://localhost:3000/stream/<audioId>">`.
- Responde `404` para um id que não existe e `400` para um id que não é UUID.

## Testes

```bash
yarn test        # unitários
yarn test:e2e    # e2e: precisam do Postgres (docker compose up -d db) e das migrations aplicadas
yarn test:cov    # cobertura
yarn lint
```

- Os e2e não precisam do MinIO: usam um `InMemoryDisk` no lugar dele.
- Os e2e compartilham o banco de dev e rodam um arquivo por vez.
- As fixtures em `test/fixtures/` são arquivos reais do seu tipo, porque a detecção lê os bytes.

## Estrutura

- `src/core/`: entidades (`Track`, `Audio`, `Cover`), casos de uso e exceções de domínio.
- `src/http/rest/`: controllers, DTOs de resposta, filtros e regras de upload.
- `src/persistence/`: Prisma, repositórios e storage (MinIO).
- `database/`: `schema.prisma` e migrations.

As convenções do projeto estão em [`AGENTS.md`](AGENTS.md). As specs das features estão em `.specs/`.

## Observabilidade

A app envia traces, erros, logs e métricas para o [NestJS Observe](https://observe.nestjs.com), com o `serviceId` `fakespotify`.

Para conectar, rode o comando abaixo e aprove o código em [observe.nestjs.com/link](https://observe.nestjs.com/link). Ele grava `OBSERVE_APP_KEY` e `OBSERVE_APP_SECRET` no `.env`.

```bash
npx @nestjs/observe link
```

Em produção, defina essas duas variáveis no ambiente.
