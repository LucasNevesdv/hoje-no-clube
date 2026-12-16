# TASK-022 — Folha e receitas contratuais iniciais

## Resultado final PC 2

**PRONTA_PARA_REVISAO.** As correções foram validadas por integrações PostgreSQL, suíte completa, lint, typecheck, arquitetura, build e E2E. O limite S2 do trigger que compara termos armazenados sem considerar cortes está registrado para um writer futuro de contratos/transferências; não impede a entrega desta task, que executa os contratos persistidos. O aceite de Lucas permanece em aberto.

## Causas confirmadas

- **Recovery catalog_base_v2:** a cópia verificava `cursor_club_id` e `payload.cursor` por meio de `referencedCatalogClubIds`, mas a consulta SQL que monta essa lista não incluía cursores de progresso nem eventos do worker. O caso reproduzido retornou `FINANCE_RECURRING_BATCH_EVENT_INVALID` e `FINANCE_RECURRING_PROGRESS_INVALID` apesar de os IDs serem clubes válidos do catálogo.
- **Folha catalog_base_v2:** `recurringInputs` lia atletas por `original_club_id` e ignorava o override de clube efetivo e o contrato efetivo do save. Isso podia atribuir salário ao clube antigo após uma transferência e usar salário do catálogo para um vínculo substituído por contrato datado. A consulta agora inclui o clube original e o clube efetivo, distingue override de clube ausente de remoção explícita, preserva o corte do termo inicial e usa salário de contrato apenas pelas linhas datadas.
- **Fixture de migrations:** a integração mantinha a expectativa histórica de 24 migrations; o repositório já tem 27. A fixture foi atualizada para enumerar as migrations 0020–0027 sem alterar migrations existentes.

## Alterações

- `backend/src/modules/finance/application/finance-recurring-worker.ts`: cursores concluídos ficam nulos e os parciais permanecem recuperáveis por progresso/eventos; abertura de caixa é criada somente para clubes com inputs financeiros no lote, preservando override explícito de saldo zero. A entrada v2 usa estados efetivos de clube e contrato e a lista imutável completa do elenco original para resolver contratos iniciais.
- `backend/src/modules/save-context/infrastructure/postgres/postgres-save-recovery.ts`: a consulta de referências em catalog_base_v2 inclui cursores das duas tabelas de progresso e eventos recorrentes; o `JOIN` existente ainda exige que cada referência pertença ao catálogo da carreira.
- `backend/tests/integration/finance-ledger.integration.test.ts` e `backend/tests/integration/prepared-world.integration.test.ts`: workers filhos herdam as variáveis QA já configuradas sem tentar carregar `.env`; a integração financeira também fixa os saldos finais dos dois formatos de save.
- `backend/tests/integration/finance-migration.integration.test.ts`: expectativas atualizadas para 27 migrations.
- `backend/tests/unit/finance-recurring-contracts.test.ts`: prova adicionada para conciliação de parcelas em centavos, TV em 12 meses, patrocínio em 24 meses e ausência de crédito adicional do total anual informativo.

## Testes executados e limitações

- `node node_modules/vitest/vitest.mjs run backend/tests/integration/finance-ledger.integration.test.ts --reporter=dot` usando Node 26.14.0: **reproduziu** duas falhas de recovery pelos diagnósticos listados. Esse resultado antecede a correção do worker e do adapter.
- A mesma integração teve uma regressão intermediária ao persistir aberturas além dos clubes com inputs. O patch atual mantém aberturas apenas para clubes representados em `inputs`, tanto em lote concluído quanto parcial; cursores continuam referenciados por eventos/progresso e validados contra o catálogo.
- Uma nova tentativa da integração foi interrompida pelo host sem sumário final. Ela não conta como aprovada.
- `backend/tests/unit/finance-recurring-contracts.test.ts` passou **5/5** antes de a nova prova de parcelas ser adicionada. A prova nova não foi executada.
- Typecheck iniciou, mas não foi possível confirmar seu código de saída após a interrupção; não conta como aprovado.
- A primeira invocação de testes com Node 24 falhou antes dos casos com `uv_os_get_passwd returned ENOMEM`. As seguintes usaram Node 26.14.0 com um preload temporário em `%TEMP%` para contornar a limitação do ambiente; nenhum arquivo de ambiente foi lido ou impresso.
- Migration integration e prepared-world integration não foram executadas após as alterações. Build, lint, arquitetura, suíte completa e E2E também não foram executados nesta fase.

## Banco e preservação

Os testes executados usaram o cluster QA isolado informado pelo coordenador. A retomada informa que o banco QA contém 5 contas, 12 saves, 27 obrigações e 21 transações. Não foi feita limpeza ou reset após essa informação. Os bancos originais na porta 5432 não foram acessados. Catálogo oficial e saves pessoais não foram modificados.

