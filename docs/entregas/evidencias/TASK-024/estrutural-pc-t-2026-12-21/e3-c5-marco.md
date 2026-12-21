# TASK-024 — marco E3 no PC T

Estado: benchmark intermediário, meta inferior a 10 s aberta. Nenhum aceite registrado.

## Hipótese e alteração

A C5 inseria 88.326 obrigações como `scheduled` e atualizava as liquidadas no mesmo dia. A candidata E3 insere cada nova obrigação no estado final planejado (`settled`, `overdue` ou `scheduled`) após criar eventos, transações e partidas; conserva `UPDATE` para obrigações anteriores. O outbox recebe apenas IDs. O plano de vencimentos agrupou obrigações por pagador antes de iterar e reutiliza o codificador UTF-8. Permanecem valores, IDs, eventos, ordem de pagamentos, uma transação por obrigação liquidada e duas partidas por transação.

## Resultado medido

No cluster QA 5433 verificado, o teste de integração de um dia passou e o mês anual oficial concluiu 2027-01-31. Worker normal: **45.389,9063 ms**, até uso **46.960 ms**. O oráculo conferiu 88.326 obrigações liquidadas, 88.326 transações, 176.652 partidas com soma zero e conciliação de 3.326 clubes. O pós voo mostrou zero contas/saves/cópias, digests originais e catálogo preservados. Resultados completos em `e3-annual-clean-c5/`.

No dia de fechamento, a C5 registrou leitura **3.264,48 ms**, cálculo **4.909,43 ms**, escrita **30.005,82 ms**, outras operações **18,66 ms** e COMMIT **2.461,98 ms**. A escrita inclui: eventos 5.065 ms, transações 6.407 ms, partidas 6.061 ms, inserção de obrigações 9.233 ms, atualização de obrigações preexistentes 849 ms e outbox 1.880 ms. No `pg_stat_statements`, as inserções de obrigações, transações e partidas consumiram 8.715, 5.521 e 5.186 ms de tempo SQL respectivamente. O worker E2 anterior levou 63.401 ms.

## Limite prático atual

O ganho de 18 s é real, mas os 45 s continuam acima da meta. Mesmo removendo toda a escrita medida, leitura+cálculo+COMMIT+outras fases já somam aproximadamente 11 s. Índice isolado não resolve a meta. Próxima investigação exige medir ingestão/índices, serialização, leitura e cálculo; qualquer agregação de pagamentos da IA muda a granularidade de eventos e extrato e requer decisão explícita.
