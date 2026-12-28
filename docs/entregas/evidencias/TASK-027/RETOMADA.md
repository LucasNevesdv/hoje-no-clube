# TASK-027 — retomada no PC T

**Estado** `EM_ANDAMENTO`.

- Árvore isolada `C:\Pj\FUTEBAS-TASK027`, iniciada em `35d7d78f2bb66a6180245dd260376ca0ddc2265b`. O checkout original `C:\Pj\FUTEBAS` estava limpo em `81e31c3` e a árvore da TASK-026 estava em `35d7d78`. As duas foram preservadas.
- O aceite pessoal de Lucas para a TASK-026 foi publicado separadamente em `3231b26171b05900ff42c7af4616a8df38103d5b`. Esse é o ponto de partida da implementação da TASK-027. [Aceite](../../../decisoes/2026-12-28-aceite-task-026.md)
- A [CI geral #112](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52316183355) concluiu com sucesso no commit documental de aceite.
- Node `26.14.0`, npm `11.21.3`. `npm ci` instalou 214 pacotes e o lockfile manteve o mesmo objeto Git. `node node_modules/vitest/vitest.mjs run cup league pre-entry-sport --no-color` passou com **122 testes em 12 arquivos**. `npm run verify:architecture` passou.
- A conferência de entrada das três edições encontrou 992 IDs distintos, com 126 confrontos em 2026, 695 em 2027 e 171 em 2028. Esse resultado corresponde à leitura da fonte. A reconciliação com o código de produto será registrada à parte.
- Esta execução preserva os bancos locais. Os workflows especializados da TASK-024 foram dispensados por escopo. A CI geral e a revisão independente do candidato publicado continuam obrigatórias.

## Próxima verificação

O mapa de engenharia e os oráculos CAL-01 a CAL-18 foram registrados antes de rodar o planejador. A primeira candidata `a2dc49c` passou na CI geral #113 com 468 Vitest e 18 E2E. O Sol bloqueou a R1 nos achados QA-027-06 e QA-027-07 e no caminho de composição de CAL-18. O QA confirmou os três vermelhos temporais naquele SHA. Após a correção, passaram as provas do limite do relógio e da rodada, da composição e do isolamento do handler, e o recorte ampliado chegou a 152 aprovações sem pulos. Publicar a candidata corrigida e verificar a CI e a revisão do novo SHA. [Mapa](engenharia.md) · [Matriz](matriz-qa.md) · [Parecer R1](sol-r1.md)