## Roteiro de conferência pendente

1. Reexecutar `finance-ledger.integration.test.ts`, `prepared-world.integration.test.ts`, `finance-migration.integration.test.ts` e os testes unitários de recorrência no cluster QA.
2. Acrescentar ou executar uma prova PostgreSQL com catalog_base_v2 que percorra transferência, liberação, termo datado, salário efetivo, override ausente e remoção explícita, além de snapshot_v1.
3. Verificar a cobertura oficial de TV e patrocínios mensais no catálogo ativo, centavos, contagem de parcelas e ausência de crédito anual duplicado.
4. Executar os checks focados de lint, tipos, arquitetura e build adequados ao patch, e documentar os resultados.

Nenhum aceite de Lucas foi registrado.

## Segunda rodada de correções da revisão independente (2026-12-15)

O trecho acima registra o checkpoint anterior à revisão e às verificações finais. O estado atual está consolidado na seção final deste relatório.

- O worker valida cada termo salarial de atleta devido contra a ocorrência do catálogo fixado e o estado efetivo da carreira antes de montar obrigações. Termo órfão ou salário atribuído a atleta originalmente livre sem vínculo efetivo falha o lote antes de gravar progresso de folha ou obrigação.
- A integração financeira cobre uma carreira `catalog_base_v2` com contrato inicial em A, termo histórico em A até 31/12/2029 e renovação datada em B a partir de 01/01/2030. A folha gerada tem 36 competências contíguas em A (24 meses iniciais + 12 históricos, 15.000.000 centavos) e 12 em B (6.000.000 centavos). Também compara o contrato inicial de 24 meses em `snapshot_v1`, preserva liberação com corte, comprova uma linha de staff, rejeita transferência/liberação sem estado contratual datado e cobre termo órfão e jogador livre sem vínculo sem progresso de folha nem salário persistido.
- A fixture da integração de mundo preparado contém 17 clubes. A prova processa 16, observa cursor não nulo, faz `PostgresSaveRecovery.copy` e valida a cópia com a referência resolvida no catálogo da carreira. `loadCopy` materializa o snapshot exportado; não há operação restore/import neste módulo. Depois da validação, uma nova composição retoma separadamente o save de origem (`saveId`), fecha o cursor e grava exatamente dois eventos de lote; outra chamada não cria eventos nem obrigações duplicados.
- O assert financeiro anteriormente dependente da ordem implícita do banco agora ordena por `club_id`.

### Comandos e resultados desta rodada

Todos os testes usaram Node 26.14.0 e URLs definidas explicitamente para `127.0.0.1:5433`; nenhuma execução carregou `.env`. Antes dos testes, leitura independente confirmou cluster `7719628721548576588`, `gestor_futebol_test`, porta 5433, owner `futebas_migrator` e marker `futebas:task-004:test`.

| Execução | Resultado |
|---|---|
| `npm exec --yes --package=node@26.14.0 -- node node_modules/vitest/vitest.mjs run backend/tests/integration/finance-ledger.integration.test.ts --testNamePattern='preserves initial payroll through renewal and blocks undated club changes' --reporter=dot` | **1 passou, 2 filtrados**, 28,13 s. As assertions de transferência, vencimentos, liberação, staff, estado órfão e jogador livre passaram. |
| `npm exec --yes --package=node@26.14.0 -- node node_modules/vitest/vitest.mjs run backend/tests/integration/prepared-world.integration.test.ts --testNamePattern='copies and resumes a non-null recurring cursor without duplicate batches' --reporter=dot` | **1 passou, 1 filtrado**, 3,56 s. Este era o nome inicial do teste; veja a rodada posterior, que separa explicitamente cópia exportada e retomada do save de origem. |
| ESLint direcionado ao worker e aos dois testes de integração | Passou após remover inicializador local redundante. |
| `git diff --check` | Passou. |

As tentativas intermediárias também ficam registradas: a primeira execução no cwd `backend` parou no hook porque procurou `backend/backend/migrations`; a primeira execução da folha encontrou uma linha de schedule progress já criada pelo worker no setup e o teste passou a usar UPSERT idempotente para esse estado. Na prova de cursor, o primeiro agregado SQL ignorava o cursor terminal `NULL` em `COUNT(DISTINCT)` e uma assertion adicional, fora do critério, esperava abertura financeira para o 17º clube mesmo sem inputs. Corrigi as assertions para verificar os dois eventos ordenados e a ausência de duplicação; não alterei o worker por essa expectativa de abertura. Essas tentativas não demonstram defeito no produto e não são tratadas como reprodução pré-patch.

