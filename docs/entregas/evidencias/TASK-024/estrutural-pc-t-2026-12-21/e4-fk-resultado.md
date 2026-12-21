# TASK-024 — plano de FK e perfil de leitura/cálculo

Uma rodada de diagnóstico sem ajuste no plano foi cancelada após mais de 4 min no lote do dia 31. O perfil mostrou checagens de FK contra `command_receipts` repetidas centenas de milhares de vezes e varredura sequencial na tabela QA recém-esvaziada; `EXPLAIN` reproduziu a escolha de `Seq Scan`. O teste falhou por cancelamento explícito do próprio job e limpou seu save. Detalhes em `e4-readcalc-plano-fk.md`.

A candidata aplica `SET LOCAL enable_seqscan=off` somente entre a escrita de recibos e a conclusão de eventos/outbox, restaurando o valor anterior em sucesso; rollback restaura a sessão em erro. QA bounded verificou valor da configuração, rollback antes do COMMIT, retry, replay e ledger em 12/12 checagens no cluster isolado. O mês anual oficial com essa candidata concluiu 2027-01-31: **43.835,5 ms** de worker e **45.166 ms** até uso, 88.326 pagamentos, 176.652 partidas e 3.326 clubes conciliados. No fechamento: leitura 3.097,5 ms, cálculo 4.591,3 ms, escrita 29.368,8 ms e COMMIT 2.476,0 ms. A meta inferior a 10 s continua aberta.

O perfil de leitura identificou 1.123,5 ms em contratos e 1.549,3 ms na geração candidata recorrente. O cálculo usou 1.253,3 ms na geração recorrente e 2.097,6 ms na seleção de vencimentos. O próximo candidato é eliminar filtros repetidos sobre os ~78 mil contratos em cada lote de clubes, mantendo a mesma ordem de eventos e pagamentos. Não houve alteração de granularidade.

Evidências: `e4-fk-annual-clean/`, `qa-e3-seqscan-scope.json`, `qa-e4-fk-plan.json` e `e4-readcalc-plano-fk.md`. O pós voo oficial registrou zero contas/saves/cópias e catálogo preservado; a limpeza levou tempo adicional fora da medição do worker.
