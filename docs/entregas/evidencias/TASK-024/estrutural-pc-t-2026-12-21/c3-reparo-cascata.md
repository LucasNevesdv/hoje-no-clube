# TASK-024 C3 — reparo de ordem de cascata

A migration 0033 removeu a FK direta `save_finance_obligations(account_id, save_id) → saves(account_id, id)` porque havia uma cadeia indireta `obligations → openings → saves`, ambas com `ON DELETE CASCADE`. A checagem não considerou a segunda FK da obrigação, `counterparty_id → save_finance_openings`, com `ON DELETE RESTRICT`.

Reprodução real no QA 5433, cluster `7719575185206327136`: a suíte financeira concluiu o teste de vencimentos, cópias v1/v2 e idempotência, mas o `afterAll` falhou ao excluir a conta descartável com SQLSTATE `23001`, constraint `save_finance_obligations_account_id_save_id_counterparty_i_fkey`. O PostgreSQL tentou remover a abertura da contraparte antes da obrigação.

A migration 0035 restaura apenas a FK direta com `ON DELETE CASCADE`, `NOT VALID` e `VALIDATE`, com `lock_timeout=5s`. Foi aplicada no mesmo QA após confirmar marcador, owner, catálogo oficial e a identidade exata das cinco contas do teste. A limpeza dessas cinco contas passou: contas/saves/cópias `0/0/0` e 78.405 jogadores oficiais intactos. Nova execução da suíte financeira: **7/7 testes aprovados**, incluindo limpeza. Não houve escrita nos bancos da porta 5432.

Conclusão: a equivalência transitiva entre FKs não garante a ordem efetiva de cascata quando outra FK usa `RESTRICT`; preservar a FK direta é necessário neste esquema.
