# Bloqueio da medição de planos — 19/12/2026

## Escopo e segurança

Uma execução isolada foi autorizada para obter `EXPLAIN (ANALYZE, BUFFERS)` das consultas reais de `readDuePayerGroups` e `readDueScoped`, sem processar vencimentos. O harness validou antes da composição que a origem de configuração apontava para o banco de teste local e substituiu host/porta para o cluster QA5438 dedicado. Preflight confirmou database `gestor_futebol_test`, role/owner esperado, cluster `7721002215889191840`, marcador `futebas:task-004:test`, 30 migrations, catálogo oficial com 78.405 jogadores e 8.232 partidas, e zero contas/saves/cópias.

## Resultado executado

O save descartável oficial foi criado pela aplicação em `catalog_base_v2`, com data 01/01/2027, versão de base 1 e versão de regras 2. O worker recorrente executou 208 chamadas e criou 9.978 obrigações, todas recebíveis externos: 6.652 `sponsor.initial-catalog` e 3.326 `tv.initial-catalog`. Nenhum salário de jogador havia sido gerado na fronteira de 31/01 que o harness esperava; havia zero obrigações salariais e zero liquidações.

O harness encerrou pelo gate `all-salary-schedule-created-before-due`. A investigação estática posterior confirmou que a precondição estava errada: em 01/01 o estágio elegível é `schedule`, que gera TV e patrocínio; folha salarial pertence ao estágio `due`, elegível em 31/01. No fluxo de avanço anterior, depois de atingir a data efetiva 31/01, 208 chamadas do recurring worker geraram 78.348 salários além das 9.978 receitas, ainda sem lançamentos. Portanto, o resultado desta tentativa era comportamento esperado do produto e um erro de sequência do harness, não uma falha de produto.

Por isso, **não avançou a data, não executou o worker de vencimentos, não consultou o ledger e não executou EXPLAIN**. O próximo plano experimental seguro foi identificado em leitura: iniciar avanço público até 31/01, aguardar checkpoint `processing_date=31/01`, consumir apenas recurring até `claimed:false`, conferir 88.326 obrigações e ledger vazio; então executar somente EXPLAIN nas consultas-alvo. A execução única autorizada terminou sem plano e não será contabilizada como evidência de custo.

Postflight confirmou retorno ao inventário de linha de base: zero contas, saves e cópias; catálogo (27 versões), jogadores, partidas e migrations inalterados. O artefato sanitizado contém apenas campos de conexão não secretos, contagens, timings e a falha do gate: [resultado](official-query-plans.json), [harness](official-query-plans.mjs).

## Conclusão

As consultas reais e os deltas do benchmark cruzado já estão registrados em `engenharia.md`, mas faltam planos atuais e prova causal operador-a-operador. Nenhuma alteração de produto ou índice foi feita com base nesta tentativa. O custo anual/cruzado continua em minutos e a correção de desempenho não está demonstrada. A TASK-024 permanece `EM_ANDAMENTO`.

## Tentativa final executada - 19/12/2026 16:21:38.852-16:24:28.592 UTC

Preflight imediatamente antes da escrita confirmou QA5438: gestor_futebol_test, porta 5438, cluster 7721002215889191840, marcador/owner esperados, zero contas/saves/copias, 27 versoes de catalogo, 78.405 jogadores oficiais, 8.232 templates e 30 migrations. Duracao observada: 2 min 49,740 s.

O save oficial descartavel foi criado por HTTP, pronto em catalog_base_v2, e o POST autenticado solicitou avanco ate 31/01/2027. O world worker alcancou e parou no gate processing_date=2027-01-31, cursor_date=2027-01-30; foram 267 chamadas de runStep. A partir desse estado, somente o recurring worker foi chamado com data efetiva 31/01, em 208 lotes. Materializou 78.348 obrigacoes salary.player e 9.978 obrigacoes externas (6.652 patrocinios e 3.326 TV), totalizando 88.326 scheduled e zero settled. Nenhum due-worker foi chamado depois do gate.

