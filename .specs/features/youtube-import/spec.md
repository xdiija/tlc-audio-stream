# YouTube Import Specification

**Approved**: 2026-12-31 - user: "aprovado, pode seguir para as tarefas" (re-approved with IMP-12 and Q19; first approval: "aprovado, pode seguir para o design")

## Problem Statement

fakeSpotify é o cloud pessoal de áudio do usuário (AD-001). Depois de `accounts` e `user-library`, a única forma de colocar uma faixa na biblioteca é ter o MP3 em mãos e enviá-lo por `POST /tracks`. Quem quer guardar o áudio de um vídeo do YouTube precisa baixar e converter fora do app e depois fazer o upload. Esta feature, a terceira do AD-001, importa o áudio de um vídeo do YouTube a partir do link e o coloca na biblioteca do usuário como uma faixa comum.

## Goals

- [ ] Um usuário verificado cola o link de um vídeo do YouTube e recebe resposta na hora. A faixa entra na biblioteca dele como `importing` e passa a `ready` sozinha, tocável e baixável como uma faixa enviada por upload.
- [ ] Toda importação termina em `ready` ou `failed`, com um motivo. Nenhuma fica presa em `importing`.
- [ ] Uma importação nunca cria faixa nem arquivo para outra conta, para uma faixa apagada ou para uma conta apagada, e nunca busca uma URL que não seja do YouTube.

## Out of Scope

| Feature | Reason |
| --- | --- |
| Aviso sobre os Termos do YouTube ou sobre direitos autorais | Q1: "Seguir sem aviso" |
| Limite de duração do vídeo | Q3: só vale o limite de 50 MB do MP3 |
| Playlists, canais, lives e várias faixas de uma vez | Q5: vídeo único |
| Rota para tentar de novo e nova tentativa automática | Q7: o usuário manda o link de novo |
| Retomar uma importação interrompida por reinício do servidor | Q10: ela vira `failed`/`interrupted` |
| Progresso em porcentagem | Não foi pedido. O status basta (Q2) |
| Capa ou miniatura do vídeo | As faixas não têm capa (feature `remove-covers`) |
| Outras fontes (SoundCloud, Vimeo, URL genérica) | AD-001 nomeia só o YouTube; N3 |
| Editar título ou artista depois da importação | Como no upload, não há edição (user-library Q3) |
| Telas no front-end | Ainda não existe front |

---

## Must never

| # | Must never | Criterion |
| --- | --- | --- |
| N1 | "Uma importação cria uma faixa para outro usuário, ou revela a importação de outro, inclusive pelo 409 de duplicado." | IMP-01, IMP-10 |
| N2 | "Uma faixa apagada (ou de uma conta apagada) reaparece ou deixa um arquivo novo no storage porque a importação terminou depois." | DEL-01, DEL-02 |
| N3 | "Um link que não é do YouTube faz o servidor buscar outra URL (por exemplo, um endereço interno como o MinIO)." | IMP-06 |
| N4 | "Uma faixa fica 'pronta' sem um MP3 tocável de até 50 MB, ou fica presa em 'importando' para sempre." | IMP-02, STAT-04, STAT-05, STAT-06 |

## External behavior

Spike de 2026-12-31 com `yt-dlp` 2026.12.12 (binário oficial) e `ffmpeg` 7.0.2 (build estático), fora do repositório, em `/tmp/yt-spike`.

