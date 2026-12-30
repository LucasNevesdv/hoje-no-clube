# TASK-030 — leitura contratual independente da projeção física

Base: `8d34500cfdad86837c26af080a8c752aa53992c5`. Nenhum commit ou push pelo desenvolvedor.

Escopo: tipos de membership em `application/world-state-reader.ts`, getter nominal e loaders compartilhados em `postgres-world-state-reader.ts`, consumidor `postgres-player-consequences.ts` e regressões em `player-consequences.integration.test.ts`. Sem migration, alteração esportiva, PRNG, UI ou pipeline TASK-032.

O getter contratual usa os mesmos candidatos de elenco, override por presença, identidade, atribuição determinística dos contratos e resolução de estado dos leitores esportivos. Sua projeção exclui atributos, avaliações, estado físico e disciplina. `readMany` utiliza esse getter e mantém a validação contratual sob a trava do save em `applyMany`.

Ambiente: checkout sem `.env` `C:/w/t030-candidate`; contexto privado QA55476 e `Confirm-Targets` aprovados antes de cada rodada, incluindo identidade e checksums de migrations. Nenhum acesso a 5432 ou alteração do alvo C20 QA55478. Fixtures próprias da integração foram excluídas pelo cleanup já existente, sem limpeza global.

## Provas

- Regressão usando apenas o store anterior 8d: `vitest ...player-consequences.integration.test.ts -t 'rereads committed' --reporter=json`. Dois casos falharam com `health_retroactive_date` após commit, nos dois modelos; 30 casos não selecionados. Arquivo `contract-membership-before.json`.
- Candidata final: `vitest ...player-consequences.integration.test.ts --reporter=json`: 32 aprovados, zero falhas, zero pulados. Arquivo `contract-membership-32.json`.
- O teste compara todos os contratos dos clubes escolhido e adversário com a preparação esportiva e compara override explícito. Contratos expirados, futuros e desconhecidos seguem bloqueando consumo; aplicação independente rejeita contratos inativos.
- Commit real de saúde com `assessedOn = world_date + 1`: a releitura retorna o mesmo JSON persistido, sem mudar data mundial, revisão, recibos, eventos, outbox ou finanças. `getRoster`, `getMatchPreparationData` e `recoverHealth` continuam rejeitando a retroação.
- O orçamento medido passou de 19/20 a 18/19 consultas nos formatos snapshot/preparado. O teste exige igualdade exata entre uma partida e 128 partidas; não há consulta por atleta ou partida.
- `npm run typecheck`, `npm run lint`, `npm run verify:architecture`: aprovados. Uma tentativa intermediária de typecheck encontrou erro de tipagem no novo wrapper de instrumentação SQL do teste; corrigido pelo executor tipado antes da rodada final. Nenhum erro de produto ocultado.

Não executados nesta rodada: build, E2E/browser e nova medição C20 de clique completo. O coordenador controla publicação e esses gates. Estado: PRONTA_PARA_REVISAO do patch focal, sem atribuir aceite ao usuário.
