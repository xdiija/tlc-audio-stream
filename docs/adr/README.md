# ADRs

Decisões de arquitetura que valem para o sistema todo. Uma decisão nasce no plano de uma feature (`.specs/STATE.md`, `AD-xxx`) e vira ADR quando passa a valer além dela ou quando é cara de desfazer.

Formato: `NNNN-titulo-em-kebab.md`, com Status, Data, Contexto, Decisão e Consequências. Um ADR não é editado depois de aceito: uma mudança é um ADR novo que o substitui (`Status: substituído por NNNN`).

| ADR | Decisão | Status |
| --- | --- | --- |
| [0001](0001-monorepo-com-apps.md) | API e front no mesmo repositório, em `apps/api` e `apps/web` | aceito |
| [0002](0002-importacao-no-processo-com-uma-instancia.md) | Importação do YouTube roda no processo da API, com uma instância só | aceito |
