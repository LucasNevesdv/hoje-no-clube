# Revisão independente da TASK-027 — R3

**Veredito de código** `SEM BLOQUEIO IDENTIFICADO` no SHA `3542f90dcd8ea9c9d0bf367630e811f293a65383`.

O coordenador convocou o papel `revisor` com o modelo `gpt-6.2-sol` selecionado no despacho e um contexto separado. O revisor buscou a candidata em `origin/homologação`, conferiu o mesmo SHA e usou o checkout limpo `C:\w\sol27-r3`. O diff desde `1785f680f6333ee5322eb7296c70ba5ef43b6613` contém dois arquivos de produto, dois de testes e sete de documentação e controle.

## Provas do revisor

- Alterar um recinto físico liberou as duas partidas bloqueadas e eliminou seu aviso. A troca de alias do mesmo recinto preservou a colisão. Com dois pares e prioridades, mover um vencedor liberou o adversário e preservou integralmente o aviso do outro par. Restaurar o recinto recompôs o plano na revisão 3 e conservou a sequência pendente, agendada e pendente no histórico. [Planejador](../../../../backend/src/modules/competition-catalog/domain/calendar/planner.ts#L46)
- A publicação parcial conservou data anterior com `retained: true` e `MISSING_PRIORITY`. A resolução removeu a marca. Quando todos os componentes ficaram bloqueados, a proposta retornou os diagnósticos e o snapshot publicado permaneceu idêntico. O replay devolveu o recibo original e uma chave nova com revisão antiga recebeu `CALENDAR_STALE_REVISION`. [Retenção](../../../../backend/src/modules/competition-catalog/domain/calendar/planner.ts#L58) · [Aplicação](../../../../backend/src/modules/competition-catalog/application/competition-calendar.ts#L226)
- Períodos adjacentes ou disjuntos do ano civil retornaram listas vazias nas revisões 1 e 2. Um período sobreposto mostrou a pendência na revisão 1 e a nova data publicada na revisão 2. [Consulta](../../../../backend/src/modules/competition-catalog/domain/calendar/views.ts#L30)

`npm ci` e `git diff --check` passaram. O comando `node node_modules/vitest/vitest.mjs run competition-calendar cup league pre-entry-sport --no-color` aprovou **170 testes em 17 arquivos**, sem pulos. O reteste dos **11 controles R3** reconferiu **992 tuplas**, com 126 em 2026, 695 em 2027 e 171 em 2028. Confirmou o delta de uma data após comparar as outras 991 tuplas.

A mediana de cinco amostras do pacote de 992 partidas foi 65,25 ms para publicar e 58,33 ms para reagendar uma partida. O comando do ensaio próprio foi `node --import tsx C:/w/sol27-r3-check.mts`, com o script preservado no PC T fora do checkout. Em sete amostras por carga, as medianas de publicação e atualização foram 15,63 e 20,31 ms com 120 conflitos, e 38,96 e 62,12 ms com 360 conflitos. Apenas o par alterado foi liberado em ambas as cargas. Os tempos incluem a publicação em memória e excluem inicialização, navegador e armazenamento externo.

Uma segunda instância não viu o snapshot da primeira. A revisão, os recibos e o compare-and-swap foram exercitados na instância que publicou. A futura central precisa resolver a leitura autorizada entre processos e após reinício. Bancos, saves, arquivos rastreados do checkout e referências ficaram preservados durante a revisão. Os workloads especializados da TASK-024 ficaram fora da execução. O coordenador verificou separadamente o sucesso da [CI geral #116](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52338710118) no SHA auditado, com 491 testes Vitest e 18 E2E aprovados e três opcionais da TASK-024 pulados. [Porta em memória](../../../../backend/src/workers/scheduler/competition-calendar.ts#L12)

O parecer é técnico. O aceite pessoal da TASK-027 permanece em aberto e a TASK-028 segue `NAO_INICIADA`.
