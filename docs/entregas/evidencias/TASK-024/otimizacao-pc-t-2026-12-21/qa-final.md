# TASK-024 — QA independente do delta de instrumentação, PC T

Baseline de código `fee6c4bf2d426a28282cbd7cefd396d019458818` mais diff local de perfil opt-in; 21/12/2026. QA executado pelo papel `qa_tester`, sem edição de produto. Cluster isolado QA5433 `7719575185206327136`, `gestor_futebol_test`, owner/role `futebas_migrator`, marcador `futebas:task-004:test`, 30 migrations. [Preflight](pre-qa-final.json) mostrou zero contas/saves/cópias, fixture ativa e catálogo oficial preparado (78.405 atletas/8.232 partidas). O wrapper `qa-run.ps1` confirmou identidade em cada processo. QA dev com uma carreira e originais 5432 permaneceram fora dos testes com escrita.

| ID | Ação e oráculo | Resultado/evidência |
| --- | --- | --- |
| QA24-PC-T-GUARD-01 | Worker `--target=test --once` sem `FUTEBAS_PERF_PROFILE_FILE`, save inexistente válido: exit 0, sem arquivo de perfil | PASSOU; `guard-absent.log` |
| QA24-PC-T-GUARD-02 | Worker com perfil e `--target=development`: recusa antes da composição, exit 1 e nenhum arquivo | PASSOU; `guard-dev-refused.log` |
| QA24-PC-T-GUARD-03 | Worker test com perfil e save inexistente: exit 0; JSON só com contagens, tempos, rótulos e aviso de tempos aninhados | PASSOU; [perfil sanitizado](guard-test-profile.json) |
| QA24-PC-T-GUARD-04 | URL admin em porta divergente da migradora/esperada no teste oficial: falha no carregamento, antes do corpo do teste | PASSOU; [resultado](negative-admin-url.json), exit filho 1, mensagem de guarda esperada |
| QA24-PC-T-SNAP-01 | `snapshot_v1` sintético declarado; HTTP autenticado cria save e controle, worker CLI avança 30 dias, financeiro HTTP/SQL reconcilia abertura 5.000.000 + receita 100.000 − salários 800.000 = 4.300.000 centavos | PASSOU; [19 checks e estado](snapshot-http-worker.json) |
| QA24-PC-T-SNAP-02 | Replay da mesma chave/revisão e isolamento do save controle | PASSOU; HTTP 202 replay, recibos 67→67, eventos 74→74, transações 5→5; controle não avançou |
| QA24-PC-T-UI-01 | Chromium real reabre o mesmo save, confere central e Financeiro, recarrega em desktop 1440×900 e paisagem touch 844×390/667×375 | PASSOU; 31/01/2027, R$ 43.000,00, zero HTTP 5xx/page errors, [seis capturas](screenshots/) |
| QA24-PC-T-REG-01 | `qa-run.ps1 npm test --` para finance-ledger, save-lifecycle e world-initialization | PASSOU; 3 arquivos/15 testes, 49,14 s; `qa-focal-integration.log` |

O primeiro probe das guardas usou UUID inválido e argumento `--target=dev`, ambos recusados pelo parser **antes** da guarda de perfil. O oráculo foi corrigido para UUID versão 4 válido e `--target=development`, sem alterar produto nem banco. Os logs finais substituem essa tentativa de harness; ela não é classificada como defeito do worker.

**Pós-check:** [QA test](post-qa-final.json) voltou a zero contas/saves/cópias/sessões, 30 migrations, fixture ativa e catálogo oficial/base preparada com as mesmas contagens do preflight. Os digests do único save e mundo em QA dev ficaram iguais [antes](qa-dev-before-final.json)/[depois](qa-dev-after-final.json). O harness eliminou somente sua conta e variante de catálogo identificadas por ID/SHA próprios; não rodou reset. A varredura dos JSONs não encontrou cookie, senha, URL PostgreSQL ou token em claro; o relatório registra somente `cookieIssued: true`.

