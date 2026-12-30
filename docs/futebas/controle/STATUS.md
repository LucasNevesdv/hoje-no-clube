# Estado do projeto

**TASK-030 em andamento, PC T, 30/12/2026.** O checkpoint `1871dc1` tem CI ordinária verde e revisão parcial do GPT-6.1 Sol. Os diagnósticos de 500 partidas preservaram entradas, sementes, fatos e estados: 5.763,42 → 4.661,57 → 3.332,12 → 3.560,475 ms. A última rodada reduziu o INSERT de saúde para 327,05 ms, mas o total não melhorou; não se declara causa para a variação de outras consultas e commit. C20 continua acima de 1.500 ms e não qualifica navegador/API. A 0093 foi aplicada somente nos QA isolados, com inventários. Prosseguem correções de cópia e do fold disciplinar quadrático. O incidente no teste5432 teve exceção específica autorizada por Lucas e continua documentado. Sem aceite da TASK-030, sem início da TASK-031. [Relatório](../../entregas/TASK-030.md)

**Aceite pessoal da TASK-029 R4 em 30/12/2026.** Lucas aprovou o produto `3ed9200` e o fechamento `07dd706`, autorizando a TASK-030 com revisão independente por GPT-6.1 Sol. [Decisão](../../decisoes/2026-12-30-aceite-task-029-r4.md)

**TASK-029 R4 pronta para revisão de Lucas em 30/12/2026.** GPT-6.3 Astra concluiu a revisão independente do produto `3ed9200` sem bloqueio técnico. Os 69 avanços respeitaram os tetos. O dia frio de 1.663 jogos usou 1.380,5 ms dos 1.500 ms disponíveis. O primeiro preparo oficial, a atualização a partir da 0084 e os saldos dos 3.326 clubes foram conferidos no PC T. [Relatório](../../entregas/TASK-029.md) · [Parecer final](../../entregas/evidencias/TASK-029/r4/revisoes.md)

**TASK-029 R4, passagem de 30/12 no PC T.** O fechamento de julho com dez partidas levou 1.040,5 ms no primeiro clique da candidata `45cd915`. As contas e os lançamentos coincidiram com a R3 nos 3.326 clubes. No primeiro clique com 1.663 partidas em `8d36f59`, a central ficou disponível em 348,5 ms e a projeção confirmada e relida em 1.895,4 ms. O limite combinado é 1.500 ms. [Medições e oráculos](../../entregas/evidencias/TASK-029/r4/finance/benchmarks-c5-c8.md)

**TASK-029 R4 em andamento no PC T, 30/12/2026.** Foram registrados 50 cliques no Chromium da C6. O fechamento de julho com dez jogos chegou a 1.522,1 ms no executor compilado. Na série de estresse, o máximo com 1.663 jogos foi 1.665,3 ms. [Medições, configuração e limites](../../entregas/evidencias/TASK-029/r4/finance/medicoes-c6.md)

**TASK-024 pronta para revisão, 27/12/2026.** Os dois runners mediram 984 avanços, com zero violações nos 952 dias comuns e 32 fechamentos. O pior dia comum foi 736,4 ms e o pior fechamento foi 3.647,0 ms. O Sol aprovou tecnicamente o SHA de produto `8ad75bdf24780aa437b71824ab0571a5cbb161a8` para a passagem à TASK-025. O aceite pessoal de Lucas permanece aberto. [Relatório e capturas](../../entregas/TASK-024.md) · [Parecer independente](../../entregas/evidencias/TASK-024/revisao-sol/rodada-3/parecer.md)

**TASK-026 — PC T, 28/12/2026.** Lucas aprovou pessoalmente o código R4 `4500e726691374be3a983007cd0a01c9b64acad3` e o fechamento `35d7d78`. GPT-6.2 Sol sem bloqueio, Actions #110 e #111 verdes e 122 testes esportivos passaram na retomada. Os três opcionais da TASK-024 ficaram pulados conforme a dispensa por escopo. [Aceite pessoal](../../decisoes/2026-12-28-aceite-task-026.md) · [Relatório](../../entregas/TASK-026.md)

**TASK-027 — correção R4, PC T.** Agenda durável e recuperação verificadas em processos distintos e após restart do PostgreSQL. Os 12 HTTP 500 foram eliminados e os 16 IDs históricos têm prova individual. O GPT-6.2 Sol aprovou tecnicamente o SHA `e0ffac281fefb29b1e30c9170336c8685edf6a37`. Lucas aprovou pessoalmente o fechamento `ee22c4d` em 28/12/2026. [Aceite pessoal](../../decisoes/2026-12-28-aceite-task-027-r4.md) [Relatório](../../entregas/TASK-027.md) · [CI da candidata](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52361524674)

**TASK-029 R3 reaberta no PC T.** A rodada corretiva trata a substituição emergencial de goleiro, a integridade da cronologia compacta, a sensibilidade do motor e a preparação de escalações da IA. A revisão anterior e seus limites permanecem no [relatório da entrega](../../entregas/TASK-029.md).

