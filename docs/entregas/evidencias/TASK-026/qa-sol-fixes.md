# QA independente das correções da revisão Sol — TASK-026

**Data:** 28/12/2026
**Candidata local:** alterações sobre `9cb0eb34534a13274710518e94bcaf02d85d6af5`
**Parecer QA:** `APROVADO_QA` para os três achados reproduzidos.
**Escopo:** motor de domínio em memória; sem PostgreSQL, edição, commit ou publicação pelo QA.

## Casos verificados

1. **Fases terminais paralelas:** sem `titlePhaseId`, duas fases knockout terminais causam `CUP_TITLE_PHASE_AMBIGUOUS`. Com `titlePhaseId: "gold-final"`, concluir primeiro a disputa de bronze não emite título; depois da final de ouro sai exatamente um `cup.edition-completed` para o clube A.
2. **Datas de fixture no replay:** semifinais materializadas para 10 e 11 de junho; depois da primeira receipt, o provedor de agenda foi alterado para datas de julho. O replay aceitou a segunda receipt, preservou o `plannedDate` original de 11/06 na partida já materializada e atribuiu 20/07 à final ainda não materializada. A primeira receipt manteve 10/06.
3. **Receipt e JSON:** mesmas propriedades com ordem superior e ordem interna de `regulation` alteradas retornaram `[]`; alteração real de `homeGoals` manteve `CUP_EVENT_CONFLICT`. Eventos e campeão não mudaram.

## Execução

- `npm test -- cup`: **3 arquivos, 37 testes aprovados**.
- O QA usou o worktree isolado `C:\w\task026-solfix`, detached no SHA base `9cb0eb3`, com apenas quatro arquivos alterados pela implementação. Nenhum banco local foi conectado.

## Limite observado

Se a final de ouro termina em 10/06 e o bronze em 11/06, o evento de título só é emitido após ambas as fases concluírem, mas carrega a data efetiva da final de ouro (10/06). O contrato não define se `effectiveDate` significa decisão do campeão ou encerramento da última fase da edição. Não tratamos isso como defeito confirmado nem inventamos uma data de cerimônia.
