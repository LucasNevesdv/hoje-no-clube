# TASK-025 · Motor de ligas e classificação

**PRONTA_PARA_REVISAO**, com parecer independente **APROVADA_TECNICAMENTE** para `df0de65f805661829eb17d819887d630369c0e19` e aceite de Lucas em aberto. O ponto de partida foi `a16fd12fd6116a84f758d5724ebb4d0d4d094f84`. As dependências TASK-007 e TASK-024 foram conferidas. A TASK-026 segue `NAO_INICIADA`. [Parecer final do Sol](evidencias/TASK-025/revisao-sol/rodada-2/parecer.md) · [Liberação da TASK-024](../decisoes/2026-12-27-task024-liberacao-tecnica.md) · [CI da base](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52051373138)

## Verificações da candidata publicada

A CI de `df0de65` passou em lint, typecheck, arquitetura e build. A suíte geral teve 392 testes aprovados e um opt-in reservado à execução oficial. O Chromium padrão passou nos 18 testes ativados e reservou dois opt-ins ao ambiente oficial. A suíte focada de ligas passou 65/65, e o checkout de revisão passou 71/71 somando a regressão de pré-entrada. [CI da candidata](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52053123338) · [Oráculo independente](evidencias/TASK-025/revisao-sol/rodada-2/oraculo.txt)

A regressão financeira oficial executou 30 testes focais, a integração anual/cruzada, as cópias em ambos os formatos e o E2E com sete cenários de recuperação. O PostgreSQL descartável terminou com o catálogo oficial, 81 migrations e zero contas, saves, cópias e jobs. A máquina pessoal e a carreira do Novorizontino ficaram fora dos ensaios. [Integridade e recuperação](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52053133409)

No SHA desta task, o próprio revisor acionou oito séries no navegador com o catálogo de 3.326 clubes. Em 492 avanços, o pior dia comum foi 767,9 ms e o pior fechamento foi 3.269,7 ms, com zero violações dos tetos de 1.500/5.000 ms. O caminho incluiu abertura da carreira, central, avanço, financeiro, toque em paisagem e reinício dos serviços. As capturas registram essa regressão de produto. A classificação da TASK-025 é verificada pelos resultados do domínio. [Medições por calendário](evidencias/TASK-025/regressao-024.json) · [Runner do Sol](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52053145994) · [Financeiro no desktop](evidencias/TASK-025/finance-desktop.png) · [Financeiro em paisagem](evidencias/TASK-025/finance-mobile-landscape-844x390.png)

O diretório lógico `packages/domain/competitions/league/` da ficha corresponde a `backend/src/modules/competition-catalog/domain/league/`. Esse caminho coloca os cálculos no domínio esportivo ao lado dos contratos `CompetitionPhase`, `CompetitionGroup`, `RoundRobinFormat` e `Tiebreaker`. [ADR-0001](../adr/0001-arquitetura-e-contratos.md) · [Contrato esportivo](../dados/contrato-catalogo-esportivo.md)

## Classificação conferida por resultados

Na liga de quatro clubes, todos partiram com zero jogos e zero pontos. Com vitória valendo três e empate valendo um, C terminou na frente após seis partidas. A soma de gols marcados e sofridos foi 12 em cada coluna, em 12 participações. As equipes ganharam 16 pontos ao todo.

| Clube | J | V | E | D | GP | GC | SG | P |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| C | 3 | 2 | 1 | 0 | 4 | 2 | +2 | 7 |
| A | 3 | 1 | 1 | 1 | 2 | 1 | +1 | 4 |
| B | 3 | 1 | 0 | 2 | 4 | 5 | −1 | 3 |
| D | 3 | 0 | 2 | 1 | 2 | 4 | −2 | 2 |

O último resultado em 13/06/2027 emitiu um evento de conclusão de grupo, um de fase e **um de edição**, com C como campeão. Reenviar o mesmo resultado devolveu uma lista vazia de efeitos. Quando a última partida foi adiada para 19/12/2027, a data efetiva do encerramento passou a dezembro. Com a vitória valendo dois pontos, o mesmo histórico deu C=5, A=3, B=2 e D=2. B ficou acima de D pelo saldo. [Partidas, evolução por rodada e evento integral](evidencias/TASK-025/caso-a.json)

No caso B, A venceu B por 1×0, C venceu A por 1×0 e B venceu C por 4×0. Os três chegaram a três pontos. Pelo saldo, a ordem foi B, A, C. Com D e os três confrontos adicionais da ficha, A e B chegaram a seis pontos. A prioridade do confronto direto deu A, B, D, C. A prioridade do saldo deu B, A, C, D. Os testes repetiram ambas as ordenações trocando os IDs dos clubes. [Casos manuais e replay](../../backend/tests/unit/league-engine.test.ts)

