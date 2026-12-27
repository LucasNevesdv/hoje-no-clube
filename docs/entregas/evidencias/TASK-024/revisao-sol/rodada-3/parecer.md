# Parecer independente da TASK-024

**APROVADA_TECNICAMENTE** para `8ad75bdf24780aa437b71824ab0571a5cbb161a8`, SHA confirmado na branch remota `homologação` de `LucasNevesdv/hoje-no-clube`. Checkout destacado limpo em `C:\futebas-sol-audit-024r3`. A revisão abrangeu o histórico financeiro a partir do pai de `35ec601`, as migrations efetivas e o fluxo normal do jogador. O orquestrador selecionou explicitamente o modelo `gpt-6.2-sol` e o agente `/root/sol_round3_024`. A autodescrição do agente informa Codex baseado em GPT-6, sem identificador mais específico que o registrado pelo orquestrador.

A análise usa a decisão de 27/12/2026. Cada clique comum, inclusive o primeiro e a virada sem trabalho financeiro, tem limite de 1.500 ms. Fechamento e virada com trabalho mensal demonstrado têm limite de 5.000 ms. A IA guarda fatos agregados e deriva as contrapartidas na consulta do diário. O detalhamento individual do clube gerido começa na posse.

## Desempenho

Executei o benchmark em runner GitHub efêmero com PostgreSQL 18.6, Node 26.14.0, catálogo oficial e Chromium com a pilha normal de frontend, API e worker. A execução própria fez três séries anuais, três cruzadas e mais uma de cada após reinício, totalizando 492 avanços. O implementador fez a mesma matriz em execução separada no mesmo SHA. Baixei os dois ZIPs e recalculei 984 registros. Em cada linha, derivei intervalo do clique ao último carimbo de interface utilizável ou de leitura durável, reconferi a continuidade de datas e revisões, igualdade de saldo e revisão entre UI e PostgreSQL, regra de classificação e presença do toque no fim da série. A comparação com os limites usou precisão bruta.

| Origem | Série | Calendário e classe | n | Mediana (ms) | p95 (ms) | Máximo (ms) | Avanço do máximo | Excesso |
| --- | --- | --- | ---: | ---: | ---: | ---: | --- | ---: |
| Revisor | Principal | Anual comum | 174 | 263,350 | 530,700 | 597,000 | 07→08/02 | 0 |
| Revisor | Principal | Anual mensal | 6 | 2.173,100 | 3.647,000 | 3.647,000 | 30→31/01 | 0 |
| Revisor | Principal | Cruzado comum | 183 | 262,700 | 500,100 | 594,900 | 12→13/07 | 0 |
| Revisor | Principal | Cruzado mensal | 6 | 2.330,700 | 2.543,900 | 2.543,900 | 30→31/08 | 0 |
| Revisor | Reinício | Anual comum | 58 | 245,400 | 495,400 | 531,700 | 01→02/03 | 0 |
| Revisor | Reinício | Anual mensal | 2 | 2.195,000 | 2.276,800 | 2.276,800 | 27→28/02 | 0 |
| Revisor | Reinício | Cruzado comum | 61 | 248,900 | 496,500 | 736,400 | 01→02/07 | 0 |
| Revisor | Reinício | Cruzado mensal | 2 | 2.281,050 | 2.481,300 | 2.481,300 | 30→31/08 | 0 |
| Implementador | Principal | Anual comum | 174 | 231,800 | 491,400 | 517,600 | 19→20/01 | 0 |
| Implementador | Principal | Anual mensal | 6 | 2.395,850 | 2.727,900 | 2.727,900 | 27→28/02 | 0 |
| Implementador | Principal | Cruzado comum | 183 | 231,400 | 318,300 | 376,800 | 01→02/07 | 0 |
| Implementador | Principal | Cruzado mensal | 6 | 2.152,800 | 2.428,200 | 2.428,200 | 30→31/08 | 0 |
| Implementador | Reinício | Anual comum | 58 | 227,650 | 337,700 | 457,100 | 14→15/01 | 0 |
| Implementador | Reinício | Anual mensal | 2 | 2.090,200 | 2.148,900 | 2.148,900 | 30→31/01 | 0 |
| Implementador | Reinício | Cruzado comum | 61 | 231,400 | 318,800 | 624,300 | 01→02/07 | 0 |
| Implementador | Reinício | Cruzado mensal | 2 | 1.970,850 | 2.011,700 | 2.011,700 | 30→31/08 | 0 |

Os primeiros cliques da execução própria foram de 332,3 a 736,4 ms. As 16 viradas do meu conjunto, sem trabalho mensal novo nos destinos observados, ficaram de 198,3 a 396,2 ms sob o teto comum. O toque em viewport de telefone em paisagem ficou de 245,7 a 531,7 ms. Revi capturas da central em erro financeiro, retorno recuperado e extrato desktop e móvel. Os meses de 28, 29, 30 e 31 dias foram testados diretamente no domínio, com datas esperadas de fechamento e virada, e limiares exatos e logo acima de 1.500 e 5.000 ms. A série instrumentada de navegador usa janeiro/fevereiro e julho/agosto de 2027. As medições pertencem aos runners e o viewport móvel foi emulado. [Runner do revisor](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52050375502) · [Runner do implementador](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52050396089)

## Matriz de integridade

