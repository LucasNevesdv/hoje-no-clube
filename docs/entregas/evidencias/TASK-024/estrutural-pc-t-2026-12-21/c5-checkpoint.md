# TASK-024 C5 — checkpoint de implementação

Estado: **EM_ANDAMENTO**. A meta inferior a 10 s não foi atingida nem declarada.

## Medição oficial depois de C0–C4

- QA isolado PC T: porta 5433, cluster `7719575185206327136`, catálogo oficial com 78.405 jogadores e 8.232 partidas modelo.
- Calendário anual, avanço completo 2027-01-01 → 2027-01-31: **169.980,651 ms** de worker; **171.653 ms** desde a preparação da carreira até o estado utilizável. Um run, não uma medição de aceite.
- O teste oficial passou, 3.326 clubes conciliados, 176.652 partidas com soma global zero. O pós-teste confirmou contas/saves/cópias `0/0/0`, digest dos saves preservado e catálogo oficial intacto.
- Arquivos brutos: `c4-official-annual-once/oficial-anual-cruzado.json`, `c4-official-annual-once/oficial-anual-cruzado-post.json` e `annual-worker.log`.

## Código local ainda sem integração

- `backend/src/modules/finance/domain/daily-due-plan.ts`: seleção pura de externas em lotes de 256, grupos pagadores em lotes de 16, saldos `BigInt` e ordem por bytes UTF-8.
- `backend/src/modules/finance/application/daily-recurring-plan.ts`: cursores de 16 clubes por estágio/mês, geração das mesmas entradas e chaves; `recurring-inputs.ts` ganhou filtro com índice de identidades já materializadas para evitar reconstruir o mapa por lote.
- Dois testes unitários (3 casos) passaram; typecheck e lint passaram. Esses módulos **não são usados pelo worker**. Não reduziram os 169,98 s medidos.

## Próximo trabalho indispensável

Conectar os planejadores a uma unidade de trabalho por dia, carregar estado uma vez, simular revisões/recibos/eventos/alertas e persistir em lotes de até 5.000 linhas, mantendo os mesmos dados lógicos e idempotência. Depois executar oráculo antigo/novo, cenários anual e cruzado, véspera e mês completo, três runs cada com primeiro após reinício, navegador/API/PostgreSQL. Publicar somente após a equivalência e o limite inferior a 10 s serem comprovados.

## Encerramento PC T - 23/12/2026

O checkpoint acima registra corretamente o estado anterior, mas foi superado pela validacao final em `c5-performance-final-2026-12-23.md`. O processamento diario passou a operar em um job por dia. Tres series anuais e quatro cruzadas (432 avancos medidos) ficaram abaixo de 10 s por acao; maximo 9,265 s. O fechamento mensal e a soma das acoes diarias e da virada, nao uma acao unica. As series cruzadas estao em `e2-normal-flow/e2e-final-crossed-revision-fix-2026-12-23/` e `e2-normal-flow/e2e-final-crossed-revision-fix-traces-2026-12-23/`, com preflight e pos-flight limpos no QA 5434, migration 0053 e catalogo oficial intacto.

O stale revision `career_changed` foi reproduzido e corrigido com retry limitado, sete testes unitarios, revisao independente e quatro fluxos E2E cruzados apos a falha. Build, typecheck, lint integral e arquitetura passaram. Commit/push e CI deste fechamento ainda pendentes. A TASK-024 esta pronta para revisao tecnica; nao houve aceite de Lucas e TASK-025 nao foi iniciada.
