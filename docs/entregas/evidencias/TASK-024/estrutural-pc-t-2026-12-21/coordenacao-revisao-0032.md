# TASK-024 — revisão da candidata 0032

## Estado em 21/12/2026

- Publicado em `origin/homologação`: baseline de 30 migrations. A 0031 e a 0032 não foram publicadas.
- Presente somente no PC T, QA test isolado: 0031 aplicada; a candidata 0032 foi retirada do código e desfeita no QA. O trigger `save_finance_entries_balanced` do controle está ativo. Bancos originais 5432 e QA dev protegido não receberam essas migrations.
- A meta vigente de desempenho é **estritamente inferior a 10 segundos** para cada cenário completo exigido. Esta revisão de integridade não representa aceite nem conclusão da TASK-024.

## Achado S1 — regressão da antiga 0032 (contraexemplo lógico; reprodução SQL pendente)

A antiga 0032 removia o trigger diferido `save_finance_entries_balanced` e restringia `entry_number` a 1 e 2. Após confirmar uma transação de duas partidas, outra transação SQL poderia apagar a partida 2 e inserir uma nova partida 2 de valor diferente. A PK e o CHECK aceitariam essa reposição; nenhum INSERT de cabeçalho ocorreria, portanto o trigger remanescente não revalidaria o ledger no COMMIT. No controle, o novo INSERT de partida agenda a validação e a divergência é rejeitada. Isto se aplica a papel com permissão de DELETE/INSERT, como migrator/admin; o papel de aplicação recebeu REVOKE UPDATE/DELETE/TRUNCATE na migration 0020. A conclusão anterior do revisor de que a PK bastava estava incorreta e foi retratada.

Há lacunas anteriores à 0032: UPDATE de cabeçalho ou partida e DELETE isolado não disparam os triggers, que são apenas AFTER INSERT. FKs `ON DELETE CASCADE` também podem alcançar cabeçalho e partidas a partir de `events`, `command_receipts`, transação original e abertura. A candidata 0032 permanece **bloqueada** até proteção append-only comprovada, incluindo cascata legítima de exclusão de save, cópia/recuperação e matriz negativa no controle e na candidata corrigida.

Fontes: `backend/migrations/0020_finance_ledger.sql` (tabelas, FKs, trigger e privilégios), adendo do usuário de 21/12/2026 e revisão independente corrigida nesta execução. Este documento registra raciocínio e condição de teste; não chama o cenário de reproduzido enquanto a matriz SQL não rodar.

## Pendências

- Inventário de writers, deleters, restauração e domínio de 1 a 20 partidas; ADR para a redução proposta a 2.
- Matriz SQL com SQLSTATE, `SET CONSTRAINTS ALL IMMEDIATE`, savepoints, cascatas e exclusão legítima de save.
- Atributos/ownership reais do papel QA, busca por bypass de triggers e `search_path` das funções.
- Cópia e recuperação v1/v2, inclusive `snapshot_v1`, antes da publicação da 0031.
- Experimento C de persistência durável, A/B controlado e cenários completos de tempo e integridade.
