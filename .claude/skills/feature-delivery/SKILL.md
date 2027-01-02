---
name: feature-delivery
description: Conduz a entrega de um ticket do Jira (projeto FSP) do início ao merge. No início, levanta o estado do épico (tickets, PRs, design doc no Confluence) e aponta o que está desalinhado antes de qualquer código. No PR, escreve a descrição no formato do time (critérios, decisões, diferenças, pendências), leva ao design doc do Confluence as decisões que mudam ou complementam o doc e cria ou atualiza o PR com gh, depois da aprovação do usuário. No merge, faz squash com o KEY no título. Move o status do ticket no Jira conforme o andamento. Use quando o usuário disser "começa a FSP-12", "pega a FSP-12", "implementa a FSP-12", "inicia a task", "abre o PR", "atualiza o PR", "escreve a descrição do PR", "faz o merge", "entrega a FSP-12". Não use para revisar o código de um PR, criar tickets (use tlc-tickets) ou escrever o design doc do zero (use tlc-discover); o código da feature segue tlc-spec-lean ou tlc-spec-driven depois do alinhamento.
license: CC-BY-4.0
metadata:
  author: Adaptado de feature-delivery 1.4.0 (Waldemar Neto) para Jira e Confluence
  version: 1.0.0
---

# Feature delivery

Etapas da entrega de um ticket: alinhar com o épico antes de começar, abrir ou atualizar o PR, e fazer o merge. Todas mantêm o design doc do Confluence como referência do estado vigente.

Regra de todas as etapas: nada sai do repositório (push, PR, edição no Confluence, comentário no Jira, merge) sem o "ok" explícito do usuário para aquele conteúdo. A exceção é o status do ticket (abaixo).

## Onde cada coisa está

| O quê | Onde | Como acessar |
| --- | --- | --- |
| Ticket | Jira, projeto **FSP**, site `djalmaleandro1991.atlassian.net` | MCP do Atlassian (`getJiraIssue`, `searchJiraIssuesUsingJql`, `transitionJiraIssue`, `editJiraIssue`) |
| PRD e design doc | Confluence, espaço **DDS**, sob a página `fakeSpotify` (id 458753): `fakeSpotify · PRDs` (id 163851, filhas `PRD · <iniciativa>`) e `fakeSpotify · Design docs` (id 491521, filhas `Design · <iniciativa>`; o design doc linka o PRD e o épico) | MCP do Atlassian (`searchConfluence`, `getConfluenceContent`, `updateConfluenceContent`) |
| Plano da feature em andamento | `.specs/features/<key>-<slug>/` no repo | arquivos |
| Decisões duradouras | `docs/adr/` e `.specs/STATE.md` | arquivos |

Rascunhos locais de PRD e design doc ficam em `.prd/` e `.design/` (no `.gitignore`). A fonte da verdade é o Confluence: se o rascunho e a página divergem, vale a página.

## Status do ticket no Jira

Mova sem pedir "ok": o usuário já autorizou. Use `listJiraIssueTransitions` para achar a transição pelo nome ou pela categoria do status de destino.

| Momento | Status |
| --- | --- |
| Branch criada, implementação começa (fim da etapa Início) | **Fazendo** |
| PR criado (etapa PR, passo 4) | continua **Fazendo** (o fluxo do FSP não tem revisão; o link do PR vai num comentário) |
| PR mergeado (etapa Merge, passo 5) | **Feito** |

O fluxo do FSP é `A fazer → Fazendo → Feito`. Se um status de revisão for criado no board, use-o no passo 4.

- Ao criar o PR, adicione o link dele ao ticket (comentário curto ou link remoto).
- Se o ticket já está no status certo ou à frente, não mexa. Nunca volte um ticket sem o usuário pedir.
- PR fechado sem merge: não mova o ticket; avise e pergunte.
- Diga em uma linha o que mudou (ex.: "FSP-12 → Fazendo").
- Se o MCP falhar, avise e siga; o status não bloqueia a entrega.

## Entradas (todas as etapas)

- **Ticket:** `KEY`. Se o usuário não disser, deduza da branch (`fsp-12` → `FSP-12`) e confirme. Leia título, critérios de aceite, épico e links pelo MCP.
- **Design doc:** link no ticket ou no épico; senão procure no Confluence (`space = DDS AND ancestor = 491521 AND title ~ "<épico>"`) ou em `.design/`. Se não achar, pergunte. Sem design doc, pule tudo que fala do doc.
- **Modelo:** o modelo que construiu a entrega (o seu).
- **Revisor:** saída de `git config user.name`.