**Limites:** perfil do worker foi provado em caminho sem job, não em mês completo; seus números não demonstram causa de latência. Nenhum mês oficial foi repetido nesta fase porque o diff não muda o algoritmo econômico. Duas abas, dois workers, retry de perda de resposta e recuperação de cópia pertencem às provas anteriores da TASK-024; esta rodada retestou o fluxo `snapshot_v1` afetado e as integrações focais, não repetiu toda a matriz. O perfil possui tempos inclusivos, portanto `uow.body` e `uow.sql` não são somáveis. CI e benchmarks pós-patch econômico ainda cabem ao coordenador. Sem defeito novo de produto reproduzido; a meta de 10 s segue bloqueadora e TASK-024 permanece `EM_ANDAMENTO`, sem aceite de Lucas.

## Gates completos solicitados após o fluxo focal

O diff congelado em worker/UoW/executor justifica regressão completa. Inspecionei `package.json`, `playwright.config.ts` e os after hooks do E2E: os comandos abaixo **não** chamam `db:reset-test` ou `DROP DATABASE`. Execuções seriadas no QA5433, sem outro teste pesado:

| Gate | Resultado |
| --- | --- |
| `qa-run.ps1 npm test` | **38/38 arquivos, 222/222 testes, 150,05 s**, exit 0 |
| `qa-run.ps1 npm run test:e2e` fresh | **18/18**, 7,4 min, exit 0 |
| `qa-run.ps1 npm run test:e2e` reused | **18/18**, 11,9 min, exit 0 |

Os logs integrais permanecem fora do Git em `AppData/Local/FUTEBAS/diagnostico-pool-pc1`; SHA-256 respectivamente `3F82797BF295DE182789E4F8317B76A2A760F078B9C261A5670C0F08F8B168DE`, `D3F37EBA210ED453E2D29A5B43DCC8F71FAA599C72C983064ABC22C9A99D75F5` e `87CFF76FDE2508506621FEF24169130FA0F93BD17F517B9375C93EE169A9F033`. Os arquivos `.exit` locais registram `0`. [Pós suíte](post-full-test-qa.json), [pós E2E fresh](post-e2e-fresh-qa.json) e [pós E2E reused](post-e2e-reused-qa.json): 30 migrations, 0/0/0, fixture ativa e catálogo oficial/base preparada intactos. O caso E2E TASK-017.1 levou 5,1 min no fresh e 9,6 min no reused, majoritariamente em `DELETE FROM accounts WHERE id=ANY($1::uuid[])` do cleanup próprio. Amostras read-only mostraram `IO/DataFileRead` e CPU, sem wait de lock observado. É custo do harness/cascata QA, não medição do avanço mensal; não foi escondido por aumentar timeout ou desligar validações.

## Diagnóstico focal com plano real

Por orientação adicional, executei **uma** prova oficial menor, com as mesmas guardas do QA5433, em [harness adaptado](official-payer-plan-pc-t.mjs). O POST autenticado levou um save descartável até `processing_date=31/01/2027` com data confirmada 30/01; o recurring worker materializou **88.326 obrigações scheduled**, incluindo 78.348 salários, sem chamar a liquidação. Ledger e settled ficaram zero. Em seguida, somente SELECTs receberam `EXPLAIN (ANALYZE, BUFFERS, WAL, FORMAT JSON)`; não houve `EXPLAIN` de escrita. O [resultado integral sanitizado](official-payer-plan-pc-t.json) passou 22/22 checks e limpou a conta própria em 65,531 s, retornando a 0/0/0. [Pós-check](post-official-plan-qa.json) confirma catálogo e migrations; [digest QA dev](qa-dev-after-plan.json) igual ao anterior.

| SELECT real / comparador | Execução PG | Round trip cliente | Linhas reais | Plano, leituras e temp |
| --- | ---: | ---: | ---: | --- |
| `readDuePayerGroups` | 93,834 ms | 96,035 ms | 3.326 grupos | `Seq Scan` de 78.348 obrigações; 3.932 shared reads; **Sort filho** `external merge` 405 blocos temp escritos/404 lidos; Sort raiz `quicksort` em memória |
| CASE antigo, mesmos 16 pagadores | 37,084 ms | 39,513 ms | 382 | `Parallel Seq Scan`; 4.026 shared reads |
| `readDueScoped` atual `UNION ALL`, mesmos 16 pagadores | 1,045 ms | 3,007 ms | 382 | dois `Index Scans`; zero shared reads/temp; IDs, ordem e linhas iguais ao CASE |
| Lookup obrigação por PK global | 0,017 ms | 0,924 ms | 1 | `Index Scan`, zero shared reads |
| Lookup evento de origem | 0,045 ms | 1,837 ms | 1 | `Index Scan`, 1 shared read |
| Lookup outbox de origem | 0,047 ms | 1,297 ms | 1 | `Index Scan`, 1 shared read |

