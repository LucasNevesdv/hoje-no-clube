# QA B2 — diagnóstico instrumental do pool, PC 1

**Parecer:** incidente histórico **não reproduzido; causa indeterminada**. O HTTP 500 observado no PC 2 continua real. Nesta coleta, não houve HTTP 500 nem erro de checkout. Não há prova causal para alterar o produto, o tamanho do pool ou seu timeout. TASK-021 permanece sem aceite.

## Ambiente e guarda

Branch `homologação`, base `2b723d46fb37c2db6cef61677177d186cf7af350`, PostgreSQL 18.7. Antes de cada execução com escrita, `qa-run.ps1` e `qa-gate.mjs` conferiram `127.0.0.1:5433`, system ID `7719575185206327136`, banco `gestor_futebol_test`, owner `futebas_migrator`, marker `futebas:task-004:test`, 24 migrations, zero contas/saves/cópias. A fixture e o catálogo oficial completo já pertenciam ao cluster QA criado para esta investigação. O banco original `5432` não foi alvo dos testes. Depois de cada execução, o QA voltou a zero contas, saves, cópias e sessões de autenticação. As três carreiras de cada rodada fiel eram sintéticas; `faithful/browser.json` confirmou 1 `snapshot_v1` e 2 `catalog_base_v2` (arquivo contém IDs sintéticos e não deve ser publicado).

O wrapper privado tolera agora stderr do processo filho para permitir eventos `FUTEBAS_POOL_DIAG`, mantendo os guardas e o código de saída: `node -e 'process.exit(7)'` através do wrapper retornou `wrapper_exit=7`. A primeira tentativa de controle parou antes de escrever quando PowerShell tratou stderr como erro; foi registrada como preflight, sem ocultação.

## Cobertura e resultados

Capturei todas as rotas de API observadas no desktop e no contexto de telefone do cenário TASK-017.1, com rota sanitizada, status, duração e `requestfailed`. A flag opt-in emitiu processo, pool, request ID, rota template, checkout, lock, elenco, BEGIN/COMMIT e release. A correlação dos completados com request ID e UoW passou no controle. No primeiro fresh, 121 `http_requested` tiveram só 79 `http_completed`: os abortos de navegação não tinham evento terminal. O mesmo `desenvolvedor` adicionou telemetria temporária de aborto. A repetição, justificada por esses 42 IDs sem terminal, fechou 120/120; reused fechou 123/123. Nenhum evento contém URL completa, SQL, cookie ou identificador real de save.

| Experimento | Resultado | Browser API | 200 / 500 / outros / abortos | Telemetria API terminal | p95 espera checkout / empréstimo | Waiting máximo | PG locks amostrados |
|---|---|---:|---|---|---|---:|---:|
| Controle inicial | 1/1 passou | 17 | 14 / 0 / 3 / 0 | 20/20 | 0,13 / 13,79 ms (n=25) | 0 | N/A |
| Controle após hook de aborto | 1/1 passou | 16 | 13 / 0 / 3 / 0 | 19/19 | 0,15 / 12,98 ms (n=22) | 0 | N/A |
| Fresh inicial | 1/1 passou, telemetria incompleta | 118 (17 telefone) | 69 / 0 / 5 / 44 | 79/121 | 0,12 / 183,96 ms (n=338) | 0 | N/A |
| Fresh após hook | 1/1 passou | 118 (17 telefone) | 68 / 0 / 5 / 45 | 120/120: 78 completas, 42 abortadas | 0,11 / 182,29 ms (n=333) | 0 | 17 em 129 amostras |
| Reused inicial | **1/1 falhou no assert diagnóstico** | 117 (17 telefone) | 67 / 0 / 5 / 45 | 121/121 | 0,12 / 213,89 ms (n=336) | 0 | N/A |
| Reused confirmação | 1/1 passou | 122 (17 telefone) | 72 / 0 / 5 / 45 | 123/123: 82 completas, 41 abortadas | 0,12 / 199,29 ms (n=334) | 0 | 16 em 561 amostras |

Os HTTP 401/201 esperados compõem “outros”. `requestfailed` são abortos de cliente em mudanças de página; não são HTTP 500. A primeira execução reused percorreu o corpo inteiro e falhou ao exigir instantaneamente zero requisições em voo quando um fetch de background do desktop ainda estava pendente. O harness diagnóstico passou a esperar no máximo cinco segundos **pela requisição já iniciada** antes de permitir teardown; a confirmação passou. Esta falha não demonstra defeito do produto. O custo exato de teardown separado não foi medido e fica N/A; as execuções terminaram com limpeza íntegra. Não houve segunda carga simultânea.

No fresh instrumentado, p50/p95/p99 de espera foram 0,04/0,11/0,25 ms e de empréstimo 0,94/182,29/554,39 ms (n=333). No reused final, 0,05/0,12/0,22 ms e 0,99/199,29/691,33 ms (n=334). O pool principal da API atingiu 7 clientes no fresh e 8 no reused, abaixo de `max=10`; `waitingCount` máximo foi zero. `acquire` e `release` nativos empataram (API principal 330/330 e 329/329; worker 796/796 e 798/798). As amostras PostgreSQL agregaram pools de processos diferentes: pico 16 sessões no fresh e 17 no reused, com 17 e 16 amostras de espera por lock. Isso não explica o 500 histórico porque não houve espera de checkout ou 500 correlacionado nesta coleta. Para `pool.query` fora da UnitOfWork, a duração individual de checkout permanece indisponível.

## Decisão e risco

Não foi observado pool API saturado, leak acumulado ou conexão nova de cinco segundos nestas rodadas. Isso refuta **essas ocorrências nesta carga**, não uma ocorrência passada no PC 2. `SELECT FOR UPDATE` e leitura de elenco coexistiram com amostras de lock, mas sem timeout correlacionado; não há base para afirmar que causaram o incidente. O interleaving opcional não foi executado porque as métricas não forneceram hipótese nova e o documento limita repetições. Se o 500 reaparecer, conservar request ID, processo/pool/PID e `waitingCount` naquele instante; só então cabe patch causal. O aceite da TASK-021 pertence a Lucas.

Evidências: [`qa-b2-summary.json`](qa-b2-summary.json), [`pool-b2.ndjson`](pool-b2.ndjson), [`http-b2.ndjson`](http-b2.ndjson). Logs brutos do Playwright ficaram apenas em `test-results` local, fora do Git; os artefatos publicados precisam passar por lint/typecheck e varredura de segredos antes do commit.

Os scripts diagnósticos agora gravam novas amostras PG em `pg-b2.ndjson` com o nome de `QA_EXPERIMENT`; a captura HTTP fica exclusivamente em `http-b2.ndjson`. Os logs históricos `pg-activity.ndjson` e `http-pool.ndjson` permaneceram intocados depois da separação. Essa alteração de destino foi verificada por lint e typecheck, sem nova execução Playwright.
