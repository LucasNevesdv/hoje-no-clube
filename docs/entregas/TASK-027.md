# TASK-027 — Calendário integrado nacional e internacional

**Estado** `EM_ANDAMENTO` · **Base de produto** `3231b26171b05900ff42c7af4616a8df38103d5b`.

**Produto auditado na R2** `98197edf58b3b5fef6c62e0c127e772d4f095dc0`.

A execução no PC T usa `C:\Pj\FUTEBAS-TASK027`. A TASK-026 recebeu aceite pessoal de Lucas em commit documental separado. As TASK-024 e TASK-025 permanecem aprovadas. [Aceite da TASK-026](../decisoes/2026-12-28-aceite-task-026.md) · [Retomada](evidencias/TASK-027/RETOMADA.md)

## Escopo e fontes

A agenda integra resultados e partidas materializadas pelos motores de liga e copa. Identidade, mando, edição, data planejada, data efetiva e estado esportivo são dados de entrada. O agendador só resolve quando os jogos podem acontecer e expõe conflitos e pendências. As janelas usadas são as esportivas.

As partidas do pacote versionado de referência somam 992 IDs distintos. As contagens por ano civil são 126 em 2026, 695 em 2027 e 171 em 2028. A fonte tem três edições e não contém equivalências físicas de estádios, intervalo de descanso ou prioridades. Os fixtures de QA explicitam esses dados quando necessários. [Mapa de engenharia](evidencias/TASK-027/engenharia.md) · [Oráculos e tuplas](evidencias/TASK-027/matriz-qa.md)

## Segurança e seleção de testes

O trabalho preserva as tabelas de pré-entrada, os bancos locais, os arquivos de saves e as configurações dos agentes. A publicação do plano no escopo da tarefa dura pelo processo do agendador. Os testes de calendário rodam em memória e a CI geral tem seu próprio PostgreSQL efêmero. O avanço de um dia, as finanças, a recuperação e a interface ficam fora desta mudança.

Os workflows especializados da TASK-024 estão **dispensados por escopo e não executados**. Os três casos opcionais ficaram pulados nas execuções da CI geral. [Decisão de seleção por impacto](../decisoes/2026-12-28-task026-testes-por-impacto.md)

## Provas de entrada

No worktree novo, `npm ci` instalou as dependências fixadas e preservou o lockfile. A base passou com 122 testes esportivos em 12 arquivos e na verificação de arquitetura. A [CI do aceite](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52316183355) concluiu com sucesso.

## Candidata funcional

- O planejador reserva jogos fixos, valida as janelas e resolve clubes, recintos físicos e dependências por componente. Ele pode reconsiderar uma primeira escolha para encaixar todas as partidas. Quando o orçamento acaba, o diagnóstico distingue a busca interrompida de uma janela comprovadamente sem solução.
- O agendador publica plano, revisão, histórico e recibo em uma única troca por conta e save. Uma chave idêntica devolve o efeito anterior e uma revisão obsoleta não substitui a vigente. No teste de conflito com mudança de recinto, a publicação parcial reteve as duas partidas da agenda anterior, deixou o jogo incompatível pendente e publicou o compromisso independente.
- `fromLeague`, `fromCup` e `fromCupCompetition` recebem os fatos dos motores reais. O teste do worker publicou as ligas anual e cruzada junto de uma copa continental sintética. Depois de adiar a ida, a volta ficou pendente até o motor de copas registrar o resultado efetivo. A consulta preservou datas, placares, mandos e IDs.
- A projeção anual usa o intervalo civil de janeiro a janeiro. A projeção por edição preserva a temporada completa. O próximo compromisso desconsidera jogos confirmados ou sem data válida.

### Conferência local da primeira candidata

`node node_modules/vitest/vitest.mjs run competition-calendar --no-color` passou com **25 testes em dois arquivos**, sem pulos. A regressão integrada `node node_modules/vitest/vitest.mjs run competition-calendar cup league pre-entry-sport --no-color` passou com **147 testes em 14 arquivos**, sem pulos. Passaram `npm run lint`, `npm run typecheck`, `npm run verify:architecture`, `npm run build` e `git diff --check`. [Matriz CAL-01 a CAL-18](evidencias/TASK-027/matriz-qa.md)