Após os testes, uma consulta somente leitura confirmou novamente a identidade QA e contou 5 contas, 12 saves, 4 cópias de recovery, 5 sessões, 27 obrigações e 21 transações. Os bancos da porta 5432, a carreira pessoal e o catálogo de desenvolvimento não foram acessados. Os achados S1 da revisão continuaram sem execução contra a versão anterior; esta prova confirma o comportamento corrigido, mas não os classifica como defeitos reproduzidos antes do patch.

Permanecem fora desta rodada: integrações sem filtro, testes completos, typecheck, arquitetura, build, E2E e revalidação econômica abrangente do catálogo oficial. TASK-022 segue **EM_ANDAMENTO**, aguardando o QA coordenado posterior.

## Correção da cadeia de termos até a liberação (2026-12-15)

- A validação agora percorre termos datados de clube intermediário quando a carreira termina livre. Exige corte final e caminho de termos ordenado cujas saídas estejam datadas, cujo último termo termine exatamente no corte. Termo órfão, trajetória sem chegada ao corte ou vigência após o corte bloqueia o lote antes da folha.
- A prova PostgreSQL percorre A → B → livre em `catalog_base_v2`: 18 competências em A (7.500.000 centavos, 31/01/2027 a 30/06/2028) e 24 em B (12.000.000 centavos, 31/01/2029 a 31/12/2030). O termo A está armazenado até 01/01/2029 mas é truncado no primeiro corte de 01/07/2028; o termo B está armazenado até 01/07/2031 mas é truncado no corte final de 01/01/2031. Não há salário de A após julho/2028 nem de B após janeiro/2031. A mesma trajetória passa no formato persistido `snapshot_v1`, com termos e cortes gravados no banco e estado livre no snapshot.
- Cada linha efetiva de salário agora usa o primeiro corte estritamente posterior ao início do termo e anterior ao fim armazenado. A validação da cadeia recebe esses mesmos fins truncados; termo com vigência após o corte não entra em folha.
- Uma tentativa de colocar B começando no corte enquanto a linha A armazenada ainda atravessava essa data foi barrada pelo trigger existente `save_finance_salary_terms_no_overlap`. A fixture foi ajustada para B começar após o fim armazenado de A. O intervalo sem salário depois do corte de 2028 fica explícito; nenhum trigger ou migration foi enfraquecido.
- Não há escritor de transferência/renovação para snapshot_v1 no caminho da aplicação: `save_world_player_contracts` aparece em inicialização e leitura, não em um comando de mudança. A prova v1 usa linhas SQL para cobrir o formato persistido do worker; não representa um fluxo de transferência exposto ao jogo.
- A revisão da recuperação foi confirmada: `PostgresSaveRecovery` implementa `copy`, `diagnose` e `loadCopy`; `loadCopy` retorna/valida o snapshot e não restaura uma carreira ativa. O teste tem evidências separadas: valida o snapshot de cópia e, em seguida, reinicia a composição para retomar o save original. Não alega retomada do snapshot exportado.

### Verificações desta rodada

| Execução | Resultado |
|---|---|
| `finance-ledger.integration.test.ts` filtrado por `preserves initial payroll through renewal and blocks undated club changes` com Node 26.14.0 e URLs explícitas em 5433 | **1 passou, 2 filtrados**, 21,93 s. Cortes sucessivos truncaram A e B nos modelos v2 e snapshot_v1. |
| `prepared-world.integration.test.ts` filtrado por `validates the exported partial-cursor copy and separately resumes the source save` com Node 26.14.0 e URLs explícitas em 5433 | **1 passou, 1 filtrado**, 1,87 s. |

Na tentativa intermediária, a integração confirmou que o trigger de não sobreposição rejeita vigências armazenadas que se cruzam. A prova final mantém termos armazenados não sobrepostos e testa a truncagem pelos dois cortes dentro das vigências. Lint focado e `git diff --check` desta rodada passaram.

TASK-022 continua **EM_ANDAMENTO**, sem commit/push e aguardando nova revisão.

## Correção do saldo com cursor parcial (2026-12-15)

- O QA coordenado reproduziu a regressão S1: após lote recorrente parcial, o worker criava aberturas para todos os clubes da página. Uma abertura extra baseada no catálogo fazia `saves.get(...).clubCashCents` prevalecer sobre override `balanceCents=0`.
- O worker voltou a criar abertura somente para clubes com inputs financeiros efetivos em ambos os tipos de lote. `PostgresSaveRecovery.read` já inclui `cursor_club_id` das duas tabelas de progresso e do payload dos eventos, sempre com `JOIN` ao catálogo da versão do save; cursor parcial não exige abertura artificial.
- O teste PostgreSQL com 17 clubes e nenhum input financeiro verifica que, depois do primeiro cursor não nulo, o override persiste caixa `0`, não há linhas em `save_finance_openings`, a cópia continua utilizável e contém a referência do cursor. Depois de reabrir a composição, o save de origem conclui o cursor sem abertura artificial nem duplicação; `clubCashCents` continua `0`.

