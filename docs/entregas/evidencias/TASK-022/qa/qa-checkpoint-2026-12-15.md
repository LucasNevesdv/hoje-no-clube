# TASK-022 — checkpoint de QA no PC 2

Data: 15/12/2026. QA da TASK-022 foi retomado após revisão independente do patch de aberturas parciais. O QA-50, reproduzido na rodada anterior, passou na regressão PostgreSQL completa; nenhum código de produto foi alterado pelo agente de QA e a assertion financeira desatualizada permanece corrigida somente no teste.

## Ambiente e preservação

- Branch `homologação`, baseline `40576abf79ce242ddc7efd7594d585511e60895e`; alterações ainda não commitadas.
- Node 26.14.0; PostgreSQL 18.6 no cluster isolado `127.0.0.1:5433`, system identifier `7719628721548576588`.
- `gestor_futebol_test`: owner `futebas_migrator`, marker `futebas:task-004:test`, 27 migrations até `0027_recurring_schedule_progress`.
- A porta 5432 estava ouvindo e não foi acessada. Nenhum processo de teste ficou ativo entre grupos.
- Antes dos gates: 5 contas, 12 saves, 4 cópias, 27 obrigações, 21 transações e 5 sessões. Após os gates executados: 5 contas, 12 saves, 8 cópias, 27 obrigações, 21 transações e 5 sessões. As duas cópias acrescentadas são artefatos QA de recovery e foram preservadas por orientação; nenhum save, conta, obrigação ou transação preexistente mudou.
- Fingerprints agregados de contas+saves (`a1d20811bacb1462b77facfa55972188109615c6a2a976c9cbe0e6acfa4b9883`), obrigações por conta (`2a47fd416a903b99bd22ad9b30a5059c64f760cf2d39496b337eb4a7bb497539`) e transações por conta (`6122031040f2d16d6b68ab4d4d35f98549b164b77ad9a0bcfe89b15a84f52af2`) permaneceram iguais. IDs individuais foram mantidos fora do relatório.
- A instalação original e a carreira pessoal do Novorizontino não foram acessadas para escrita. Nenhum reset global foi executado.

## Execuções concluídas

Todos os testes foram executados serialmente com URLs explícitas para 5433, sem `--env-file-if-exists`:

| Comando/fluxo | Resultado |
|---|---|
| `npm exec --yes --package=node@26.14.0 -- node node_modules/vitest/vitest.mjs run backend/tests/integration/finance-ledger.integration.test.ts --reporter=dot` — primeira rodada | **2 passaram, 1 falhou**, 44,48 s. A assertion esperava 6 eventos/outbox financeiros para 6 transações; recebeu 7 eventos/outbox. |
| Mesmo arquivo, caso `reconcilia modelo preparado e snapshot, conserva centavos, origem e isolamento por carreira`, com tipos de evento capturados | **1 falhou, 2 filtrados**, 6,19 s. Tipo extra identificado: `finance.recurring-batch-recorded`, 1 evento/1 outbox; os demais eram 2 `finance.club-transfer-recorded`, 1 `finance.infrastructure-financing-recorded` e 3 `finance.movement-reversed`. Transações: 6; obrigações nesse save: zero. Não houve evento ou outbox duplicado. |
| Mesmo caso após atualizar a assertion para tipos explícitos e verificar rollback por comparação de contagens antes/depois | **1 passou, 2 filtrados**, 13,60 s. No rollback: zero novas aberturas, transações, pernas, recibos, obrigações ou eventos/outbox; revisão inalterada. |
| `finance-ledger.integration.test.ts` completo, após o ajuste | **3/3 passaram**, 56,16 s. |
| `prepared-world.integration.test.ts` completo antes da correção | **1 passou, 1 falhou**, 6,12 s. Ver reprodução histórica abaixo. |
| `prepared-world.integration.test.ts` completo após correção e revisão estática | **2/2 passaram**, 4,01 s. QA-50 fechado; saldo override, aberturas parciais, cópia com cursor e retomada independente do save de origem foram verificados. |

### Falha do teste financeiro — assertion desatualizada, não defeito de produto

O worker gera um `finance.recurring-batch-recorded` operacional quando processa a carreira. O teste contava todos os eventos `finance.%`, mas esperava somente eventos de seis transações manuais. A consulta por tipo confirmou seis operações/transações e seus seis eventos/outbox correspondentes, mais exatamente um evento/outbox de lote recorrente e nenhuma obrigação. A assertion foi atualizada para conferir cada tipo, correspondência do outbox e ausência de obrigações. No rollback, o teste passou a comparar o conjunto preexistente de tipos/contagens, obrigações, recibos, revisão e transações antes e depois, sem presumir ausência do evento de lote anterior.

