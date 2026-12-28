# Revisão independente da TASK-027 — R1

**Veredito** `BLOQUEIA`. **Modelo** `gpt-6.2-sol`, selecionado na delegação do papel `revisor`.

O Sol confirmou a base `3231b26171b05900ff42c7af4616a8df38103d5b` e o candidato `a2dc49cc498230ea7eab0249496ea9db0b87feee` publicado em `origin/homologação`. Usou checkout limpo e isolado em `C:\w\sol27-r1`.

| Achado | Prova e impacto | Recomendação |
| --- | --- | --- |
| QA-027-06 · S1 | A revisão 1 publica OLD em 30/12/2027. Na revisão 2, a data mundial é 01/01/2028, dois jogos fixos incompatíveis bloqueiam o componente e um jogo independente permite publicar. A consulta anual passa a devolver OLD como agendado e retido, embora já esteja vencido e sem resultado. `planner.ts:165` não revalida a data mundial de um item retido. | Expor o jogo vencido como pendência compatível ou recusar a nova publicação quando a mesclagem não for válida. Retestar também retenção futura e fatos efetivos. |
| QA-027-07 · S2 | Copa de quatro clubes sem provedor de datas. Semifinais efetivas em 20/12, mas o adaptador direto e o composto permitem agendar a final para 01/12 com uma data mundial defasada. O motor da copa rejeita essa data para o resultado. Com relógio em 20/12, a prova agendou em 21/12. `calendar-sources.ts:89` e `competition-engine.ts:233`. | Propagar a data mínima que o motor calcula por rodada e conferir a coerência da data mundial com os resultados efetivos recebidos. |
| CAL-18 · prova obrigatória pendente | A composição instancia a fábrica em `composition.ts:109`, mas os testes chamam a fábrica isoladamente. O processo do worker não tem consumidor de mudanças esportivas para essa agenda. O Sol confirmou que o avanço diário não invoca o planejador. | Exercitar um consumidor composto do agendador, chamado por mudança esportiva explícita fora do avanço diário, da entrada dos motores reais à consulta. A porta pode continuar em memória. |

O revisor executou `npm ci`, `node node_modules/vitest/vitest.mjs run competition-calendar cup league pre-entry-sport --no-color` e `npm run verify:architecture`. Os **147 testes de 14 arquivos** passaram, sem pulos, e `git diff --check` passou.

Na prova independente em memória, o Sol conferiu as 992 tuplas e os totais de 126, 695 e 171 por ano. Exercitou três competições, dois mandantes no mesmo recinto, ida efetiva antes da volta, fase sem classificados, entrada invertida, virada civil, descanso nas duas bordas, janela insolúvel, retrocesso na busca, 100 replays e duas escritas na mesma revisão com apenas um sucesso. O QA conserva reproduções versionadas para o próximo candidato. Os workflows especializados da TASK-024 ficaram dispensados.