### Verificações desta correção

| Execução | Resultado |
|---|---|
| `prepared-world.integration.test.ts` sem filtro, Node 26.14.0 e URLs explícitas para QA 5433 | **2 passaram**, 4,48 s. Inclui a conferência existente do override zero e a prova da cópia/cursor parcial. |
| `finance-ledger.integration.test.ts` filtrado por `preserves initial payroll through renewal and blocks undated club changes`, Node 26.14.0 e URLs explícitas para QA 5433 | **1 passou, 2 filtrados**, 21,24 s. |
| ESLint direcionado ao worker e aos testes financeiro e de mundo preparado; `git diff --check` | Passou. |

Não foi feito reset, acesso à porta 5432, commit ou push. TASK-022 segue **EM_ANDAMENTO** para nova revisão.

## Atualizacao apos revisao independente (2026-12-15)

TASK-022 continua **EM_ANDAMENTO**; os gates completos e a revisao final ainda estao pendentes.

- A revisao independente inferiu dois riscos S1 no worker: usar a duracao do override atual para reconstruir a vigencia inicial em `catalog_base_v2`, e aceitar mudanca explicita de clube sem estado contratual datado. A integracao adicionada agora cobre renovacao posterior, folha inicial, termo novo, liberacao com corte e bloqueio/retomada quando falta o contrato de uma mudanca de clube. A causa anterior nao foi executada contra o codigo pre-patch; portanto, os riscos nao sao descritos como reproduzidos antes da correcao.
- `finance-recurring-worker.ts` agora deriva a duracao inicial em v2 exclusivamente do elenco original e da semente. Um clube efetivo diferente exige override contratual coerente; o termo ativo precisa pertencer ao clube efetivo. Divergencias sem contrato ou corte datado bloqueiam o lote antes de gerar folha.
- A integracao PostgreSQL comprova 24 parcelas e R$ 96.000,00 em centavos do contrato inicial nos dois formatos, 12 parcelas/6.000.000 centavos no termo do clube destino, corte da liberacao depois de junho de 2027 e bloqueio sem progresso ou folha para estados sem contrato. Depois de acrescentar o contrato e o termo datado, o mesmo save retomou e rateou janeiro em `180645` centavos no clube de origem e `274194` no destino.

### Verificacoes desta retomada

| Comando/execucao | Resultado |
|---|---|
| `finance-ledger.integration.test.ts` filtrado por `preserves initial payroll through renewal and blocks undated club changes` em PostgreSQL 18.6 isolado, porta 5433, Node 26.14.0 | 1 passou; 2 testes do arquivo ficaram filtrados. Uma primeira tentativa antes de definir timeout de 120 s terminou no timeout padrao de 5 s; a repeticao concluiu. |
| `finance-recurring-contracts.test.ts` em Node 26.14.0 | A primeira execucao encontrou competencia invalida no teste de parcelas anualizadas. O gerador do teste foi corrigido para atravessar a virada de ano; repeticao: 6/6 passaram. |
| ESLint direcionado aos dois arquivos de codigo/teste alterados e ao teste unitario; `git diff --check` | Ambos passaram. |
| Identidade do cluster antes da integracao | Leitura confirmou sistema PostgreSQL `7719628721548576588`, bancos QA em 5433 com owners/markers esperados; `gestor_futebol_test` iniciou com 5 contas, 12 saves, 27 obrigacoes e 21 transacoes. |

As duas verificacoes focalizadas usaram o banco QA isolado; nao houve reset. Os bancos preservados em 5432 foram conferidos pelo coordenador somente para identidade e contagens, sem escrita. Nenhuma credencial, conteudo de `.env`, cookie ou dump foi lido ou registrado.

Permanecem pendentes: executar sem filtro os arquivos de integracao de financeiro, mundo preparado e migrations; lint/typecheck/arquitetura, suite completa, build, E2E e demais provas temporais/economicas aplicaveis. A entrega segue EM_ANDAMENTO e sem aceite de Lucas.

## Correção de tipo e revalidação focal (2026-12-15)

- O typecheck da revisão detectou que `map(truncateSalaryTermAtFirstCut)` ampliava o resultado para `SalaryTermRow[]`, incompatível com o validador que também precisa dos campos de estado da carreira. A função agora preserva o subtipo de entrada com o parâmetro genérico `T extends SalaryTermRow` e retorna o mesmo `T`; não foi usado cast.
- O helper continua aplicando a mesma truncagem no primeiro corte estritamente posterior ao início e anterior ao fim armazenado, tanto para emitir folha quanto para validar a trajetória.

