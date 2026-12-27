# Audio Tracks (fakeflix → fakeSpotify) Specification

**Approved**: 2026-12-27 - user: "aprovado, pode seguir para a implementação"

## Problem Statement

O projeto nasceu como um fakeflix: guarda e transmite vídeos (MP4) com thumbnail. O objetivo agora é um fakeSpotify, que guarda e reproduz músicas (MP3) com capa. O domínio de vídeo (Content, Movie, TvShow, episode, Video) sai por inteiro. A infraestrutura de upload direto para o MinIO, a detecção pelos bytes e o streaming com `Range` continuam.

## Goals

- [ ] Uma faixa (MP3 + título + artista + capa opcional) é enviada por `POST /tracks` e fica salva com a duração real lida do arquivo.
- [ ] Uma faixa salva toca por `GET /stream/:audioId`, com seek (`206 Partial Content`).
- [ ] Nenhuma tabela, rota ou código de vídeo sobra no projeto.

## Out of Scope

| Feature | Reason |
| --- | --- |
| Álbum e artista como entidades | user: "Só Track". Artista é texto na faixa. |
| Formatos além de MP3 (M4A, OGG, FLAC, WAV) | user: "Só MP3" |
| Preencher título/artista a partir das tags ID3 | user escolheu "artista obrigatório", sem fallback |
| Listar, buscar, editar ou apagar faixas | O pedido cobre só armazenar e reproduzir |
| Autenticação, playlists, contagem de plays | Não existe auth no projeto; fora do pedido |
| Deduplicar uploads repetidos | Cada upload cria uma faixa nova, com chaves UUID novas |
| Manter o vídeo funcionando | user: "Remover tudo" |

---

## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | "Arquivo órfão no bucket": um upload rejeitado ou com falha deixa o MP3 ou a capa no MinIO sem registro no banco | TRK-05, TRK-06, TRK-16, TRK-08, TRK-10, TRK-11, TRK-12 |
| N2 | "Aceitar não-MP3 como áudio": um arquivo que não é MP3 pelos bytes é salvo como áudio | TRK-07 |
| N3 | "Track sem áudio tocar": fica registrada uma faixa cujo áudio não existe no storage | TRK-13 |

