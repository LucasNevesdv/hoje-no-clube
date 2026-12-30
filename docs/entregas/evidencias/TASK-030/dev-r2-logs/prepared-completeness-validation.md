# TASK-030 — contrato de completude da preparação

Base publicada: `26dbda4d5c42941e892e3800bd8be39fe7189454`; patch do parser já preparado e mantido intacto. Alteração adicional restrita a `player-health/application/consequence-snapshot.ts` e `backend/tests/unit/consequence-snapshot.test.ts`.

O conversor exige a mesma cardinalidade entre o mapa de proveniência e as ocorrências visitadas. Como já verifica que toda ocorrência visitada existe no mapa e rejeita duplicatas, essa condição prova igualdade exata dos conjuntos. Um caller que remove uma reserva lesionada/suspensa e mantém sua proveniência agora falha antes de devolver um snapshot incompleto. Proveniência extra também falha; preparação vazia com mapa vazio continua válida.

Escopo do defeito: contrato interno violado por caller malformado. O consumidor QA atual fornece elenco completo. Nenhum defeito observável no fluxo atual do usuário foi alegado.

Dois testes novos verificam: completo consome uma suspensão da reserva lesionada; truncado rejeitado; proveniência extra rejeitada; vazio/vazio aceito. A primeira tentativa da nova prova unitária falhou porque o fixture tinha assignmentKind genérico sem datas de contrato; foi corrigido para conter intervalo explícito válido, mantendo a validação contratual de produto intacta. A prova posterior passou em nove testes do helper (`prepared-completeness-unit-after.json`); a tentativa original permanece em `prepared-completeness-unit.json`.

Oráculo independente do coordenador executado sem editar seu arquivo: `node --import tsx backend/tests/qa/task030-roster-completeness.mjs C:/Pj/FUTEBAS .../partial-roster-after.json`. Resultado: elenco completo com 23 membros consome a pena; caller truncado é rejeitado por `player_effects_preparation_membership_invalid`. A evidência anterior do coordenador foi preservada.

Regressão final no checkout QA sem `.env`, sob `Confirm-Targets` QA55476: **67 aprovados, zero falhas, zero pulados** — 34 integrações PostgreSQL (ambos formatos reais), nove testes do helper, dez do executor/worker e 14 de saúde. Arquivo `day-parser-completeness-focal.json`. Lint, typecheck e arquitetura aprovados. Orçamentos de consultas 18/19 para uma e 128 partidas permanecem nas asserções.

Sem nova migration, mudança de dados, regra esportiva, PRNG, pool, timeout ou alteração do consumidor QA. Desenvolvedor não fez commit/push. Estado: PRONTA_PARA_REVISAO do patch focal; C20 completo depende da execução coordenada no SHA publicado.
