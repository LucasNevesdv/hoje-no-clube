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
