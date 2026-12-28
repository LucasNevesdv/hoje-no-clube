# TASK-027 — Calendário integrado nacional e internacional

**Estado** `EM_ANDAMENTO` · **Base de produto** `3231b26171b05900ff42c7af4616a8df38103d5b`.

A execução no PC T usa `C:\Pj\FUTEBAS-TASK027`. A TASK-026 recebeu aceite pessoal de Lucas em commit documental separado. As TASK-024 e TASK-025 permanecem aprovadas. [Aceite da TASK-026](../decisoes/2026-12-28-aceite-task-026.md) · [Retomada](evidencias/TASK-027/RETOMADA.md)

## Escopo e fontes

A agenda integra resultados e partidas materializadas pelos motores de liga e copa. Identidade, mando, edição, data planejada, data efetiva e estado esportivo são dados de entrada. O agendador só resolve quando os jogos podem acontecer e expõe conflitos e pendências. As janelas usadas são as esportivas.

As partidas do pacote versionado de referência somam 992 IDs distintos. As contagens por ano civil são 126 em 2026, 695 em 2027 e 171 em 2028. A fonte tem três edições e não contém equivalências físicas de estádios, intervalo de descanso ou prioridades. Os fixtures de QA explicitam esses dados quando necessários. [Mapa de engenharia](evidencias/TASK-027/engenharia.md) · [Oráculos e tuplas](evidencias/TASK-027/matriz-qa.md)

## Segurança e seleção de testes

O trabalho preserva as tabelas de pré-entrada, os bancos locais, os arquivos de saves e as configurações dos agentes. A publicação do plano no escopo da tarefa dura pelo processo do agendador. Os testes de calendário rodam em memória e a CI geral tem seu próprio PostgreSQL efêmero. O avanço de um dia, as finanças, a recuperação e a interface ficam fora desta mudança.

Os workflows especializados da TASK-024 estão **dispensados por escopo e não executados**. Os três opt-ins podem permanecer pulados na CI geral. [Decisão de seleção por impacto](../decisoes/2026-12-28-task026-testes-por-impacto.md)

## Provas de entrada

No worktree novo, `npm ci` instalou as dependências fixadas e preservou o lockfile. A base passou com 122 testes esportivos em 12 arquivos e na verificação de arquitetura. A [CI do aceite](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52316183355) concluiu com sucesso.

## Candidata funcional

- O planejador reserva jogos fixos, valida as janelas e resolve clubes, recintos físicos e dependências por componente. Ele pode reconsiderar uma primeira escolha para encaixar todas as partidas. Quando o orçamento acaba, o diagnóstico distingue a busca interrompida de uma janela comprovadamente sem solução.
- O agendador publica plano, revisão, histórico e recibo em uma única troca por conta e save. Uma chave idêntica devolve o efeito anterior e uma revisão obsoleta não substitui a vigente. No teste de conflito com mudança de recinto, a publicação parcial reteve as duas partidas da agenda anterior, deixou o jogo incompatível pendente e publicou o compromisso independente.
- `fromLeague`, `fromCup` e `fromCupCompetition` recebem os fatos dos motores reais. O teste do worker publicou as ligas anual e cruzada junto de uma copa continental sintética. Depois de adiar a ida, a volta ficou pendente até o motor de copas registrar o resultado efetivo. A consulta preservou datas, placares, mandos e IDs.
- A projeção anual usa o intervalo civil de janeiro a janeiro. A projeção por edição preserva a temporada completa. O próximo compromisso desconsidera jogos confirmados ou sem data válida.

### Conferência local

`node node_modules/vitest/vitest.mjs run competition-calendar --no-color` passou com **25 testes em dois arquivos**, sem pulos. A regressão integrada `node node_modules/vitest/vitest.mjs run competition-calendar cup league pre-entry-sport --no-color` passou com **147 testes em 14 arquivos**, sem pulos. Passaram `npm run lint`, `npm run typecheck`, `npm run verify:architecture`, `npm run build` e `git diff --check`. [Matriz CAL-01 a CAL-18](evidencias/TASK-027/matriz-qa.md)

No PC T, Ryzen 5 5600GT com 15,4 GiB de RAM e Node 26.14.0, o teste de integração publicou **992 partidas em 77,98 ms** em uma instância nova já carregada. O reagendamento de 27/01 para 28/01 levou **81,92 ms** e manteve as outras 991 datas, IDs e mandos. O intervalo medido inclui a publicação em memória e exclui o startup do processo. Os recintos físicos e o descanso usados na prova são dados sintéticos. Os números medem o agendador, sem representar latência da central.

Para conferir o caminho de produto, rode o recorte acima e procure a prova que chama `createWorkerSchedulingServices`, a composição usada pelo backend. O `handleSportingChange` do agendador recebe os motores reais da carreira, adapta seus dados e publica. A consulta e o reagendamento usam a mesma instância. O avanço diário segue sem chamada ao planejador.

### Primeira candidata publicada

O SHA `a2dc49cc498230ea7eab0249496ea9db0b87feee` passou na CI geral #113 com 468 testes Vitest e 18 E2E. Os três cenários opcionais da TASK-024 ficaram pulados. O GPT-6.2 Sol bloqueou o fechamento por um jogo vencido que podia ser retido em nova publicação, a falta do limite entre rodadas de copa quando o relógio recebido estava defasado e a falta de prova do caminho composto do worker. [CI #113](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52318757357) · [Parecer R1](evidencias/TASK-027/sol-r1.md)

### Correções após a R1

- A publicação parcial agora revalida a data mundial e o início permitido da rodada até para os jogos retidos. A atualização incompatível mantém o plano e a revisão anteriores.
- Para ligações da copa simples e composta, o agendador recebe o limite por rodada do próprio motor. Se uma semifinal de 20/12 foi registrada antes de outra de 18/12, o piso da final continua 20/12. O planner recusa a fonte quando chega um resultado efetivo posterior à data mundial.
- O teste agora percorre o handler de mudança esportiva da própria composição do worker, os motores reais e a consulta da agenda. Uma liga de outro save falha antes da publicação. A mesma chave funciona com a fonte autorizada, porque a tentativa rejeitada não avançou a revisão.

O QA reproduziu os três defeitos temporais no SHA publicado e repetiu os mesmos casos após a correção. O recorte integrado da candidata corrigida passou com **152 testes em 15 arquivos**, sem pulos. A comparação das 992 partidas e o reagendamento de apenas uma também passaram. [Provas de QA](evidencias/TASK-027/matriz-qa.md)