| Behavior relied on | Verified by | Evidence |
| --- | --- | --- |
| Para um vídeo público, o YouTube informa título, nome do canal, duração e tamanho aproximado antes de baixar o áudio | sandbox | 2026-12-31: `-J --skip-download` em `watch?v=jNQXAC9IVRw` → `title` "Me at the zoo", `channel` "jawed", `duration` 19, `filesize_approx` 475961, `live_status` `not_live`, `availability` `public` |
| Os seis formatos de link de IMP-05 levam ao mesmo vídeo, e `watch?v=<id>&list=<playlist>` com `--no-playlist` resolve só o vídeo `<id>` | sandbox | 2026-12-31: `youtu.be/`, `shorts/`, `music.youtube.com/watch?v=` e `watch?v=…&list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI` → `_type` `video`, `id` `jNQXAC9IVRw` |
| O áudio convertido para MP3 passa em `detectMp3` e tem a duração legível por `music-metadata` | sandbox | 2026-12-31: `-x --audio-format mp3` → 120620 bytes, começa com `ID3`, `music-metadata` `parseFile` → `MPEG 1 Layer 3`, duração 19,032 s (`Math.round` → 19) |
| Uma live em andamento aparece nos metadados antes do download | sandbox | 2026-12-31: `@LofiGirl/live` → `live_status` `is_live`, `duration` `null` |
| Um vídeo removido ou inexistente, a gravação de uma live que não está disponível e um vídeo com restrição de idade falham antes de qualquer download, com saída 1 e o motivo do YouTube no texto do erro | sandbox | 2026-12-31: `aaaaaaaaaaa` e `nO0B6Ua0Hcc` → "This video is unavailable"; `jfKfPfyJRdk` → "This live stream recording is not available."; `07FYdnEawAQ` → "Sign in to confirm your age." |
| Um vídeo privado falha da mesma forma, com o motivo "Private video" do YouTube | doc | `yt_dlp/extractor/youtube/_video.py` (master, 2026-12-31): o caso de teste privado tem `'skip': 'Private video'`, e o erro sem formatos repassa o `playabilityStatus.reason` do YouTube (linhas 4207-4244). Não havia vídeo privado conhecido para testar na prática |
| Um vídeo bloqueado por região falha com um erro próprio de região | doc | `_video.py` 4222-4227: `subreason` "The uploader has not made this video available in your country" → `raise_geo_restricted` |
| O YouTube limita por sessão ou IP: "This content isn't available, try again later" significa bloqueio de até uma hora, e há também "Your IP is likely being blocked by Youtube" e o desafio de captcha. Esses casos são falha da fonte (`source_error`), não do vídeo | doc | `_video.py` 3333 e 4235-4242. O spike não mediu a partir de qual volume o bloqueio acontece: esse limite não é publicado. O teto de 3 importações por usuário (IMP-11) é a mitigação |
| Sem um runtime de JavaScript, o YouTube entrega menos formatos (a extração sem JS está obsoleta). Com `--js-runtimes node:<path>` a extração funciona | sandbox | 2026-12-31: aviso "No supported JavaScript runtime could be found" sem a opção, e nenhum aviso com Node v24 |

## Assumptions & Open Questions

| Assumption / decision | Chosen default | Rationale | Confirmed? |
| --- | --- | --- | --- |
| Título ou artista inválido enviado pelo usuário | 400 com a mensagem de `InvalidTrackException`, antes de qualquer acesso ao YouTube | Mesma regra e mesma resposta do upload | y - code default (`TrackEntity.createNew`) |
| Usuário sem verificação ou sem login | 403 `email_unverified` / 401 | Todas as rotas `/tracks` já fazem isso (user-library LIB-07) | y - code default |
| Mensagem de 400 para link inválido | `"Invalid YouTube URL."` | Segue o estilo das mensagens da API | y - code default (estilo de `"Track not found."`) |
| Mensagem de 429 | `"Too many imports in progress."` | Diferencia esse limite do 429 do throttler | y - code default |

**Open questions:** none - all resolved or logged above.

## Answers