## Etapa: Início (antes de escrever código)

Se o ticket não tem épico com design doc, diga isso em uma linha e siga. Caso contrário, nenhum código, branch ou plano antes do usuário responder os pontos levantados aqui.

### Passo 1: Levantar o estado

1. **Tickets:** pelo JQL, todos os tickets do épico (`parent = <ÉPICO>`), com status, responsável e links de dependência. Leia os critérios dos que estão concluídos ou em andamento e dos que este ticket cita.
2. **PRs:** `gh pr list --state all --search "<KEY> in:title"` para cada ticket do épico. Leia estado e as seções Decisões, Diferenças do ticket e Pendências.
3. **Design doc:** status, tabela de decisões, marcas `Mudou em` / `Entrou em` / `Decidido em` e a seção da fatia deste ticket (Aplica, Depende de, Em aberto).
4. **Código:** `git fetch origin` e `git log origin/main --oneline -20`.

### Passo 2: Cruzar e apontar desalinhamentos

Nesta ordem (os primeiros bloqueiam):

- **Dependência não entregue:** a fatia ou o ticket depende de algo cujo PR não foi mergeado.
- **Ticket contra o doc:** um critério assume uma regra que o doc já mudou ou que contradiz uma decisão `Dn` vigente.
- **Doc atrás dos PRs:** um PR mergeado tem `→ doc § Seção` que não aparece no doc.
- **Status trocado:** ticket concluído sem PR mergeado, ou PR mergeado com ticket aberto.
- **Pendências herdadas:** item de Pendências de um PR anterior que cai neste escopo.
- **Default em aberto na fatia:** ainda não confirmado.
- **PR aberto na mesma área:** outro PR do épico mexendo nos mesmos módulos ou telas.

Só aponte; não corrija board, PRs ou doc nesta etapa.

### Passo 3: Apresentar e esperar

````
**Épico <nome>** · <X de Y tickets entregues> · doc <título> (<status>)
Entregue até aqui: <1 a 3 linhas sobre o que já funciona na main>

**Desalinhamentos**
1. <o que, com a fonte: ticket, PR #N ou doc § Seção> — <pergunta objetiva>

**Para este ticket**
- Aplica: <Dn vigentes>
- Defaults em aberto: <lista, ou "nenhum">
````

Sem desalinhamento: "nenhum encontrado" e o que foi conferido em uma linha. Pare e espere. Depois das respostas, crie a branch a partir de `origin/main` com o `KEY` em minúsculas (`fsp-12`, regras do `git-workflow`), mova o ticket para Fazendo e siga o fluxo de implementação, levando as respostas como decisões da conversa.

## Etapa: PR (criar ou atualizar)

### Passo 1: Ler as fontes, nesta ordem

1. `git fetch origin main`, `git log origin/main..HEAD` e `git diff origin/main...HEAD`.
2. Os critérios do ticket (ou do plano aprovado em `.specs/features/`, se o ticket só resume).
3. As decisões tomadas na conversa e as do plano (`Settled mid-build`, doors).
4. O design doc: decisões e a seção da fatia.

Descreva só o trabalho deste ticket. Commit de outro ticket: avise e deixe de fora.

### Passo 2: Escrever a descrição

Exatamente este formato, em português:

````
<1 a 3 linhas sobre o comportamento visível. Sem lista de arquivos.>
<N decisões, M mudam o doc> · <KEY> · <Doc> § <Seção>

<details>
<summary>Entrega completa (<modelo>, revisado por <revisor>)</summary>

### Critérios
- [x] <ID> <critério>
- [ ] <ID> <critério> — <por que ficou de fora>

### Decisões
- **<A decisão, em uma frase>.** Por quê: <motivo>. Rejeitado: <alternativa>. Decidido por: <nome>, <onde>. → doc § <Seção>

### Diferenças do ticket
- <o que mudou em relação ao ticket> — <motivo>

### Pendências
- <tickets criados e perguntas em aberto>

### Como testar
- <comandos que de fato rodaram, com o resultado>

</details>
````