## QA-50 — abertura financeira parcial sobrepunha saldo efetivo (reprodução histórica)

**Estado: REPRODUZIDO antes da correção; CORRIGIDO E VALIDADO independentemente após o patch.**

- Integração: `backend/tests/integration/prepared-world.integration.test.ts`, fluxo `cria e retoma carreiras por referência, resolve diferenças e prepara calendário e recuperação uma única vez`.
- Fixture: carreira descartável `catalog_base_v2`, divisão com 17 clubes; o worker processa lote parcial de 16. Depois do processamento, o teste grava `save_world_club_overrides.field_overrides.balanceCents = "0"` para o clube do gestor e consulta a carreira por `saves.get`.
- Esperado: `clubCashCents === "0"`, conforme override de saldo da carreira.
- Observado: `clubCashCents === "5000000"`; Vitest falhou em `prepared-world.integration.test.ts:146` (`expected "0", received "5000000"`). A execução completa reportou um teste aprovado e um falho.
- **Causa confirmada pela regressão e pelo patch revisado:** o worker anterior criava aberturas a partir de todos os clubes do lote, inclusive quando não havia input financeiro, permitindo que o saldo-base do catálogo prevalecesse sobre um override explícito. O patch limita as aberturas aos clubes com inputs financeiros; os cursores de recovery continuam validados pelas referências do progresso/evento ligadas ao catálogo.
- **Validação independente após a correção:** o comando completo `npm exec --yes --package=node@26.14.0 -- node node_modules/vitest/vitest.mjs run backend/tests/integration/prepared-world.integration.test.ts --reporter=dot` passou 2/2 em 4,01 s. A fixture de 17 clubes concluiu o primeiro lote parcial de 16, leu `clubCashCents === "0"` depois de gravar o override zero, não criou `save_finance_openings` sem inputs financeiros, gerou uma cópia utilizável contendo o cursor não nulo e retomou separadamente o save original. Na retomada, o saldo permaneceu zero, os eventos foram exatamente um lote parcial seguido de um concluído, e uma nova execução não adicionou lote nem obrigação. `loadCopy` continua sendo validação/materialização do snapshot exportado, não uma operação de restore/import.
- Nenhuma linha pessoal foi afetada. A conta aleatória criada pelo teste foi limpa; após a execução, as contagens permaneceram em 5 contas, 12 saves, 8 cópias, 27 obrigações, 21 transações e 5 sessões. Fingerprints agregados de contas+saves, cópias, obrigações e transações não mudaram.

## Retomada e estado dos gates

- As preflights antes/depois dos gates confirmaram cluster 5433, system ID `7719628721548576588`, markers/owners corretos, 27 migrations e zero backend ativo. Estado atual: 5 contas, 12 saves, 10 cópias, 27 obrigações, 21 transações e 5 sessões; fingerprints agregados não mudaram. As duas cópias adicionadas pela integração anterior permanecem preservadas.
- QA-50 está **FECHADO: corrigido e validado independentemente** pelo arquivo completo `prepared-world.integration.test.ts`, 2/2 testes, sem filtros.
- Gates concluídos nesta retomada: `finance-ledger.integration.test.ts` completo 3/3 (54,28 s), `finance-migration.integration.test.ts` 1/1 (5,74 s), `finance-recurring-contracts.test.ts` 6/6 (0,25 s), lint total passou (7,40 s), typecheck passou após corrigir TS2345 (8,14 s), arquitetura passou (2,34 s), `prepared-world.integration.test.ts` 2/2 (4,01 s), e a prova focada de 60 competências 1 passou/2 filtrados (48,04 s). A primeira repetição do typecheck nesta retomada falhou no helper de truncagem; o patch genérico foi revisado e a execução independente posterior passou. Evidência detalhada da prova temporal: [qa-60-competencias-2026-12-15.md](qa-60-competencias-2026-12-15.md).
- Gates ainda pendentes: suíte completa, build, E2E e leitura dos números mensais de TV/patrocínios do catálogo oficial. O catálogo dev foi conferido somente leitura: SHA `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`, 3.326 clubes; a distribuição de pagamentos oficiais não foi contabilizada ainda.

## Situação e cobertura pendente

