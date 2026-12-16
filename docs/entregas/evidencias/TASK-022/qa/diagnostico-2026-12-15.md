# TASK-022 — Diagnóstico QA e checkpoint de retomada

## Baseline e banco

- SHA inicial: `40576abf79ce242ddc7efd7594d585511e60895e`.
- Testes no cluster QA PostgreSQL 18.6, loopback 5433; nunca usar os bancos preservados em 5432.
- Na retomada, o coordenador informou que o banco QA tinha 5 contas, 12 saves, 27 obrigações e 21 transações. Esse estado foi preservado; não houve reset.
- Nenhuma credencial, conteúdo de `.env`, cookie ou dump foi lido ou registrado.

## Reprodução confirmada

Com Node 26.14.0, a execução focal de `finance-ledger.integration.test.ts` completou o setup e falhou nos dois cenários de cópia de recovery. Ambos retornaram `FINANCE_RECURRING_BATCH_EVENT_INVALID` e `FINANCE_RECURRING_PROGRESS_INVALID`. A causa estava no conjunto incompleto de IDs de clube usado pela validação da recuperação de `catalog_base_v2`.

## Hipóteses investigadas e ajuste

- O risco de `recurringInputs` usar clube e salário originais em `catalog_base_v2` foi confirmado pela comparação com o caminho efetivo de leitura do elenco. A consulta foi ajustada para projetar `current_club_id`, incluir estados de contrato, selecionar o elenco original completo para o sorteio inicial e emitir novos salários apenas por termos datados.
- Override de clube ausente continua significando clube original. `club_override_present=true` com `club_id=NULL` permanece remoção explícita. Overrides ativos sem termo datado e releases sem corte explícito continuam bloqueados por diagnóstico.
- Staff sem `save_finance_salary_terms` não produz obrigação salarial, pois o worker só inclui termos efetivos dessa tabela.
- Para recuperação, a lista de referências agora deriva também de cursores de progresso e do payload do evento; cada ID continua passando pelo join ao catálogo da mesma versão. Um lote concluído não carrega cursor de retomada; um lote incompleto persiste a abertura dos clubes processados na mesma transação.

## Resultados dos comandos

| Comando/execução | Resultado observado |
|---|---|
| Node 24 + integração financeira | Não alcançou os casos: worker filho falhou em `uv_os_get_passwd returned ENOMEM`; dois testes ficaram pulados pelo teardown precoce. |
| Node 26, `finance-ledger.integration.test.ts` antes do fix | Reproduziu 2 falhas de recovery pelos diagnósticos acima. |
| Node 26, `finance-recurring-contracts.test.ts` antes do novo caso | 1 arquivo, 5 testes passaram. |
| Typecheck após primeira alteração | Processo iniciou; resultado final não confirmado após interrupção. |
| Finance integration após ajuste intermediário de aberturas | 2 asserções falharam porque o worker criava aberturas para todos os clubes de lotes concluídos; o código foi revisto para não fazê-lo. |
| Finance integration após a revisão | Interrompida pelo host antes do sumário; não aprovada. |
| Migration integration / prepared-world integration após correção | Não executadas. |

## Atualizacao apos revisao independente (2026-12-15)

- A revisao inferiu dois riscos S1, sem executar PostgreSQL: `co.years_remaining` era usado para reconstituir o termo salarial inicial; e um `club_override_present=true` sem linha contratual correspondente poderia continuar gerando salario no clube original.
- O patch separa duracao inicial (sorteio estavel por seed/elenco original) de termos datados. Tambem bloqueia qualquer divergencia efetiva de clube sem override contratual coerente e data efetiva comprovada. Ativo exige termo no clube efetivo; liberado exige corte.
- Revalidacao read-only anterior ao teste: system identifier `7719628721548576588`, PostgreSQL 18.6, DB QA `gestor_futebol_test`, marker `futebas:task-004:test`, owner `futebas_migrator`. Contagens iniciais: 5 contas, 12 saves, 27 obrigacoes, 21 transacoes. Nenhum reset foi feito.
- `finance-ledger.integration.test.ts` com o filtro `preserves initial payroll through renewal and blocks undated club changes`: 1 passou e 2 ficaram filtrados. A prova confirma no catalog_base_v2 24 parcelas iniciais e 12 parcelas do termo no clube destino; a liberacao termina em junho; estados de liberacao ou transferencia sem override contratual nao geram folha nem avancam progresso; depois da reparacao datada, o worker retoma com rateio de centavos correto. O snapshot_v1 apresenta as mesmas 24 parcelas iniciais sem override.
- Primeira tentativa do teste integrado encerrou pelo timeout padrao de 5 s antes das assercoes; timeout de 120 s foi configurado para a prova de catch-up de 36 competencias e a repeticao passou.
- A primeira rodada de `finance-recurring-contracts.test.ts` revelou que a nova serie de TV gerava `2027-13`. Corrigimos o gerador da fixture para calcular ano e mes e a repeticao passou 6/6.
- ESLint direcionado aos arquivos de worker e testes financeiros, e `git diff --check`, passaram.
- Os riscos da revisao foram cobertos depois do patch; nao foram executados contra o codigo pre-patch e nao sao classificados como reproduzidos previamente. As integracoes sem filtro, prepared-world, migrations, gates completos e E2E permanecem pendentes.
- Atualizacao de protecao: o coordenador consultou os bancos preservados em 5432 somente por leitura de identidade/contagens; nao houve escrita ou reset. Nenhum `.env`, cookie, token ou dump foi lido ou publicado.