**Aceite pessoal da TASK-028 R3 em 29/12/2026.** Lucas aprovou o fechamento publicado em `5471729`. [Decisão](../../decisoes/2026-12-29-aceite-task-028-r3.md)

**TASK-028 R3 pronta para revisão em 29/12/2026.** Os quatro achados foram verificados no PC T. O Sol revisou a candidata publicada `6e2ff30`, com CI #130 verde. [Entrega R3](../../entregas/evidencias/TASK-028/r3/validacao.md) · [Parecer](../../entregas/evidencias/TASK-028/r3/parecer-sol-ci.md)

**TASK-028 R3 reaberta em 29/12/2026.** Em andamento a verificação dos adiamentos por período, do formato das partidas, da navegação por alcance e do supervisor de desenvolvimento.

**TASK-028 pronta para revisão, PC T, 28/12/2026.** Calendário, classificação, competições e ficha navegáveis com a agenda real do save. As duas suítes locais de navegador passaram 46 cenários, com zero 5xx inesperado. Os piores tempos oficiais foram 607 ms no dia comum, 3,307 s no fechamento e 463,1 ms na virada civil. O GPT-6.2 Sol emitiu parecer favorável para `5ced10b809d818a9ef12ad72e183f67512a98b24` e a CI #126 passou no mesmo SHA. TASK-027 aprovada, TASK-028 aguarda aceite pessoal e TASK-029 permanece não iniciada. [Relatório](../../entregas/TASK-028.md) · [Parecer](../../entregas/evidencias/TASK-028/sol-rodada2.md)

### Ensaios anteriores

**Checkpoint atual da TASK-024 (PC 2, 27/12/2026):** o candidato de financeiro IA compacto por clube/competência e livro individual do clube gerido completou seis séries oficiais no Chromium e PostgreSQL QA: três anuais e três cruzadas, 369 avanços, zero violações dos tetos de 1,5 s para dia comum e 10 s para fechamento legítimo. Piores tempos: dia comum 1.230 ms, toque 1.382 ms e fechamento 8.141 ms. Cada série reconciliou duas competências de 3.325 clubes IA e removeu sua conta/save/job descartáveis. Duas séries adicionais após reiniciar os serviços passaram 123/123. Integrações focadas 26/26, oráculo oficial 1/1, suíte completa 313/313, E2E padrão 18/18, cenário dedicado de recuperação 1/1, lint, typecheck, arquitetura e build passaram. Os dois cenários opt-in foram executados separadamente; a fixture do banco de teste foi restaurada. Publicação, CI e revisão formal GPT-6.2 Sol estão pendentes. O excesso de 1.554 ms em um ensaio anterior foi mantido como evidência do observador que aguardava uma barra transitória; seis séries completas foram repetidas após corrigir essa medição. TASK-024 `EM_ANDAMENTO`, sem aceite de Lucas; TASK-025 `NAO_INICIADA`. [Relatório e dados brutos](../../entregas/TASK-024.md).

**Checkpoint mais recente da TASK-024 (PC 2, 26/12/2026):** Lucas autorizou protótipo de preparação financeira antes do vencimento; [decisão e pesquisa](../../decisoes/2026-12-26-task024-prototipo-preparacao-financeira.md). A contagem incremental dos detalhes IA (0057) e as guardas de runtime/contador (0058) passaram 15 testes PostgreSQL focados; o ensaio oficial anual após 0057 registrou 60 avanços, dois dias comuns acima de 1,5 s (1.596 e 1.900 ms) e fechamentos de 27.929/30.208 ms. A suíte integral anterior às novas migrations passou 56 arquivos/301 testes. A medição atual continua fora dos dois tetos; a arquitetura de pendência/publicação segue em protótipo, sem aceite técnico ou push. TASK-024 `EM_ANDAMENTO`, TASK-025 `NAO_INICIADA`. [Relatório](../../entregas/TASK-024.md).

**Checkpoint vigente da TASK-024 (PC 2, 26/12/2026):** o candidato com detalhe individual imutável foi medido no caminho real `npm run dev` → Chromium → PostgreSQL QA com 3.326 clubes. Nas séries definitivas, anual de 60 avanços e cruzada de 63, os piores dias comuns foram 1.217/1.252 ms; os fechamentos, 28.643/32.264 ms e 29.306/29.129 ms. O maior fechamento observado em todas as séries foi 46.575 ms; o teto mensal segue reprovado. A leitura de identidades por grupo reduziu a etapa SQL de 4.029 para 3,4 ms em 22/07. Os dois modelos preservam origens de mês divergente, e a aba observadora acompanhou dois avanços sem reload. O fast path sem detalhes foi rejeitado na revisão GPT-6.2 Sol e revertido. Recibos antigos, conflito permanente no dia atômico, grupo legado sem detalhes e cópia exata acima de 2^53 foram corrigidos. A suíte integral anterior passou 56 arquivos/299 testes; testes focados após a última revisão passaram 34/34. As provas oficiais de navegador tiveram limite diagnóstico ampliado para recolher todos os dados, sem aceite do desempenho. TASK-024 `EM_ANDAMENTO`, sem aceite nem publicação; TASK-025 `NAO_INICIADA`. [Relatório](../../entregas/TASK-024.md).