- Q1 termos do YouTube: "Seguir sem aviso — Implementa a importação e não diz nada sobre os termos." - Out of Scope
- Q2 espera da importação: "Na hora, com status (Recommended) — Responde 202 na hora. A faixa aparece na biblioteca como 'importando' e depois vira 'pronta' ou 'falhou'. O usuário pode sair e voltar depois, e um vídeo longo não estoura o timeout do HTTP." - IMP-01, IMP-02, STAT-01, STAT-08
- Q3 duração máxima: "O que couber em 50 MB — Sem limite de duração próprio. A importação falha se o MP3 passar de 50 MB." - STAT-04, Out of Scope
- Q4 título e artista: "Do vídeo, editáveis (Recommended) — O usuário pode mandar title e artist junto com o link. O que ele não mandar vem do vídeo: o título do vídeo e o nome do canal, cortados nos 200 caracteres que o TrackEntity aceita." - IMP-03, IMP-04
- Q5 links aceitos: "Vídeo único (Recommended) — Aceita youtube.com/watch?v=, youtu.be/, youtube.com/shorts/ e music.youtube.com/watch?v=, sempre de um vídeo só. Um link de playlist recebe 400, e um link de vídeo dentro de playlist importa só aquele vídeo." - IMP-05, IMP-06
- Q6 vídeo duplicado: "Recusar com 409 (Recommended) — Responde 409 'Track already imported.'. Isso evita que um clique duplo crie duas faixas e baixe o vídeo duas vezes. Se a importação anterior falhou ou a faixa foi apagada, o vídeo pode ser importado de novo." - IMP-08, IMP-09, IMP-10
- Q7 falha da importação: "Fica como 'falhou' (Recommended) — A faixa continua na lista com status 'falhou' e um motivo curto: unavailable, too_large ou source_error. O usuário a apaga com o DELETE que já existe, ou manda o link de novo. Não há botão para tentar de novo." - STAT-03, STAT-04, STAT-05, Out of Scope
- Q8 importações simultâneas: "3 por vez (Recommended) — A 4ª importação recebe 429 enquanto 3 ainda estão 'importando'. Isso protege o servidor e o IP dele de ser bloqueado pelo YouTube, além do limite de 100 requisições por minuto por IP que já existe." - IMP-11
- Q9 links de faixa não pronta: "409 'Track is not ready.' (Recommended) — A faixa aparece na lista e no detalhe com o status, mas só gera link quando está 'pronta'. Um link não aponta para um arquivo que ainda não existe." - STAT-07, STAT-08
- Q10 reinício do servidor: "Vira 'falhou' (Recommended) — Quando o servidor volta, ela vira 'falhou' com motivo interrupted e não fica presa em 'importando' para sempre. O usuário manda o link de novo." - STAT-06, Out of Scope
- Q11 apagar importando: "Sim, cancela (Recommended) — O DELETE que já existe responde 204, a importação é descartada e nenhum arquivo fica no storage nem reaparece depois." - DEL-01, DEL-02
- Q12 must never: "Faixa de outro usuário — Uma importação cria uma faixa para outro usuário, ou revela a importação de outro, inclusive pelo 409 de duplicado.,Faixa fantasma — Uma faixa apagada (ou de uma conta apagada) reaparece ou deixa um arquivo novo no storage porque a importação terminou depois.,Servidor como proxy — Um link que não é do YouTube faz o servidor buscar outra URL (por exemplo, um endereço interno como o MinIO).,Faixa 'pronta' quebrada — Uma faixa fica 'pronta' sem um MP3 tocável de até 50 MB, ou fica presa em 'importando' para sempre." - IMP-01, IMP-10, DEL-01, DEL-02, IMP-06, IMP-02, STAT-04, STAT-05, STAT-06 (N1-N4)
- Q13 spike do YouTube: "pode fazer o spike, e aceito as outras recomendações" - External behavior, backing IMP-02, IMP-04, IMP-05, STAT-03, STAT-05
- Q14 rota e corpo (`POST /tracks/import` com JSON `{ url, title?, artist? }`): "pode fazer o spike, e aceito as outras recomendações" - IMP-01, IMP-03, IMP-04
- Q15 formato da faixa (`status`, `failureReason`, `duration` e `audio` nulos enquanto não está pronta, upload `ready`): "pode fazer o spike, e aceito as outras recomendações" - STAT-01, STAT-02
- Q16 tempo máximo de 10 minutos: "pode fazer o spike, e aceito as outras recomendações" - STAT-05
- Q17 onde roda a importação: "No próprio processo (Recommended) — Um serviço do app roda a importação em segundo plano. Ao subir, o app marca como interrupted o que ficou 'importando' (Q10). Não precisa de infra nova e os testes trocam o yt-dlp por um dublê. Limite: funciona com uma instância só do app, porque com duas, uma que reinicia marcaria como falhadas as importações da outra." - AD-008, STAT-06
- Q18 título enquanto os metadados não chegam (perguntada no design, depois da aprovação): "Provisório, depois o do vídeo (Recommended) — O 202 responde na hora com o title 'YouTube <id do vídeo>' e o artist 'YouTube'. Assim que os metadados chegam, os campos viram o título do vídeo e o nome do canal. O que o usuário mandou nunca é trocado, e os campos continuam strings, como hoje." - IMP-04, IMP-12
- Q19 faixa presa se o banco falhar no fim da importação (achado R4 da revisão do design): "Varredura a cada minuto (Recommended) — Adiciona @nestjs/schedule (pacote oficial do Nest). A cada minuto, toda faixa 'importando' há mais de 11 minutos vira 'failed' com source_error, e o arquivo parcial é apagado. Fecha o N4 sem depender de reiniciar." - STAT-05