A tentativa parou antes da contagem do ledger e dos dois EXPLAIN ANALYZE. A contagem retornou 78.348 salarios e zero liquidacoes, mas o alias SQL sem aspas januarySalaries foi convertido pelo PostgreSQL para januarysalaries; o harness acessou a propriedade camelCase e emitiu um falso assertion failure. Classificacao: falha do harness. Ledger row count e planos: NAO TESTADOS; estes resultados nao constituem evidencia de desempenho.

Cleanup e postflight confirmaram zero contas, saves e copias; 27 versoes, 78.405 jogadores oficiais, 8.232 templates e 30 migrations permaneceram iguais ao baseline. Nao houve retry. O registro detalhado sanitizado esta em [official-query-plans.json](official-query-plans.json); o harness foi corrigido para citar o alias, sem reexecucao.

## Reexecucao final aprovada - 19/12/2026 16:41:45.239-16:44:36.685 UTC

Duracao observada: 2 min 51,446 s. Preflight passou em QA5438 antes da conta/save: identity, porta, cluster, marcador e owner corretos; 0 contas/saves/copias; catalogo oficial 78.405 jogadores e 8.232 templates; 30 migrations.

O save `catalog_base_v2` foi criado pela rota HTTP autenticada. O POST solicitou 31/01/2027; o world worker executou 267 passos e parou com `processing_date=2027-01-31`, `cursor_date=2027-01-30`. Sem chamar due-worker, o recurring worker executou 208 lotes para a data efetiva e materializou 88.326 obrigacoes: 78.348 salarios e 9.978 externas (6.652 patrocinios e 3.326 TV). Permaneceram scheduled; 0 liquidadas. O ledger foi consultado: 0 linhas, 0 centavos, 0 linhas cash.

Os dois `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` executaram sobre os SQLs das rotas reais. `readDuePayerGroups`: client round-trip 336,442 ms; PostgreSQL execution 310,622 ms; planning 12,621 ms; 3.326 linhas; shared hit/read 14.293/4.544 blocos; temp read/write 404/405. `readDueScoped` com o clube conhecido e limite de producao: round-trip 135,749 ms; execution 127,749 ms; planning 1,165 ms; 20 linhas; shared hit/read 1.568/4.073; sem blocos temporarios.

Limitacao: ledger vazio significa que o trecho `cash_delta` de `readDuePayerGroups` nao foi exercitado com movimentos reais desta carreira; o plano e temporizacao nao representam esse ramo com ledger populado. E uma observacao isolada, nao um benchmark de latencia geral.

Cleanup e postflight passaram: 0 contas/saves/copias e catalogo/migrations iguais ao baseline. Nenhuma liquidacao aconteceu depois do gate. O JSON preserva os planos completos com UUIDs descartaveis redigidos para `[qa-id]`: [official-query-plans.json](official-query-plans.json).

## Comparacao oficial pos-patch: CASE antigo vs UNION ALL - 19/12/2026 17:18:04.489-17:20:37.864 UTC

Duracao total observada: 2 min 33,375 s. Preflight e postflight no QA5438 confirmaram identity/marker/owner/porta, 0 contas/saves/copias, catalogo oficial (78.405 jogadores, 8.232 templates), 27 versoes e 30 migrations sem alteracao.

Save catalog_base_v2 criado pela API; POST HTTP solicitou 31/01/2027. O world worker fez 267 passos e foi interrompido em `processing_date=2027-01-31`, cursor 30/01. Somente recurring worker foi executado depois, em 208 lotes: 88.326 obrigacoes scheduled (78.348 salarios, 9.978 receitas TV/patrocinio), 0 liquidadas. Ledger: 0 linhas/0 cents. Nenhum due-worker foi chamado.

Foram selecionados os primeiros 16 `payerClubIds` reais retornados por `readDuePayerGroups`, em ordem estavel `COLLATE C`; estao listados no JSON. Para a mesma conta/save/data/16 pagadores, o CASE antigo, `readDuePayerBatch` (UNION ALL) e ambos os EXPLAIN retornaram **382 linhas**. IDs, ordem, payer, data, clube e beneficiario compararam iguais; SHA-256 ordenado igual.