| Critério | Resultado e evidência |
| --- | --- |
| Saldo em centavos dos 3.326 clubes nos dois calendários e competências consecutivas | **PASSOU.** Recalculei 13.304 registros brutos do runner de integridade com inteiros arbitrários. Comparei abertura + TV + patrocínio − salários pagos − baixas tardias com saldo publicado para cada clube. Conferi categorias brutas contra catálogo e continuidade por clube. Somatórios idênticos nos dois calendários, 4.754.346.100.000 → 4.978.386.775.000 → 5.202.427.450.000 centavos. Zero divergências. |
| Diário agregado e histórico detalhado do gestor | **PASSOU.** Cada runner publicou 53.200 fatos compactos e 319.200 pernas virtuais nas oito séries, sem pernas físicas ou detalhes da IA nos novos saves. Recalculei os resumos mensais em centavos e contei os clubes e as partidas do diário. O banco deriva caixa e contrapartida a partir dos valores de origem. |
| Folha quitada, aberta, parcial e antiga | **PASSOU.** Reprodução direta do plano diferenciou 12.345 centavos quitados com override nulo de 12.345 ainda devidos com override zero. Pagamento tardio grava a quantia no fato e deixa o evento só com as referências. Migration 0080 valida igualdade dos valores históricos convertidos e preserva montante parcial. A integração PostgreSQL cobre checagem de valores parciais e amostras inválidas. |
| Referências inválidas, catálogo vizinho, concorrência e integridade da escrita | **PASSOU.** O opt-in PostgreSQL executou testes negativos do livro, worker, controles, FK de catálogo do save e clube, rollback e repetição. O novo teste verifica rejeição de troca de catálogo com fatos existentes e exclusão que remove só os fatos do save descartável de origem. |
| Posse, cópia e reabertura de `snapshot_v1` e `catalog_base_v2` | **PASSOU.** Prova externa com catálogo oficial, reabertura em 01/03/2027, revisão 1395 e saldo de 53.690.000 centavos em ambos modelos. O primeiro mês tem 37 salários agregados de 5.515.000 centavos. O mês após a posse tem 37 lançamentos individuais. |
| Teclado, toque, concorrência, reload, retry e falha de rede | **PASSOU.** Clique/toque no runner próprio. Opt-in externo comprova 409 real com Enter e duas abas na data 06/07, revisão 12. O único job adicional avançou para 07/07, revisão 14, com um evento e um outbox. Na perda de resposta após commit, a aba repetiu a mesma chave, obteve o mesmo job e recarregou em 08/07, revisão 16, com um evento e um outbox. Também houve falha transitória antes do commit, recuperação do mesmo job, duplo clique, reload durante execução e reconexão. |
| Retomada, interface e ausência de resíduos | **PASSOU.** Reinício da pilha, prova de falha e atualização do financeiro sem avanço adicional, navegação desktop e toque em paisagem e extratos renderizados. Pós-flight isolado com 3.326 clubes e zero contas, saves, cópias, jobs, clientes ativos ou objetos de injeção QA. |
| CI e SHA | **PASSOU.** CI geral verde com lint, typecheck, arquitetura, 327 testes Vitest, 18 E2E, limpeza e build. Um Vitest e dois E2E opt-in pulados no geral tiveram execução dedicada. Integridade oficial verde com 30 testes focais, um teste oficial dos dois calendários, cópia e reabertura nos dois modelos, e um E2E de recuperação. Os quatro workflows apontam para o SHA aprovado. |

[Integridade oficial](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52050346747) · [CI geral](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52050346877)

## Achados da rodada e rechecagem

| Achado | Reprovação original | Resultado no SHA aprovado |
| --- | --- | --- |
| SOL024-R3-01 · alta · persistência duplicada | Em `23582ba`, para grupo com salário de 12.345 centavos pago integralmente, `compact-ai-finance-plan.ts` entregava 12.345 devido, 12.345 pago e −12.345 líquido para escrita. O evento de baixa tardia repetia o valor da tabela. | **Corrigido.** 0080 guarda a quantia original e, quando necessário, apenas um override de pagamento efetivamente diferente. Pago e líquido são colunas virtuais; baixa tardia aponta para o fato sem duplicar a quantia. Repeti o ensaio de entrada original no planejador. |
| SOL024-R3-02 · evidência obrigatória · saldos compactos | A conciliação antiga de `world-time-official.integration.test.ts` apresentava um clube gerido por calendário no livro individual. | **Sanado.** O novo oráculo compara saldo de produção por clube com categorias brutas de origem. Os quatro conjuntos de saldos e a continuidade entre meses foram recalculados independentemente no SHA final. |
| SOL024-R3-03 · alta · integridade de referência | Em `e46e8fd`, a guarda do fato compacto verificava save, evento, datas e posse. A tabela só tinha FKs para save e evento, deixando o clube e o catálogo sem estas garantias. | **Corrigido.** 0081 valida o par catálogo/clube e compara o catálogo com o save por FK composta. A integração rejeitou referências inválidas e testou exclusão por save. |
| SOL024-R3-04 · bloqueio de QA · interceptação | Em `4b99e69`, a aba nominalmente vencedora recebeu 409. Reproduzi em Chromium sem banco: `page.unroute` prematuro entregava a requisição retida ao servidor. A tentativa posterior de `route.continue` falhava porque a rota já estava concluída. | **Corrigido.** Na candidata final o interceptador fica ativo até a liberação ou aborto explícito. O controle independente enviou um único POST para ambos os casos. A prova íntegra do jogo no SHA final comprovou 409 e replay pós-commit. |

A conferência própria executou `git ls-remote`, `git rev-parse HEAD`, `git status --porcelain`, `git diff --check 35ec601^ HEAD -- backend frontend .github scripts`, as reproduções Node do planejador e da fronteira civil, a reprodução Chromium da interceptação e o dispatch do C5. Os scripts locais de recálculo e os ZIPs ficaram no diretório do usuário, fora do checkout. Nenhum banco local ou save protegido foi usado ou modificado nesta revisão.

O parecer registra o aceite técnico da TASK-024. O aceite pessoal de Lucas permanece em aberto. Este agente encerrou sua revisão na TASK-024.