- **Critérios** sempre aparece, uma linha por critério do ticket, com os IDs dele (ou C1, C2...).
- **Decisões** sempre aparece ("nenhuma" se não houver). Só decisões de produto ou que alguém vai notar, difíceis de desfazer ou diferentes do ticket. Nomes, pastas e refactors ficam de fora.
- **Decidido por** só com um nome dito na conversa; escolha sua é "Escolha do builder". Não sabe o porquê? Pergunte: um motivo inventado vira verdade.
- **`→ doc § Seção`** só quando contradiz ou complementa o design doc, com o título exato da seção. O `M` conta essas. Sem design doc: `N decisões · KEY`.
- **Diferenças do ticket** e **Pendências** só quando há algo a dizer. **Como testar** só com o que rodou.
- Nunca lista de arquivos, narrativa de implementação ou código.
- Linha em branco depois de `</summary>`, senão o GitHub não renderiza.
- Mais de ~40 linhas: avise que o PR provavelmente está grande demais.
- Termine com a linha de atribuição que a sessão definir para PRs.

### Passo 3: Pedir aprovação

Mostre juntos: a descrição completa (e, separado, as linhas visíveis) e as edições propostas no design doc como antes → depois por seção. Pare e espere o "ok". Texto reescrito pelo usuário entra sem ajuste.

### Passo 4: Publicar

1. Grave o corpo aprovado num arquivo temporário (fora do repo).
2. `gh pr view --json number,url`.
   - Existe: `gh pr edit --body-file <arquivo>`.
   - Não existe: `git push -u origin HEAD` e `gh pr create --base main --title "KEY: <comportamento>" --body-file <arquivo>`. Mova o ticket e adicione o link do PR a ele.
3. Aplique no Confluence as edições aprovadas (`updateConfluenceContent`), com o número do PR nas marcas.
4. Devolva o link do PR.

## Etapa: Merge

1. `gh pr view --json number,state,mergeable,reviewDecision` e `gh pr checks`. Não aberto, conflito ou check falhando: pare e mostre.
2. Refaça os passos 1 e 2 da etapa PR. Descrição ou doc atrás dos últimos commits: mostre o que muda e faça os passos 3 e 4 antes.
3. Peça o "ok" do merge mostrando o título do commit: `KEY: <título do PR>`.
4. `gh pr merge <número> --squash --subject "KEY: <título do PR>"`.
5. Mova o ticket para Feito.
6. Plano da feature: pergunte se `.specs/features/<key>-<slug>/` sai da main num commit `chore(specs): remove o plano do KEY` (o histórico guarda). Antes, confira que as decisões duradouras estão no `STATE.md` ou num ADR.
7. Devolva o link do PR e o hash na main; a limpeza local segue o Stage 4 do `git-workflow`.

## Atualizar o design doc

Entram no doc só as decisões marcadas `→ doc § Seção`. O doc mostra o estado vigente e guarda de onde cada mudança veio.

- **Contradiz:** reescreva o trecho no lugar e acrescente `> Mudou em KEY (PR #N): antes, <regra anterior em uma frase>.` Atualize a tabela de decisões, se houver.
- **Complementa:** acrescente a regra e `> Entrou em KEY (PR #N).`
- **Decisão nova difícil de desfazer que afeta outras fatias:** próximo `Dn` na tabela, a seção dele, citado no "Aplica" das fatias afetadas, com `> Entrou em KEY (PR #N).`
- **Resolve um default em aberto:** troque pela decisão e marque `> Decidido em KEY (PR #N).`

Idempotente: se já existe uma marca `KEY (PR #N)` no trecho, reescreva-a. Não mexa em seções que o PR não toca, nem no status ou no cabeçalho do doc. Se a decisão vale para o sistema todo, e não só para o épico, proponha também um ADR em `docs/adr/`.

## Problemas comuns

- **`gh` sem autenticação:** peça `gh auth login`; não tente outro caminho.
- **Ticket inacessível pelo MCP:** peça os critérios ao usuário; não reconstrua a partir do diff.
- **Seção citada não existe no doc:** não invente; mostre as seções e pergunte.
- **Push rejeitado:** pare e mostre; nunca `--force`.
- **Merge bloqueado:** mostre o motivo; nunca `--admin`.
- **Transição não existe no fluxo do FSP:** diga qual status o ticket está e quais transições existem; não crie status.