| Execução | Resultado |
|---|---|
| `npm exec --yes --package=node@26.14.0 -- node node_modules/typescript/bin/tsc --noEmit` | Typecheck passou, exit 0. |
| `npm exec --yes --package=node@26.14.0 -- node node_modules/vitest/vitest.mjs run backend/tests/integration/prepared-world.integration.test.ts --reporter=dot` com URLs explícitas para `127.0.0.1:5433` | 2 testes passaram; 4,44 s. |
| `npm exec --yes --package=node@26.14.0 -- node node_modules/vitest/vitest.mjs run backend/tests/integration/finance-ledger.integration.test.ts --testNamePattern='preserves initial payroll through renewal and blocks undated club changes' --reporter=dot` com URLs explícitas para `127.0.0.1:5433` | 1 passou, 2 filtrados; 30,34 s. |
| ESLint nos três arquivos financeiros/integração alterados e `git diff --check` | Ambos passaram, exit 0. O Git apenas avisou sobre conversão LF/CRLF em três JSON de QA alheios a esta correção. |

Os testes PostgreSQL usaram Node 26.14.0 e variáveis de conexão explicitamente apontadas para loopback 5433; nenhum comando carregou `.env`. Nenhum reset, commit ou push foi feito. TASK-022 permanece **EM_ANDAMENTO**, para revisão independente.

## Ambiente dos subprocessos de integração (2026-12-15)

O QA coordenado reportou que a suíte completa teve 5 falhas, todas em subprocessos que relançavam Node com `--env-file-if-exists=.env` e terminavam em `database-config.ts:92`; não foi apontada falha de regra financeira. Não reproduzi a suíte nesta rodada. Removi esse argumento dos subprocessos nos seis testes indicados, para eles herdarem o ambiente explícito definido pelo processo Vitest. Nenhuma lógica de produto mudou.

Arquivos de teste ajustados: `pre-entry-alignment.integration.test.ts` (worker e CLI de recovery), `save-lifecycle.integration.test.ts`, `tactics-review.integration.test.ts`, `tactics.integration.test.ts`, `world-initialization.integration.test.ts` e `world-queries.integration.test.ts`. Depois, o QA também encontrou o mesmo flag no servidor API do `playwright.config.ts`; removi-o desse servidor para herdar as URLs explícitas do Playwright. O comando do servidor frontend não foi alterado.

| Verificação | Resultado |
|---|---|
| `npm exec --yes --package=node@26.14.0 -- node node_modules/typescript/bin/tsc --noEmit` | Passou, exit 0. |
| ESLint direcionado aos seis testes e `playwright.config.ts` | Passou, exit 0. |
| `git diff --check` | Passou, exit 0; avisos LF/CRLF incluem arquivos de teste e JSON preexistentes no worktree. |

A suíte completa e E2E ainda precisam ser repetidos pelo QA depois da revisão read-only. Nenhum comando nesta etapa carregou `.env` ou conectou ao PostgreSQL; sem reset, commit ou push. TASK-022 segue **EM_ANDAMENTO**.

### Worker iniciado pelo servidor de E2E

Na revisão read-only foi encontrado um flag remanescente em `backend/scripts/auth-e2e-server.ts`: o servidor já herdava `process.env`, mas acrescentava `--env-file-if-exists=.env` ao worker filho. Removi somente esse argumento. `rg` não encontra mais essa flag em `backend/scripts`, `backend/tests` ou `playwright.config.ts`; scripts de entrada em `package.json` não foram alterados.

| Verificação sem banco | Resultado |
|---|---|
| `npm exec --yes --package=node@26.14.0 -- node node_modules/vitest/vitest.mjs run backend/tests/unit/auth.test.ts backend/tests/unit/presentation/http/server.test.ts --reporter=dot` | 2 arquivos, 7 testes passaram. |
| `npm exec --yes --package=node@26.14.0 -- node node_modules/typescript/bin/tsc --noEmit` | Passou, exit 0. |
| ESLint em `auth-e2e-server.ts`, `playwright.config.ts` e os seis testes de integração ajustados | Passou, exit 0. |
| `git diff --check` | Passou, exit 0; avisos LF/CRLF referem-se a arquivos já modificados no worktree. |

Não há teste unitário específico do servidor E2E nem do helper `frontend/tests/e2e/test-urls.ts`; os testes de integração com PostgreSQL e E2E dependentes de serviços permanecem para o QA, sem execução nesta rodada.

## QA final coordenado no PC 2 — 15/12/2026