## User Stories

### P1: Importar um vídeo pelo link ⭐ MVP

**User Story**: Como usuário, quero colar o link de um vídeo do YouTube e ter o áudio na minha biblioteca, sem baixar nem converter nada à mão.

**Why P1**: É a feature (AD-001).

**Acceptance Criteria**:

1. **IMP-01** WHEN a verified user sends `POST /tracks/import` with the `url` of a single YouTube video THEN the system SHALL answer 202 with a new track in status `importing`, owned by that user and taking the owner only from the access token
2. **IMP-02** WHEN an import completes THEN the system SHALL set the track to `ready` with an MP3 of at most 50 MB that passes `detectMp3`, `duration` in whole seconds (`Math.round`) and `sizeInKb` as `Math.ceil(bytes / 1024)`, and its stream and download links SHALL serve that file
3. **IMP-03** WHERE the request carries `title` or `artist` the system SHALL use them, under the same rules as `POST /tracks`, and answer 400 with `InvalidTrackException`'s message before contacting YouTube when they break those rules
4. **IMP-04** WHEN the request omits `title` or `artist` and the video's metadata arrives THEN the system SHALL replace each omitted one with the video's title or its channel's name, trimmed and cut to 200 characters, keeping the provisional value of IMP-12 when the video's is blank, and SHALL never replace a value the user sent
5. **IMP-05** The system SHALL accept `https://www.youtube.com/watch?v=<id>`, `https://youtube.com/watch?v=<id>`, `https://m.youtube.com/watch?v=<id>`, `https://youtu.be/<id>`, `https://www.youtube.com/shorts/<id>` and `https://music.youtube.com/watch?v=<id>` (and `http://`), and a `watch` link with a `list` parameter SHALL import only video `<id>`
6. **IMP-06** IF `url` is missing, is not a string, has another host, or names no single video (a playlist, a channel, the home page) THEN the system SHALL answer 400 `"Invalid YouTube URL."`, create no track and make no outbound request
7. **IMP-07** IF a user whose email is not verified calls `POST /tracks/import` THEN the system SHALL answer 403 `email_unverified`, and without an access token 401
8. **IMP-08** IF the user already has a track from the same video in status `importing` or `ready` THEN the system SHALL answer 409 `"Track already imported."` and create no track
9. **IMP-09** WHEN the user's earlier track from the same video is `failed` or was deleted THEN the system SHALL accept the import with 202
10. **IMP-10** WHEN another user has a track from the same video THEN the system SHALL accept the import with 202, and SHALL never answer in a way that reveals that track
11. **IMP-11** IF the user already has 3 tracks in status `importing` THEN the system SHALL answer 429 `"Too many imports in progress."` and create no track
12. **IMP-12** WHEN the request omits `title` or `artist` THEN the system SHALL answer the 202 with `title` `"YouTube <video id>"` and `artist` `"YouTube"` for the omitted ones until the video's metadata arrives

