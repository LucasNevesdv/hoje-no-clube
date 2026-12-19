# Engenharia da correção de desempenho — TASK-024 — PC 2

Baseline: `435f7e21fe385b1b65f7b393ec7a8a0ad2456eba`. Leitura inicial independente; sem escrita no banco.

## Fatos confirmados no delta PostgreSQL

Arquivo de origem: `../revisao-pc2-2026-12-19/official-crossed-diagnostic-2026-12-19/crossed-sql.json`. Comparar `before` e `after` por `queryid`; as métricas são incrementos da execução, não totais históricos.

| Consulta | Query ID | Chamadas | Linhas | Tempo adicional de SQL |
|---|---:|---:|---:|---:|
| `readDueScoped`, obrigações vencidas | `-6366507628749530803` | 455 | 88.326 | 44,97 s |
| roster preparado por clube | `8713341839656423200` | 623 | 235.168 | 43,15 s |
| `readDuePayerGroups` | `-7834716788455029113` | 208 | 347.360 | 39,46 s |
| liquidação UPDATE | — | 247 | 88.326 | 35,93 s |
| INSERT de obrigações | — | 416 | 88.326 | 27,60 s |
| INSERT do ledger | — | 247 | 176.652 | 26,33 s |
| INSERT de transações | — | 247 | 88.326 | 25,65 s |
| origem imutável da carreira | — | 2.070 | 4.140 | 15,96 s |

A leitura antiga da outbox teve zero chamadas novas e zero incremento de tempo nessa execução; o total cumulativo de 125,81 s não é evidência de custo atual. Os tempos de SQL podem incluir funções/triggers registradas dentro da consulta que as chamou; não devem ser somados como tempos exclusivos nem usados para inferir pool/commit.

## Caminho e hipótese ainda não confirmada

`FinanceObligationsApplication.processDueStep` processa primeiro recebíveis externos; quando não há recebíveis, consulta todos os grupos de pagadores (`readDuePayerGroups`), que agregam obrigações vencidas e caixa por clube, seleciona até 16 pagadores elegíveis e carrega suas obrigações. Pagamentos interclubes podem disponibilizar caixa para passagens posteriores. Limitar grupos por cursor pode mudar ordem, elegibilidade e transição para `overdue`, portanto não está autorizado sem equivalência formal.

Hipótese mensurável do desenvolvedor: a agregação de caixa pode revarrer a mesma população de ledger/obrigações em diversos lotes. As 347.360 linhas retornadas não provam qual operador domina nem a complexidade. Antes de alterar a semântica, obter `EXPLAIN (ANALYZE, BUFFERS)` no QA com parâmetros representativos, duração do cliente/round trips e análise dos loops, blocks e cardinalidade; comparar variante que limita a leitura do ledger sem filtrar os grupos elegíveis. Rejeitar cache de saldo entre comandos e paginação de pagadores até provar pagamento em cadeia, falta de caixa, retries e retomada.

O roster preparado foi chamado 623 vezes para 235.168 linhas. Medir quantos clubes/leitores são necessários por passo e planos antes de agregar leitura; preservar transferências, overrides explícitos, ausência versus `NULL`, salários zero, formatos de save e isolamento account/save. A origem imutável consultada 2.070 vezes pode ser resolvida uma vez por operação se tracing confirmar redundância; nunca usar data mundial mutável ou cache global como origem.

## Invariantes e prova antes/depois

- Manter a seleção completa e determinística de pagadores, pagamentos integrais, saldo em centavos, ordem de liquidação e efeitos econômicos entre clubes.
- Preservar atomicidade/idempotência de obrigações, transações, ledger, outbox, revisão, checkpoints, jobs permanentes e retry transitório.
- Reconciliar dinheiro com oráculo independente; cobrir dois saves, duas contas, duas workers, retry/resposta perdida, rollback e recovery.
- Prova combinada HTTP `snapshot_v1`: no mesmo save, ler estado antes, derivar oráculo, solicitar avanço com revisão e chave reais, executar worker CLI, acompanhar job por HTTP, ler contratos/caixa depois por HTTP, conferir PostgreSQL, reload e replay; conta/save de controle intacto.
- Benchmark final usa worker CLI real, catálogo oficial, cenários anual e cruzado comparáveis; medir avanço e limpeza em separado, com reconciliação integral. Qualquer avanço ainda em minutos mantém a task bloqueada.

Nenhum plano novo `ANALYZE`, microbenchmark financeiro ou patch de arquitetura foi considerado prova nesta etapa de leitura. Sem causalidade medida, não propor migration de índice nem alteração da regra de seleção.

## Trace adicional de contratos e workers

O trace estático do desenvolvedor confirmou que `advanceOneDay` chama reconciliação de alertas sem receber um roster e, por isso, recarrega o elenco efetivo do clube gerido a cada dia confirmado. Isso não prova que todos os 623 reads do delta correspondem a esse caminho: o worker recorrente também recarrega contratos efetivos por lotes de 16 clubes. O cálculo separado do roster do clube escolhido e suas atribuições semeadas também pode repetir-se por lote; não foi medida ainda sua fração no delta.

Um roster pode ser reaproveitado dentro da mesma transação/dia se sua semântica temporal e precedência forem equivalentes; cache entre transações/dias não é seguro. A possibilidade de buscar múltiplos clubes em uma operação pode reduzir round trips, mas só após plano e métricas reais. Atribuições de seed aparentemente invariantes ainda exigem verificar recovery, migração e saves antigos antes de persistir uma projeção nova.