Este registro posterior substitui os estados de gates pendentes dos checkpoints anteriores. TASK-022 permanece **EM_ANDAMENTO** por causa do limite S2 do trigger; os gates técnicos executados nesta rodada passaram. Não houve commit, push, aceite ou escrita no banco de desenvolvimento.

### Ambiente, preservação e catálogo oficial

- Branch `homologação`, baseline de código `40576abf79ce242ddc7efd7594d585511e60895e`, patches no worktree; Node 26.14.0, PostgreSQL 18.6, Vitest 5.1.0 e Chromium via Playwright.
- Todos os testes apontaram explicitamente para o cluster QA em `127.0.0.1:5433`, system identifier `7719628721548576588`; marker/owner de `gestor_futebol_test`: `futebas:task-004:test` / `futebas_migrator`. Nenhum comando carregou `.env`; 5432 não foi acessado.
- No primeiro postflight: 5 contas, 12 saves, 14 recovery copies, 27 obrigações, 21 transações e 5 sessões. A extensão v1 elevou as cópias para 18; a repetição final da suíte elevou para 22. As quatro cópias adicionais ficaram preservadas; os demais totais permaneceram iguais e não havia backend ativo.
- Fingerprints agregados antes/depois mantidos para contas+saves (`a1d20811bacb1462b77facfa55972188109615c6a2a976c9cbe0e6acfa4b9883`), obrigações por conta (`2a47fd416a903b99bd22ad9b30a5059c64f760cf2d39496b337eb4a7bb497539`) e transações por conta (`6122031040f2d16d6b68ab4d4d35f98549b164b77ad9a0bcfe89b15a84f52af2`). O fingerprint agregado atual de recovery copies é `7ce62a9ed54628c396bff686e0e82965ae44ef814846d2342dc42be9262c25d0`, refletindo as duas cópias QA preservadas.
- Leitura **somente leitura** do catálogo oficial em `gestor_futebol_dev`: SHA `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`, 3.326 clubes. Os 3.326 clubes têm TV mensal explícita: 39.912 parcelas previstas e `5.835.363.480.000` centavos (`R$ 58.353.634.800,00`) no total anual. Há 6.652 contratos de patrocínio mensais explícitos, com duração agregada de 159.648 meses/parcelas e `7.351.239.120.000` centavos previstos (`R$ 73.512.391.200,00`). Cada parcela mensal foi conferida contra o valor anual dividido em 12; nenhuma escrita foi feita no desenvolvimento.

### Gates e resultados

| Comando/fluxo | Resultado observado |
|---|---|
| `finance-ledger.integration.test.ts` completo | 3/3 passaram; a repetição após as assertions de saldo final levou 121,66 s. |
| `prepared-world.integration.test.ts` completo | 2/2 passaram, 4,01 s; QA-50 fechado. |
| `finance-migration.integration.test.ts` completo | 1/1 passou, 5,74 s; schemas temporários UUID da fixture foram removidos pelo próprio hook. |
| `finance-recurring-contracts.test.ts` | 6/6 passaram, 0,25 s. |
| Vitest serial final, Node 24.16.0, URLs QA explícitas | Após adicionar assertions exatas de saldo em ambos os formatos: 28/28 arquivos, 121/121 testes, zero pulados, exit 0, 329,16 s. Os seis arquivos que antes carregavam `.env` em subprocessos passaram a herdar as URLs explícitas; todos os cenários antes falhos rodaram. |
| `npm run lint` via Node 26.14.0 | Passou, exit 0, 25,3 s. |
| `npm run typecheck` via Node 26.14.0 | Passou, exit 0, 14,6 s. |
| `npm run verify:architecture` via Node 26.14.0 | Passou, exit 0, 2,3 s. |
| `npm run build` via Node 26.14.0 | Backend TypeScript e frontend Vite passaram, exit 0, 16,5 s. |
| `node node_modules/@playwright/test/cli.js test` via Node 26.14.0, URLs QA explícitas, sem `.env` | E2E completo em Chromium: 17/17 passaram, zero pulados, 9,6 min. Os fluxos de formação/escalação passaram; a matriz percorreu 24 formações × 11 posições em desktop e telefone em paisagem, com 528 alvos por matriz (fixture e catálogo oficial). |
| Prova financeira de 60 competências | Passou 1 teste focado (2 filtrados) com worker real: 60 competências de agenda + 60 de vencimentos, 12/12 parcelas de TV, 24/24 de patrocínio, centavos, cortes, caixa, retry e retomada. Detalhes em [qa-60-competencias-2026-12-15.md](evidencias/TASK-022/qa/qa-60-competencias-2026-12-15.md). |

