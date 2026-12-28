# TASK-027 — retomada no PC T

**Estado** `PRONTA_PARA_REVISAO`.

- Árvore isolada `C:\Pj\FUTEBAS-TASK027`, iniciada em `35d7d78f2bb66a6180245dd260376ca0ddc2265b`. O checkout original `C:\Pj\FUTEBAS` estava limpo em `81e31c3` e a árvore da TASK-026 estava em `35d7d78`. As duas foram preservadas.
- O aceite pessoal de Lucas para a TASK-026 foi publicado separadamente em `3231b26171b05900ff42c7af4616a8df38103d5b`. Esse é o ponto de partida da implementação da TASK-027. [Aceite](../../../decisoes/2026-12-28-aceite-task-026.md)
- A [CI geral #112](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52316183355) concluiu com sucesso no commit documental de aceite.
- Node `26.14.0`, npm `11.21.3`. `npm ci` instalou 214 pacotes e o lockfile manteve o mesmo objeto Git. `node node_modules/vitest/vitest.mjs run cup league pre-entry-sport --no-color` passou com **122 testes em 12 arquivos**. `npm run verify:architecture` passou.
- A conferência de entrada das três edições encontrou 992 IDs distintos, com 126 confrontos em 2026, 695 em 2027 e 171 em 2028. Esse resultado corresponde à leitura da fonte. A reconciliação com o código de produto está na matriz de QA.
- Esta execução preserva os bancos locais. Os workflows especializados da TASK-024 foram dispensados por escopo. A CI geral e a revisão independente do candidato publicado continuam obrigatórias.

## Revisão e publicação

O mapa de engenharia e os oráculos CAL-01 a CAL-18 foram registrados antes de rodar o planejador. A primeira candidata `a2dc49c` passou na CI geral #113 com 468 Vitest e 18 E2E. O Sol bloqueou a R1 nos achados QA-027-06 e QA-027-07 e no caminho de composição de CAL-18. O QA confirmou os três vermelhos temporais naquele SHA. Após a correção, passaram as provas do limite do relógio e da rodada, da composição e do isolamento do handler, e o recorte ampliado chegou a 152 aprovações sem pulos. O SHA corrigido `98197edf58b3b5fef6c62e0c127e772d4f095dc0` recebeu parecer R2 sem bloqueio de código e passou na [CI geral #114](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52332142828) com 473 Vitest e 18 E2E. [Mapa](engenharia.md) · [Matriz](matriz-qa.md) · [Parecer R1](sol-r1.md) · [Parecer R2](sol-r2.md)

O fechamento da R2 ficou sem aceite pessoal de Lucas. A TASK-028 segue `NAO_INICIADA`.

## Reabertura R3 no PC T

Base documental `1785f680f6333ee5322eb7296c70ba5ef43b6613` com o código R2 `98197edf58b3b5fef6c62e0c127e772d4f095dc0`. Apenas sete arquivos de documentação e controle separam os SHAs. Revisão isolada em `C:\w\task027-r3`, com Node 26.14.0, npm 11.21.3 e Vitest 5.1.0.

Os 152 testes esportivos originais passaram em 15 arquivos. Na mesma base, o QA aplicou o Anexo A e rodou `node node_modules/vitest/vitest.mjs run competition-calendar-qa-r3 --no-color --reporter=verbose`. O resultado foi 4 falhas de asserção e 3 aprovações. As falhas reproduziram a pendência órfã em duas variantes, o aviso de prioridade obsoleto e a combinação vazia de datas. Retenção intencional, virada civil e isolamento entre instâncias já passaram.

A candidata `3542f90dcd8ea9c9d0bf367630e811f293a65383` passou 170 testes esportivos e duas rodadas locais de Chromium, 18 provas em cada uma. A [CI geral #116](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52338710118) confirmou 491 testes Vitest e 18 E2E. O Sol revisou o SHA publicado e concluiu sem bloqueio. [Evidência de QA](qa-r3.md) · [Parecer R3](sol-r3.md)

O aceite pessoal da TASK-027 segue em aberto. A TASK-028 permanece `NAO_INICIADA`.