**Interpretação:** o `UNION ALL` melhora estruturalmente a consulta de 16 pagadores; CASE executou primeiro e aqueceu cache, então os tempos não são comparação causal controlada do mundo completo. `readDuePayerGroups` seleciona todos os 3.326 grupos e derrama sort para temp quando há 78.348 obrigações pendentes; o plano estimou 1 linha, compatível com estatística desatualizada após a carga recém-inserida, hipótese ainda não isolada. O SELECT de ledger nesse checkpoint estava vazio, logo **não mede o custo de grupo após liquidações**. Lookups amostrados mostram acesso por índice, mas uma amostra não mede 88.326 validações diferidas/commits. `WAL Bytes` foi zero nos SELECTs. Esta prova não liquidou o mês nem aproxima a meta de 10 s; o bloqueio de desempenho permanece.

`npx eslint` dos scripts `.mjs` desta pasta e `git diff --check` passaram. Evidências históricas rastreadas regravadas pelas suítes foram deixadas ao coordenador para restauração dirigida; nenhum arquivo de produto foi editado pelo QA.

## Controle focal de estatísticas, mesmo save e parâmetros

Repeti uma única materialização menor no QA5433 [com harness próprio](official-payer-analyze-pc-t.mjs), até 88.326 obrigações `scheduled`, sendo 78.348 salários e zero `settled`/ledger. No **mesmo save**, capturei `EXPLAIN (ANALYZE, BUFFERS, WAL, FORMAT JSON)` do mesmo `readDuePayerGroups(account_id, save_id, 31/01/2027)` antes e depois de `ANALYZE save_finance_obligations`. Não analisei entradas: o ledger estava vazio. `ANALYZE` foi aplicado somente à tabela do cluster QA5433. [Planos e estatísticas sanitizados](official-payer-analyze-pc-t.json) têm 22/22 checks, 59,694 s incluindo limpeza própria.

| Medida | Antes de `ANALYZE` | Depois de `ANALYZE` |
| --- | ---: | ---: |
| `pg_class.reltuples` / `pg_stat_all_tables.n_mod_since_analyze` das obrigações | 7.970 / 79.011 | 88.326 / 0 |
| Estimativa do scan de obrigações / real | 1 / 78.348 | 78.454 / 78.348 |
| Estimativa do resultado raiz / real | 1 / 3.326 | 8.833 / 3.326 |
| Agregação de grupos | `GroupAggregate` ordenado; **Sort filho** `external merge`, 3.232 KB em disco | `HashAggregate`; sem sort filho e sem temp |
| Sort raiz de 3.326 grupos | `quicksort`, 351 KB em memória | `quicksort`, 351 KB em memória |
| Blocos compartilhados lidos / hits; temp lidos/escritos | 1.152 / 17.685; 404/405 | 614 / 5.096; 0/0 |
| Execução PostgreSQL / round trip cliente | 97,908 / 99,722 ms | 59,840 / 62,045 ms |

**Inferência delimitada:** as estatísticas estavam defasadas após a carga e o `ANALYZE` melhorou a cardinalidade estimada, alterando o operador de agregação e eliminando o sort em disco nesta consulta. O segundo plano rodou depois do primeiro e recebeu cache aquecido; não atribuo a redução de 38 ms exclusivamente ao `ANALYZE`. O estimador final ainda superestimou grupos (8.833 versus 3.326). Esta prova de SELECT isolado não mede a liquidação, os commits nem o calendário completo, portanto não demonstra a meta de 10 s. O [pós-check QA test](official-payer-analyze-pc-t.json) mostra 0/0/0, 30 migrations e catálogo intacto; [digest QA dev](qa-dev-after-analyze.json) permaneceu igual ao anterior.
