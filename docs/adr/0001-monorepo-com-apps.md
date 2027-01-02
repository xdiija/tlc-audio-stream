# 0001 — Monorepo com `apps/api` e `apps/web`

- **Status:** aceito
- **Data:** 2026-12-31 (primeira etapa), 2027-01-02 (segunda etapa)
- **Origem:** `.specs/STATE.md` AD-005 e AD-009; PRs #6 e #7

## Contexto

O fakeSpotify ganhou um front (React + Vite) que consome a API. Front e API mudam juntos: o contrato vem do documento OpenAPI da API (`yarn openapi`), e o refresh token em cookie `httpOnly` mudou as duas pontas no mesmo PR. Um repositório separado exigiria versionar o contrato e coordenar dois PRs por mudança.

## Decisão

- O front entra no mesmo repositório, como workspace Yarn.
- Em duas etapas, para não misturar feature com reorganização: primeiro um workspace `web/` ao lado da API na raiz (PR #6); depois do merge, um PR só de reorganização para `apps/api` e `apps/web` (PR #7).
- `"workspaces": ["apps/*"]`, uma pasta por app. A raiz guarda só o que os dois compartilham (`package.json`, `yarn.lock`, `docker-compose.yml`, `.prettierrc`, `docs/`, `.specs/`, `.claude/`, `AGENTS.md`, `README.md`).
- Os comandos continuam saindo da raiz (`yarn build`, `yarn test`, `yarn workspace web dev`).

## Consequências

- Uma mudança de contrato é um PR só, com o `openapi.json` e os tipos do front regenerados juntos.
- A API roda com `apps/api` como diretório de trabalho: `.env`, `database/` e o Prisma ficam lá, e o `docker-compose.yml` lê as credenciais do MinIO de `apps/api/.env`.
- O compose, o banco e o bucket continuam com o nome `fakeflix`; renomear órfã os dados locais.
- `apps/api/src/__test__/monorepo.e2e-spec.ts` protege o layout.
