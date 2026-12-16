# TASK-023 — Extrato e projeções financeiras

Estado atual: **PRONTA_PARA_REVISAO — revisão FIN-023-01 a FIN-023-04**. Aceite de Lucas em aberto. TASK-022 aprovada; guia visual aguardando aceite visual; TASK-024 não iniciada. A revisão, os resultados finais e os limites estão ao fim deste relatório. As seções iniciais preservam a entrega anterior e não são apresentadas como prova dos critérios novos.

## Escopo da entrega inicial (histórico)

Financeiro é acessível pela central e por `/career/:saveId/finance`. O módulo usa a conta autenticada, o clube gerenciado e a data mundial persistida. A consulta nova `GET /saves/:saveId/finance/clubs/:clubId/overview?period=month|year&view=summary|full&page=1&pageSize=25` executa uma única UoW **REPEATABLE READ READ ONLY**. Não chama comandos, `ensureOpening` ou duas aplicações em transações separadas. Preserva as rotas anteriores de extrato, obrigações e pagamento por categoria.

`summary` não carrega as linhas do extrato nem calcula projeções; atende ao card com caixa, líquido mensal e atraso/próximo vencimento. `full` acrescenta extrato paginado, agenda em aberto e projeções de mês/ano. Respostas usam `Cache-Control: no-store`; enum/página inválidos retornam 400 e acesso de outra conta, clube não gerenciado ou carreira indisponível retorna 404.

O saldo deriva da abertura efetiva de `snapshot_v1` ou `catalog_base_v2`, inclusive override zero, mais apenas as linhas `cash` daquele clube até a data mundial. O líquido usa as mesmas linhas dentro do mês/ano civil. Totais precedem a paginação; a ordem é data, registro, ID e número da linha. Liquidação resolve categoria pela obrigação vinculada; financiamento não entra na receita operacional; estorno mantém a referência ao original. Dados sem classificação segura aparecem como Outros.

Agenda distingue vencimentos do dia, atraso registrado, vencido aguardando processamento e futuro, com perspectiva de pagar/receber inclusive na contrapartida entre clubes. Parcelas liquidadas não entram no futuro. A projeção contratada é caixa + recebíveis abertos − pagamentos abertos até o horizonte, incluindo pendências vencidas uma vez.

## Hipóteses e simulador da entrega inicial (histórico)

A estimativa considera até três meses civis completos desde a entrada da carreira, excluindo o mês inicial quando incompleto. Somente origens sem contrato e com categoria sustentada entram na média: `ticket.revenue`, `match.prize`, `stadium.cost`, sem obrigação vinculada. Salário, TV, patrocínio e parcelas contratadas ficam fora da extrapolação. Sem amostra elegível, mostra Histórico insuficiente e a base contratada idêntica nos três cenários. Cenários: conservador 80% da receita/120% da despesa estimada; provável 100%/100%; otimista 120%/80%. O saldo contratado não recebe multiplicadores. A estimativa aplica a fração restante do mês e meses futuros; usa BigInt, divisão racional e truncagem final para centavos.

O componente reutilizável `ImpactComparison` recebe efeito imediato assinado, parcelas com datas e folha mensal com término explícito. `ImpactSimulator` monta esse objeto pelos presets: contratação (taxa, parcelas, folha); obra (sinal, parcelas); financiamento (crédito, parcelas). A folha simulada é integral no último dia de cada mês indicado, conforme rótulo da tela. Não adiciona juros e não grava operações. Mostra caixa imediato, base contratada e os três cenários de mês/ano antes/depois; risco negativo é aviso. Cancelar limpa entradas e resultados. Projeções são informativas, sem reserva automática de caixa. Categorias oficiais de salário, TV e patrocínio recebem rótulos em português na apresentação.

## Ambiente e preservação

Baseline local/remoto após `git status` e `git fetch`: `642272131b30a288f1027a86a3c2952f8c1aaad3`, branch homologação. Arquivos não rastreados anteriores de `.vscode/` e TASK-021 preservados. Nenhum reset, stash, merge ou deploy.

Foi criado cluster PostgreSQL exclusivo em `127.0.0.1:5434`, diretório local `FUTEBAS-QA-TASK023-5434`. Cluster novo criado com initdb, sem dados anteriores; provisionamento dedicado confirmou nome esperado `gestor_futebol_test`, owner `futebas_migrator`, marcador `futebas:task-004:test`. As 27 migrations e bases preparadas foram aplicadas no endpoint descartável. URLs fornecidas explicitamente aos processos, sem carregar `.env`. Bancos existentes em 5432/5433 e a carreira pessoal do Novorizontino não foram acessados. Contas e gravações de fixture são descartáveis; capturas não contêm carreira pessoal.

## Matriz de prova