## Contrato para o consumidor

O motor recebe os clubes resolvidos do catálogo, conta, save, edição, versão das regras, fases, transições e confrontos publicados quando disponíveis. A tabela e os recibos pertencem à instância daquele save e edição. Uma confirmação valida escopo, ID, mando, adversários, data civil e gols antes de alterar as duas linhas afetadas. Observadores recebem cópias. A reconstrução usa as mesmas partidas e os mesmos IDs de eventos. Uma chave reapresentada com outro placar ou uma segunda chave para o mesmo jogo gera conflito.

As consultas expõem partidas agendadas, adiadas, sem confirmação e confirmadas. Até a confirmação explícita, o placar fica nulo. Cada grupo tem sua tabela e cada fase depende dos próprios grupos. A relação de fases vem das transições. Uma fase classificatória pode ser declarada com `titleGroup: null`. Um grupo terminal designado só entrega o título quando toda a edição e suas colocações estão definidas. Uma fase posterior de copa mantém a conclusão da edição pendente. A confirmação final leva data, regras e tabela para um futuro consumidor de premiação.

O armazenamento durável de recibos e a publicação transacional futura cabem ao consumidor. A TASK-025 fornece o contrato de domínio e IDs determinísticos para deduplicação. As telas existentes continuam lendo os estados que já consumiam. A entrada de um resultado nesta task é explícita. A tela de classificação e a simulação das partidas pertencem às tasks correspondentes. [Motor e tipos](../../backend/src/modules/competition-catalog/domain/league/league-engine.ts)

## Cobertura

| Regra | Evidência |
| --- | --- |
| Rodadas, mandos, folgas, IDs e calendário publicado | 5 clubes produzem 10 ou 20 jogos. Em dois turnos, 18 produzem 306 e 20 produzem 380. Três edições versionadas de Brasil e Alemanha conservaram 992 confrontos, tanto com calendário publicado como com a rotação legada. [Calendários e testes de paridade](../../backend/tests/unit/league-fixtures.test.ts) |
| Empates e prioridades | Critérios refinam os blocos na ordem configurada. A minitabela considera apenas o bloco pertinente. O motor expõe posição compartilhada e motivo quando faltam cartões, política de reaplicação ou decisão esportiva. O fair play usa os pontos disciplinares fornecidos pela competição. Sorteio, jogo extra e critérios externos dependem de resolução explícita. [Testes de desempate](../../backend/tests/unit/league-tiebreakers.test.ts) |
| Replay e isolamento | O QA verificou repetição, troca de IDs, partidas de outra edição, conflito de payload, dois grupos e duas carreiras independentes. As sementes 28, 71, 803 e 1647 variam participantes, turnos, placares, pontos e ordem. Um segundo cálculo confere todas as linhas após cada evento. [QA exploratório](evidencias/TASK-025/qa-dominio.json) |
| Datas, título e transições | Jogo adiado preserva a data publicada e registra a data efetiva. Uma fase exclusiva de classificação termina sem premiar um campeão. Inverter a lista de fases e a ordem das confirmações preserva a final indicada pelo grafo. [Testes do estado de jogo e da edição](../../backend/tests/unit/league-match-state.test.ts) |
| Custo por grupo | Uma liga com 20 clubes e 380 resultados foi processada ao lado de outros 31 grupos, totalizando 640 clubes. A prova local em Node 24.16.0 mediu 5,08 ms para as 380 confirmações. Os demais 31 grupos preservaram seus zeros. Esse intervalo cobre o motor em memória. [Teste de custo](../../backend/tests/unit/league-cost.test.ts) |

A candidata inicial `9eb48f5` exigia número de turno na lista publicada, impunha inversão de mando e inferia o campeão pela última fase do array. A revisão independente reproduziu os três casos. A correção aceita o formato `ScheduledMatch` da pré-entrada, conserva o turno explícito ou o deriva pela rodada publicada do par. A lista oficial só precisa alternar o mando quando o regulamento declara `returnHomePolicy: "reverse"`. A extração da rotação deixa intactos os IDs e as datas antigos. O QA também reproduziu um replay divergente para IDs Unicode distintos que uma ordenação regional considerava iguais. A ordenação dos eventos finais agora usa a identidade exata dos IDs. [Primeiro parecer](evidencias/TASK-025/revisao-sol/rodada-1/parecer.md)

Para repetir os testes do domínio, rode `npm test -- league` em um checkout preparado para QA. O teste de unidade não acessa banco. Para a regressão de calendário pré-entrada, rode `npm test -- league pre-entry-sport`. Os workflows oficiais de avanço e integridade usam Chromium e PostgreSQL efêmeros com catálogo completo e worker normal. [Contagem e resultado dos testes de liga](evidencias/TASK-025/testes-liga.json)