## Segunda rodada de correções (2026-12-15)

Os S1 de termos de salário e cópia do cursor foram cobertos no patch. Os achados continuam classificados como riscos inferidos na revisão: nenhum teste foi executado contra o código pré-correção.

- Em `finance-recurring-worker.ts`, termos de jogador só entram na folha depois de validar ocorrência de catálogo e trajetória do vínculo por clube e datas. O teste cria um termo para subject inexistente e um termo em clube para atleta originalmente livre, sem override; ambos falham sem gravar progresso de folha ou obrigação de jogador. A carreira de transferência válida preserva o termo histórico da origem, o termo ativo do destino e um termo de staff.
- Em `finance-ledger.integration.test.ts`, o catch-up cobriu 24 competências iniciais e 12 competências históricas da origem em `catalog_base_v2`, seguidas de 12 competências no destino. `snapshot_v1` permaneceu com o termo inicial de 24 competências. O agrupamento usado pelo assert determinístico agora inclui `ORDER BY club_id`.
- Em `prepared-world.integration.test.ts`, a projeção de teste tem 17 clubes. O worker gravou cursor não nulo depois de 16; `PostgresSaveRecovery.copy` retornou cópia utilizável e incluiu o cursor entre as referências válidas do catálogo. `loadCopy` materializa o snapshot exportado; a nova composição retoma o save de origem, não o snapshot. A verificação seguinte não adicionou evento de lote nem obrigação.

| Execução desta rodada | Resultado |
|---|---|
| Node 26.14.0, URLs explícitas do banco de teste em `127.0.0.1:5433`; `finance-ledger.integration.test.ts` filtrado por `preserves initial payroll through renewal and blocks undated club changes` | 1 passou, 2 filtrados; 28,13 s. |
| Node 26.14.0, mesmas URLs explícitas; `prepared-world.integration.test.ts` filtrado pelo nome inicial `copies and resumes a non-null recurring cursor without duplicate batches` | 1 passou, 1 filtrado; 3,56 s. A rodada posterior renomeou a prova para distinguir snapshot exportado e save de origem. |
| ESLint direcionado ao worker e aos dois arquivos de integração | Passou depois de remover uma atribuição inicial redundante do teste. |
| `git diff --check` | Passou. |

As execuções intermediárias: uma chamada no cwd `backend` não encontrou `backend/backend/migrations` e terminou no hook; a execução financeira seguinte falhou na fixture porque o worker já havia criado o schedule progress e o teste tentou inseri-lo novamente. O setup passou a usar UPSERT. Na recuperação, duas versões iniciais da prova falharam apenas em assertions: contagem `DISTINCT` excluía o cursor terminal `NULL`, e uma expectation fora do critério exigia abertura para clube sem inputs. As assertions agora comparam os eventos ordenados e a ausência de duplicação; o código do worker não mudou por esses resultados.

Antes e depois da rodada, uma consulta read-only confirmou a porta 5433, cluster `7719628721548576588`, banco `gestor_futebol_test`, owner `futebas_migrator` e marker `futebas:task-004:test`. Contagem posterior: 5 contas, 12 saves, 4 cópias de recovery, 5 sessões, 27 obrigações e 21 transações. O estado de conta/save/financeiro informado antes dos testes permaneceu igual. Nenhum reset foi executado e a porta 5432 não foi acessada.