| Caminho / ação | Esperado | Observado | Evidência |
|---|---|---|---|
| HTTP overview nos dois modelos | Abertura 100000; caixa 125000; líquido 25000 centavos | Passou no teste focado | `finance-ledger.integration.test.ts`, caso TASK-023 |
| Venda 30000, recebidos 10000 | Somente 10000 no realizado, 20000 futuro | Passou; financiamento 20000 separado de receita | Mesma integração; [extrato](evidencias/TASK-023/extrato-desktop.png) |
| Projeção com 20000 a receber e 8000 a pagar | 137000 antes de estimativas | Passou em mês e ano | Integração + Chromium |
| Paginação de um movimento | Totais iguais; três IDs distintos | Passou | Integração + controles Próxima/Período |
| Abertura zero nos dois modelos | Zero, sem persistir abertura no GET | Passou no teste focado | Integração TASK-023 |
| Escrita concorrente durante overview | Snapshot anterior integral; leitura seguinte vê delta | Passou no teste focado | Escrita real em conexão distinta após leitura do save |
| Hoje, atraso, pendente de worker | Estados distintos sem alterar dívida | Passou no teste focado | Integração TASK-023 |
| Outra conta/clube e filtros inválidos | 404/400 e nenhum vazamento | Passou no teste focado | HTTP autenticado na integração |
| GET e simulações | Ledger, obrigações, eventos, outbox e recibos inalterados | Passou no fluxo Chromium inicial | `browser.json`, contagens antes/depois |
| Central → Financeiro | Caixa real, líquido e vencimento coerentes | Passou | [Card](evidencias/TASK-023/card-desktop.png) |
| Simular contratação, obra, financiamento; limpar | Comparação correta; nenhum comando persistente | Passou no fluxo inicial | [Simulador](evidencias/TASK-023/simulador-desktop.png) |
| Desktop e paisagem 844×390, 667×375 | Legibilidade e ausência de overflow horizontal | Conferido no Chromium e capturas reais | [844](evidencias/TASK-023/financeiro-844.png), [667](evidencias/TASK-023/financeiro-667.png) |
| Erro de API → tentar novamente | Mensagem recuperável, dados corretos após retry | Passou | Cenário Chromium TASK-023 |
| Reabrir e continuar dois saves | Dados independentes, rota direta preservada | Passou após corrigir guarda de sessão | Cenário Chromium TASK-023 |
| Liquidação conhecida e voltar à central | Card e tela passam a 137000 centavos | Passou | Cenário Chromium TASK-023 |
| Resposta atrasada, toque real e teclado | Nenhuma mistura entre saves, controles funcionais | Passou na E2E integral e repetição focada | E2E TASK-023: resposta de A retida enquanto B abre; contexto Chromium móvel com hasTouch; foco por Tab |
| R$ 20 mi disponíveis / R$ 15 mi futuros; contrapartida | Caixa não reservado e perspectiva correta | Passou na suíte completa | Integração TASK-023: 2000000000 em caixa, 500000000 projetados; obrigação de B para A lida como recebível |

## Defeitos encontrados durante implementação

- Consulta de histórico sem evento/origem era interpretada como janela de três meses pelo comportamento de `greatest` com NULL. E2E exibiu uma janela anterior à carreira. Corrigido com origem explícita e amostra elegível; ausência de histórico permanece distinta de zero.
- A revisão dessa consulta usou `window`, palavra reservada, como nome de CTE e causou HTTP 500. Nome corrigido para `history_window`; repetição do fluxo passou.
- Recarga de `/finance` era redirecionada a Meus jogos pela lista de rotas privadas da sessão. Incluída a rota na guarda existente; recarga e retorno passaram.
- O seletor de período precisava de nome acessível explícito para seleção exata durante o teste; recebeu `aria-label` e passou a troca de mês/ano.
- Preparação de estados de atraso em teste tentou mudar vencimentos imutáveis e foi corretamente recusada pelo banco. A fixture passou a avançar a data mundial e preservar os termos da obrigação; não foi relaxada nenhuma constraint.

## Verificações da entrega inicial (histórico)

| Verificação executada | Resultado |
|---|---|
| Integração focada TASK-023 | 1 passou / 3 filtrados, 12,23 s no checkpoint inicial. |
| Vitest completo, serial, URLs explícitas de 5434, Node 24.16.0 | **30 arquivos / 126 testes passaram, zero pulados**, 303,62 s. Inclui financeiro completo, migrações, mundo preparado, autorização, recovery e os testes de TASK-022 preservados. |
| E2E integral, Chromium, Node 26.14.0, API 3014/frontend 5184, PostgreSQL 5434 | **18/18 passaram, zero pulados**, 8,6 min. TASK-019 255,6 s; TASK-023 15,9 s. |
| E2E TASK-023 após extrair o componente reutilizável e os detalhes dos cenários | **1/1 passou**, 16,4 s de cenário / 26,4 s total. Toque real, teclado, resposta atrasada, três presets e reabertura incluídos. |
| `npm run lint`, `npm run typecheck`, `npm run verify:architecture`, `npm run build` | Todos passaram, exit 0. Lint, tipos e build repetidos após a extração do componente de impacto. |
| `git diff --check` | Passou; avisos LF/CRLF não são falhas de conteúdo. |