**Independent Test**: com o YouTube substituído por um dublê, importe um link como o usuário A, receba 202 `importing`, espere até `ready` e toque pelo stream link. Depois mande o mesmo link de novo e receba 409. Mande um link de outro host e veja que o dublê não foi chamado.

---

### P1: Ver o status e a falha ⭐ MVP

**User Story**: Como usuário, quero ver se a importação está em andamento, pronta ou falhou, e por quê.

**Why P1**: Q2, Q7, Q10, N4.

**Acceptance Criteria**:

1. **STAT-01** The system SHALL answer every track, in `POST /tracks`, `POST /tracks/import`, `GET /tracks` and `GET /tracks/:id`, with `status` (`importing`, `ready` or `failed`) and `failureReason` (`unavailable`, `too_large`, `source_error`, `interrupted`, or `null` unless `failed`), and a track uploaded with `POST /tracks` SHALL be `ready`
2. **STAT-02** WHILE a track is `importing` or `failed` the system SHALL answer its `duration` and `audio` as `null`
3. **STAT-03** IF the video is private, removed, age- or region-restricted, or a live stream THEN the system SHALL set the track to `failed` with `unavailable`
4. **STAT-04** IF the imported MP3 exceeds 50 MB THEN the system SHALL set the track to `failed` with `too_large` and leave no file in storage
5. **STAT-05** IF YouTube cannot be reached, answers an error, returns bytes that are not an MP3 with a readable duration, or the import runs longer than 10 minutes THEN the system SHALL set the track to `failed` with `source_error` and leave no file in storage
6. **STAT-06** WHEN the application starts THEN the system SHALL set every track still `importing` to `failed` with `interrupted`
7. **STAT-07** IF `GET /tracks/:id/stream-url` or `GET /tracks/:id/download-url` names the user's track that is `importing` or `failed` THEN the system SHALL answer 409 `"Track is not ready."` and issue no link
8. **STAT-08** The system SHALL include `importing` and `failed` tracks in `GET /tracks` and `total`, in the existing newest-first order

**Independent Test**: com o dublê falhando de cada jeito, veja a faixa chegar a `failed` com o motivo certo e o storage vazio. Grave uma faixa `importing`, reinicie o app e veja `interrupted`.

---

### P1: Apagar durante a importação ⭐ MVP

**User Story**: Como usuário, quero apagar uma importação que não quero mais, sem ela voltar depois.

**Why P1**: Q11, N2.

**Acceptance Criteria**:

1. **DEL-01** WHEN the user deletes a track that is `importing` with `DELETE /tracks/:id` THEN the system SHALL answer 204, and when that import completes or fails afterwards the system SHALL create no track and leave no file of it in storage
2. **DEL-02** WHEN the user deletes their account while one of their tracks is `importing` THEN the system SHALL create no track and leave no file of it in storage when that import completes or fails afterwards

**Independent Test**: com um dublê que só termina quando o teste manda, apague a faixa (ou a conta) com a importação em andamento, termine o dublê e veja que a lista e as chaves do `InMemoryDisk` continuam vazias.

---

## Sources

- `.specs/STATE.md` AD-001 - a feature `youtube-import` vem depois de `accounts` e `user-library`
- `.specs/features/user-library/spec.md` - formato da faixa, links assinados, 404 para faixa de outro usuário, guarda de e-mail verificado