## External behavior

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| `music-metadata` 13.x `parseStream(stream, { mimeType: 'audio/mpeg' }, { duration: true })` devolve `format.duration` em segundos (float) para um MP3 CBR, com ou sem cabeçalho ID3 | sandbox | 2026-12-27: 1000 frames MPEG-1 Layer III 128 kbps 44.1 kHz → `26.122448979591837`, igual em `parseFile` e `parseStream`, com e sem ID3 |
| `music-metadata` com bytes que não são MPEG (texto) e `mimeType: 'audio/mpeg'` não lança erro e devolve `format.duration === undefined` | sandbox | 2026-12-27: `dasdasdadadasda` → `undefined`. Com um JPEG ele lança `Guessed MIME-type not supported` (só com `parseFile`, que adivinha pela extensão) |
| `music-metadata` 13.x é ESM-only e exige Node >= 20 | doc | `npm view music-metadata` 2026-12-27: `type = 'module'`, `engines = { node: '>=20' }` |
| `uploadToDisk()` checa o tipo antes de gravar: a detecção embutida (só imagens/PDF, sem áudio) roda primeiro, e `detectContentType` classifica um prefixo quando ela falha | doc | `node_modules/@nestjs/storage/dist/http/upload-to-disk.util.d.ts` (0.0.5) |
| `uploadToDisk()` com `limits.fileSize` recusa com 413 e não grava nada; se a request falha depois de um arquivo gravado, o multer apaga esse arquivo via `_removeFile()`. O limite do multer é um só para todos os arquivos | doc | mesmo arquivo `.d.ts`; `limits.fileSize` do multer é global por arquivo |
| `uploadToDisk()` recusa bytes não detectados ou de tipo fora de `contentTypes` com `UnsupportedMediaTypeException` (415, `File type not allowed. Allowed types: …`), antes de gravar; o `FileFieldsInterceptor` repassa `HttpException`s sem alterar | doc | `node_modules/@nestjs/storage/dist/http/upload-to-disk.util.js:110`; `node_modules/@nestjs/platform-express/multer/multer/multer.utils.js:234` |
| `extensionForContentType('audio/mpeg')` devolve `.mp3` (via `BY_EXTENSION`) | doc | `node_modules/@nestjs/storage/dist/utils/content-type.util.js`: `mp3: 'audio/mpeg'` |
| `serveFile()` responde `Range` com 206 e `Content-Range`, e um arquivo ausente com 404 | test | `src/__test__/video-streaming.e2e-spec.ts` exercita o comportamento real com `InMemoryDisk` |

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Fixtures | `test/fixtures/sample.mp3` vira um MP3 real (frames MPEG silenciosos gerados, com ID3, ~26 s). O texto atual vai para `test/fixtures/not-audio.mp3` | A detecção lê os bytes; o fixture atual é texto | y - código: AGENTS.md exige fixtures reais |
| Banco de dev | A migration apaga as tabelas de vídeo e os dados delas | user: "Remover tudo" — confirma que os dados de dev se perdem | y - Q3 |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 Modelo de domínio: "Só Track (Recommended) — Track com título, artista (texto), capa e áudio. Álbum/artista como entidades ficam para depois." - criteria TRK-01, TRK-03 / Out of Scope
- Q2 Formatos: "Só MP3 (Recommended) — audio/mpeg, detectado por ID3 ou frame sync. É o mais simples." - criteria TRK-07, TRK-14 / Out of Scope
- Q3 Legado de vídeo: "Remover tudo (Recommended) — Uma migration apaga as tabelas de vídeo e os dados do banco de dev. O código de vídeo sai e o projeto fica só de áudio." - criteria MIG-01, MIG-02
- Q4 Duração: "Ler do arquivo (Recommended) — Usa uma lib como music-metadata para extrair a duração (e talvez título/artista das tags ID3)." - criteria TRK-04, TRK-11 / Out of Scope (tags ID3)
- Q5 Rotas: "POST /tracks + GET /stream/:audioId (Recommended) — Upload multipart (audio, cover, title, artist) devolve a track; o stream usa o id do áudio, como hoje." - criteria TRK-01, PLAY-01, PLAY-02, PLAY-03, PLAY-04
- Q6 Campos: "Capa opcional, artista obrigatório (Recommended) — Sem capa a track é criada mesmo assim; title e artist são obrigatórios." - criteria TRK-03, TRK-06
- Q7 Limite: "50 MB (Recommended) — Cobre ~50 min a 128 kbps ou ~20 min a 320 kbps. A capa continua com 10 MB." - criteria TRK-09, TRK-10
- Q8 Must never: "Arquivo órfão no bucket — Um upload rejeitado ou com falha deixa o MP3 ou a capa no MinIO sem registro no banco.,Aceitar não-MP3 como áudio — Um arquivo que não é MP3 pelos bytes (ex.: JPEG ou texto renomeado) é salvo como áudio.,Track sem áudio tocar — Fica registrada uma track cujo áudio não existe no storage, e o stream devolve 404 ou 500." - criteria TRK-05, TRK-06, TRK-07, TRK-08, TRK-10, TRK-11, TRK-12, TRK-13 (Must never N1, N2, N3)
- Q9 Formato da resposta: "Aninhado (Recommended) — { id, title, artist, duration, audio: { id, url, sizeInKb }, cover: { id, url } | null, createdAt, updatedAt }" - criteria TRK-01, TRK-03
- Q10 Arredondamento: "Math.round (Recommended) — 26,12 → 26 e 26,6 → 27" - criteria TRK-04
- Q11 Nome do projeto: "Renomear ambos (Recommended) — package.json e serviceId do Observe passam a fakespotify." - criteria REN-01, REN-02
- Q12 sizeInKb: "Gravar KB de verdade (Recommended) — Math.ceil(bytes / 1024)" - criteria TRK-15
- Q13 title/artist não-string e tamanho (achado R5 da revisão): "400 para não-string + máx. 200 chars (Recommended) — Um valor que não é uma única string, ou que passa de 200 caracteres depois do trim, dá 400 e os arquivos são apagados." - criteria TRK-16