A primeira tentativa da suíte completa, antes do patch do harness, teve 6 arquivos com falha e 5 testes falhos devido a subprocessos Node carregando `.env` e rejeitando as credenciais trust explícitas do QA; nenhum erro de regra financeira foi identificado nessa tentativa. O patch removeu os flags dos subprocessos indicados e do servidor Playwright, sem alterar lógica de produto. A repetição completa acima passou.

### Limite S2 e evidências E2E sobrescritas

- **S2 para o writer futuro:** `save_finance_salary_terms_no_overlap` compara os períodos armazenados sem aplicar o corte efetivo. Se uma transferência começar no próprio dia do corte e o termo armazenado ainda atravessar essa data, o trigger rejeita a sobreposição. TASK-022 executa contratos já persistidos e não inclui o writer de transferências; o limite foi documentado para a task desse writer e não bloqueia esta entrega.
- A E2E escreveu novamente 68 evidências existentes sob TASK-015/017/017.1/018/018.1/019.1/021; o Vitest alterou sete JSONs antigos. O inventário de hashes está em [qa-e2e-evidence-overwrites-2026-12-15.md](evidencias/TASK-022/qa/qa-e2e-evidence-overwrites-2026-12-15.md). Após registrar a trilha, os sete JSONs e as 68 evidências rastreadas foram restaurados seletivamente ao conteúdo de `HEAD`; arquivos novos da TASK-021 foram preservados.
- Hashes TASK-021: `central-finance-1440x900.png` `8F0A81990F8C7E2F1E768B4AA31282924C66FB73E7C02924667E85B746AA970E` → `D06AE8E8E88C6AC0A402F1E6D81AC84BD5700D77661725EEAAA8C4A378395667`; `central-finance-844x390.png` `A060955F1CA04DF5D1946B23241F0C765F1EEA779EF2928787B6D9A9BF369D3B` → `A066A5012825F17AC762FE7022D5EF80184BD42353FBC812E18AF57CFEC5610D`; `finance-browser.json` `FAB6894FAD8B1A08AC510582CE00C7A5ABDEA0CE40C278EA5F2AE389B5DF375B` → `F2D93E28AC4B36F172DE03F3A0626BC21BE8DEA0DD1F521EBC5A9CE1B414D93F`.

O `loadCopy` continua apenas validando/materializando snapshot exportado; a retomada provada é do save de origem. Nenhum aceite de Lucas foi registrado. TASK-022 está **PRONTA_PARA_REVISAO**; a TASK-023 segue **NAO_INICIADA**.

## Complemento de QA — 60 competências também em snapshot_v1 (15/12/2026)

A regressão temporal no teste financeiro existente foi estendida para o formato legado `snapshot_v1`. O caso aplica a mesma janela de 01/01/2027 a 31/12/2031 aos saves `catalog_base_v2` e `snapshot_v1`, processados pelo worker real. Não houve alteração de código de produto nesta extensão.

| Verificação | Resultado observado |
|---|---|
| Caso focado `preserves initial payroll through renewal and blocks undated club changes` | 1 passou, 2 filtrados, 53,70 s; ambos os formatos completaram 60 competências de agenda e vencimentos. |
| `snapshot_v1` — TV e patrocínio | TV 12/12 parcelas liquidadas, 12.000.001 centavos; patrocínio 24/24, 24.000.014 centavos; parcelas e vencimentos distintos, sem parcelas após os limites. |
| `snapshot_v1` — centavos, folha e cortes | Staff de 301 centavos gerou 301 em janeiro e 151 em fevereiro após corte em 15/02/2027. A cadeia A→B→livre produziu A 18 parcelas/7.500.000 centavos até 30/06/2028 e B 24/12.000.000 até 31/12/2030, sem salário posterior. |
| `snapshot_v1` — caixa e retry | Abertura 1.000.000.000, movimento +14.099.563, final 1.014.099.563; 92/92 obrigações liquidadas, zero vencidas. Retry ocioso manteve 116 obrigações, 116 transações e 120 batches. |
| Suíte Vitest serial após a extensão | Resultado anterior: 28/28 arquivos e 121/121 testes, zero pulados, exit 0, 201,39 s. Repetição final após assertions exatas de caixa: 28/28, 121/121, zero pulados, exit 0, 329,16 s. |

Evidência detalhada, inclusive valores v2/v1 e o registro `TASK022_SNAPSHOT_V1_60_MONTH_PROOF`, está em [qa-60-competencias-2026-12-15.md](evidencias/TASK-022/qa/qa-60-competencias-2026-12-15.md).

### Integridade após a suíte