**Atualização vigente da TASK-024 (PC 2, 26/12/2026):** os gates de desempenho agora são 1.500 ms para cada dia comum, incluindo toque, e 10.000 ms somente para a virada mensal realmente processada. O baseline oficial anterior do PC 2 não atende: houve avanço comum de até 19.058 ms em 30→31/01, enquanto a virada 31/01→01/02 ficou em 6.874 ms; a classificação antiga também tratava o último dia do mês como fechamento, e está sendo corrigida. No caminho normal do navegador, um clique produziu dois POSTs 409 e nenhum job; o retry genérico do cliente e a corrida com revisão financeira estão sob correção. O teste HTTP/worker focado já passou pelas provas snapshot_v1 e catalog_base_v2 e pela conciliação; ainda falhou no setup do cenário de corrida porque o primeiro lote real de recorrência só moveu o cursor, sem obrigações nem revisão. O teardown comprovou limpeza das contas/saves/jobs próprios, remoção da fixture sintética e preservação do catálogo oficial ativo. Os critérios de 1,5 s, séries completas, regressão integral e auditoria independente seguem pendentes. TASK-024 `EM_ANDAMENTO`, sem aceite; TASK-025 `NAO_INICIADA`.

**Atualização vigente da TASK-024 (PC T, 23/12/2026):** QA isolado `127.0.0.1:5434`, cluster `7722108184948354668`, migration 0053 e catálogo oficial intactos. Três séries anuais e quatro cruzadas mediram 432 avanços; todos ficaram abaixo de 10 s (máximo 9,265 s). Quatro séries cruzadas passaram após corrigir o tratamento do conflito `career_changed`; extrato, conciliação, capturas e pós-flight verificados. Sete testes focados, typecheck, lint integral, arquitetura e build passaram. O [relatório final de desempenho](../../entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/c5-performance-final-2026-12-23.md) registra medições. Commit/push e Actions deste checkpoint pendentes. TASK-024 está `PRONTA_PARA_REVISAO`, sem aceite de Lucas; TASK-025 segue `NAO_INICIADA`.

