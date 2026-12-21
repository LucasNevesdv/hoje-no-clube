# C3 — índices e FKs no QA isolado

O catálogo `pg_constraint` antes da migration 0033 confirmou as três cadeias com `ON DELETE CASCADE`: `events → command_receipts → saves`, `save_finance_transactions → command_receipts → saves` e `save_finance_obligations → save_finance_openings → saves`. A migration verifica as cadeias novamente no próprio banco antes de remover cada FK direta; se alguma não existir, mantém a FK correspondente. O QA passou de 19 para 16 FKs nas cinco tabelas inventariadas, com 33 migrations e nenhum save protegido modificado.

`events_save_sequence_idx` tinha a mesma chave da UNIQUE `(account_id, save_id, aggregate_revision, event_index)` e foi removido. Consultas por `transaction_id` nas partidas usam a PK `(account_id,save_id,transaction_id,entry_number)`; o novo índice de clube/conta cobre `amount_cents` para agregação. O índice antigo `save_finance_entries_club_account_idx` foi removido. O índice aberto por vencimento cobre estados `scheduled` e `overdue`; o índice histórico só `scheduled` permanece até plano/uso justificar sua remoção.

O ensaio de RI foi executado uma vez em transação que inseriu recibo e evento próprios, seguida de rollback. `EXPLAIN (ANALYZE, BUFFERS)` da consulta `FOR KEY SHARE` encontrou o recibo por `Seq Scan` de uma tabela de apenas quatro linhas, 0,009 ms e dois blocos em cache. A amostra é pequena demais para explicar os 34 µs por chamada observados no perfil parcial; a causa permanece não identificada, e a FK foi preservada. O teste PostgreSQL repetiu 17/17 negativas e cascata de exclusão da fixture, com 0 contas/saves/cópias após limpeza.

Arquivos: `qa-c3-inventory-before.json`, `qa-c3-inventory.json`, `qa-c3-ledger-guard.json`, migration 0033.