O preflight/postflight confirmou novamente o cluster QA `127.0.0.1:5433`, system identifier `7719628721548576588`, markers/owners corretos, 27 migrations e nenhum backend ativo. Após a extensão v1 havia 18 recovery copies; a repetição final deixou 5 contas, 12 saves, 22 copies, 27 obrigações, 21 transações e 5 sessões, sem backend ativo. As quatro cópias incrementais foram preservadas. Não foram recalculados fingerprints agregados após a última suíte; a consulta pós-teste confirmou as contagens. O catálogo oficial em `gestor_futebol_dev` continuou somente leitura, com 3.326 clubes e uma versão completa; a porta 5432 e a carreira pessoal não foram acessadas.

A limitação S2 do trigger `save_finance_salary_terms_no_overlap` segue registrada para o writer futuro de contratos/transferências; não foi alterada nesta task. TASK-022 está **PRONTA_PARA_REVISAO**, sem aceite de Lucas; TASK-023 continua **NAO_INICIADA**.

### Publicação

A implementação foi publicada em `origin/homologação` no commit `cf0bc1b7960dbdb9aa095d4415410078e57780f9`. O hash remoto foi confirmado por `git fetch`; o commit que finaliza este registro contém essa implementação.

## Correção pós-publicação — lote vazio e conflito de revisão (16/12/2026)

O workflow #55 do commit documental `7a5a4e62c99717786bac525b737bdf87112d6e37` falhou duas vezes no mesmo E2E de escalação. A tela recebeu um conflito enquanto o worker financeiro processou um save sem obrigações: `processOne` gravava `finance.recurring-batch-recorded` e incrementava a revisão mesmo sem lançamento ou abertura financeira. O diagnóstico e a reprodução temporal estão em [QA-51](evidencias/TASK-022/qa/qa-empty-recurring-batch-revision-2026-12-16.md).

Corrigi o worker para persistir cursores de lotes vazios sob o lock e na mesma transação, sem evento, outbox, recibo ou incremento de revisão. O worker continua reconhecendo o lote como trabalho concluído e retoma do próximo cursor. Lotes que geram obrigações continuam no caminho idempotente versionado. A cópia de recuperação e a retomada do save de origem foram verificadas com o cursor vazio/parcial.

A correção foi publicada em `origin/homologação` no commit `66ec1ca19e4d854d834b47c438abc68bd75b8232`; o hash remoto foi conferido.

| Verificação após a correção | Resultado |
|---|---|
| `prepared-world.integration.test.ts` focado | 1 passou, 1 filtrado; revisão e eventos inalterados na faixa sem inputs; cópia e retomada aprovadas. |
| `prepared-world.integration.test.ts` completo | 2/2, 5,79 s. |
| `finance-ledger.integration.test.ts` | 3/3, 96,11 s; 60 competências de agenda e 60 de vencimentos em `catalog_base_v2` e `snapshot_v1`, com valores em centavos, retry e retomada. Lotes vazios não criaram movimentos; lotes com movimento mantiveram evento/outbox. |
| `finance-recurring-contracts.test.ts` | 6/6. |
| Vitest completo | 28/28 arquivos, 121/121 testes, zero pulados, 296,83 s. |
| Lint, typecheck, arquitetura e build | Todos aprovados. |
| Chromium focado, `TASK-019: escalação pelos controles` | 1/1, 5,7 min; API, worker e PostgreSQL reais. **Escolha do técnico** e **Desfazer** passaram, junto às matrizes de 528 centros na fixture e 528 no catálogo oficial em desktop e paisagem. |
| CI GitHub workflow #56 no commit `66ec1ca19e4d854d834b47c438abc68bd75b8232` | Passou: lint, typecheck, arquitetura, Vitest 28/121, E2E 17/17 sem pulos (2,7 min), limpeza do banco descartável e build. [Execução #56](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/49691794483). |

O cenário que falhou passou localmente e no E2E completo do CI. A leitura pós-teste em `gestor_futebol_test` confirmou marcador/owner corretos, 5 contas, 12 saves, 30 cópias de recuperação, 27 obrigações e 21 transações. Nenhum reset foi feito. As execuções locais usaram somente a porta 5433; o banco de desenvolvimento e a carreira pessoal não foram acessados. Evidências antigas regravadas por Vitest/E2E foram restauradas seletivamente, mantendo artefatos preexistentes da TASK-021.

A TASK-022 permanece **PRONTA_PARA_REVISAO**, com aceite de Lucas em aberto; TASK-023 continua **NAO_INICIADA**.

### Aceite posterior

Lucas aprovou tecnicamente a TASK-022 no pedido de execução da TASK-023, após revisar o HEAD `642272131b30a288f1027a86a3c2952f8c1aaad3`. O estado técnico atual é **APROVADA**. O aceite visual permanece aberto. [Registro da autorização](../decisoes/2026-12-16-aceite-tecnico-task-022.md).
