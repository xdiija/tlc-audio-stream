# 0002 — Importação do YouTube no processo da API, com uma instância só

- **Status:** aceito
- **Data:** 2026-12-31
- **Origem:** `.specs/STATE.md` AD-008; feature `youtube-import` (PR #5)

## Contexto

`POST /tracks/import` responde 202 com a faixa `importing`, e a importação (yt-dlp → ffmpeg → MinIO) continua depois da resposta. Ela precisa rodar em algum lugar: no próprio processo da API ou numa fila com worker. Retomar uma importação interrompida foi recusado (pergunta Q10 da feature).

## Decisão

- `YoutubeImportService` roda a importação em segundo plano no processo da API.
- A linha do banco é a verdade: toda escrita que termina uma importação é condicional à linha ainda estar `importing` (`TrackRepository.completeImport`, `failImport`), então um delete ganha de uma importação que termina depois.
- Ao subir, a API marca `failed` com `interrupted` toda faixa que ficou `importing` (`failAllImporting`) e apaga os arquivos pendentes.
- A app roda com **uma instância só**.

## Consequências

- Nenhuma infraestrutura nova (sem Redis, sem worker), e os testes trocam o `YoutubeSource` por um dublê.
- Com duas instâncias, a que reinicia marcaria como falhadas as importações da outra. Escalar horizontalmente exige um ADR novo que substitua este: fila (`@nestjs/bullmq`) ou um dono por importação.
- Um deploy ou reinício interrompe as importações em andamento; o usuário vê `interrupted` e importa de novo.
