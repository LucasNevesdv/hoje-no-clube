# TASK-024 — QA causal preliminar, PC T, antes do patch

**Código:** `7a0ac5d3a8aafc89950292823267cfa58a662096`. **Banco:** QA5433 `7719575185206327136`, `gestor_futebol_test`, owner `futebas_migrator`, marcador `futebas:task-004:test`, 30 migrations. Preflight do coordenador e [postflight](qa-baseline-postflight.json): zero contas, saves e cópias; catálogo oficial 78.405 atletas/3.326 clubes/8.232 partidas, projeção preparada. QA dev continuou com um save e os mesmos digests; originais 5432 não foram escritos. Executado via `qa-run.ps1` privado, sem publicar conexões ou senhas.

## Ensaio válido: materialização recorrente real

O [harness](qa-recurring-baseline.mjs) criou uma conta e carreira `catalog_base_v2` próprias pela API, avançou até `processing_date=31/01/2027` e chamou o worker recorrente real. A inicialização já havia criado **9.978** obrigações TV/patrocínio. Os 208 passos recorrentes adicionaram **78.348** salários; resultado final: **88.326 scheduled**, zero settled e zero ledger. A conta de QA foi excluída no `finally`; `cleanupPassed=true`, 0/0/0 após o ensaio. [Dados brutos sanitizados](qa-recurring-baseline.json).

| Marco adicional de salários | Passos | Tempo acumulado da fase | WAL acumulado |
| ---: | ---: | ---: | ---: |
| 382 (alvo ≥256) | 1 | 169,036 ms | 1.836.344 bytes |
| 1.169 (alvo ≥1.024) | 3 | 496,753 ms | 5.310.320 bytes |
| 4.127 (alvo ≥4.096) | 11 | 1.728,560 ms | 18.006.008 bytes |
| 78.348 | 208 | 34.969,051 ms | 341.025.904 bytes |

O total da fase medido no cliente foi **34.971,971 ms**. Os marcos são os primeiros lotes que ultrapassaram os alvos, não tamanhos exatos de transação. Incluem aplicação, SQL e COMMIT; por isso não atribuem todo o tempo ao trigger. `pg_stat_user_functions` passou de 566.547/105.336,089 ms para 642.750/111.279,692 ms (calls/self time); os contadores ficaram estáticos nos dois primeiros marcos e são **inadequados para custo por bin** devido ao atraso de flush. O delta global de 76.203 calls/5.943,603 ms é somente direcional e não substitui medição isolada do COMMIT. `pg_stat_statements`, EXPLAIN de escrita e separação corpo/COMMIT/ledger ficaram **NÃO TESTADOS** neste ensaio. Nenhum mês completo foi repetido.

## Tentativas de harness descartadas

1. [UPDATE no-op](qa-trigger-baseline-failed.md) sobre obrigação `scheduled` foi rejeitado pela proteção do produto (`55000`, `protect_save_finance_obligation`). Não há amostra válida de UPDATE; o resultado não foi contado como defeito de produto. O cleanup foi confirmado.
2. A primeira revisão do harness recorrente teve placeholders SQL removidos pela interpolação do shell e falhou antes da medição. Foi corrigida e reexecutada integralmente; o `finally` também restituiu 0/0/0 nessa tentativa. A prova válida é apenas o JSON final.

**Parecer de QA para a fase B:** os dados sustentam custo crescente da materialização legítima e exigem A/B no mesmo cenário após patch. Não isolam ainda o custo da liquidação ou provam a meta de 10 s. A fase B não aprova a TASK-024 nem autoriza troca semântica do trigger. Banco QA liberado ao desenvolvedor após postflight.