- `prepared-world` completo passou 2/2; `finance-ledger` completo 3/3; migrations 1/1; unitários recorrentes 6/6; lint, typecheck e arquitetura passaram. A prova integrada de 60 competências também passou e está detalhada no arquivo vinculado acima.
- A suíte completa, build e E2E ainda não foram executados nesta retomada. O catálogo oficial foi lido em desenvolvimento somente para SHA/contagem (3.326 clubes); valores e periodicidade mensais oficiais de TV/patrocínios permanecem sem reconciliação.
- A limitação S2 do trigger de termos sobrepostos no mesmo dia do corte permanece registrada pelo revisor; este QA não alterou migrations/triggers.
- A recuperação exporta e carrega snapshots; não há operação de restore/import. A retomada comprovada é do save original, separada da cópia validada.

TASK-022 permanece **EM_ANDAMENTO**. Não há parecer de aceite do usuário.

## Resultado final dos gates coordenados — 15/12/2026

Este bloco posterior substitui as linhas anteriores deste checkpoint que indicavam suíte, build, E2E e inventário mensal ainda pendentes.

### Ambiente e preservação final

- Branch `homologação`, baseline `40576abf79ce242ddc7efd7594d585511e60895e`, Node 26.14.0, PostgreSQL 18.6/Vitest 5.1.0/Chromium.
- Cluster QA `127.0.0.1:5433`, system identifier `7719628721548576588`, markers e owners corretos; 27 migrations até `0027_recurring_schedule_progress`. URLs explícitas; nenhum `.env` carregado; nenhum acesso a 5432.
- Após o E2E: 5 contas, 12 saves, 14 recovery copies, 27 obrigações, 21 transações e 5 sessões; zero backend ativo. As duas copies adicionais foram criadas pelos testes da suíte e mantidas. Fingerprints de contas+saves (`a1d20811bacb1462b77facfa55972188109615c6a2a976c9cbe0e6acfa4b9883`), obrigações por conta (`2a47fd416a903b99bd22ad9b30a5059c64f760cf2d39496b337eb4a7bb497539`) e transações por conta (`6122031040f2d16d6b68ab4d4d35f98549b164b77ad9a0bcfe89b15a84f52af2`) permaneceram estáveis. Fingerprint atual das copies: `7ce62a9ed54628c396bff686e0e82965ae44ef814846d2342dc42be9262c25d0`.
- A conta/carreira pessoal e o catálogo de desenvolvimento não foram escritos. O catálogo oficial em `gestor_futebol_dev` foi apenas lido.

### Execuções finais

| Gate | Resultado |
|---|---|
| `finance-ledger.integration.test.ts` sem filtro | 3/3 passaram, 54,28 s. |
| `prepared-world.integration.test.ts` sem filtro | 2/2 passaram, 4,01 s; QA-50 fechado. |
| `finance-migration.integration.test.ts` sem filtro | 1/1 passou, 5,74 s. |
| `finance-recurring-contracts.test.ts` | 6/6 passaram, 0,25 s. |
| Suíte Vitest serial (`--maxWorkers=1 --reporter=dot`) | 28/28 arquivos, 121/121 testes, zero pulados, 197,55 s. |
| Lint / typecheck / arquitetura / build | Todos passaram, exit 0; tempos 25,3 s / 14,6 s / 2,3 s / 16,5 s. |
| E2E Chromium via Playwright CLI direto, env explícito | 17/17 passaram, zero pulados, 9,6 min; 528 alvos de matriz na fixture e 528 no catálogo oficial, em desktop e telefone paisagem. |
| Prova de 60 competências | 1 teste passou, 2 filtrados, 48,04 s; ver [prova detalhada](qa-60-competencias-2026-12-15.md). |

A primeira suíte completa antes da correção de harness teve 5 testes falhos em 6 arquivos por subprocessos que recarregavam `.env`. Após removidos os flags dos subprocessos e do servidor E2E, a repetição acima passou integralmente; não foi achada falha financeira de produto nessa tentativa inicial.

### Catálogo oficial, limitação e arquivos E2E

