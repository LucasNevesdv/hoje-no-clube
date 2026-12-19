# TASK-024 — consulta de pagadores e medição oficial após o patch

Data: 19/12/2026. Banco usado: cluster isolado QA5438, validado pelo launcher antes de cada corrida. Apenas duas corridas oficiais, em sequência: anual e cruzada. Não foram executados outros workers concorrentes no banco.

## Patch e comparação da consulta

`readDueScoped(scope="payers")` foi dividido em duas branches mutuamente exclusivas de `UNION ALL`: `payable` por `club_id`, e `receivable` entre clubes por `counterparty_id`. `readDueExternalBatch` segue em consulta distinta. Conta, save, estado `scheduled`, data, projeção, `payer_club_id`, ordenação byte/C e limite são preservados. A equivalência decorre das constraints da migration 0023, que exigem `counterparty_id` somente para contraparte `club`; recebíveis externos têm `counterparty_id` nulo.

Para os mesmos 16 pagadores reais, CASE e UNION retornaram 382 obrigações com mesmos IDs/ordem e SHA-256 ordenado. O plano do CASE fez `Parallel Seq Scan` (126,136 ms de execução, 3.743 shared reads); o UNION usou dois `Index Scans` (4,244 ms, nenhum shared read). Como CASE foi executado primeiro, há efeito de cache; tempos não são controlados e não equivalem a latência geral. A extensão `pg_stat_statements` não existe nesse cluster, então os deltas SQL foram gravados como indisponíveis. Nenhuma extensão foi instalada.

## Benchmarks completos pós-patch

| Cenário | Janela mundial | Worker | Save até pronto | Vitest | Resultado |
|---|---|---:|---:|---:|---|
| Anual | 01/01–31/01/2027 | 401,431 s | 404,877 s | 489,43 s | Job completed |
| Cruzado | 01/07–31/07/2027 | 497,809 s | 502,392 s | 595,18 s | Job completed; 4,82 s abaixo do timeout |

Ambas as corridas usaram o catálogo oficial SHA `d57a1f…1987`, base v1, regras v2 e o mesmo seed reproduzível dos cenários de referência. O catálogo tinha 78.405 jogadores, 3.326 clubes e 8.232 templates. Nenhuma partida estava agendada para o clube escolhido no mês medido. Em cada cenário: 88.326 obrigações liquidadas (3.326 TV, 6.652 patrocínios, 78.348 salários), 176.652 entradas de ledger, soma zero e saldos conciliados em 3.326 clubes.

Ambos os pós-checks confirmaram QA5438 e banco `gestor_futebol_test`, 0 contas/saves/cópias, digests vazios preservados, 30 migrations e catálogo v1 intacto; projeção preparada: 14.901.834 bytes. Os JSONs completos e os logs do worker estão em `annual-rerun/` e `crossed/`; `oficial-anual-cruzado-post.json` em cada pasta contém o pós-check.

## Interpretação e gates

O ganho de plano e leitura de pagadores é real e semanticamente equivalente para os estados válidos. Ainda assim, o caminho completo levou 6m45s (worker anual) e 8m18s (worker cruzado); o cruzado chegou perto do limite do próprio teste. Isso não satisfaz o teto inicial de 10 segundos, e a medição não demonstra queda no tempo total da carreira. Um cruzado histórico de 476,98 s ocorreu em outro cluster; essa diferença não pode ser atribuída ao patch. O custo residual do mundo e dos estágios precisa ser identificado e otimizado. TASK-024 permanece `EM_ANDAMENTO`, sem aceite; TASK-025 não iniciada.

## Observações sobre o harness

O launcher valida role, banco, porta, cluster, owner, marcador, catálogo, migrations e inventário vazio antes de iniciar Vitest. Para não alterar QA5438, quando `pg_stat_statements` falta, registra `available:false` e prossegue sem métricas por query. Duas tentativas anteriores à medição anual final não iniciaram liquidação: uma não passou a identidade do cluster antes de qualquer escrita; outra foi encerrada antes do worker por falta da relação, limpou e confirmou 0/0/0. Não houve retry de uma execução após start do worker.

## Verificações de código desta rodada

- Teste PostgreSQL focado comparando a consulta nova com CASE oráculo: payables/interclubes 3/3 linhas iguais, externos 1/1, controles 0; limpeza própria 0 contas/saves/cópias.
- `npm test -- backend/tests/unit`: 22 arquivos, 155 testes aprovados.
- Teste focado `postgres-finance-due-query.test.ts`: 2/2.
- `npm run lint`, `npm run typecheck`, `npm run verify:architecture` e `npm run build`: aprovados localmente.
- Suíte completa, migrations efêmeras e E2E serão atestados pelo workflow de CI no commit publicado; o banco local persistente não foi escolhido para execução destrutiva da suíte.

## Publicação e CI

Commit publicado em `origin/homologação`: `7934411a50bc02f81137aa1967341fdb1ea69499`. [Actions #72](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/50519705589) passou `npm ci`, provisionamento/migrations efêmeros, lint, typecheck, arquitetura, suíte completa, E2E Chromium, cleanup e build. TASK-024 permanece `EM_ANDAMENTO`: este CI valida o commit, mas a meta de desempenho continua não atendida.
