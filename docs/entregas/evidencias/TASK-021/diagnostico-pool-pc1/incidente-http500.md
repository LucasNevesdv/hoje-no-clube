# INC-TASK021-POOL-001 — HTTP 500 por timeout de aquisição PostgreSQL

**Estado atual em 15/12/2026:** `HISTORICO_NAO_REPRODUZIDO_MONITORADO`. O HTTP 500 no PC 2 foi real, mas não reapareceu nas coletas e na validação final do PC 1; sua **causa permanece indeterminada**. Lucas autorizou que o incidente não bloqueie o desenvolvimento após a validação final aprovada. TASK-021 está `APROVADA` tecnicamente; nenhum patch de pool ou ajuste de timeout foi feito.

## Ocorrência e impacto

Durante o E2E TASK-017.1 no PC 2, `GET /saves` e `GET /saves/:id/tactics/summary` responderam HTTP 500 com `pg-pool: timeout exceeded when trying to connect`; a execução terminou com 14 testes aprovados, 1 falho e 2 pulados. A evidência primária está em [e2e-final3-diagnosis.json](../e2e-final3-diagnosis.json). Dois ciclos completos posteriores passaram 17/17, sem esclarecer o mecanismo do 500.

## Prova adicional no PC 1

A [CI #49](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/49604053550) falhou por `no-undef` nos scripts auxiliares; o commit `2b723d46fb37c2db6cef61677177d186cf7af350` corrigiu esse defeito separado e a [CI #50](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/49609926524) passou todas as etapas, inclusive 113 Vitest e 17 E2E. A coleta dirigida no QA isolado `5433` usou telemetria opt-in temporária para HTTP, pool, transação, lock e elenco. Fresh e reused finais fecharam respectivamente 120/120 e 123/123 IDs de requisição da API; zero HTTP 500 ou erros de checkout. Espera p95 de checkout: 0,11 e 0,12 ms; empréstimo p95: 182,29 e 199,29 ms; pico `waitingCount=0` em ambos. [Matriz completa](qa-b2-summary.json), [relatório QA](qa-tester-b2.md) e logs sanitizados `pool-b2.ndjson`, `http-b2.ndjson`, `pg-b2.ndjson`.

Houve amostras de espera por lock e I/O no PostgreSQL, mas sem timeout/500 correlacionado. Sessões agregadas de API, worker e auxiliares não medem saturação de um único pool. Consultas diretas via `pool.query` não tiveram duração individual de checkout; somente eventos nativos `acquire/release`. Os abortos de navegação capturados pelo navegador não são respostas HTTP 500. A primeira execução reused falhou apenas em uma asserção imediata do harness diagnóstico enquanto um fetch desktop já iniciado terminava; uma espera delimitada de cinco segundos confirmou o cenário. A falha anterior foi preservada no relatório.

## Integridade e decisão

Os [snapshots antes](before-original.json) e [depois](after-original.json) confirmam que os bancos originais `5432`, o catálogo oficial e as duas `save_recovery_copies` não mudaram. O QA `5433` terminou com zero contas/saves/cópias/sessões e manteve a versão oficial completa por SHA; [antes](before-qa.json), [depois](after-qa.json). A instrumentação temporária foi removida e `backend/` voltou ao commit base. Não há defeito de produto reproduzido que autorize correção causal.

**Gatilho para retomar:** novo HTTP 500 com timestamp, rota template, request ID e processo/pool/PID contemporâneos, mais `total/idle/waiting`, duração de checkout/empréstimo, fase de transação e amostra PG sem SQL sensível. Recriar a telemetria opt-in em ambiente isolado e obter regressão que falhe antes de qualquer patch. Repetir suítes pesadas sem esse sinal tem custo de preparação/limpeza de três saves e baixo poder para discriminar as hipóteses.

## Validação final e decisão

O [QA final PC 1](../final-pc1/qa-report.md) passou os 14 fluxos solicitados com catálogo oficial, dois formatos de save, duas abas e worker observado `running` durante navegação. Rodada principal: 59 respostas de API e zero HTTP 500; follow-up focal: 20 respostas e zero HTTP 500. Os dois avisos de console foram `401` esperados de `/auth/session` antes do login. O QA terminou com zero contas/saves/cópias e sem função/trigger temporária. Lucas autorizou expressamente a [aprovação técnica da TASK-021](../../../../decisoes/2026-12-15-aceite-tecnico-task-021.md) nessas condições e a continuação para TASK-022. A aprovação não prova nem declara uma causa ou correção do timeout histórico. O incidente será reaberto somente se voltar a ocorrer.