- Catálogo de desenvolvimento SHA `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`, 3.326 clubes. TV: 3.326 contratos mensais, 39.912 parcelas, `5.835.363.480.000` centavos anuais (`R$ 58.353.634.800,00`). Patrocínios: 6.652 contratos mensais, 159.648 parcelas conforme duração, `7.351.239.120.000` centavos previstos (`R$ 73.512.391.200,00`). Valores mensais explícitos batem com o anual dividido por 12.
- S2 pendente: o trigger `save_finance_salary_terms_no_overlap` compara vigências armazenadas sem aplicar cortes. Uma troca no próprio dia do corte é bloqueada se o termo antigo armazenado terminar depois dessa data. QA não alterou trigger/migration; o caso precisa ser resolvido no writer de contratos/transferências.
- E2E alterou 68 arquivos de evidência existentes, sem arquivos novos ou removidos. TASK-020 e TASK-022 não foram sobrescritas. O inventário path a path com SHA-256 anterior e posterior está em [qa-e2e-evidence-overwrites-2026-12-15.md](qa-e2e-evidence-overwrites-2026-12-15.md). Os três arquivos TASK-021 alterados e seus hashes completos estão também no [relatório TASK-022](../../../TASK-022.md). Nenhum arquivo foi restaurado por QA; o coordenador fará restauração seletiva.

TASK-022 permanece **EM_ANDAMENTO** devido à limitação S2. Não há aceite de Lucas, commit/push ou início da TASK-023.

## Complemento final — extensão snapshot_v1 para 60 competências

- O caso focado `preserves initial payroll through renewal and blocks undated club changes` passou 1/1 (2 filtrados, 53,70 s) com worker real, avançando `catalog_base_v2` e `snapshot_v1` de 01/01/2027 a 31/12/2031. No v1 foram confirmados 60 batches de agenda e 60 de vencimentos, cada um com 60 competências/outbox; TV 12/12 parcelas e patrocínio 24/24 liquidados; arredondamento 301→151 centavos; cortes salariais A→B→livre; saldo conciliado e retry sem duplicação. Ver a [prova detalhada](qa-60-competencias-2026-12-15.md).
- Depois da alteração do teste, a suíte completa serial foi repetida e terminou exit 0: **28/28 arquivos, 121/121 testes, zero pulados, 201,39 s**. Um processo anterior desta retomada perdeu a sessão antes de seu resumo, por isso não é contado como gate concluído.
- Preflight/postflight: cluster `127.0.0.1:5433`, system identifier `7719628721548576588`, owners/markers e 27 migrations corretos. Contagens finais: 5 contas, 12 saves, 18 recovery copies, 27 obrigações, 21 transações e 5 sessões; zero backends ativos. As quatro cópias incrementais observadas desde o baseline de 14 foram preservadas. Nesta extensão não se recalcularam fingerprints agregados após a suíte; nenhuma linha foi removida.
- O catálogo oficial em `gestor_futebol_dev` permaneceu somente leitura (3.326 clubes e uma versão); 5432 e a carreira pessoal não foram acessados. A limitação S2 do trigger de sobreposição sem considerar cortes permanece registrada e fora deste escopo de QA.

TASK-022 permanece **EM_ANDAMENTO**, sem aceite de Lucas, commit/push ou início da TASK-023.

## Fechamento após assertions de caixa — PC 2

- Repetição final de `finance-ledger.integration.test.ts`: **3/3 passaram**, 121,66 s. O teste agora afirma os valores exatos além da igualdade aritmética: `catalog_base_v2` fecha em 1.010.799.563 centavos (abertura 1.000.000.000 + movimento 10.799.563) e `snapshot_v1` em 1.014.099.563 centavos (+14.099.563).
- Suíte Vitest serial após essa alteração: **28/28 arquivos, 121/121 testes, zero pulados**, exit 0, 329,16 s com Node 24.16.0 e URLs explícitas para o QA 5433. Lint e typecheck foram repetidos depois da assertion e passaram, exit 0. E2E, build e arquitetura já haviam passado após as mudanças de produto/harness; esta repetição alterou somente assertions de teste e documentação.
- Postflight somente leitura no `gestor_futebol_test` da porta 5433: 5 contas, 12 saves, 22 cópias de recuperação, 27 obrigações, 21 transações, 5 sessões e zero outros backends ativos. Quatro cópias adicionais criadas pela suíte foram mantidas. A porta 5432 e o catálogo/saves pessoais não foram acessados.
- A E2E havia sobrescrito 68 evidências rastreadas de outras tasks; o Vitest alterou sete JSONs antigos. Depois de registrar hashes e resultados, as 68 evidências rastreadas e os sete JSONs foram restaurados seletivamente ao conteúdo de `HEAD`. Arquivos novos da TASK-021 ficaram preservados.
- O trigger `save_finance_salary_terms_no_overlap` mantém o limite S2 documentado para o writer futuro de contratos/transferências; esse writer não pertence a TASK-022. Estado técnico: **PRONTA_PARA_REVISAO**, aceite de Lucas em aberto; TASK-023 não iniciada.
