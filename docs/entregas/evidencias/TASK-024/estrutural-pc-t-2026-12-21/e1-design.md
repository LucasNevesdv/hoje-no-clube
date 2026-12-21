# TASK-024 E1 — desenho e validação pendente

## Escopo da candidata

Migration `0036_finance_validation_efficiency.sql`, sobre a `0034` já aplicada. A fila distingue `obligation_insert` de `obligation_update`. O INSERT valida a identidade do evento de criação e sua outbox; tanto o INSERT já liquidado quanto o UPDATE validam liquidação. A fila de alertas armazena `club_id` e `game_date` para juntar pela chave primária. Os blocos coletam as chaves com `array_agg` e usam `unnest` parametrizado, com plano personalizado na função de validação. As mensagens e SQLSTATE 23514 da `0034` foram mantidos nos blocos de erro.

O bloco de transações deixa de consultar uma transação de liquidação quando a mesma transação é referenciada por obrigação `settled` presente em `obligation_update` nesta transação SQL. O validador de obrigação verifica tipo, valor, data, origem, evento, duas partidas, contas, clubes, sinais, contrapartes e outbox. A desigualdade entre clubes foi acrescentada ao predicado da obrigação, pois já era exigida pelo bloco de transações. Cabeçalhos/partidas de outras origens continuam no bloco de transações. Inserção de obrigação já liquidada é validada nos dois aspectos, mas **não** dispensa o bloco de transações.

A identidade da `event_outbox` fica imutável por trigger `BEFORE UPDATE` e o papel `futebas_app` só pode atualizar as colunas de entrega `dispatched_at` e `attempts`. A aplicação existente atualiza apenas essas colunas. `events` já concede apenas `SELECT, INSERT` a esse papel. A alteração protege a premissa de que o evento de criação só precisa de validação no INSERT da obrigação. O dono das tabelas ainda possui poderes administrativos; esta migration não cria uma fronteira contra o dono/superusuário.

## Mudança observável nas falhas

Quando uma liquidação inválida também cria uma transação inválida, o erro pode passar a vir do bloco da obrigação, com outra mensagem, pois o bloco da transação é dispensado. O SQLSTATE continua `23514`; em uma liquidação válida, ambos os blocos têm a mesma conclusão de integridade. A ordem entre múltiplas chaves inválidas não é garantida, assim como não era na `0034`.

## Correção incremental 0037

O QA reproduziu uma regressão da `0036` sob o papel dono das tabelas: mudar o payload de um evento de criação e depois atualizar a obrigação para `overdue` confirmou uma inconsistência que a `0034` rejeitava com `23514`. A `0036` já foi aplicada no QA e seu checksum deve permanecer intacto. A nova `0037_restore_obligation_creation_revalidation.sql` mantém a separação da fila, os planos e a validação de liquidação, mas revalida evento de criação e outbox também no UPDATE. Essa revalidação custa apenas para obrigações atualizadas; as inserções agendadas em massa continuam com a validação única. O gate negativo deve executar exatamente a reprodução do QA antes de medir ganho.

## Correção incremental 0038

O benchmark C5 acumulou cerca de 88 mil chaves na fila num único COMMIT. O plano causal isolado do QA (`qa-e2-queue-plan.json`) mostrou rejoin quadrático entre `unnest(keys)` e `finance_validation_queue`: 1 mil chaves levaram 198 ms, 5 mil 3.673 ms e 10 mil 11.485 ms; o plano direto sobre a fila levou 1,4 ms, 2,2 ms e 4,1 ms. A `0038_finance_validation_direct_queue.sql` substitui os três blocos de `array_agg`/`unnest` por varredura direta do recorte `(xid, kind)` da fila. Mantém o `DISTINCT ON` por conta/save/chave e prioridade de INSERT nas obrigações, além de todos os predicados, mensagens e SQLSTATE. O plano causal usou rollback e não é uma medição de COMMIT oficial; a migration exige o mesmo gate de regressão e escala antes de novo mês completo.

## Correção incremental 0039

O QA demonstrou outro plano quadrático no COMMIT de 5 mil liquidações sob a `0038`: o subplano correlacionado que dispensa a validação duplicada de `tx` percorreu cerca de 2.500 chaves da fila para cada uma das 5.000 transações, somando aproximadamente 12,5 milhões de comparações e 2,94 s. A `0039_finance_validation_set_based_tx_coverage.sql` materializa uma vez as transações de liquidação vinculadas a obrigações `settled` presentes em `obligation_update` no mesmo `xid`, depois faz anti-join por conta/save/transação contra `tx`. A decisão de dispensar `tx` permanece a mesma; o bloco completo de validação da obrigação e os erros continuam intactos. Ainda requer aplicação e regressão no QA isolado antes de atribuir ganho.

## Gates antes de aceitar ou medir desempenho

1. Aplicar a migration **somente** no QA isolado identificado; conferir `current_database`, porta, marcador, owner, contas/saves e backup. Não aplicar no banco preservado da porta 5432.
2. Executar regressão negativa para INSERT agendado sem evento/outbox, INSERT já liquidado sem partes/evento de liquidação, UPDATE liquidado sem partes, transferência entre o mesmo clube, clubes/valores/sinais/contas trocados, evento/outbox ausente, alerta sem evento e transação sem obrigação correspondente. Cada falha deve ter SQLSTATE `23514` e rollback completo.
3. Verificar que `futebas_app` não altera identidade de outbox e ainda consegue confirmar despacho; verificar que UPDATE por owner no campo de identidade é rejeitado pelo trigger. Reexecutar os testes de cópia/recuperação de save e de migração incremental.
4. Capturar `EXPLAIN (ANALYZE, BUFFERS)` ou `auto_explain` da validação antes/depois, chamadas e tempo de `pg_stat_statements`, tempo de cálculo/gravação até COMMIT e reconciliação do extrato no fluxo normal. Não atribuir ganho a E1 sem comparação reproduzível.

## Estado

Implementação estática para revisão. **Não houve execução de migration, testes PostgreSQL nem benchmark nesta delegação.**