**Atualização vigente da TASK-024 (PC T, 21/12/2026):** checkout sincronizado por fast-forward ao HEAD remoto `fee6c4bf2d426a28282cbd7cefd396d019458818`. Migrations publicadas até 0030 aplicadas incrementalmente; originais 5432, duas cópias de recuperação e save protegido no QA dev 5433 preservados. Baseline oficial nesta máquina, com worker real: anual 209,988 s e cruzado 236,819 s até carreira pronta; ambos reconciliaram 88.326 obrigações, 176.652 partidas contábeis e 3.326 clubes. Perfil QA mostrou 89.350 chamadas da validação diferida de obrigação e 21–37 s de tempo próprio em amostras parciais, antes da liquidação completa. Nenhum patch econômico foi aplicado; instrumento opt-in, guardas e diagnóstico aguardam gates/CI deste checkpoint. A meta de 10 s não foi atingida. TASK-024 `EM_ANDAMENTO`, sem aceite técnico/visual; TASK-025 `NAO_INICIADA`. [Relatório e evidências](../../entregas/TASK-024.md#otimização-sistêmica--pc-t-21122026).

**Atualização vigente da TASK-024 (PC 2, 19/12/2026):** correção focal em `readDueScoped` separou pagáveis e recebíveis entre clubes via `UNION ALL`. Contra CASE antigo, o catálogo oficial retornou os mesmos 382 IDs/ordem; EXPLAIN mudou `Parallel Seq Scan` (126,136 ms; 3.743 reads) para dois `Index Scans` (4,244 ms; 0 reads), tempos direcionais por cache aquecido. Benchmarks oficiais reconciliados: anual worker/save 401,431/404,877 s; cruzado 497,809/502,392 s (Vitest 595,18 s, perto do timeout). Ambos liquidaram 88.326 obrigações, 176.652 lançamentos com soma zero e reconciliaram 3.326 clubes; QA pós-caso 0/0/0 e catálogo intacto. `pg_stat_statements` indisponível. A carreira ainda leva minutos; meta de 10 s não atingida. Commit `7934411a50bc02f81137aa1967341fdb1ea69499` publicado; [Actions #72 verde](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/50519705589). TASK-024 `EM_ANDAMENTO`, sem aceite; TASK-025 `NAO_INICIADA`. [Relatório e evidências](../../entregas/TASK-024.md#correção-focal-de-leitura-financeira-e-benchmarks-oficiais--pc-2-19122026).

TASK-017 (entrega funcional de elenco e ficha) e TASK-018.1 receberam aceite explícito de Lucas em 13/12/2026. Os aceites anteriores permanecem registrados. TASK-019 APROVADA tecnicamente por Lucas em 13/12/2026 no commit 5ba5c5cca65cc9369b98eef4f3ea3ce0f59e4103; TASK-019.1 APROVADA tecnicamente por Lucas em 14/12/2026 no commit f228cceacdaa6b733fc8478641e26306a5d7b573, com aceite visual ainda pendente. TASK-020 APROVADA tecnicamente por Lucas em 14/12/2026 no commit 1e7b4b3363b2d6a5859d65998e28c36a14d4733b; registro em docs/decisoes/2026-12-14-aceite-tecnico-task-020.md. QA-24–29 e a integridade evento/recibo foram corrigidos com E2E 17/17 em banco novo e reutilizado. A revisão independente PC 2 reproduziu e corrigiu QA-47/48/49 na TASK-021; lint, typecheck, arquitetura, build e 27 arquivos/113 testes passaram. O E2E final4 passou 17/17 sem falhas/pulos em banco novo (9,2 min) e reutilizado (8,3 min). A revalidação PC 2 em Node 26.14.0/npm 11.21.3 passou o Vitest 27/113 e E2E final 17/17 (5,3 min), zero pulos; após um ERR_ABORTED transitório na primeira tentativa, o retry focal e a suíte integral repetida passaram. A carreira pessoal do Novorizontino e os três saves locais foram preservados; o banco de teste original de 26 contas/52 saves também foi restaurado e migrado. Naquele checkpoint PC 2, TASK-021 estava PRONTA_PARA_REVISAO, com relatório e evidências em docs/entregas/TASK-021.md e docs/entregas/evidencias/TASK-021/; seu aceite permanecia em aberto. Os 16 achados dos outros lotes seguem pendentes. Naquele checkpoint, TASK-022 e as seguintes ainda não haviam sido iniciadas. A diretriz QA permanente está em AGENTS.md e no protocolo versionado; o controle está em QA-757b3dc.md. O guia visual geral permanece aguardando aceite visual.

**Atualização PC 1, 15/12/2026:** a investigação forense do HTTP 500/timeout do pool não reproduziu a falha nem comprovou sua causa. A execução fresh do diagnóstico falhou apenas no teardown próprio; reused passou. O incidente permanece pendente e o estado técnico da TASK-021 naquele checkpoint voltou a `EM_ANDAMENTO`, sem aceite de Lucas. [Relatório e evidências](../../entregas/evidencias/TASK-021/diagnostico-pool-pc1/resultado.md). Os bancos originais e o catálogo oficial do PC 1 foram preservados; TASK-022 segue `NAO_INICIADA`.

**Atualização CI e diagnóstico orientado, 15/12/2026:** a execução Actions #49 falhou no lint dos scripts de evidência; a correção foi publicada em `2b723d46fb37c2db6cef61677177d186cf7af350` e a [execução #50](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/49609926524) passou lint, typecheck, arquitetura, 113 testes Vitest, 17 E2E, limpeza e build. No cluster QA isolado 5433, controle, fresh e reused com telemetria temporária não reproduziram o HTTP 500. Uma falha de asserção imediata do harness no primeiro reused foi corrigida e confirmada; nenhuma correção de produto foi justificada. A instrumentação foi removida; os bancos originais 5432 e suas duas cópias de recuperação foram preservados. [Relatório B2](../../entregas/evidencias/TASK-021/diagnostico-pool-pc1/qa-tester-b2.md) e [incidente aberto](../../entregas/evidencias/TASK-021/diagnostico-pool-pc1/incidente-http500.md). **Estado naquele checkpoint: TASK-021 `EM_ANDAMENTO`, sem aceite; TASK-022 `NAO_INICIADA`.**

**Aceite técnico da TASK-021, 15/12/2026:** Lucas autorizou expressamente o aceite se a validação funcional final passasse sem defeito bloqueante. No QA isolado, [14/14 fluxos](../../entregas/evidencias/TASK-021/final-pc1/qa-report.md) passaram, incluindo dois formatos de save, duas abas, persistência de escalação e navegação com worker `running`; zero HTTP 500. Os dois avisos de console eram `401` esperados de `/auth/session` sem login. A [CI #51](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/49617055515) passou 113 Vitest, 17 E2E e todos os checks. O incidente `INC-TASK021-POOL-001` passa a `HISTORICO_NAO_REPRODUZIDO_MONITORADO`, **sem causa histórica comprovada nem correção causal declarada**. Bancos originais e cópias de recuperação preservados; QA voltou a zero contas/saves/cópias. [Decisão de aceite](../../decisoes/2026-12-15-aceite-tecnico-task-021.md). Naquele momento: **TASK-021 `APROVADA`**; TASK-022 autorizada e iniciada; TASK-023 `NAO_INICIADA`.

| Task | Estado | Evidência | Aceite Lucas |
|---|---|---|---|
| TASK-001 | APROVADA | docs/entregas/TASK-001.md; docs/decisoes/2026-12-07-aceite-task-001.md | Aprovada por Lucas em 07/12/2026 |
| TASK-002 | APROVADA | docs/adr/0001-arquitetura-e-contratos.md; docs/decisoes/TASK-002-D01-D12.md; docs/decisoes/2026-12-07-aceite-task-002.md; docs/entregas/TASK-002.md | Aprovada por Lucas em 07/12/2026 |
| TASK-003 | APROVADA | docs/entregas/TASK-003.md; docs/decisoes/2026-12-07-aceite-task-003.md | Aprovada por Lucas em 07/12/2026 |
| TASK-004 | APROVADA | docs/entregas/TASK-004.md; docs/decisoes/2026-12-09-aceite-task-004.md | Aprovada por Lucas em 09/12/2026 |
| TASK-005 | APROVADA | docs/entregas/TASK-005.md; docs/decisoes/2026-12-09-aceite-task-005.md | Aprovada por Lucas em 09/12/2026 |
| TASK-006 | APROVADA | docs/entregas/TASK-006.md; docs/decisoes/2026-12-09-aceite-task-006-e-diretriz-identidades.md | Aprovada por Lucas em 09/12/2026 |
| TASK-007 | APROVADA | docs/entregas/TASK-007.md; docs/decisoes/2026-12-10-aceite-task-007.md | Aprovada por Lucas em 10/12/2026 |
| TASK-008 | APROVADA | docs/entregas/TASK-008.md; docs/decisoes/2026-12-10-aceite-task-008.md | Aprovada por Lucas em 10/12/2026 |
| TASK-009 | APROVADA | docs/entregas/TASK-009.md; docs/decisoes/2026-12-10-aceite-task-009.md | Aprovada por Lucas em 10/12/2026 |
| TASK-010 | APROVADA | docs/entregas/TASK-010.md; docs/decisoes/2026-12-10-aceite-task-010.md | Aprovada por Lucas em 10/12/2026 |
| TASK-011 | APROVADA | docs/entregas/TASK-011.md; docs/decisoes/2026-12-10-aceite-task-011.md | Aprovada por Lucas em 10/12/2026 |
| TASK-012 | APROVADA | docs/entregas/TASK-012.md; docs/entregas/TASK-012-complemento-calendario.md | Aceite autorizado no roteiro do PC 2, critérios verificados em 11/12/2026 |
| TASK-013 | APROVADA | docs/entregas/TASK-013.md; docs/recuperacao-save.md; docs/decisoes/2026-12-11-aceite-task-013.md | Aprovada por Lucas em 11/12/2026 |
| TASK-014 | APROVADA | docs/entregas/TASK-014.md; docs/decisoes/2026-12-11-aceite-task-014.md | Aprovada por Lucas em 11/12/2026 |
| TASK-015 | APROVADA | docs/entregas/TASK-015.md; docs/decisoes/2026-12-11-aceite-tecnico-task-015.md; data/catalog/alignments/README.md | Aceite técnico de Lucas em 11/12/2026; aceite visual aguarda Lucas |
| TASK-016 | APROVADA | docs/entregas/TASK-016.md; docs/decisoes/2026-12-11-aceite-task-016.md | Aprovada por Lucas em 11/12/2026 |
| TASK-017 | APROVADA | docs/entregas/TASK-017.md | Aceite funcional/técnico de Lucas em 13/12/2026 |
| TASK-017.1 | APROVADA | [Entrega e evidências](../../entregas/TASK-017.1.md); [Aceite técnico](../../decisoes/2026-12-12-aceite-task-017.1-e-diretrizes-task-018.md) | Aceite técnico de Lucas em 12/12/2026 |
| TASK-018 | APROVADA | [Relatório e revisão](../../entregas/TASK-018.md); [aceite técnico](../../decisoes/2026-12-13-aceite-task-018-e-retratos.md) | Aceite técnico de Lucas em 13/12/2026 |
| TASK-018.1 | APROVADA | [Relatório, retratos e capturas](../../entregas/TASK-018.1.md) | Aceite funcional/técnico de Lucas em 13/12/2026 |
| TASK-019 | APROVADA | [Relatório e capturas](../../entregas/TASK-019.md); [aceite técnico](../../decisoes/2026-12-13-aceite-task-019-e-autorizacao-task-020.md) | Aprovada por Lucas em 13/12/2026 no commit 5ba5c5c |
| TASK-019.1 | APROVADA | [Aceite técnico](../../decisoes/2026-12-14-aceite-tecnico-task-019.1.md); [relatório e capturas](../../entregas/TASK-019.1.md); [controle QA 757b3dc](QA-757b3dc.md) | Aceite técnico de Lucas em 14/12/2026; aceite visual em aberto |
| TASK-020 | APROVADA | [Relatório e evidências](../../entregas/TASK-020.md); [aceite técnico](../../decisoes/2026-12-14-aceite-tecnico-task-020.md) | Aceite técnico de Lucas em 14/12/2026 no commit 1e7b4b3 |
| TASK-021 | APROVADA | [Relatório](../../entregas/TASK-021.md); [validação final](../../entregas/evidencias/TASK-021/final-pc1/qa-report.md); [aceite técnico](../../decisoes/2026-12-15-aceite-tecnico-task-021.md) | Lucas autorizou o aceite técnico; incidente histórico monitorado, causa indeterminada |
| TASK-022 | APROVADA | [Relatório e evidências](../../entregas/TASK-022.md) | Aceite técnico explícito de Lucas no pedido da TASK-023; visual em aberto |
| TASK-023 | APROVADA | [Relatório e evidências](../../entregas/TASK-023.md); [aceite técnico](../../decisoes/2026-12-16-aceite-tecnico-task-023.md) | Aceite técnico explícito de Lucas no pedido da TASK-024; visual em aberto |
| TASK-024 | APROVADA | [Relatório e evidências](../../entregas/TASK-024.md); [aceite de Lucas](../../decisoes/2026-12-28-aceite-task-024.md) | Aceite pessoal de Lucas em 28/12/2026 para `8ad75bdf24780aa437b71824ab0571a5cbb161a8`; revisão técnica favorável do Sol. |
| TASK-025 | APROVADA | [Relatório e parecer](../../entregas/TASK-025.md); [aceite de Lucas](../../decisoes/2026-12-28-aceite-task-025.md) | Aceite pessoal de Lucas em 28/12/2026 para `df0de65f805661829eb17d819887d630369c0e19`; revisão técnica favorável do Sol. |
| TASK-026 | APROVADA | [Relatório](../../entregas/TASK-026.md) · [Parecer R4](../../entregas/evidencias/TASK-026/revisao-sol/sol-r4.md) · [Aceite de Lucas](../../decisoes/2026-12-28-aceite-task-026.md) | Aceite pessoal em 28/12/2026 para o código `4500e72` e o fechamento `35d7d78`, Actions #110 e #111 verdes. |
| TASK-027 | APROVADA | [Relatório](../../entregas/TASK-027.md) · [Matriz R4](../../entregas/evidencias/TASK-027/r4/qa16.json) · [Parecer R4](../../entregas/evidencias/TASK-027/r4/sol-r4.md) | [Aceite pessoal de Lucas em 28/12/2026](../../decisoes/2026-12-28-aceite-task-027-r4.md) |
| TASK-028 | APROVADA | [Relatório R3](../../entregas/evidencias/TASK-028/r3/validacao.md) · [Sol](../../entregas/evidencias/TASK-028/r3/parecer-sol-ci.md) · [Actions #130](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52510540570) | [Aceite pessoal de Lucas em 29/12/2026](../../decisoes/2026-12-29-aceite-task-028-r3.md). |
| TASK-029 | APROVADA | [Relatório](../../entregas/TASK-029.md) | R4 no PC T. Produto 3ed9200 e fechamento 07dd706 aprovados por Lucas em 30/12/2026. |
| TASK-030 | EM_ANDAMENTO | [Relatório](../../entregas/TASK-030.md) | Autorizada em 30/12/2026. Saúde, disciplina D01 e integração do motor. Revisão por GPT-6.1 Sol. |
| TASK-031 | NAO_INICIADA | — | — |
| TASK-032 | NAO_INICIADA | — | — |
| TASK-033 | NAO_INICIADA | — | — |
| TASK-034 | NAO_INICIADA | — | — |
| TASK-035 | NAO_INICIADA | — | — |
| TASK-036 | NAO_INICIADA | — | — |
| TASK-037 | NAO_INICIADA | — | — |
| TASK-038 | NAO_INICIADA | — | — |
| TASK-039 | NAO_INICIADA | — | — |
| TASK-040 | NAO_INICIADA | — | — |
| TASK-041 | NAO_INICIADA | — | — |
| TASK-042 | NAO_INICIADA | — | — |
| TASK-043 | NAO_INICIADA | — | — |
| TASK-044 | NAO_INICIADA | — | — |
| TASK-045 | NAO_INICIADA | — | — |
| TASK-046 | NAO_INICIADA | — | — |
| TASK-047 | NAO_INICIADA | — | — |
| TASK-048 | NAO_INICIADA | — | — |
| TASK-049 | NAO_INICIADA | — | — |
| TASK-050 | NAO_INICIADA | — | — |
| TASK-051 | NAO_INICIADA | — | — |
| TASK-052 | NAO_INICIADA | — | — |
| TASK-053 | NAO_INICIADA | — | — |
| TASK-054 | NAO_INICIADA | — | — |
| TASK-055 | NAO_INICIADA | — | — |
| TASK-056 | NAO_INICIADA | — | — |
| TASK-057 | NAO_INICIADA | — | — |
| TASK-058 | NAO_INICIADA | — | — |
| TASK-059 | NAO_INICIADA | — | — |
| TASK-060 | NAO_INICIADA | — | — |
| TASK-061 | NAO_INICIADA | — | — |
| TASK-062 | NAO_INICIADA | — | — |
| TASK-063 | NAO_INICIADA | — | — |
| TASK-064 | NAO_INICIADA | — | — |
| TASK-065 | NAO_INICIADA | — | — |
| TASK-066 | NAO_INICIADA | — | — |
| TASK-067 | NAO_INICIADA | — | — |
| TASK-068 | NAO_INICIADA | — | — |
| TASK-069 | NAO_INICIADA | — | — |
| TASK-070 | NAO_INICIADA | — | — |
| TASK-071 | NAO_INICIADA | — | — |
| TASK-072 | NAO_INICIADA | — | — |
| TASK-073 | NAO_INICIADA | — | — |
| TASK-074 | NAO_INICIADA | — | — |
| TASK-075 | NAO_INICIADA | — | — |
| TASK-076 | NAO_INICIADA | — | — |
| DAT-001 | NAO_INICIADA | — | — |
| DAT-002 | NAO_INICIADA | — | — |
| DAT-003 | NAO_INICIADA | — | — |
| DAT-004 | NAO_INICIADA | — | — |
| DAT-005 | NAO_INICIADA | — | — |
| DAT-006 | NAO_INICIADA | — | — |
| DAT-007 | NAO_INICIADA | — | — |
| DAT-008 | NAO_INICIADA | — | — |
| DAT-009 | NAO_INICIADA | — | — |
| DAT-010 | NAO_INICIADA | — | — |
| DAT-011 | NAO_INICIADA | — | — |
| DAT-012 | NAO_INICIADA | — | — |
| DAT-013 | NAO_INICIADA | — | — |
| DAT-014 | NAO_INICIADA | — | — |
| DAT-015 | NAO_INICIADA | — | — |
| DAT-016 | NAO_INICIADA | — | — |
| DAT-017 | NAO_INICIADA | — | — |
| DAT-018 | NAO_INICIADA | — | — |
| DAT-019 | NAO_INICIADA | — | — |
| DAT-020 | NAO_INICIADA | — | — |
| DAT-021 | NAO_INICIADA | — | — |
| DAT-022 | NAO_INICIADA | — | — |
| DAT-023 | NAO_INICIADA | — | — |
| DAT-024 | NAO_INICIADA | — | — |
| DAT-025 | NAO_INICIADA | — | — |
| DAT-026 | NAO_INICIADA | — | — |
| DAT-027 | NAO_INICIADA | — | — |
| DAT-028 | NAO_INICIADA | — | — |
| DAT-029 | NAO_INICIADA | — | — |
| DAT-030 | NAO_INICIADA | — | — |
| DAT-031 | NAO_INICIADA | — | — |
| DAT-032 | NAO_INICIADA | — | — |
| DAT-033 | NAO_INICIADA | — | — |
| DAT-034 | NAO_INICIADA | — | — |
| DAT-035 | NAO_INICIADA | — | — |
| DAT-036 | NAO_INICIADA | — | — |
| DAT-037 | NAO_INICIADA | — | — |
| DAT-038 | NAO_INICIADA | — | — |
| DAT-039 | NAO_INICIADA | — | — |
| DAT-040 | NAO_INICIADA | — | — |
| DAT-041 | NAO_INICIADA | — | — |
| DAT-042 | NAO_INICIADA | — | — |
| DAT-043 | NAO_INICIADA | — | — |
| DAT-044 | NAO_INICIADA | — | — |
| DAT-045 | NAO_INICIADA | — | — |
| DAT-046 | NAO_INICIADA | — | — |
| DAT-047 | NAO_INICIADA | — | — |
| DAT-048 | NAO_INICIADA | — | — |
| DAT-049 | NAO_INICIADA | — | — |
| DAT-050 | NAO_INICIADA | — | — |
| DAT-051 | NAO_INICIADA | — | — |
| DAT-052 | NAO_INICIADA | — | — |
| DAT-053 | NAO_INICIADA | — | — |
| DAT-054 | NAO_INICIADA | — | — |
| DAT-055 | NAO_INICIADA | — | — |
| DAT-056 | NAO_INICIADA | — | — |
| DAT-057 | NAO_INICIADA | — | — |
| DAT-058 | NAO_INICIADA | — | — |
| DAT-059 | NAO_INICIADA | — | — |
| DAT-060 | NAO_INICIADA | — | — |
| DAT-061 | NAO_INICIADA | — | — |
| DAT-062 | NAO_INICIADA | — | — |
| DAT-063 | NAO_INICIADA | — | — |
| DAT-064 | NAO_INICIADA | — | — |
| DAT-065 | NAO_INICIADA | — | — |
| DAT-066 | NAO_INICIADA | — | — |
| DAT-067 | NAO_INICIADA | — | — |
| DAT-068 | NAO_INICIADA | — | — |
| DAT-069 | NAO_INICIADA | — | — |
| DAT-070 | NAO_INICIADA | — | — |
| DAT-071 | NAO_INICIADA | — | — |
| DAT-072 | NAO_INICIADA | — | — |
| DAT-073 | NAO_INICIADA | — | — |
| DAT-074 | NAO_INICIADA | — | — |
| DAT-075 | NAO_INICIADA | — | — |
| DAT-076 | NAO_INICIADA | — | — |
| DAT-077 | NAO_INICIADA | — | — |
| DAT-078 | NAO_INICIADA | — | — |
| DAT-079 | NAO_INICIADA | — | — |
| DAT-080 | NAO_INICIADA | — | — |
| DAT-081 | NAO_INICIADA | — | — |
| DAT-082 | NAO_INICIADA | — | — |
| DAT-083 | NAO_INICIADA | — | — |
| DAT-084 | NAO_INICIADA | — | — |
| DAT-085 | NAO_INICIADA | — | — |
| DAT-086 | NAO_INICIADA | — | — |
| DAT-087 | NAO_INICIADA | — | — |
| DAT-088 | NAO_INICIADA | — | — |
| DAT-089 | NAO_INICIADA | — | — |
| DAT-090 | NAO_INICIADA | — | — |
| DAT-091 | NAO_INICIADA | — | — |
| DAT-092 | NAO_INICIADA | — | — |
| DAT-093 | NAO_INICIADA | — | — |
| DAT-094 | NAO_INICIADA | — | — |
| DAT-095 | NAO_INICIADA | — | — |
| DAT-096 | NAO_INICIADA | — | — |
| CON-001 | NAO_INICIADA | — | — |
| CON-002 | NAO_INICIADA | — | — |
| CON-003 | NAO_INICIADA | — | — |
| CON-004 | NAO_INICIADA | — | — |
| CON-005 | NAO_INICIADA | — | — |
| CON-006 | NAO_INICIADA | — | — |
| CON-007 | NAO_INICIADA | — | — |

**Checkpoint anterior, 16/12/2026:** TASK-022 estava `PRONTA_PARA_REVISAO`; a correção do lote vazio foi publicada em `66ec1ca19e4d854d834b47c438abc68bd75b8232` com CI #56 aprovado. O aceite técnico posterior está registrado abaixo.

**Checkpoint anterior à revisão:** TASK-022 `APROVADA` tecnicamente por autorização explícita de Lucas. TASK-023 estava `PRONTA_PARA_REVISAO`, [relatório](../../entregas/TASK-023.md), código em `7f6f946ec32c53c60baf6ff46ce7bfd14ce1d68a`, Actions #58 aprovado (126 testes / 18 E2E). Esse resultado não comprovou os quatro critérios financeiros da revisão posterior. Aceites técnico da TASK-023 e visual permanecem em aberto; TASK-024 `NAO_INICIADA`.

**Revisão TASK-023 de 16/12/2026:** PRONTA_PARA_REVISAO, FIN-023-01 a 04 e quatro combinações adicionais corrigidas. Revisor e QA sem bloqueador nas provas executadas; 34 arquivos / 176 testes, E2E integral 18/18 em banco novo e reutilizado, lint/tipos/arquitetura/build passaram. Catálogo oficial: pior Continuar→central 509,67ms; financeiro 283,97ms; consulta indexada de 22 atletas. Preparação única 48min28,402s e reuso persistido documentados, sem atribuir causa não comprovada. Código publicado em `047772b8d0bf6e85415803eba694d66e316611bb`, [Actions #60 aprovado](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/49719441207). O fechamento documental preserva esse produto e tem seu SHA/Actions final conferido na entrega. TASK-022 APROVADA; TASK-024 NAO_INICIADA; aceites técnico da TASK-023 e visual abertos.

**Retomada no PC T, 16/12/2026:** `homologação` foi sincronizada por fast-forward ao HEAD `02d8a0f401971aa5f56a55a99c15f13319285745`, cujo [workflow #61](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/49720532241) passou. Lucas autorizou expressamente o [aceite técnico da TASK-023](../../decisoes/2026-12-16-aceite-tecnico-task-023.md), sem aceite visual. A [preparação local](../../entregas/evidencias/TASK-024/preparacao-pc-t.md) identificou e preservou os clusters originais na porta 5432 e QA isolado na porta 5433; migrations incrementais 0025–0027 foram aplicadas, e o catálogo oficial preparado foi reutilizado. TASK-023 `APROVADA`; TASK-024 `EM_ANDAMENTO`, sem aceite; TASK-025 `NAO_INICIADA`.

**Fechamento técnico TASK-024, 16/12/2026:** implementação e evidências no [relatório](../../entregas/TASK-024.md), 219/219 testes locais, 18/18 E2E Chromium, prova oficial opt-in 1/1, lint/tipos/arquitetura/build e [Actions #62 do commit de produto `fc783ab`](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/49842302222) aprovados. Migrations 0028–0029 aplicadas incrementalmente; catálogos, saves e duas cópias originais preservados. [Revisor independente](../../entregas/evidencias/TASK-024/parecer-revisor.md): não bloqueia com ressalvas. TASK-024 `PRONTA_PARA_REVISAO`, **sem aceite de Lucas**; TASK-025 `NAO_INICIADA`. O commit documental final será conferido em CI separada.
