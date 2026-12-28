# Revisão independente da TASK-027 — R2

**Veredito de código** `SEM BLOQUEIO IDENTIFICADO`. **Modelo efetivo** `gpt-6.2-sol`, papel `revisor`.

- Base pós-aceite `3231b26171b05900ff42c7af4616a8df38103d5b`.
- Candidata bloqueada na R1 `a2dc49cc498230ea7eab0249496ea9db0b87feee`.
- Candidata auditada na R2 `98197edf58b3b5fef6c62e0c127e772d4f095dc0`, confirmada em `origin/homologação` e no checkout limpo `C:\w\sol27-r2`.

## Revalidação independente

- **QA-027-06.** Uma mesclagem que manteria um jogo vencido sem resultado foi rejeitada. Snapshot, histórico e revisão da publicação válida permaneceram idênticos. [Validador](../../../../backend/src/modules/competition-catalog/domain/calendar/planner.ts#L165)
- **QA-027-07.** Copa direta e composta passaram a fornecer a data efetiva mais recente das semifinais como limite da final. Com data mundial coerente, os dois caminhos agendaram a final para 21/12. Com a data mundial anterior às semifinais já confirmadas, rejeitaram o snapshot e registraram o diagnóstico. [Adaptadores](../../../../backend/src/modules/competition-catalog/application/calendar-sources.ts#L118)
- **CAL-18.** O Sol confirmou que a composição usada pelo backend cria o agendador. O handler interno recebe motores reais, publica por CAS e consulta a mesma instância. O teste recusa uma fonte esportiva de outro save e aceita um novo envio autorizado com a mesma chave. A tarefa cobre esse ponto de entrada executável. A publicação tem duração local ao processo e o worker ainda não tem uma fila esportiva persistente. [Composição](../../../../backend/src/shared/composition.ts#L34) · [Teste](../../../../backend/tests/unit/competition-calendar-qa-r1.test.ts#L185)

`npm ci`, `npm run verify:architecture`, `git diff --check` e `node node_modules/vitest/vitest.mjs run competition-calendar cup league pre-entry-sport --no-color` passaram no checkout de revisão. O Vitest registrou **152 casos em 15 arquivos**, sem pulos. A prova em memória reconferiu todas as 992 tuplas, o retrocesso da busca, descanso nas duas bordas, virada civil, 100 replays e duas escritas concorrentes com apenas um sucesso.

O coordenador conferiu o sucesso da [CI geral #114](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52332142828) no SHA auditado. O job passou 473 testes Vitest e 18 E2E. Um Vitest e dois E2E opcionais da TASK-024 ficaram pulados. Os workflows especializados da TASK-024 foram dispensados por escopo. O checkout de revisão não alterou código, referências, bancos ou saves.