No PC T, Ryzen 5 5600GT com 15,4 GiB de RAM e Node 26.14.0, o teste de integração publicou **992 partidas em 77,98 ms** em uma instância nova já carregada. O reagendamento de 27/01 para 28/01 levou **81,92 ms** e manteve as outras 991 datas, IDs e mandos. O intervalo medido inclui a publicação em memória e exclui o startup do processo. Os recintos físicos e o descanso usados na prova são dados sintéticos. Os números medem o agendador, sem representar latência da central.

Para conferir o caminho de produto, rode o recorte acima e procure a prova que chama `createWorkerSchedulingServices`, a composição usada pelo backend. O `handleSportingChange` do agendador recebe os motores reais da carreira, adapta seus dados e publica. A consulta e o reagendamento usam a mesma instância. O avanço diário segue sem chamada ao planejador.

### Primeira candidata publicada

O SHA `a2dc49cc498230ea7eab0249496ea9db0b87feee` passou na CI geral #113 com 468 testes Vitest e 18 E2E. Os três cenários opcionais da TASK-024 ficaram pulados. O GPT-6.2 Sol bloqueou o fechamento por um jogo vencido que podia ser retido em nova publicação, a falta do limite entre rodadas de copa quando o relógio recebido estava defasado e a falta de prova do caminho composto do worker. [CI #113](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52318757357) · [Parecer R1](evidencias/TASK-027/sol-r1.md)

### Correções após a R1 e conferência final

- A publicação parcial agora revalida a data mundial e o início permitido da rodada até para os jogos retidos. A atualização incompatível mantém o plano e a revisão anteriores.
- Para ligações da copa simples e composta, o agendador recebe o limite por rodada do próprio motor. Se uma semifinal de 20/12 foi registrada antes de outra de 18/12, o piso da final continua 20/12. O planner recusa a fonte quando chega um resultado efetivo posterior à data mundial.
- O teste agora percorre o handler de mudança esportiva da própria composição do worker, os motores reais e a consulta da agenda. Uma liga de outro save falha antes da publicação. A mesma chave funciona com a fonte autorizada, porque a tentativa rejeitada não avançou a revisão.

O QA reproduziu os três defeitos temporais no SHA publicado e repetiu os mesmos casos após a correção. O recorte integrado da candidata corrigida passou com **152 testes em 15 arquivos**, sem pulos. A comparação das 992 partidas e o reagendamento de apenas uma também passaram. [Provas de QA](evidencias/TASK-027/matriz-qa.md)

O `engenheiro_software` mapeou as fontes e o ponto de integração. O `qa_tester` escreveu os oráculos, reproduziu as falhas e revalidou as correções. O `desenvolvedor` implementou e corrigiu o agendador. O `revisor` com GPT-6.2 Sol conferiu as duas candidatas publicadas e não identificou bloqueio de código no SHA `98197ed`. A R2 reconfirmou os 152 testes e as 992 tuplas em checkout independente. [Parecer R2](evidencias/TASK-027/sol-r2.md)

Na rodada corrigida, o QA mediu **118,70 ms** para publicar 992 partidas em uma instância nova com motores e fonte já carregados, e **102,72 ms** para reagendar uma partida. A prova inclui CAS em memória. Recintos e descanso são os do fixture, e os valores excluem startup, navegador e persistência.

### CI geral e conferência prática