Os gates amplos continuam pendentes: integração financeira sem filtro, integração de mundo preparado sem filtro, migrations, typecheck, arquitetura, suíte completa, build e E2E. TASK-022 segue EM_ANDAMENTO.

## Correção da cadeia de termos até a liberação (2026-12-15)

- `validatePlayerSalaryTermTrajectory` admite termos intermediários somente se a trajetória estiver datada e terminar no corte final. Cada termo efetivo é truncado no primeiro corte estritamente posterior a `starts_on` e anterior a `ends_on`; a validação usa os mesmos fins truncados que `addSalary`. Termos órfãos e vigências após o corte seguem bloqueados.
- A prova PostgreSQL passou em A → B → livre com dois cortes. Em A: 18 competências, 7.500.000 centavos, de 31/01/2027 a 30/06/2028; o termo armazenado terminava em 01/01/2029, mas foi truncado no corte 01/07/2028. Em B: 24 competências, 12.000.000 centavos, de 31/01/2029 a 31/12/2030; o termo armazenado terminava em 01/07/2031, mas foi truncado no corte 01/01/2031. Não houve salário de A após o primeiro corte nem de B após o final.
- O mesmo formato persistido foi provado em `snapshot_v1` com clube atual nulo, contrato atual removido, termos datados e dois cortes. Isso cobre o armazenamento consumido pelo worker, não um comando de transferência v1; a aplicação não tem escritor para alterar `save_world_player_contracts`.
- Sobre recovery: só existem `copy`, `diagnose` e `loadCopy`. Não há operação restore/import nem consumidor que materialize o snapshot como carreira ativa. Portanto, o teste primeiro valida a cópia exportada e depois reinicia o worker para retomar separadamente o save de origem.

| Execução desta rodada | Resultado |
|---|---|
| `finance-ledger.integration.test.ts` filtrado por `preserves initial payroll through renewal and blocks undated club changes`, Node 26.14.0, URLs explícitas para 5433 | 1 passou, 2 filtrados; 21,93 s. |
| `prepared-world.integration.test.ts` filtrado por `validates the exported partial-cursor copy and separately resumes the source save`, Node 26.14.0, URLs explícitas para 5433 | 1 passou, 1 filtrado; 1,87 s. |

Tentativa intermediária: inserir B no corte de 01/07/2028 enquanto A tinha `ends_on=01/01/2029` violou `save_finance_salary_terms_no_overlap`. A prova final respeita o trigger: B começa após o fim armazenado de A, enquanto o primeiro corte ainda trunca A; o fim armazenado de B cruza o corte final. Não houve mudança em schema ou trigger.

## S1: preservar override de caixa com cursor parcial (2026-12-15)

- O QA coordenado reproduziu que `openingClubIds` usava todos os clubes da página em lote parcial. Uma abertura derivada do saldo-base do catálogo sobrepunha o override `balanceCents=0` e `saves.get(...).clubCashCents` retornava 5.000.000.
- O worker agora garante aberturas somente para `clubId`s de `inputs`, tanto em página parcial quanto concluída. A referência de cursor em recovery continua vindo das tabelas de progresso e do payload dos eventos, com `JOIN` à versão do catálogo; não depende de uma abertura artificial.
- A regressão adicionada na fixture de 17 clubes sem inputs financeiros observa cursor não nulo, override de saldo zero após processar lote, nenhuma abertura em `save_finance_openings`, cópia utilizável com cursor referenciado e retomada do save original depois de recriar a composição. O saldo segue zero e lotes/obrigações não duplicam.

| Verificação | Resultado |
|---|---|
| `prepared-world.integration.test.ts` sem filtro, Node 26.14.0, URLs QA `127.0.0.1:5433` | 2 passaram; 4,48 s. |
| `finance-ledger.integration.test.ts` com filtro `preserves initial payroll through renewal and blocks undated club changes`, Node 26.14.0, URLs QA `127.0.0.1:5433` | 1 passou, 2 filtrados; 21,24 s. |
| ESLint direcionado e `git diff --check` | Passaram. |

Sem reset, banco 5432, commit ou push. TASK-022 continua EM_ANDAMENTO.

## Limite do checkpoint

As alterações recentes de recuperação, folha v2, fixture de migrations e teste de centavos/parcelas ainda precisam de regressão PostgreSQL após a retomada. O histórico oficial de TV mensal informado pelo usuário (3.326 clubes; dois patrocínios mensais por clube) não foi relido no banco ou no catálogo nesta execução interrompida; a prova documental e de integração dessa amostra permanece pendente.

