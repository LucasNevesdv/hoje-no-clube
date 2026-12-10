# Entrega TASK-012 — Inicialização do mundo e contratos por save

**Estado técnico:** PRONTA_PARA_REVISAO
**Aceite de Lucas:** em aberto
**Data:** 10/12/2026

## Resultado

O worker consome os eventos `save.initialization-requested` e `save.initialization-retried` produzidos pelo ciclo de vida da TASK-011. Ele lê a versão SHA-256 e o clube gravados no save, sem consultar a versão ativa do catálogo. Cada carreira recebe um snapshot próprio de clubes, saldos, vínculos, ocorrências, identidades, idade, contratos e estado de evolução.

O progresso fica persistido por etapa e cursor. Uma etapa e seu cursor são confirmados na mesma transação; leases permitem que outro processo retome após expiração. Linhas repetidas usam chaves por save e ocorrência. O mundo permanece `building` e o save `initializing` durante o trabalho. A transição existente `markReady`, o estado do mundo e a conclusão do job são gravados na mesma transação após a conferência de integridade. Falhas definitivas chamam `markFailed`, liberam a vaga pela TASK-011 e podem ser retomadas pelo comando de retry mantendo a semente original. Eventos antigos não reabrem saves prontos ou excluídos.

## Estado materializado e regras

- Calendário anual inicia em `2027-01-01`. Calendário cruzado usa o mês de 2026 presente na versão do catálogo; a fixture usa julho e inicia em `2026-07-01`. A data gravada tem precisão `month_anchor`: dia 1 representa o mês de início quando a fonte só informa mês.
- Todas as divisões do save recebem a mesma data mundial. O estado temporal da divisão é calculado a partir da temporada e do calendário registrados na versão do save. A origem do histórico fica marcada como `catalog_reference`; a inicialização não inventa partidas, resultados ou transferências retrospectivas.
- Saldos e salários são convertidos de unidades da fonte para centavos exatos. Vínculos usam a associação original do catálogo. Jogadores livres ficam sem clube e sem contrato. `occurrence_id` e `person_id` são copiados sem agrupar homônimos.
- Idades usam a data de nascimento quando disponível; sem ela, preservam a idade-base de 2026 com a origem marcada como estimativa. Datas de nascimento indisponíveis mantêm idade desconhecida.
- A semente aleatória de 32 bytes é gerada e persistida uma vez por save. No clube escolhido, o sorteio divide contratos de um e dois anos igualmente; para elenco ímpar a semente decide qual grupo recebe o atleta extra. Nos outros clubes, cada atleta recebe dois, três ou quatro anos. Salários iniciais são copiados para contratos em centavos.
- A migration `0009_world_initialization.sql` cria jobs e tabelas de estado por save; `0010_world_initialization_cascade.sql` permite que exclusão do save limpe apenas seu estado derivado; `0011_world_player_contracts_club_idx.sql` indexa consultas de contratos por clube.

## Evidências do PostgreSQL de teste

A fixture `catalog-small-v1` contém 1 país, 2 divisões, 3 clubes, 4 jogadores vinculados, 1 jogador livre e 5 ocorrências. O worker real foi iniciado como processo separado contra `gestor_futebol_test`.

Na execução registrada pelo teste:

- Datas observadas: anual `2027-01-01`; cruzada `2026-07-01`. As divisões do mesmo save mantiveram a data mundial daquele save.
- Elenco par do clube escolhido: 1 contrato de um ano e 1 de dois anos. Elenco ímpar de um jogador: neste sorteio, 1 contrato de dois anos. Testes determinísticos com 100 sementes observaram o atleta extra em ambos os grupos possíveis.
- Demais clubes do save anual: contratos de 3 e 4 anos nesta execução. Testes determinísticos com 100 sementes cobriram os valores 2, 3 e 4.
- Jogador livre: 1 ocorrência, sem clube e sem contrato. Os dois homônimos mantiveram ocorrências e `person_id` distintos.
- Para o mesmo atleta nas duas datas: 26 anos no save anual e 25 no save cruzado.
- Interrupção após etapa confirmada: save `initializing`, mundo `building`, etapa de clubes persistida e 3 clubes gravados. A retomada concluiu o mesmo save, preservou a semente e publicou `ready`; ao final havia 3 clubes, 5 jogadores e 4 contratos, sem duplicação.
- Isolamento entre dois saves do mesmo clube: o saldo do save alterado ficou em `1.234.567` centavos; o outro permaneceu em `5.000.000`. Um contrato alterado para 4 anos permaneceu em 2 anos no outro save. A evolução alterada (`development_points: 9`) não apareceu no outro (`{}`). No catálogo, o saldo de origem permaneceu em 50.000 unidades e o salário em 4.000 unidades.
- Com uma atribuição de identidade ausente em uma versão temporária inativa, o worker marcou `failed` com `IDENTITY_ASSIGNMENT_MISSING` e liberou a vaga. Após restaurar a atribuição, o retry da TASK-011 concluiu o save usando a mesma semente.
- Uma solicitação inicial antiga reapresentada após a conclusão manteve o save `ready` e as mesmas contagens.

O teste criou e removeu somente contas e uma versão temporária inativa em `gestor_futebol_test`. A versão ativa anterior do banco de teste foi restaurada. `gestor_futebol_dev` manteve a versão `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987` e suas contagens: 96 países, 200 divisões/grupos, 3.326 clubes, 78.348 atletas vinculados, 57 livres e 78.405 ocorrências.

## Limitações e dados pendentes

