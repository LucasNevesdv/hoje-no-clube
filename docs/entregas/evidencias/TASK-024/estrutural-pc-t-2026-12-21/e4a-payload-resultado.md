# TASK-024 — experimento E4a de payload

Hipótese: reduzir os campos enviados nos lotes de transações, partidas e atualizações diminuiria materialmente o tempo de escrita. Foi aplicado apenas à candidata no QA isolado, preservando schema e regras, com instrumentação de serialização e `db.query` por etapa.

O teste pequeno e o mês anual oficial passaram. Worker do mês: **46.359,9 ms**, contra **45.389,9 ms** na E3. No dia de fechamento: leitura 3.310,6 ms, cálculo 4.988,9 ms, escrita 30.886,8 ms e COMMIT 2.659,7 ms. A serialização de eventos, transações, partidas e obrigações somou cerca de **861 ms**; os respectivos comandos SQL, cerca de **26,7 s**. A hipótese de que o payload dominava foi refutada. As quatro reduções de payload foram revertidas; a instrumentação QA foi mantida. Nenhum índice foi removido: o índice de vencimento proposto como redundante teve 91 scans na janela observada.

O pós voo do teste confirmou zero contas/saves/cópias e catálogo preservado. Evidências em `e4-payload-annual-clean/`, `qa-e4-index-use.json` e `qa-e4-aggregation-volume.json`. A meta de 10 s permanece aberta.