## User Stories

### P1: Enviar uma faixa ⭐ MVP

**User Story**: Como cliente da API, quero enviar um MP3 com título, artista e capa opcional para que a faixa fique disponível para tocar.

**Why P1**: Sem armazenamento não há o que reproduzir.

**Acceptance Criteria**:

1. **TRK-01** WHEN o cliente envia `POST /tracks` multipart com `audio` (MP3 válido), `title`, `artist` e `cover` (JPEG) THEN o sistema SHALL responder `201` com `id`, `title`, `artist`, `duration`, `audio.id`, `audio.url`, `audio.sizeInKb`, `cover.id`, `cover.url`, `createdAt`, `updatedAt`
2. **TRK-02** WHEN uma faixa é criada THEN o sistema SHALL guardar o áudio na chave **audio/<uuid>.mp3** e a capa na chave **covers/<uuid>.jpg**, e SHALL devolver essas chaves em `audio.url` e `cover.url`
3. **TRK-03** WHEN o cliente envia `POST /tracks` sem o campo `cover` THEN o sistema SHALL responder `201` com `cover: null`
4. **TRK-04** WHEN uma faixa é criada THEN o sistema SHALL gravar e devolver em `duration` a duração lida do MP3, arredondada com `Math.round` para segundos inteiros (26,12 s → `26`; 26,6 s → `27`)
5. **TRK-05** IF o campo `audio` não vem THEN o sistema SHALL responder `400` com a mensagem `The audio file is required.`, não criar faixa e apagar do storage a capa enviada
6. **TRK-06** IF `title` ou `artist` está ausente ou vazio (só espaços conta como vazio) THEN o sistema SHALL responder `400`, não criar faixa e apagar do storage os arquivos enviados
7. **TRK-07** IF os bytes do arquivo em `audio` não são MP3 (um JPEG, ou o texto de `not-audio.mp3`), mesmo com `Content-Type: audio/mpeg` THEN o sistema SHALL responder `400` com `Invalid file type. Only audio/mpeg and image/jpeg are supported.` e não deixar nenhum arquivo de áudio no storage
8. **TRK-08** IF o arquivo em `cover` não é JPEG pelos bytes (ex.: um MP3 enviado como capa) THEN o sistema SHALL responder `400` com a mesma mensagem de TRK-07, não criar faixa e apagar do storage os arquivos enviados
9. **TRK-09** IF o arquivo em `audio` passa de 50 MB (52.428.800 bytes) THEN o sistema SHALL responder `413` e não deixar nenhum arquivo no storage
10. **TRK-10** IF o arquivo em `cover` passa de 10 MB (10.485.760 bytes) THEN o sistema SHALL responder `413`, não criar faixa e apagar do storage os arquivos enviados
11. **TRK-11** IF o áudio passa na detecção mas a duração não pode ser lida THEN o sistema SHALL responder `400` com `Could not read the audio duration.`, não criar faixa e apagar do storage os arquivos enviados
12. **TRK-12** IF a gravação no banco falha THEN o sistema SHALL responder `500` e apagar do storage os arquivos enviados
13. **TRK-13** WHEN uma faixa é criada THEN o arquivo na chave `audio.url` SHALL existir no storage com os mesmos bytes enviados, e `GET /stream/<audio.id>` SHALL devolvê-lo
14. **TRK-14** The sistema SHALL reconhecer como MP3 um arquivo que começa com `ID3` ou com um frame sync MPEG Audio Layer III (11 bits `1` seguidos de versão e layer válidos), e nenhum outro
15. **TRK-15** WHEN uma faixa é criada THEN o sistema SHALL gravar e devolver em `audio.sizeInKb` o valor `Math.ceil(bytes / 1024)` do arquivo enviado
16. **TRK-16** IF `title` ou `artist` não é uma única string (ex.: o campo enviado duas vezes) ou passa de 200 caracteres depois do `trim()` THEN o sistema SHALL responder `400`, não criar faixa e apagar do storage os arquivos enviados

