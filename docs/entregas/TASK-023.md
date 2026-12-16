# TASK-023 — Extrato e projeções financeiras

Estado: **PRONTA_PARA_REVISAO**. Aceite da TASK-023 em aberto. TASK-022 aprovada tecnicamente por autorização explícita de Lucas; guia visual aguardando aceite visual. TASK-024 não iniciada.

## Escopo implementado

Financeiro é acessível pela central e por `/career/:saveId/finance`. O módulo usa a conta autenticada, o clube gerenciado e a data mundial persistida. A consulta nova `GET /saves/:saveId/finance/clubs/:clubId/overview?period=month|year&view=summary|full&page=1&pageSize=25` executa uma única UoW **REPEATABLE READ READ ONLY**. Não chama comandos, `ensureOpening` ou duas aplicações em transações separadas. Preserva as rotas anteriores de extrato, obrigações e pagamento por categoria.

`summary` não carrega as linhas do extrato nem calcula projeções; atende ao card com caixa, líquido mensal e atraso/próximo vencimento. `full` acrescenta extrato paginado, agenda em aberto e projeções de mês/ano. Respostas usam `Cache-Control: no-store`; enum/página inválidos retornam 400 e acesso de outra conta, clube não gerenciado ou carreira indisponível retorna 404.

O saldo deriva da abertura efetiva de `snapshot_v1` ou `catalog_base_v2`, inclusive override zero, mais apenas as linhas `cash` daquele clube até a data mundial. O líquido usa as mesmas linhas dentro do mês/ano civil. Totais precedem a paginação; a ordem é data, registro, ID e número da linha. Liquidação resolve categoria pela obrigação vinculada; financiamento não entra na receita operacional; estorno mantém a referência ao original. Dados sem classificação segura aparecem como Outros.

Agenda distingue vencimentos do dia, atraso registrado, vencido aguardando processamento e futuro, com perspectiva de pagar/receber inclusive na contrapartida entre clubes. Parcelas liquidadas não entram no futuro. A projeção contratada é caixa + recebíveis abertos − pagamentos abertos até o horizonte, incluindo pendências vencidas uma vez.

## Hipóteses e simulador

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

## Verificações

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

## Publicação e fechamento

Implementação publicada normalmente em `origin/homologação` no SHA `7f6f946ec32c53c60baf6ff46ce7bfd14ce1d68a`, conferido por `git ls-remote`. O [Actions #58](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/49701537118) passou todos os estágios: provisionamento, migrations, lint, typecheck, arquitetura, **30 arquivos / 126 testes** (112,67 s), **18/18 E2E** sem pulos (2,9 min), limpeza do banco descartável e build. O cenário TASK-023 levou 7,5 s no CI. O commit documental de fechamento mantém o mesmo código de produto e terá seu próprio SHA/Actions conferido antes da mensagem final.

TASK-023 **PRONTA_PARA_REVISAO**, aceite de Lucas em aberto. TASK-024 **NAO_INICIADA**. Não houve merge, deploy ou alteração do guia para aceite visual.

## Conferência pelo jogador

Em uma carreira descartável, abrir Financeiro pelo card. Conferir o período civil e os três saldos do resumo; paginar o extrato e verificar a categoria da venda e do financiamento. Na agenda, conferir parcelas ainda em aberto. Alternar os cenários e observar a janela/amostra. No simulador, comparar cada preset, adicionar/remover parcelas e limpar. Voltar à central, reabrir e recarregar. Usar teclado e telefone deitado. Nenhuma simulação confirma compra, obra ou financiamento.