Houve duas tentativas adicionais que não aprovaram gates: uma repetição focada atingiu 12 s na navegação inicial para `/login`, antes de abrir a carreira, enquanto o build executava; outra encerrou com timeout de 30 s na subida de webServer, sem executar cenários. A repetição sem build concorrente passou. Não foi comprovado defeito no módulo financeiro por esses dois timeouts. Durante preparação concorrente de fixtures, o worker também registrou conflito de revisão retomável; as assertions do cenário passaram.

O postflight [registrado](evidencias/TASK-023/postflight.json) confirmou porta 5434, nome/owner/marcador esperados, zero contas, saves, obrigações e transações; as duas cópias de recuperação geradas pelos testes foram preservadas. Não houve reset. Os testes regravaram 74 evidências rastreadas anteriores; foram restauradas seletivamente ao baseline com inventário de blobs em [evidencias-restauradas.md](evidencias/TASK-023/evidencias-restauradas.md). Nenhum arquivo não rastreado anterior foi removido ou adicionado ao commit.

Não foram executadas simulações sobre a carreira pessoal, homologação de quatro temporadas em 15 países (TASK-075) ou avaliação visual por Lucas.

## Publicação da entrega inicial (histórico)

Implementação publicada normalmente em `origin/homologação` no SHA `7f6f946ec32c53c60baf6ff46ce7bfd14ce1d68a`, conferido por `git ls-remote`. O [Actions #58](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/49701537118) passou todos os estágios: provisionamento, migrations, lint, typecheck, arquitetura, **30 arquivos / 126 testes** (112,67 s), **18/18 E2E** sem pulos (2,9 min), limpeza do banco descartável e build. O cenário TASK-023 levou 7,5 s no CI. O commit documental de fechamento mantém o mesmo código de produto e terá seu próprio SHA/Actions conferido antes da mensagem final.

Naquela entrega inicial, a TASK-023 ficou **PRONTA_PARA_REVISAO**, com aceite de Lucas em aberto e TASK-024 **NAO_INICIADA**. A revisão posterior reabriu a TASK-023; o estado atual está no início deste relatório. Não houve merge, deploy ou alteração do guia para aceite visual.

## Revisão independente solicitada em 16/12/2026

Baseline revisado: `a1fe9aaaad423e43c996768188002451843ed998`, Actions #59 aprovado. Lucas **não aprovou a TASK-023** e autorizou a correção dos quatro achados, com engenheiro, desenvolvedor, revisor e QA em fases dependentes. [Pedido integral](evidencias/TASK-023/revisao-2026-12-16/pedido-revisao.md), [plano de engenharia aprovado pelo coordenador](evidencias/TASK-023/revisao-2026-12-16/plano-engenharia.md).

### Ambiente protegido da revisão

Novo cluster exclusivo em `127.0.0.1:5435`, criado em diretório novo `FUTEBAS-QA-TASK023-REV-5435`. Preflight confirmou `gestor_futebol_test`, owner/papel migrator `futebas_migrator`, marcador `futebas:task-004:test`, 27 migrations e zero contas, saves e cópias antes das fixtures. [Identidade inicial](evidencias/TASK-023/revisao-2026-12-16/qa-preflight.json). Nenhum acesso aos endpoints preservados 5432/5433/5434. URLs QA explícitas; nenhum `.env`, segredo ou dump pessoal lido. Os 26 arquivos não rastreados do baseline permanecem preservados.

### Reprodução anterior à correção

O QA executou os scripts enquanto `git diff -- backend/src frontend/src` permanecia vazio. As fixtures, contas e saves usados foram criados exclusivamente no cluster QA e preservados para repetir a mesma consulta após o patch. Não houve reset.

| Achado | Estado pré-patch | Esperado | Observado / evidência |
|---|---|---|---|
| FIN-023-01 — projeção contratual | REPRODUZIDO por HTTP/PostgreSQL nos dois modelos | 20 mi + 30 mi TV + 18 mi patrocínio − 36 mi folha = **32 mi** em 31/12/2027 | **20 mi** sem materialização; **24 mi** após somente receitas de janeiro. GET manteve contagens de obrigações, transações, eventos, outbox, recibos e aberturas. [qa-baseline.json](evidencias/TASK-023/revisao-2026-12-16/qa-baseline.json) |
| FIN-023-02 — pagamento ausente | CONFIRMADO ESTATICAMENTE no baseline | Cliente/ação de quitação pelo endpoint existente | Ausência de cliente e ação na tela; não é apresentada como tentativa de pagamento pelo navegador. |
| FIN-023-03 — folha simulada | REPRODUZIDO contra a função da folha real | Vínculo em 16/01, salário mensal de 310.000 centavos → **160.000** centavos | `impactAt` retornava **310.000** centavos. [qa-baseline.json](evidencias/TASK-023/revisao-2026-12-16/qa-baseline.json) |
| FIN-023-04 — composição/estorno | REPRODUZIDO na apresentação/contrato HTTP | Totais por categoria e descrição legível do original | Sem composição/categorias; estorno exibia UUID do movimento. O par financiamento de 10.000 centavos → estorno conciliou corretamente caixa/líquido/dívida: não se alega defeito aritmético nesse par. |

Scripts de prova: `backend/tests/qa/task023-review-baseline.ts` e `task023-review-baseline-reversal.ts` terminaram exit 0, verificando os defeitos esperados da versão antiga. Separadamente, **`task023-review-regression.ts` falhou com exit 1 antes do patch**, nos dois modelos: `expected 3200000000`, `received 2400000000`. A assertion desse script não será reduzida; sua repetição pós-patch deve passar nas mesmas fixtures. Esses scripts não fazem parte da descoberta Vitest padrão e suas contagens são relatadas separadamente.

A primeira montagem de fixture substituiu `financial_data` e recebeu `WORLD_BASE_MONEY_MISSING`; o QA corrigiu a fixture para preservar os campos necessários com merge. Isso não é classificado como defeito de produto. Engenheiro e revisor atuaram em leitura; o desenvolvedor foi o único editor de produto, com reserva exclusiva para seus testes dirigidos. Naquele checkpoint, revisão do patch, QA adversarial, medições e gates ainda estavam pendentes; os resultados posteriores estão abaixo.

### Correções da revisão

| Caminho | Alteração |
|---|---|
| `finance/application/recurring-inputs.ts` e `finance/infrastructure/postgres/postgres-recurring-contracts.ts` | Carga efetiva limitada aos clubes/sujeitos pertinentes e geração compartilhada pelo worker e pela projeção. Snapshot separa origem preservada e vínculo atual; base preparada usa origem fixada, overrides, termos e cortes. Mantém roster original para o sorteio. |
| `finance-recurring-worker.ts`, `query-finance-overview.ts`, `postgres-finance-store.ts` | Worker materializa; overview somente combina compromissos conhecidos com identidades persistidas, incluindo as já liquidadas na deduplicação. Uma leitura RR/read only; summary não carrega a projeção anual. |
| `finance/domain/impact.ts`, `finance-application.ts`, `finance-routes.ts` | Simulação informativa no backend, mesma `salaryForCompetence` da folha, sem escrita. Nova rota `POST /saves/:saveId/finance/clubs/:clubId/simulate-impact`. |
| `frontend/src/features/finance/finance-api.ts`, `category-payment.tsx`, `finance-screen.tsx` e `finance.css` | Pagamento pelo `pay-category` existente: categorias reais, confirmação e resultado completo. Tentativa incerta conserva corpo/chave por carreira para retry, inclusive reload; DTO inválido não confirma pagamento. Simulador apresenta o retorno do backend. |
| Overview/DTO/tela | Composição contábil por categoria antes da paginação; receitas/despesas operacionais separadas de financiamento e demais movimentos. Estorno recebe descrição/natureza/data da origem, inclusive fora do período. |

### Provas independentes após o patch

As datas foram controladas por SQL somente nas fixtures descartáveis; materialização, liquidação e retries usaram os workers e comandos reais. As transições de responsabilidade também são cenários preparados, sem atribuir à TASK-023 interfaces de negociação ou avanço do relógio de outra task.

**A mesma regressão de 32 milhões que falhou antes passou sem alterar suas assertions**, nas duas fixtures originais. [Log](evidencias/TASK-023/revisao-2026-12-16/qa-post-regression.log). O QA então avançou somente essas carreiras descartáveis por 12 competências: em cada mês, consultou antes/depois da materialização, liquidou pelo comando real e repetiu a chave. A previsão anual ficou em **3200000000 centavos** em todas as etapas e igualou o caixa final de dezembro. Cada save gerou 12 parcelas de TV (3000000000), 12 de patrocínio (1800000000) e 12 de folha (3600000000); nenhuma pendência ou duplicação final. [Conciliação mensal e anual](evidencias/TASK-023/revisao-2026-12-16/qa-final-year.json).

O HTTP autenticado e PostgreSQL comprovaram D02: caixa 10000 centavos, Ana 6000 / Bruno 5000 / Carlos 1000 → somente Ana quitada, saldo 4000; Bruno e Carlos seguem vencidos e outra categoria permanece intacta. Caixas 0, 6000 e 12000 também conferidos; chamadas repetidas/concorrentes com a mesma chave devolveram 200 sem novo efeito, revisão antiga 409 e sessão ausente 401. Dez simulações foram comparadas ao oráculo independente e à folha, incluindo fevereiro 28/29, início/fim exclusivo, arredondamento e parcelas dentro/fora do horizonte; contagens econômicas permaneceram iguais. [D02 e simulações](evidencias/TASK-023/revisao-2026-12-16/qa-final-d02.json).

A auditoria encontrou mais três combinações: perda do salário inicial após troca no snapshot, rejeição de termo futuro contra clube atual e perda do zero/duração persistidos ao conhecer transição futura. Os dois primeiros checkpoints bloquearam o fechamento; o desenvolvedor corrigiu e o QA conferiu clones completos nos dois formatos. Responsabilidade inicial de A voltou a 3870000 centavos; futuro de B: 3720000; os casos de salário zero com termo/corte futuro não acrescentaram salário indevido. [Fixtures e resultados](evidencias/TASK-023/revisao-2026-12-16/qa-complete-review-fixtures.json), [primeira auditoria](evidencias/TASK-023/revisao-2026-12-16/revisor-checkpoint-1.md), [segunda](evidencias/TASK-023/revisao-2026-12-16/revisor-checkpoint-2.md), [parecer final do revisor](evidencias/TASK-023/revisao-2026-12-16/revisor-final.md).

A composição independente conciliou 4800000000 centavos de receitas, 3600000000 de despesas e resultado operacional de 1200000000. Nos dois formatos, mudar página de 1 para 25 movimentos não alterou os totais, sobre 38/36 movimentos completos. Financiamento de 10000 centavos em janeiro e estorno em fevereiro produziram, em fevereiro, operacional 0, não operacional −10000, financiamento −10000 e líquido −10000; no ano, líquido 0 e dívida 0. A origem trouxe classificação/data de janeiro. [Composição](evidencias/TASK-023/revisao-2026-12-16/qa-final-composition.json), [estorno fora do período](evidencias/TASK-023/revisao-2026-12-16/qa-final-outside-reversal.json).

O Chromium independente percorreu login → Meus jogos → Continuar → central → Financeiro em 1440×900, 844×390 e 667×375. Conferiu D02 pela tela e SQL, cancelar, nenhuma quitação por insuficiência, resposta perdida depois do commit e retry com a mesma chave, conflito real em duas abas, sessão realmente expirada no banco com login e retomada, e troca de carreira enquanto a resposta anterior estava retida. Comparou os três presets e limpou as simulações sem novos efeitos. [Resultados](evidencias/TASK-023/revisao-2026-12-16/qa-browser.json), [desktop](evidencias/TASK-023/revisao-2026-12-16/qa-browser-payment-1440.png). A primeira passagem móvel tinha contexto `hasTouch/isMobile` mas usava clique. A passagem complementar usou **Locator.tap explícito** nos controles de login, Continuar, card, pagar, cancelar, confirmar, simuladores e retorno à central, nas duas paisagens. [Prova de toque](evidencias/TASK-023/revisao-2026-12-16/qa-browser-touch-only.json), [844](evidencias/TASK-023/revisao-2026-12-16/qa-browser-touch-payment-844.png), [667](evidencias/TASK-023/revisao-2026-12-16/qa-browser-touch-payment-667.png).

A quitação integral também foi comprovada: perder a resposta após commit e recarregar sem dívidas mantém a tentativa anterior; retry recupera o resultado sem pagar novamente. [Integral/reload](evidencias/TASK-023/revisao-2026-12-16/qa-browser-full-category.json). Foco inicial em Voltar, Tab para Confirmar, Escape de volta ao acionador e Enter para reabrir/confirmar passaram. [Modal final 844×390](evidencias/TASK-023/revisao-2026-12-16/qa-browser-confirmation-focus-final.png). O coordenador inspecionou capturas desktop/paisagem e o modal. Isso não é aceite visual de Lucas. O QA raro usou API real sem worker concorrente sobre suas fixtures; a regressão geral usou o servidor E2E com worker normal. Tempos sob preparação simultânea foram excluídos do benchmark oficial.

Houve falhas do harness, preservadas separadamente: revisão sem avanço quando nenhum pagamento ocorre; tentativa de consultar clube IA pela API restrita ao clube gerenciado; e conversão snapshot incompleta, sem contratos de dois jogadores B. A última causou `UNDATED_CONTRACT_OVERRIDE` corretamente. Corrigiu-se a montagem das fixtures e repetiu-se com contratos/sorteios completos; a proteção do produto não foi relaxada. Não se atribuem essas falhas ao produto.

### Limites de contratos e histórico

Não há writer de substituição/renovação comercial ou empréstimo com responsabilidade salarial simultânea nesta task. A projeção consome os dados efetivamente representados, termos/cortes datados e obrigações persistidas; não inventa renovações, rateios ou receita de módulo futuro. A constraint 0026 continua impedindo termos salariais sobrepostos do mesmo sujeito. Futuros writers devem preservar a responsabilidade anterior em termos datados: se sobrescreverem a única evidência inicial e o snapshot contiver valor diferente, a consulta não tem como recuperar o passado com segurança. Essa obrigação de proveniência não autoriza implementar writers de outra task.

### Preparação oficial e desempenho

Catálogo oficial `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`, importado do arquivo versionado em um PostgreSQL QA novo, sem acessar o banco de desenvolvimento. Contagens verificadas: **78.405 ocorrências** (78.348 vinculadas e 57 livres), **3.326 clubes**, 200 divisões, 96 países, 2.400 linhas de calendário, 24 edições e 8.232 partidas preparadas. Ativações anteriores permaneceram intactas. [Resultado estruturado](evidencias/TASK-023/revisao-2026-12-16/qa-official-preparation.json).

| Etapa única | Tempo observado |
|---|---|
| Leitura/validação | 1,943s |
| Importação | 21,365s |
| Identidades | 4,972s |
| Preparação | **2.908,402s — 48min28,402s** |

A preparação usou Node 24.16/PostgreSQL 18 durante outros gates em cluster distinto. O custo ficou concentrado no INSERT da projeção de atletas. Houve crescimento físico e nenhum bloqueador observado; o engenheiro não encontrou trigger customizado ou plano quadrático demonstrado. **A causa desse custo não foi atribuída** e não foi declarada uma otimização de preparo nesta task. [Observação de engenharia](evidencias/TASK-023/revisao-2026-12-16/preparacao-observacao-engenharia.md). Esse custo único não é tempo de login, abrir Meus jogos ou consultar o financeiro.

O metadado `preparedBytes=14901834` corresponde à soma `pg_column_size` das linhas oficiais, sem índices/espaço livre. As seis relações preparadas completas do QA, incluindo outras fixtures, ocupavam 58.179.584 bytes; esse total não é apresentado como espaço exclusivo desta versão. [Tamanhos](evidencias/TASK-023/revisao-2026-12-16/qa-prepared-relation-sizes.json).

Com Node 26.14, repetir o preparo antes/depois do restart da API retornou **reused:true**, a mesma versão 1 e todas as contagens iguais. Os tempos foram 1390,77ms e 725,92ms sob outros gates; são verificações de reutilização, não benchmark ocioso. [Reuso persistido](evidencias/TASK-023/revisao-2026-12-16/qa-official-reuse.json).

O benchmark seguinte ocorreu sem testes/build/preparo concorrentes, com Node 26.14.0, PostgreSQL 18.6, Chromium 158.0.8127.18 e carreira descartável do Novorizontino no catálogo oficial. Todos os tempos observados, em milissegundos:

| Caminho | Amostras | Pior |
|---|---|---|
| Continuar → central com summary utilizável | 420,81 / 509,67 / 204,87 | **509,67** |
| Central → financeiro utilizável | 283,97 / 139,65 / 173,27 | **283,97** |
| HTTP summary, 421 bytes | 36,13 / 14,40 / 11,76 / 15,66 / 12,61 | **36,13** |
| HTTP full, 1761 bytes | 40,13 / 50,42 / 54,19 / 53,39 / 48,15 | **54,19** |

O plano real selecionou **22 atletas** pelo índice de clube, com 22 buscas unitárias por PK no catálogo; não houve varredura das 78.405 ocorrências. Execução do SELECT: 1,103ms; planejamento: 19,264ms. Revisão 2, obrigações 0, transações 0, eventos 2, outbox 2, recibos 2 e aberturas 0 permaneceram iguais. [Amostras e plano completos](evidencias/TASK-023/revisao-2026-12-16/qa-official-performance.json). O benchmark oficial cobre `catalog_base_v2`; snapshot integral oficial não foi criado somente para essa medição. A compatibilidade snapshot foi provada nas fixtures completas e na regressão. A primeira tentativa do harness abortou o login ao navegar antes de concluí-lo, sem amostras financeiras; a espera pelo fluxo correto foi corrigida, sem aumentar limites.

### Gates finais e interface da revisão

Foi provisionado outro cluster QA exclusivo em 5436, com 27 migrations e inicialmente zero contas/saves/cópias/catálogos, para separar regressão completa das fixtures preservadas em 5435. [Preflight dos gates](evidencias/TASK-023/revisao-2026-12-16/gates-preflight.json). Gates locais finais em Node 26.14.0, PostgreSQL real e Chromium:

| Verificação | Resultado final |
|---|---|
| `npm run lint` | Exit0, projeto inteiro, após corrigir catch vazio apenas no harness QA. [Log](evidencias/TASK-023/revisao-2026-12-16/gate-lint-delivery-final.log). |
| `npm run typecheck` | Exit0. [Log](evidencias/TASK-023/revisao-2026-12-16/gate-typecheck-delivery-final.log). |
| `npm run verify:architecture` | Exit0. [Log](evidencias/TASK-023/revisao-2026-12-16/gate-architecture-delivery.log). |
| Suíte completa equivalente a `npm test` | **34 arquivos / 176 testes, zero pulos**, 334,22s. [Log](evidencias/TASK-023/revisao-2026-12-16/gate-vitest-final3.log). |
| E2E integral fresh, checkpoint2 | **18/18, zero pulos**, 12,9min; 782,89s de comando. [Log](evidencias/TASK-023/revisao-2026-12-16/gate-e2e-fresh.log). |
| E2E integral reutilizado, código final | **18/18, zero pulos**, 8,2min; 499,32s de comando; startup confirmou `reutilizada=true`. TASK-023 levou16,7s. [Log](evidencias/TASK-023/revisao-2026-12-16/gate-e2e-reused.log). |
| `npm run build` | Backend/frontend exit0, 32,73s. [Log](evidencias/TASK-023/revisao-2026-12-16/gate-build.log). |
| `git diff --check` e `git diff --cached --check` | Exit0 após conferir também os arquivos novos no staging. [Log](evidencias/TASK-023/revisao-2026-12-16/gate-diff-check.log). |

Vitest e Playwright foram executados pelos mesmos runners dos scripts npm, diretamente com Node 26 e URLs explícitas, para não carregar `.env`. `--reporter=verbose` apenas tornou os tempos individuais auditáveis na última suíte. Os focados com três/quatro casos fora pelo filtro estão registrados separadamente e não são chamados de suíte completa. Os harnesses independentes QA também não são somados aos 176 testes ou 18 E2E.

O primeiro E2E integral passou **18/18, zero pulos**, em 782,89s de comando (12,9min relatados pelo Playwright). Começou no checkpoint2; a correção pontual de proveniência futura do loader foi concluída durante essa passagem, sem reiniciar a API já carregada. Portanto, esta execução prova o provisionamento/navegação fresh daquele checkpoint; a repetição prepared e os gates finais devem executar o código final. [Log fresh](evidencias/TASK-023/revisao-2026-12-16/gate-e2e-fresh.log).

A primeira suíte Vitest integral terminou **161 passaram /1 falhou, 34 arquivos, zero pulos**, em 389,97s. A falha `finance-ledger.integration.test.ts:1860` apontou `UNDATED_CONTRACT_OVERRIDE` no worker snapshot: o teste copiava todos os jogadores, mas criava contratos somente para o clube A. É a mesma inconsistência de montagem que o QA já havia diagnosticado em sua fixture. O desenvolvedor foi autorizado a completar os contratos dos demais clubes com catálogo/semente/salários reais, preservando os asserts e a proteção de produto. A primeira falha permanece em [gate-vitest.log](evidencias/TASK-023/revisao-2026-12-16/gate-vitest.log); não é um gate aprovado.

Depois da correção da fixture, o focado passou 1/1 (três casos fora pelo filtro), em 126,41s. Uma segunda suíte integral passou 175/176, mas `world-queries.integration.test.ts` atingiu o limite implícito de 5000ms; todos os testes financeiros passaram. O caso isolado passou novamente com o mesmo limite e asserts, em 7,55s totais. A leitura verificou que esse único teste funcional reúne três inicializações de mundo em subprocessos, 62 chamadas HTTP e pelo menos 15 operações SQL diretas, sem assert de SLA. Foi dado a ele um orçamento explícito de 30000ms, sem mudar consultas, asserções, produto ou configuração global. A causa exata dos 5s observados não foi atribuída; não se declara correção de desempenho a partir do retry. A suíte integral seguinte passou 176/176, e a medição financeira permanece independente. [Falha intermediária](evidencias/TASK-023/revisao-2026-12-16/gate-vitest-final.log), [retry com limite original](evidencias/TASK-023/revisao-2026-12-16/gate-world-query-retry.log).

O QA também acrescentou a fronteira de **salário futuro já materializado pelo comando público**, com os 14 campos comparados iguais ao gerador. A projeção deduplicou corretamente, mas o worker tentou inserir outro ID para a mesma origem e falhou na chave única. [Comparação dos campos](evidencias/TASK-023/revisao-2026-12-16/qa-future-materialization-fields.json). É um defeito real adicional dentro de FIN-023-01. A [regressão falhou antes](evidencias/TASK-023/revisao-2026-12-16/qa-future-materialization-regression-before.log) e [passou depois](evidencias/TASK-023/revisao-2026-12-16/qa-future-materialization-regression-after.log), com as mesmas assertions, carreira, obrigação e cursor preservados.

O worker agora busca as identidades em lote sob o lock do save, compara campos econômicos e preserva rótulos/fingerprint/ID/liquidação existentes. Reuso integral atualiza somente cursor na mesma transação; lote misto cria eventos/recibo/revisão apenas para os ausentes; divergência reverte tudo. Não há `ON CONFLICT DO NOTHING` silencioso. O QA retomou agosto→dezembro, manteve a previsão de 111200 centavos e comprovou zero efeito financeiro no passo de reuso integral. Os cinco casos adicionais — nomes diferentes, já liquidada, valor, data e beneficiário divergentes — passaram com preservação ou rollback conforme esperado. [Adversarial](evidencias/TASK-023/revisao-2026-12-16/qa-future-materialization-adversarial.json), [plano complementar](evidencias/TASK-023/revisao-2026-12-16/plano-reuso-materializacao.md), [reauditoria sem bloqueio identificado](evidencias/TASK-023/revisao-2026-12-16/revisor-reuso-final.md). A regressão original de 32 milhões também foi repetida no worker final e passou nos dois formatos. [Log](evidencias/TASK-023/revisao-2026-12-16/qa-original-regression-final-worker.log).

Dois workers reais com pools separados também foram executados simultaneamente no mesmo save: 24 obrigações/24 origens, sem evento duplicado, origem preexistente preservada e cursor completo. [Concorrência](evidencias/TASK-023/revisao-2026-12-16/qa-two-recurring-workers.json). Dois homônimos com salário/competência iguais produziram duas obrigações de 310000 centavos, por IDs distintos. [Homônimos](evidencias/TASK-023/revisao-2026-12-16/qa-player-homonyms.json). Nove consultas summary em três fixtures, incluindo carreira sem abertura financeira, não carregaram extrato/composição/projeções e não escreveram. [Summary](evidencias/TASK-023/revisao-2026-12-16/qa-summary-readonly.json).

Os pareceres finais do revisor e QA não identificam bloqueador técnico restante nas provas executadas. [Matriz final](evidencias/TASK-023/revisao-2026-12-16/qa-matriz.md), [relatório QA](evidencias/TASK-023/revisao-2026-12-16/qa-resultados.md). Não houve reset ou recuperação em cópia específicos deste patch pelo QA independente; a suíte integral inclui a cobertura de recovery já existente, sem confundir as duas provas. Foi observado um conflito de revisão retomável do worker durante preparação concorrente de fixture no E2E final; o cenário terminou aprovado, sem erro de interface ou duplicação.

### Preservação e fechamento da revisão

Os 80 artefatos rastreados regravados pelos testes foram restaurados seletivamente aos blobs do baseline, com inventário dos 293 arquivos protegidos. Produto e arquivos não rastreados anteriores não foram restaurados/apagados. [Auditoria de preservação](evidencias/TASK-023/revisao-2026-12-16/evidencias-restauradas.json). Todas as novas provas ficam no diretório desta revisão, preservando as entregas anteriores.

Postflight confirmou os dois endpoints isolados, owner/marcador corretos e ausência de reset: 5435 preservou 27 contas/63 saves próprios, 170 transações e 322 obrigações; 5436 terminou sem contas/saves/transações/obrigações e manteve seis cópias de recuperação geradas pelos testes. Os endpoints preservados 5432/5433/5434 e a carreira pessoal do Novorizontino não foram acessados. [Postflight](evidencias/TASK-023/revisao-2026-12-16/postflight.json). Servidores HTTP/Vite e os dois clusters PostgreSQL QA foram encerrados normalmente; dados e diretórios das fixtures mantidos.

TASK-023 **PRONTA_PARA_REVISAO**, sem aceite de Lucas. TASK-022 **APROVADA**; TASK-024 **NAO_INICIADA**. O guia continua **aguardando aceite visual**. Commit/push e conferência do Actions final são registrados no fechamento de publicação; não houve merge ou deploy.

### Publicação da revisão

Correção publicada normalmente em **`origin/homologação`**, commit **`047772b8d0bf6e85415803eba694d66e316611bb`**, com hash remoto conferido. O [Actions #60](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/49719441207) passou provisionamento/migrations em PostgreSQL novo, lint, tipos, arquitetura, **34 arquivos/176 testes** em130,56s, **18/18 E2E sem pulos** em3,3min, limpeza do banco descartável e build. [Registro da publicação](evidencias/TASK-023/revisao-2026-12-16/publicacao-implementacao.json).

Este fechamento documental mantém o mesmo código de produto. A execução correspondente ao último SHA publicado é conferida na mensagem final de entrega; a CI da implementação acima não é usada como substituta dessa conferência. A árvore rastreada ficou limpa após o commit de implementação, com as26 entradas não rastreadas anteriores preservadas. Nenhum aceite de Lucas foi registrado; TASK-024 não iniciada.

## Conferência pelo jogador

Em uma carreira descartável, abrir Financeiro pelo card. Conferir o período civil e os três saldos do resumo; paginar o extrato e verificar a categoria da venda e do financiamento. Na agenda, conferir parcelas ainda em aberto. Alternar os cenários e observar a janela/amostra. No simulador, comparar cada preset, adicionar/remover parcelas e limpar. Voltar à central, reabrir e recarregar. Usar teclado e telefone deitado. Nenhuma simulação confirma compra, obra ou financiamento.
