# TASK-024 E1 — resultado medido no QA isolado

Estado: E1 validada quanto às regressões dirigidas, **sem ganho de tempo demonstrado**. A TASK-024 permanece em andamento.

## Integridade e banco

- QA PostgreSQL 18.7, porta 5433, system ID `7719575185206327136`, banco `gestor_futebol_test`, marcador `futebas:task-004:test`, owner `futebas_migrator`.
- Migration 0036 aplicada com preflight 0 contas/0 saves/0 cópias; teste adversarial reproduziu perda de validação do evento de origem no UPDATE pelo owner. A migration 0037 corrigiu a regressão sem alterar o checksum da 0036.
- Após 0037: 29/29 verificações de liquidação, 10/10 verificações de permissões e pagamento entre o mesmo clube, 6/6 de INSERT liquidado direto. Os casos inválidos falharam com SQLSTATE `23514` e rollback; identidade de outbox negada para app (`42501`) e owner (`55000`).
- Cópia `catalog_base_v2` passou. `snapshot_v1` continuou bloqueado pelo limite JSONB de 256 MB observado antes da E1.
- A captura dos planos antes e depois veio de `auto_explain` por notices do PostgreSQL. A permissão temporária do papel `futebas_app` para esse diagnóstico foi restaurada e verificada.

## Mês oficial anual, 01/01→31/01/2027

| Medida | E0 (35 migrations) | E1 final (37 migrations + suporte E2 inicial) |
| --- | ---: | ---: |
| Worker normal | 176.008 ms | 207.393 ms |
| Até estado utilizável | 177.416 ms | 208.843 ms |
| `validate_finance_batch` | 33.843 ms / 663 chamadas | 39.233 ms / 663 chamadas |
| FK `events→command_receipts` | 28.595 ms / 707.560 chamadas | 36.488 ms / 707.560 chamadas |

A medição final passou, com 88.326 obrigações, 176.652 partidas balanceadas, 3.326 clubes reconciliados e pós-teste 0 contas/0 saves/0 cópias. O amostrador de `pg_stat_activity` não achou atividade externa na janela. Os dados brutos estão em `e1-annual-clean-0037/`.

O código já incluía uma alteração preparatória da E2 na carga de contratos; portanto este A/B **não isola** o efeito de E1. Mesmo combinada com essa alteração, a E1 não alcançou a meta e o resultado observado foi mais lento. A próxima hipótese é reduzir as idas e vindas e o número de commits com a C5 em lote, mantendo cada obrigação e lançamento individual.