O JSON oficial tem 142 divisões com temporada cruzada (`2026/27`) e não contém um campo de mês de início. O inicializador não presume o mês: um save escolhido em uma dessas divisões falha de forma explícita com `CALENDAR_START_MONTH_MISSING`. A fixture comprova o caminho cruzado quando a versão realmente contém o mês. O catálogo oficial permanece intacto; o banco de desenvolvimento não foi usado para executar uma carreira.

A fixture não inclui calendários de partidas, participantes de competições, classificações ou resultados. As divisões recebem uma data e um estado temporal; nenhuma progressão esportiva anterior é inventada. A liberação do mundo completo e a pesquisa/configuração de competições continuam fora desta task, conforme TASK-069 e tarefas de dados correspondentes.

O ambiente de execução desta verificação tinha Node.js `24.19.0` e npm `11.17.0`, abaixo das versões fixadas pelo projeto (`26.14.0` e `11.21.3`). Os comandos abaixo passaram nesse ambiente disponível; não instalei dependências.

## Arquivos criados ou alterados

- `backend/src/modules/world-initialization/domain/`: calendário, idade, contratos e erros de domínio.
- `backend/src/modules/world-initialization/application/`: porta de trabalho e caso de uso do worker.
- `backend/src/modules/world-initialization/infrastructure/postgres/postgres-world-initialization-store.ts`.
- `backend/src/workers/main.ts` e `backend/src/shared/composition.ts`.
- `backend/src/modules/save-context/application/ports.ts`, `manage-saves.ts` e `postgres-transaction.ts`, para publicar estado e transição de ciclo de vida atomicamente.
- `backend/migrations/0009_world_initialization.sql`, `0010_world_initialization_cascade.sql` e `0011_world_player_contracts_club_idx.sql`.
- `backend/tests/unit/world-initialization.test.ts` e `backend/tests/integration/world-initialization.integration.test.ts`.
- Fixture e conferência em `backend/tests/fixtures/catalog/catalog-small-v1.json`, `backend/tests/unit/catalog-fixture.test.ts`, `backend/scripts/catalog-fixture-cli.ts` e `docs/dados/fixtures-catalogo.md`.
- `package.json`, `vitest.config.ts`, `README.md` e `docs/ambiente-local.md`.
- `docs/decisoes/2026-12-10-aceite-task-011.md` registra o aceite aprovado da TASK-011.
- `docs/futebas/controle/STATUS.md` e `docs/futebas/controle/tasks.json` registram TASK-011 aprovada e TASK-012 pronta para revisão.

## Comandos executados

- `npm run db:migrate:test` — migrations 0009, 0010 e 0011 aplicadas em `gestor_futebol_test`.
- `npm run db:migrate:dev` — migrations 0009, 0010 e 0011 aplicadas em `gestor_futebol_dev`; nenhuma tabela ou linha do catálogo foi alterada.
- `npm run catalog:fixture:verify` — fixture carregada e conferida no banco de teste: SHA-256 `526ea5a1ccb8ee9513b2b3e5ae37a1b4388d95a4e6c968a06ee2a4443f09160e`.
- `npm run test:world-initialization -- --silent=false --reporter=verbose` — 7 testes passaram, incluindo duas execuções do worker real e retomada no PostgreSQL.
- `npm test` — 57 testes passaram em 12 arquivos.
- `npm run lint`, `npm run typecheck`, `npm run verify:architecture`, `npm run build` e `git diff --check` — aprovados.
- `npm run catalog:verify` — catálogo de desenvolvimento conferido com hash e contagens preservados.
- `npm run dev` — API respondeu `200` em `/healthz`; frontend respondeu `200` e serviu a tela Gestor de Futebol. Ctrl+C encerrou os processos e liberou as portas; uma nova inicialização após a limpeza das portas também respondeu corretamente.
- `npm run dev:worker -- --once` — worker iniciou com `gestor_futebol_dev`, encerrou corretamente e encontrou zero solicitações pendentes. As inicializações funcionais foram executadas somente no banco de teste.

## Como conferir localmente

1. Aplique a migration de desenvolvimento com `npm run db:migrate:dev` e inicie `npm run dev`.
2. No pgAdmin, obtenha uma referência de clube em temporada anual e o hash ativo:

~~~sql
SELECT v.source_sha256, c.id AS club_id, d.competition_season
FROM catalog_import_versions v
JOIN catalog_clubs c ON c.source_sha256 = v.source_sha256
JOIN catalog_divisions d ON d.source_sha256 = c.source_sha256 AND d.id = c.division_id
WHERE v.is_active AND v.status = 'complete' AND d.competition_season ~ '^[0-9]{4}$'
ORDER BY d.competition_season, c.id
LIMIT 1;
~~~

3. Autentique-se e crie um save pela rota `POST /saves`, usando `catalogVersion` e `clubId` da consulta, `Origin: http://127.0.0.1:5173` e um `Idempotency-Key` novo.
4. Execute o worker para esse ID:

~~~powershell
npm run dev:worker -- --once --save-id=<UUID_DO_SAVE>
~~~

5. Consulte `GET http://127.0.0.1:3000/saves/<UUID_DO_SAVE>` com o cookie da sessão. O campo `save.status` deverá ser `ready` e `worldDate` deverá ser `2027-01-01` para o calendário anual.

Para o fluxo automatizado completo, use `npm run test:world-initialization`; ele confirma que o banco de destino é `gestor_futebol_test`, aplica as migrations pendentes, carrega a fixture aprovada e executa o worker como processo real.
