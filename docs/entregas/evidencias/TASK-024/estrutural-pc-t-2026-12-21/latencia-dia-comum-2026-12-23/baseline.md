# TASK-024 — baseline da latência de dia comum

**Baseline:** `c3425abc95925fc83f40758b1887804a5f2243c1` (`homologação`, igual ao HEAD remoto no início da execução).\
**QA permitido para esta execução:** cluster isolado PostgreSQL 18.7 em `127.0.0.1:5434`, `gestor_futebol_test`, owner `futebas_migrator`, marcador `futebas:task-004:test`, migration 0053 e catálogo oficial (96 países, 200 divisões, 3.326 clubes, 78.405 jogadores, 8.232 partidas). O preflight validou 0 contas, saves, cópias, jobs e clientes. Os clusters 5432 e 5433 não foram acessados.

## Verificador reproduzível

`verify-baseline.mjs` percorre explicitamente seis séries normais (três anuais e três cruzadas) e a série cruzada instrumentada. Valida 432 registros, separa medições normais de instrumentadas, inclui cada data e arquivo de origem, classifica apenas pela fase que o E2E gravou e exporta JSON/CSV completo. O gate é 1.500 ms para `daily`; as outras fases ficam separadas sob o teto de 10.000 ms. O verificador não transforma a classificação antiga em prova de obrigações, competência, frio/aquecido ou tracing comparável: campos não registrados aparecem como desconhecidos.

Comando: `node docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/latencia-dia-comum-2026-12-23/verify-baseline.mjs`.

Resultado: 369 linhas normais (3 × 60 anual, 3 × 63 cruzada), 63 instrumentadas, total 432. **300 dos 397 avanços `daily` excedem 1.500 ms** (75,6%). Por série: anual 1, 43/55; anual 2, 42/55; anual 3, 40/55; cruzada 1, 44/58; cruzada 2, 44/58; cruzada 3, 43/58; cruzada trace, 44/58. Nenhum dos 35 registros de fases especiais excede 10.000 ms; máximo 7.724,8343 ms, mas os JSONs não demonstram se houve trabalho legítimo de fechamento ou virada.

O pior dia comum é `2027-07-01 → 2027-07-02`, na série instrumentada, em 9.264,6652 ms (8.408,1624 ms até estado durável). O registro normal comparável disponível é 9.234,5681 ms (8.383,0715 ms durável). A diferença é de 25,0909 ms até estado durável e 30,0971 ms até UI. Isso não é um par controlado: não há mesma seed/estado, pareamento trace ligado/desligado nem dados cold/warm. Portanto não quantifica sobrecarga de tracing.

## Leitura causal permitida pelos dados anteriores

No `worker-stages.jsonl` do cruzado instrumentado, a primeira transação atômica, ainda associada ao cursor `2027-07-01`, levou 6.753,9676 ms: 5.433,6152 ms até o commit e 1.320,3263 ms no commit. Depois houve outro passo atômico de 25,174 ms até concluir `2027-07-02`. O código em `backend/src/modules/world-time/application/world-advance.ts` faz uma verificação condicional de trabalho financeiro da data corrente antes de iniciar a data seguinte. O log legado não registra o resultado dessa verificação, se a função financeira executou, as obrigações/competências correspondentes nem seus estágios; assim, os 6,75 s ainda não podem ser atribuídos a liquidação financeira. A hipótese é falsificável com instrumentação correlacionada e dados pós-flight do QA.

O intervalo pós-durabilidade até UI nos dois picos é ~0,85 s. O gargalo principal está antes da conclusão durável, mas o benchmark não distingue consulta, cálculo, escrita e commit internamente.

## Arquivos de origem

- Anual 1: `e2-normal-flow/e2e-five-series-2026-12-22/annual-1/`
- Anual 2: `e2-normal-flow/e2e-five-series-2026-12-22/annual-2/`
- Anual 3: `e2-normal-flow/e2e-final-four-series-2026-12-22/annual-3/`
- Cruzadas 1–3: `e2-normal-flow/e2e-final-crossed-revision-fix-2026-12-23/crossed-1..3/`
- Cruzada instrumentada: `e2-normal-flow/e2e-final-crossed-revision-fix-traces-2026-12-23/crossed-1/`
- Os 432 registros completos e as piores linhas por categoria estão em `baseline-432-records.json` e `baseline-432-records.csv`; contagens resumidas em `baseline-summary.json`.

## Estado

Esse baseline **não atende** o novo limite de dia comum. Nenhuma otimização foi aplicada com base apenas neste documento; o próximo passo é instrumentar a primeira transação e observar o trabalho real, sem transferir custo para depois de “concluído” e sem alterar datas ou regras econômicas.
