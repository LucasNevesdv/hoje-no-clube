# TASK-024 E4e — FK de detalhes da folha IA, proxy reversível

**Estado: NO-GO para publicação ou aceite da meta.** A candidata removeu temporariamente somente a FK detalhe→grupo no QA isolado, manteve o índice original, os validadores do cabeçalho e do detalhe, acrescentou guarda real de escrita por save para conflito `REPEATABLE READ`, limpeza em cascata e rejeição de `TRUNCATE`. Não entrou em `backend/migrations` nem em `schema_migrations`.

| Calendário oficial, seed `aa…aa` | Worker | Oráculo | Jan/Jul 31: leitura / cálculo / escrita / commit |
| --- | ---: | --- | --- |
| Anual | **9,7475601 s** | PASS 1/1 | 1,123 / 0,626 / 4,780 / 0,506 s |
| Cruzado | **10,0334724 s** | PASS 1/1 | 1,172 / 0,670 / 4,719 / 0,548 s |

O cruzado ultrapassou o limite estrito em 33,5 ms. A diferença é pequena e sujeita a variação de ambiente; não permite declarar <10 s em todos os modelos. O anual anterior com a candidata antes do cache de datas foi 10,045 s, também acima do limite.

**Integridade:** bounded 22/22 na segunda rodada: grupo/ledger válido e balanceado, cardinalidade/soma, `SET CONSTRAINTS` com detalhe tardio, colisões individual↔grupo, INSERT órfão via papel da aplicação `23514`, DELETE via aplicação `42501`, `REPEATABLE READ` com snapshot obsoleto `40001`, imutabilidade `55000`, `TRUNCATE` do grupo `55000`, CASCADE de conta limpa grupos/detalhes. A primeira execução bounded falhou por abertura ausente no clube da fixture (`23503`), corrigida sem alterar produto; ambas limparam 0/0/0. `ai-revenue-first-day.integration.test.ts` passou 1/1 sob a candidata e gerou cópia de recuperação utilizável, cobrindo o save real com grupos de folha e receita. Restore efetivo de snapshot não foi testado nesta rodada.

**Índice separado:** remover `save_finance_ai_payroll_details_group_idx` prejudicou a consulta do oráculo salarial, ativa em CPU por mais de 93 s. A consulta foi cancelada por PID e identidade verificados; Vitest falhou 1/1 nessa tentativa. Este braço é **NO-GO**, sem tempo final de worker/oráculo verde. O índice foi restaurado antes da FK.

**Pós QA:** `qa-e4e-fk-status.json` confirma FK e índice originais, 0 objetos de guarda, migration 45, digest de migrations `86ff7c60b1b2aac2597fc1508a8dccb7`, catálogo 78.405, contas/saves/cópias 0/0/0, fila/arm 0 e 0 sessões. Nenhum banco preservado foi escrito.

Artefatos: `draft-0046_ai_payroll_detail_fk_candidate.sql` (somente draft), `qa-e4e-fk-proxy.mjs` (`apply`, `restore`, `drop-index`, `restore-index`, `status`), `qa-e4e-fk-bounded.json`, `e4e-fk-index-cache-annual/`, `e4e-fk-index-cache-crossed/`, `qa-e4e-fk-no-detail-index-annual/`, `qa-e4e-cancel-own-oracle.json`, `qa-e4e-fk-status.json`.
