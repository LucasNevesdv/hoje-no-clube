# TASK-024 E4b — QA adversarial m43/m44, integridade

Executado em 2026-12-21, branch `homologação`, HEAD local `e7180283f94e995cb388a43be27ab81cb3251ec3` (migrations candidatas ainda locais). PostgreSQL QA isolado `127.0.0.1:5433/gestor_futebol_test`, papel/owner `futebas_migrator`, cluster `7719575185206327136`, marcador `futebas:task-004:test`; 44 migrations e 78.405 jogadores do catálogo oficial. Conta/save próprios descartáveis, nenhuma escrita em 5432. Pré e pós: 0 contas, 0 saves, 0 cópias, queue/arm 0. Nenhum teste oficial pesado executado.

| Cenário | Resultado observado | Tempo |
| --- | --- | ---: |
| Folha IA: `SET CONSTRAINTS ALL IMMEDIATE`, detalhe extra antes do COMMIT | Rejeitado 23514; rollback | 54 ms |
| Receita IA: mesmo detalhe tardio | Rejeitado 23514; rollback | 33 ms |
| Grupo válido de folha e de receita | Ambos confirmados | 24 + 24 ms |
| Origem folha/receita grupo→individual | Ambos rejeitados 23505; rollback | 3 + 3 ms |
| Origem folha/receita individual→grupo | Ambos rejeitados 23505; rollback | 3 + 3 ms |
| Integridade após negativos | Permanecem exatamente 1 grupo + 2 detalhes de folha e 1 grupo + 2 detalhes de receita; nenhuma fixture rejeitada persistiu | confirmado |

Resultado: **15/15 checks aprovados**, 0 falhos na execução final, 0 pulados. A primeira tentativa da fixture recebeu 23503 porque o teste não materializara o clube IA do próprio save; a fixture foi ajustada para criar `save_finance_openings` por clube. A segunda tentativa corrigiu a mesma pré-condição para o clube controlado. Ambas terminaram com limpeza 0/0/0. Não há defeito de produto reproduzido nesses casos.

Evidência executável e resultado: `qa-e4b-m44-negative.mjs`, `qa-e4b-m44-negative.json`. SHA256: migration 0043 `39FC4BBB681D7FC888E69D5EA2706877E500A2981FEAA3E4A03690941F1793BF`; migration 0044 `9AB26224DF8C3040EF1363679D3909950F4C9C1FC552AD9DB91B840F909F8689`; script QA `BC0E354A84BF8FCCDD3DC273DFEBA0F23D353B4A80ACDA03571093929C43217C`.

Parecer: **não bloqueia tecnicamente R2/R3**. Isto não valida o worker anual, UI, concorrência entre workers, cópia/recuperação ou o limite <10 s. Não constitui aceite da TASK-024.
