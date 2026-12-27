# TASK-025 · Motor de ligas e classificação

A TASK-025 está em andamento sobre `a16fd12fd6116a84f758d5724ebb4d0d4d094f84`. A TASK-007 está aprovada e a TASK-024 recebeu liberação técnica independente. A CI do commit documental da TASK-024 também passou. [Decisão técnica](../decisoes/2026-12-27-task024-liberacao-tecnica.md) · [CI da base](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52051373138)

O diretório lógico `packages/domain/competitions/league/` da ficha corresponde a `backend/src/modules/competition-catalog/domain/league/`. Esse caminho coloca os cálculos no domínio esportivo ao lado dos contratos `CompetitionPhase`, `CompetitionGroup`, `RoundRobinFormat` e `Tiebreaker`. [ADR-0001](../adr/0001-arquitetura-e-contratos.md) · [Contrato esportivo](../dados/contrato-catalogo-esportivo.md)