A [CI geral #114](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52332142828) passou no SHA de produto `98197edf58b3b5fef6c62e0c127e772d4f095dc0`. O job provisionou PostgreSQL 18.6 descartável, aplicou migrations nos bancos de desenvolvimento e de teste da CI e passou lint, tipos, arquitetura, suíte ordinária, Chromium, limpeza do banco E2E e build.

- Vitest: **473 passaram em 71 arquivos**. Ficou pulado o teste opcional em `task024-finance-http-worker.integration.test.ts`.
- Chromium: **18 passaram**. Ficaram pulados o ensaio oficial de tempo da C5 em `task024-c5.spec.ts` e o cenário dedicado de retomada em `task024-resilience-qa.spec.ts`.

No teste de recinto compartilhado, A podia jogar em 10 ou 11 de agosto e B e C podiam jogar em 10 ou 12. A primeira escolha, A no dia 10, deixava B e C disputando o dia 12. A busca recuou, alocou A no dia 11 e B e C nos dias 10 e 12. A agenda resultante foi a mesma com a entrada invertida. [Oráculo CAL-05](evidencias/TASK-027/matriz-qa.md) · [Parecer R2](evidencias/TASK-027/sol-r2.md)

A composição do backend expõe o agendador para mudanças esportivas explícitas e consultas internas. A publicação, o histórico, os recibos e o controle de revisão existem no processo. A prova de concorrência cobre essa fronteira. O uso por um produtor automático de eventos esportivos e a recuperação da agenda entre processos não foram demonstrados. A central do jogador permanece no escopo da TASK-028.

Ao fechar a R2, a TASK-027 aguardava o aceite pessoal de Lucas. A TASK-028 segue `NAO_INICIADA`.

## Reabertura R3 no PC T

Base documental `1785f680f6333ee5322eb7296c70ba5ef43b6613` com o código R2 `98197edf58b3b5fef6c62e0c127e772d4f095dc0`. Apenas sete arquivos de documentação e controle separam os SHAs. Revisão isolada em `C:\w\task027-r3`, com Node 26.14.0, npm 11.21.3 e Vitest 5.1.0.

Os 152 testes esportivos originais passaram em 15 arquivos. Na mesma base, o QA aplicou o Anexo A e rodou `node node_modules/vitest/vitest.mjs run competition-calendar-qa-r3 --no-color --reporter=verbose`. O resultado foi 4 falhas de asserção e 3 aprovações. As falhas reproduziram a pendência órfã em duas variantes, o aviso de prioridade obsoleto e a combinação vazia de datas. Retenção intencional, virada civil e isolamento entre instâncias já passaram.

O planejador reaproveita um componente quando todas as suas partidas tinham data válida, nenhuma estava retida e nenhuma chave foi alterada. Componentes com pendências ou retenções voltam ao resolvedor, que recalcula os diagnósticos vigentes. A retenção continua disponível quando o conflito é real e a data anterior ainda é admissível. O ramo que combina ano e período valida os dois filtros e consulta somente a interseção, com fim exclusivo.

O recorte R3 passou com 18 testes em dois arquivos. Nas 1.152 combinações de ordem, recinto e política, a publicação incremental passou a coincidir com o oráculo e o cálculo do zero. Ao resolver um de 96 conflitos independentes, foram preservados os outros 95 avisos e 190 pendências. O QA verificou a revisão, as consultas e o histórico no reaparecimento de um conflito, além de replay antigo e recusa de revisão obsoleta. [Evidência R3](evidencias/TASK-027/qa-r3.md)

A segunda instância do agendador sem porta compartilhada continua sem ler a publicação da primeira. A futura central precisará obter ou reconstruir uma visão autorizada do save que seja verificável entre processos e após reinício.

### Candidata R3 e regressão no PC T

Candidata publicada `3542f90dcd8ea9c9d0bf367630e811f293a65383`. Passaram os **170 testes esportivos em 17 arquivos**, incluindo 18 provas da R3, e lint, typecheck, arquitetura, build e a verificação do diff selecionado.

O QA comparou todas as 992 tuplas e o delta único de reagendamento. Em cinco amostras no PC T com a fonte e o processo carregados, a mediana de publicação foi de 73,21 para 64,24 ms e a de reagendamento de 69,91 para 56,97 ms. A atualização sintética de um dos 96 conflitos passou de 19,28 para 18,52 ms. A amostra inclui publicação em memória e exclui o clique do jogador, o navegador e armazenamento externo. [Medições R3](evidencias/TASK-027/qa-r3.md)

A suíte Chromium ordinária do PC T usou Playwright 1.65.0, Chromium 158.0.8127.18 e PostgreSQL 18.7. O cluster exclusivo em `127.0.0.1:55427` começou vazio, com diretório `C:\w\t027r3-pg\data` e identificador `7724394270861876144` conferidos. O banco `gestor_futebol_test` tinha o proprietário `futebas_migrator`, o marcador `futebas:task-004:test` e 81 migrations após o provisionamento. Nenhum banco pessoal participou das provas.

| Execução local | Estado antes da execução | Resultado |
| --- | --- | --- |
| Base nova | 0 contas, 0 saves, 0 bases. Serviço preparou a fixture de 5 atletas. | 18 passaram em 4,8 min, 2 opcionais da TASK-024 pulados. |
| Base reutilizada | 14 contas, 29 saves descartáveis e 6 bases do primeiro ensaio. Serviço confirmou `reutilizada=true` para a fixture. | 18 passaram em 3,3 min, 2 opcionais da TASK-024 pulados. |

As duas execuções registraram 12 respostas HTTP 500 com `FINANCE_RECURRING_UNDATED_CONTRACT_OVERRIDE` em chamadas financeiras de saves de teste. A CI #115 da base anterior à R3 registra as mesmas 12 ocorrências e 18 cenários aprovados. O diff da R3 se limita ao planejador e à consulta interna. [CI da base](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52333729361)

O cluster local foi desligado ao término. Logs e capturas gerados pela suíte ficaram fora do repositório em `C:\w\t027r3-pg`. As evidências versionadas de outras tasks foram preservadas.

### Revisão independente R3

O GPT-6.2 Sol revisou o SHA publicado em checkout limpo e concluiu sem bloqueio. Refez o recorte de 170 casos, a conferência das 992 tuplas e as provas próprias de conflito, retenção, consulta civil, replay e revisão. Na amostra independente de 360 conflitos, liberou apenas o par afetado. [Parecer R3](evidencias/TASK-027/sol-r3.md)

A [CI geral #116](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52338710118) concluiu com sucesso no SHA revisado. Passaram provisionamento e migrations em PostgreSQL 18.6 efêmero, lint, tipos, arquitetura, **491 Vitest em 73 arquivos**, **18 E2E no Chromium**, limpeza do banco da CI e build. Ficaram pulados o Vitest `task024-finance-http-worker.integration.test.ts` e os dois cenários Chromium em `task024-c5.spec.ts` e `task024-resilience-qa.spec.ts`. As campanhas especializadas da TASK-024 ficaram dispensadas por escopo.

A TASK-027 aguarda o aceite pessoal de Lucas. A TASK-028 segue `NAO_INICIADA`.

## Reabertura R4 no PC T

O HEAD de entrada é `5e03be463740fa3586412786afe5b77814fb1823`. A decisão da R4 inclui agenda durável e recuperação, os HTTP 500, os 16 IDs históricos e defeitos reproduzidos em funcionalidades existentes. Os resultados da R3 permanecem registrados acima. [Decisão](../decisoes/2026-12-28-task027-r4-escopo.md) · [Retomada](evidencias/TASK-027/r4/RETOMADA.md) · [Matriz](evidencias/TASK-027/r4/qa16.json)

### Agenda persistente e recuperação

A publicação da agenda da R3 vivia no processo que a calculou. O teste no PC T reproduziu a perda ao consultar o save a partir de outro PID. A R4 grava a publicação, as alterações por partida, as revisões e os recibos por conta e carreira em uma transação PostgreSQL. O relógio e as táticas consultam a data efetiva. As migrations 0082 a 0084 separam a publicação corrente do histórico e indexam as consultas por clube e por data. O checkout Windows mantém os bytes das três migrations iguais aos do checkout Linux. [Durabilidade e migração](evidencias/TASK-027/r4/qa-durabilidade.md)

A prova independente de leitura de processo ocorreu com 24 jogos. Outro processo leu a remarcação de 01 para 02/01 depois do restart físico do PostgreSQL, conservou revisão, motivo e histórico, e repetiu a operação sem nova escrita. O save vizinho e o jogo de origem ficaram intactos. Os dois formatos anteriores à migration e suas cópias abriram com a versão esportiva original. A criação nova usa a base preparada v3. [Inventário e fluxos verificados](evidencias/TASK-027/r4/inventario.md)

### Respostas financeiras e regressões históricas

Os 12 HTTP 500 reproduzidos vieram de gravações incompletas nas fixtures em três cenários. Quatro ocorreram ao reduzir um elenco de 50 para 49, duas na fixture de elenco vazio e seis no fluxo que reduz 50 para 22 para táticas. As fixtures agora fecham vínculo, contrato e corte na mesma transação. O resumo e o extrato conferem os centavos e o caso de saldo inicial sem lançamento de abertura. Estados inconsistentes confirmados em dois formatos de save retornam diagnóstico 409. Uma guarda inicial excessiva foi corrigida após a suíte ordinária demonstrar falha nos vencimentos naturais. O reteste financeiro específico devolveu zero 5xx reais. [Reprodução inicial](evidencias/TASK-027/r4/financeiro-antes.md) · [Reteste e guardas](evidencias/TASK-027/r4/financeiro-reteste.md)

Seis IDs de interface tiveram defeitos reproduzidos, QA-15 a QA-17 e QA-21 a QA-23. QA-18 e QA-19 já passavam no caminho do jogador e foram preservados com controles adicionais. As 17 provas referentes a QA-35 a QA-42 produziram 15 falhas na base e passaram após o reparo. A sequência inclui os 187 testes esportivos e a comparação das 992 tuplas de edição, partida, mandante, visitante e data. [Matriz das 16 pendências](evidencias/TASK-027/r4/qa16.json) · [Regressões e capturas do navegador](evidencias/TASK-027/r4/qa-baseline.md)

A primeira suíte Chromium integrada da R4 descobriu uma regressão de acessibilidade no papel do diálogo de exclusão, que bloqueou os cenários seriais seguintes. A correção restaurou o papel `alertdialog` e conservou o diálogo nativo. O cenário específico retestou rolagem de foco, Escape, foco restaurado, cancelamento sem efeito e confirmação com teclado em PostgreSQL real, com zero 5xx. [Cenário Chromium](../../frontend/tests/e2e/task027-r4-qa16.spec.ts)

### Desempenho do relógio

Na primeira rodada alternada com agenda persistente e índices, o dia comum mostrou acréscimo mediano pareado de 5,17 ms. O perfil isolou planejamento SQL repetido. Os statements preparados reduziram esse custo e continuaram a consultar a data vigente sob concorrência. Na comparação final de quatro meses pareados, a mediana em 116 dias comuns passou de 42,38 para 42,06 ms, a do fechamento financeiro de 2,304 para 2,260 s e a da virada civil de 45,15 para 43,21 ms. A soma mediana dos 31 avanços passou de 3,645 para 3,625 s. O máximo R4 no fechamento foi 2,409 s. O delta pareado dos dias comuns foi +0,36 ms. O ensaio é de backend no PC T e mede até a leitura depois do commit. [Método, limites e amostras](evidencias/TASK-027/r4/desempenho.md)

### Ciclo de revisão independente

| Candidata publicada | Resultado da revisão | Evidência |
| --- | --- | --- |
| `69b62fc` | A revisão bloqueou a cópia de copa externa confirmada e o uso de uma vigência invertida do catálogo preparado. | [Primeiro parecer](evidencias/TASK-027/r4/sol-r4-rodada1.md) |
| `dbbf942` | Os dois reparos iniciais foram confirmados. A revisão bloqueou a divergência restante entre a vigência reconhecida pela recuperação e a vigência inicial usada pela folha. | [Segundo parecer](evidencias/TASK-027/r4/sol-r4-rodada2.md) |
| `7df9cec` | A revisão confirmou a integridade da recuperação. Uma intermitência de F06 motivou uma investigação adicional do QA, que encontrou a falha da prévia sob revisão concorrente. | [Terceiro parecer](evidencias/TASK-027/r4/sol-r4-rodada3.md) · [Diagnóstico da prévia](evidencias/TASK-027/r4/f06-diagnostico.md) |
| `4602b71` | A revisão confirmou o reparo da prévia e o avanço estrito enquanto a releitura passiva anterior permanecia retida. A repetição local indicou que o preparo de B ainda podia esconder o GET exigido pela spec. | [Quarto parecer](evidencias/TASK-027/r4/sol-r4-rodada4.md) |
| `e0ffac281fefb29b1e30c9170336c8685edf6a37` | O GPT-6.2 Sol aprovou tecnicamente o SHA publicado, com 14/14 no Chromium e avaliação individual das 16 pendências. A mudança final foi restrita à spec F06. | [Parecer definitivo](evidencias/TASK-027/r4/sol-r4.md) |

A prévia financeira agora faz uma releitura limitada do save ativo quando o resumo retorna uma revisão mais nova para a mesma carreira, clube, data e caixa. O teste determinístico comprovou uma consulta adicional de detalhe e reaproveitamento do próprio resumo. O controle com outra revisão mais nova preservou o erro seguro e o limite de uma tentativa. O SQL e o worker do relógio, migrações e agendador permaneceram idênticos ao código cuja latência foi medida. [Provas de navegador e concorrência](evidencias/TASK-027/r4/qa-baseline.md)

### Relatórios dos agentes

- O `engenheiro_software` mapeou as fontes, o escopo transacional por carreira, os invariantes de calendário e as preparações financeiras incompletas. [Registro do desenho](evidencias/TASK-027/r4/desenho.md)
- O `desenvolvedor` implementou as correções e verificou a durabilidade, vigência de origem, recuperação e revisão financeira. O último recorte de persistência passou 30/30. Os retestes de F06 passaram 18/18 com as asserções de rede e os controles de concorrência, e a interface passou 12/12. [Integração e recuperação](evidencias/TASK-027/r4/qa-durabilidade.md) · [Navegador](evidencias/TASK-027/r4/qa-baseline.md)
- O `qa_tester` reproduziu os problemas de interface e esporte, verificou os dois comportamentos já atendidos, executou os testes de processo e isolamento e isolou causalmente a falha da prévia em uma carreira criada pelo fluxo normal. [Provas do QA](evidencias/TASK-027/r4/qa-baseline.md) · [Investigação de F06](evidencias/TASK-027/r4/f06-diagnostico.md)
- O `revisor` GPT-6.2 Sol auditou as candidatas publicadas em checkout separado e PostgreSQL isolado. Usou provas independentes de recuperação e Chromium e conferiu a comparação oficial R3/R4. No código final, o teste do avanço estrito terminou antes de a leitura passiva antiga ser liberada e a resposta antiga não mudou a data nova. [Controle estrito](evidencias/TASK-027/r4/sol-r4-rodada4.md) · [Aprovação técnica no SHA final](evidencias/TASK-027/r4/sol-r4.md)

### Conferência operacional

O cenário P03 cria uma carreira pelo formulário, fecha o processo escritor e abre Continuar jogo com outro contexto autenticado. A revisão e a remarcação ficam consultáveis sem reenviar a publicação. O cenário P10 abre a cópia do mesmo estado, incluindo resultados de copa externa. O teste F06 abre dois saves pelo painel, segura uma resposta financeira real do primeiro e confirma o caixa e a data do segundo. Os artefatos de desktop e telefone em paisagem são de contas sintéticas. [Durabilidade](evidencias/TASK-027/r4/qa-durabilidade.md) · [Fluxos e capturas](evidencias/TASK-027/r4/qa-baseline.md)

Instalações existentes precisam das migrations incrementais 0082 a 0084. O preparo da projeção v3 é para novas carreiras. As provas preservaram as duas versões anteriores de save, seus dados e suas cópias. O PC T foi a referência provisória do benchmark. Os tempos registrados se referem ao backend e a esse hardware. [Ambiente e suites locais](evidencias/TASK-027/r4/validacao-local.md) · [Método e amostras](evidencias/TASK-027/r4/desempenho.md)

### Fechamento técnico no SHA publicado

O código e a spec auditados foram publicados por fast-forward em `origin/homologação` no SHA `e0ffac281fefb29b1e30c9170336c8685edf6a37`. A CI geral #122 concluiu com sucesso após provisionar PostgreSQL 18.6 efêmero e aplicar as 84 migrations. Passaram lint, typecheck, arquitetura, **531 testes Vitest em 77 arquivos**, **32 cenários Chromium**, limpeza do banco efêmero e build. O reporter registrou um 503 intencional da prova de retry, nenhum 5xx inesperado e nenhuma linha de resposta 500. O Vitest especializado `task024-finance-http-worker.integration.test.ts` e os cenários opcionais em `task024-c5.spec.ts` e `task024-resilience-qa.spec.ts` permaneceram pulados. [CI do SHA auditado #122](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52361524674)

No PC T, o Vitest do SHA exato passou 531/531 com 84 migrations. O Chromium ordinário passou em base nova e reutilizada durante as candidatas anteriores. Na candidata final, o recorte de interface do PC T passou 12/12 e seis repetições dos três cenários F06 passaram 18/18. O GPT-6.2 Sol executou Chromium 14/14 no SHA exato e registrou os 16 IDs individualmente. As provas usam PostgreSQL real e contas sintéticas. [Execução local e ressalvas](evidencias/TASK-027/r4/validacao-local.md) · [Parecer no SHA auditado](evidencias/TASK-027/r4/sol-r4.md)

As 16 pendências estão encerradas tecnicamente. Foram corrigidas QA-15–17, QA-21–23 e QA-35–42. QA-18 e QA-19 já atendiam ao comportamento e foram comprovadas novamente. A TASK-027 fica `PRONTA_PARA_REVISAO`, com aceite pessoal de Lucas em aberto. A TASK-028 segue `NAO_INICIADA`. [Matriz das 16 pendências](evidencias/TASK-027/r4/qa16.json)
