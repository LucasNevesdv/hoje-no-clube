# Revisão independente — função de validação e COMMIT

Data: 23/12/2026\
Escopo: revisão read-only das métricas da série crossed 05.

## Achados

- **CONFIRMADO:** `validate_finance_batch` acumulou 16.419,732 ms próprios em 11 chamadas; `validate_ai_group_batch`, 842,393 ms em 11 chamadas. Evidência: `function-stats-after.json`.
- **CONFIRMADO:** o COMMIT do fechamento 2027-07-31 levou 16.252,951 ms; a fase anterior ao COMMIT levou 9.752,562 ms e o SQL de gravação das partidas levou 4.263,219 ms. Evidência: `worker-stages.jsonl`.
- **NÃO CONFIRMADO:** quanto do tempo agregado de `validate_finance_batch` pertence ao COMMIT de 31/07. Os contadores não dão duração individual nem XID; as 11 chamadas podem pertencer a commits diferentes. A proximidade dos totais é um indício forte, mas não prova causalidade individual.
- **CONFIRMADO:** remover ou reduzir os checks de `validate_finance_batch` sem substituição equivalente pode permitir ledger inconsistente. A função da migration 0040 valida transações, duas partidas, obrigações, eventos/outbox, liquidações e alertas.
- **HIPÓTESE:** as consultas de obrigações/eventos/outbox/ledger são o maior custo interno. Não há `EXPLAIN (ANALYZE, BUFFERS)` representativo que confirme scans, loops, spills ou índice ausente.

## Recomendação

Antes de alterar a validação, coletar duração por chamada ligada ao XID e contagem de chaves enfileiradas por XID/kind; capturar planos reais das consultas internas com cardinalidade representativa; então executar baseline/candidata em snapshots QA equivalentes e verificar saldo, extrato, linhas gravadas e rejeições negativas com rollback.

Não alterar triggers, constraints, WAL ou durabilidade com base apenas nos contadores agregados. Nenhum código, banco, teste ou evidência de produto foi alterado pelo revisor.