**Independent Test**: um e2e com `InMemoryDisk` envia `sample.mp3` + `sample.jpg` e confere a resposta, o banco e o disco.

---

### P1: Reproduzir uma faixa ⭐ MVP

**User Story**: Como player, quero receber o MP3 de uma faixa pelo id do áudio, com seek, para tocá-lo num `<audio>`.

**Why P1**: É a outra metade do pedido: reproduzir.

**Acceptance Criteria**:

1. **PLAY-01** WHEN o cliente pede `GET /stream/:audioId` para um áudio existente THEN o sistema SHALL responder `200` com `Content-Type: audio/mpeg` e o arquivo inteiro
2. **PLAY-02** WHEN o pedido traz `Range: bytes=0-99` THEN o sistema SHALL responder `206` com `Content-Range: bytes 0-99/<tamanho>` e exatamente 100 bytes
3. **PLAY-03** IF `audioId` é um UUID que não existe THEN o sistema SHALL responder `404`
4. **PLAY-04** IF `audioId` não é um UUID THEN o sistema SHALL responder `400`

**Independent Test**: um e2e cria a faixa pelo service, coloca o arquivo no `InMemoryDisk` com `disk.put()` e pede o stream com e sem `Range`.

---

### P1: Remover o domínio de vídeo ⭐ MVP

**User Story**: Como mantenedor, quero que o projeto só tenha áudio, para não manter dois domínios.

**Why P1**: user: "Remover tudo".

**Acceptance Criteria**:

1. **MIG-01** WHEN o cliente envia `POST /content/video` THEN o sistema SHALL responder `404`
2. **MIG-02** WHEN as migrations são aplicadas THEN o banco SHALL ter as tabelas `Track`, `Audio` e `Cover`, e nenhuma das tabelas `Content`, `Movie`, `TvShow`, `episode`, `Video` e `Thumbnail`, nem o enum `Content_type_enum`

**Independent Test**: um e2e consulta `information_schema.tables` e chama a rota antiga.

---

### P2: Renomear o projeto

**User Story**: Como mantenedor, quero que o projeto se chame fakespotify, inclusive no Observe.

**Why P2**: Não muda o comportamento, mas o nome `recording` não descreve mais o projeto.

**Acceptance Criteria**:

1. **REN-01** The `package.json` SHALL ter `name` igual a `fakespotify`
2. **REN-02** The `ObserveModule` SHALL ser registrado com `serviceId` igual a `fakespotify`

**Independent Test**: um teste unitário lê o `package.json` e as opções com que o `ObserveModule` é registrado.

---

### Dimensions sweep

| Dimension | Coverage |
| --- | --- |
| Input validation & bounds | TRK-05 a TRK-11, TRK-14, TRK-16, PLAY-04 |
| Failure / partial-failure | TRK-05, TRK-06, TRK-08, TRK-10, TRK-11, TRK-12 (limpeza do storage) |
| Idempotency / duplicates | N/A: cada upload é uma faixa nova (Out of Scope) |
| Auth & rate limits | N/A: o projeto não tem auth (Out of Scope) |
| Concurrency / ordering | N/A: chaves UUID por upload, sem estado compartilhado |
| Data lifecycle | MIG-02 apaga os dados de vídeo do dev; apagar faixas está fora do escopo |
| Observability | N/A: o `ObserveModule` existente já instrumenta requests e erros |
| External-dependency failure | TRK-12 (banco); falha do MinIO no upload é tratada pelo multer (External behavior) |
| State-transition integrity | N/A: a faixa não tem estados |

## Sources

- Pedido do usuário: "ao inves de fakeflix era será fakeSpotify, vamos armazenar e reproduzir audio ao inves de video, existe algo que pode ser reutilizado neste projeto?" - define o escopo. A pergunta sobre reuso foi respondida no chat e vai para o design.md