## Ajuste de tipo e verificação focal (2026-12-15)

O typecheck levantou incompatibilidade entre o tipo inferido de `termStates.rows.map(truncateSalaryTermAtFirstCut)` e o validador de trajetória. A função de truncagem passou a ser genérica em `T extends SalaryTermRow` e retorna `T`, preservando campos de estado sem cast e mantendo a mesma truncagem de datas.

| Comando | Resultado |
|---|---|
| `npm exec --yes --package=node@26.14.0 -- node node_modules/typescript/bin/tsc --noEmit` | Passou, exit 0. |
| `npm exec --yes --package=node@26.14.0 -- node node_modules/vitest/vitest.mjs run backend/tests/integration/prepared-world.integration.test.ts --reporter=dot` | 2 passaram; 4,44 s. |
| `npm exec --yes --package=node@26.14.0 -- node node_modules/vitest/vitest.mjs run backend/tests/integration/finance-ledger.integration.test.ts --testNamePattern='preserves initial payroll through renewal and blocks undated club changes' --reporter=dot` | 1 passou, 2 filtrados; 30,34 s. |
| ESLint direcionado e `git diff --check` | Passaram, exit 0. Avisos de fim de linha foram emitidos apenas para JSON de QA de TASK-020/TASK-021 já modificados no worktree. |

Integrações executadas com Node 26.14.0, variáveis explícitas para QA loopback 5433 e sem carregar `.env`; nenhum reset ou acesso à porta 5432. A prova confirma a correção do tipo e as regressões focadas depois dela. Integração ampla, arquitetura, suíte completa, build e E2E seguem fora desta rodada. TASK-022 continua EM_ANDAMENTO, sem commit/push.

## Herança do ambiente em subprocessos de testes (2026-12-15)

O QA coordenado reportou 5 falhas em 121 testes da suíte completa; todas repetiam exceção de configuração de banco em `database-config.ts:92` nos subprocessos que recebiam `--env-file-if-exists=.env`. Esse resultado veio do QA; não reexecutei a suíte nesta etapa e não classifico falha financeira. Foram removidos os flags dos subprocessos nos seis testes apontados, preservando a herança normal de `process.env` do teste pai; nenhum código de produto foi alterado.

Arquivos: `pre-entry-alignment.integration.test.ts` (worker e CLI recovery), `save-lifecycle.integration.test.ts`, `tactics-review.integration.test.ts`, `tactics.integration.test.ts`, `world-initialization.integration.test.ts`, `world-queries.integration.test.ts`. O QA relatou também o mesmo flag no servidor API iniciado pelo `playwright.config.ts`; removi-o desse subprocesso. O servidor frontend não mudou.

| Verificação | Resultado |
|---|---|
| Typecheck `tsc --noEmit` com Node 26.14.0 | Passou, exit 0. |
| ESLint direcionado aos seis testes e `playwright.config.ts` | Passou, exit 0. |
| `git diff --check` | Passou, exit 0. Avisos de LF/CRLF são de arquivos de teste/JSON preexistentes no worktree. |

Não executei integrações nem E2E nesta rodada; o QA repetirá os gates após revisão read-only. Não houve carregamento de `.env`, conexão PostgreSQL, reset, commit ou push. TASK-022 segue EM_ANDAMENTO.

### Último subprocesso no harness E2E

O revisor encontrou `--env-file-if-exists=.env` no spawn do worker em `backend/scripts/auth-e2e-server.ts`. Como o subprocesso já recebia `env: process.env`, retirei apenas o argumento. A busca com `rg` não encontra mais esse flag em `backend/scripts`, `backend/tests` nem `playwright.config.ts`; `package.json` não foi alterado.

| Verificação | Resultado |
|---|---|
| `vitest run backend/tests/unit/auth.test.ts backend/tests/unit/presentation/http/server.test.ts --reporter=dot` com Node 26.14.0 | 2 arquivos, 7 testes passaram. |
| `tsc --noEmit` com Node 26.14.0 | Passou, exit 0. |
| ESLint nos arquivos de harness alterados | Passou, exit 0. |
| `git diff --check` | Passou, exit 0. |

Não existe teste unitário dedicado ao servidor E2E ou ao helper de URL. Integrações e E2E com serviços não foram executados; seguem para QA coordenado. Sem `.env`, banco, reset, commit ou push.