`EXPLAIN (ANALYZE, BUFFERS)` observado, CASE antigo primeiro: client round-trip 133,163 ms; PostgreSQL planning 0,587 ms, execution 126,136 ms; `Limit -> Gather Merge -> Sort -> Parallel Seq Scan`; 1.898 shared hits, 3.743 shared reads, sem temp. UNION ALL depois: round-trip 6,438 ms; planning 0,438 ms, execution 4,244 ms; `Limit -> Sort -> Result -> Append -> 2 Index Scans`; 269 shared hits, zero reads, sem temp. A leitura direta teve round-trip de 132,753 ms (CASE) e 12,923 ms (metodo); a ordem das execucoes aquece cache, portanto os tempos sao observacoes direcionais e nao um benchmark controlado ou latencia geral. A diferenca estrutural observada foi Seq Scan no CASE versus Index Scans por ramo na UNION.

Limite: sem ledger contabilizado, este teste nao representa `cash_delta` com movimentos. Nao executou calendario anual/cruzado nem liquidacao. O artifact completo, sanitizado de UUIDs, guarda payer IDs, comparacao, contagens e planos: [official-payer-query-comparison.json](official-payer-query-comparison.json).

## Correção focal e benchmarks oficiais posteriores — 19/12/2026

O patch posterior separou no método de pagadores o escopo de `payable.club_id` do `receivable.counterparty_id` com `UNION ALL`; o escopo de recebíveis externos permanece em leitura separada. Esta divisão usa os dois índices de escopo da migration 0023 e preserva conta/save, data, estado, projeção, ordem e limite. Teste unitário e integração PostgreSQL validaram os casos payables/interclub/external e controles de isolamento. O CASE antigo e o UNION devolveram os mesmos 382 IDs/ordem na comparação oficial.

EXPLAIN oficial da comparação: CASE `Parallel Seq Scan`, execution 126,136 ms, 3.743 shared reads; UNION `Append` com dois `Index Scans`, execution 4,244 ms, sem shared reads. O CASE foi executado primeiro, portanto o cache pode favorecer a segunda consulta; reporte como evidência direcional do plano, não benchmark controlado do tempo de carreira. O artefato sanitizado está em [official-payer-query-comparison.json](official-payer-query-comparison.json); prova PostgreSQL menor em [due-payer-batch-postpatch.json](due-payer-batch-postpatch.json).

Benchmark anual oficial pós-patch: worker 401,431 s, save 404,877 s e Vitest 489,43 s, de 01/01 a 31/01/2027. Benchmark cruzado: worker 497,809 s, save 502,392 s e Vitest 595,18 s, de 01/07 a 31/07/2027. O cruzado passou a 4,82 s do timeout de 600 s. Em cada corrida concluída foram liquidadas 88.326 obrigações (3.326 TV, 6.652 patrocínios e 78.348 salários), com 176.652 lançamentos de ledger, soma zero e reconciliação de 3.326 clubes. O clube escolhido não tinha jogos agendados no mês.

Após cada execução, pós-check registrou 0 contas/saves/cópias, digest de saves/mundos/cópias vazio e igual ao baseline, 30 migrations e catálogo v1 intacto (78.405 jogadores, 3.326 clubes, 8.232 jogos; 14.901.834 bytes). `pg_stat_statements` não está instalado; o harness reportou `available:false` sem alterar o banco. Veja a [síntese](benchmark-patch-2026-12-19/resultado.md), [anual](benchmark-patch-2026-12-19/annual-rerun/oficial-anual-cruzado.json) e [cruzado](benchmark-patch-2026-12-19/crossed/oficial-anual-cruzado.json).

Conclusão atual: embora a consulta de pagadores tenha passado a usar índices e a equivalência esteja demonstrada, abertura/primeiro avanço continuam em minutos, acima da meta de 10 s. O benchmark anual anterior incompleto e o cruzado anterior em outro cluster não permitem inferir redução geral. TASK-024 fica `EM_ANDAMENTO`; falta identificar e corrigir o restante do custo do mundo, medir estágios e satisfazer os gates antes de aceite.
