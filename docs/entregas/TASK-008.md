# Entrega — TASK-008: Fixtures do catálogo

- **Estado técnico:** PRONTA_PARA_REVISAO
- **Aceite do usuário:** em aberto
- **Data:** 10/12/2026

## Resultado

Criada uma fixture fixa e sintética no formato aceito pelo importador v2. O comando `npm run catalog:fixture:verify` importa e consulta essa fixture em `gestor_futebol_test`; confirma o destino e os papéis do banco antes de migrations ou gravações. O importador oficial, sem a opção restrita da fixture, rejeita o conjunto pelas contagens reduzidas e não cria uma versão.

O estado aprovado até TASK-007 foi publicado antes desta entrega na branch `homologação`, commit `cc411886e517f309d7e7c1dba63dbd48f579ac84`.

A fixture tem 1 país, 2 divisões, 3 clubes, 3 estádios, 3 treinadores, 4 atletas vinculados e 1 atleta livre (5 ocorrências). Inclui temporadas anual e cruzada, valores financeiros sintéticos em portes distintos, limites sintéticos de elenco/inscrição e dois `Alex Example` com occurrence IDs e person IDs diferentes. Esses dados ilustram cenários de teste; não são regulamentos nem decisões funcionais.

## Arquivos criados ou alterados

- `backend/tests/fixtures/catalog/catalog-small-v1.json` — fixture v2 estática, marcada `synthetic-test-only` e `fullCatalogEligible: false`.
- `backend/scripts/catalog-fixture-cli.ts` — comando de carga e verificação; não oferece limpeza.
- `backend/src/modules/catalog/application/ports.ts`, `application/use-cases/query-catalog.ts` e `infrastructure/postgres/postgres-catalog-store.ts` — consulta de atleta por ID na aplicação/PostgreSQL.
- `backend/tests/unit/catalog-fixture.test.ts` e `backend/tests/integration/catalog.integration.test.ts` — formato, guarda contra importação como base oficial, relações, homônimos, repetição e limpeza limitada ao SHA/caminho da fixture.
- `package.json` — scripts `catalog:fixture:verify` e `test:catalog-fixture`; nenhuma dependência foi adicionada e o lockfile não mudou.
- `docs/dados/fixtures-catalogo.md`, `docs/ambiente-local.md`, `README.md` e este relatório.
- `docs/futebas/controle/STATUS.md` e `tasks.json` — somente TASK-008 passou a `PRONTA_PARA_REVISAO`; aceite permanece vazio e as tasks seguintes continuam não iniciadas.

Não houve migration, alteração do JSON oficial ou trabalho de frontend. A integração inicializa as identidades no banco de teste sem confirmar fusões; o único par candidato permanece pendente. Os testes removem somente linhas da fixture, por hash, após confirmar `gestor_futebol_test`. O comando de usuário é repetível e não apaga dados.

## Identidade da fixture e contagens persistidas

- SHA-256: `0fad15fedb9c0751ec3b0266ea830cb3ec651db5a783c4db0a6250dad8ebfd4a`
- Banco: `gestor_futebol_test`
- Divisões: temporada anual `2027` e cruzada `2026/2027`
- IDs homônimos: `fixture-player-homonym-a` e `fixture-player-homonym-b`

| Contagem do banco | Execução 1 | Execução 2 |
|---|---:|---:|
| Países | 1 | 1 |
| Divisões | 2 | 2 |
| Clubes | 3 | 3 |
| Estádios | 3 | 3 |
| Treinadores | 3 | 3 |
| Atletas vinculados | 4 | 4 |
| Atletas livres | 1 | 1 |
| Ocorrências | 5 | 5 |
| Posições | 6 | 6 |

`npm run catalog:fixture:verify` foi executado duas vezes após a suíte automatizada. Na primeira, `importedThisRun: true`; na segunda, `importedThisRun: false` e `replayAlreadyImported: true`. As duas chamadas consultaram PostgreSQL e retornaram as mesmas contagens, 2 clubes na divisão anual, elenco de 2 atletas, treinador, estádio com capacidade 12.000, 1 livre e os dois homônimos por ID com `person_id` distintos. A inicialização criou 5 atribuições na primeira execução e 0 na segunda; detectou o mesmo candidato pendente nas duas.

## Comandos e verificações

Executado com Node.js 26.14.0, npm 11.21.3 e PostgreSQL local real:

| Comando | Resultado |
|---|---|
| `npm run catalog:fixture:verify` — duas execuções | Aprovado; banco de teste confirmado, contagens estáveis e sem duplicação |
| `npm run test:catalog-fixture` | Aprovado; 2 arquivos, 7 testes, incluindo PostgreSQL |
| `npm test` | Aprovado; 7 arquivos, 35 testes |
| `npm run lint` | Aprovado |
| `npm run typecheck` | Aprovado |
| `npm run verify:architecture` | Aprovado |
| `npm run build` | Aprovado; backend TypeScript e frontend Vite |
| `npm run catalog:verify` | Aprovado; consulta somente de leitura em `gestor_futebol_dev` manteve SHA `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`, 96 países, 200 divisões/grupos, 3.326 clubes e 78.405 ocorrências |

Não foram executados testes de navegador: nenhuma tela foi alterada. A fixture de teste permaneceu carregada em `gestor_futebol_test` após as duas execuções finais do comando. O catálogo de desenvolvimento não foi gravado.

## Conferência local

1. Use Node 26.14.0 e configure `.env` conforme `docs/ambiente-local.md`.
2. Na raiz, execute `npm run catalog:fixture:verify`.
3. Compare o SHA e as contagens impressas com a tabela acima. O comando mostra o nome do banco validado e as consultas executadas.
4. Em pgAdmin, a versão ativa pode ser vista com:

~~~sql
SELECT source_sha256, status, is_active, imported_counts
FROM catalog_import_versions
WHERE source_file = 'backend/tests/fixtures/catalog/catalog-small-v1.json';
~~~

A fonte de regulamentos reais não foi pesquisada; a fixture não gera partidas, histórico, estado de save ou regras de competição. A TASK-009 e as demais tarefas continuam não iniciadas.
