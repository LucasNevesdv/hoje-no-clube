# Entrega — TASK-006: Reconciliação de identidades

## Resultado

Foi implementada uma ferramenta executável de reconciliação integrada ao catálogo PostgreSQL. Cada `occurrence_id` conserva o registro original; cada ocorrência inicia com `person_id` exclusivo. Somente decisões persistidas podem agrupar ocorrências sob a mesma identidade. A busca e o perfil de clube do catálogo agora expõem ambos os IDs.

A TASK-005 foi aprovada por Lucas e seu aceite está registrado em [2026-12-09-aceite-task-005.md](../decisoes/2026-12-09-aceite-task-005.md). Esta entrega não registra aceite da TASK-006.

## Implementação e arquivos

- `backend/src/modules/identity-reconciliation/domain/model.ts`, `application/ports.ts`, `application/use-cases/` e `infrastructure/postgres/postgres-identity-reconciliation-store.ts`: domínio puro, casos de uso e persistência PostgreSQL.
- `backend/migrations/0004_identity_reconciliation.sql`, `0005_identity_reference_cascade.sql` e `0006_identity_candidate_sources.sql`: assignments, candidatos, decisões versionadas e histórico, além das referências auxiliares da detecção.
- `backend/scripts/identity-cli.ts` e `package.json`: comandos de varredura, listagem paginada, consulta de caso, resultado, histórico e gravação/correção de decisões.
- `backend/src/modules/catalog/application/ports.ts` e `infrastructure/postgres/postgres-catalog-store.ts`: consultas do catálogo retornam `occurrenceId` e `personId`, mantendo vínculos e linhas originais.
- `backend/tests/unit/identity-reconciliation.test.ts` e `backend/tests/integration/catalog.integration.test.ts`: testes de domínio e integração PostgreSQL.
- `docs/dados/reconciliacao-identidades.md`, este relatório, `README.md`, `docs/futebas/controle/STATUS.md` e `docs/futebas/controle/tasks.json`: uso, evidências e estado.

A detecção usa nome normalizado e referências FC26 repetidas na auditoria já fornecida. Esses sinais geram candidatos, mas não confirmam identidade. Nome, atributos estimados, posição e idade aproximada não podem ser evidência conclusiva. Para agrupar registros com vínculos diferentes, o revisor precisa escolher explicitamente uma ocorrência válida e a referência temporal; a aplicação não escolhe clube nem libera atleta automaticamente. Decisões corrigidas criam nova revisão e mantêm o histórico anterior.

## Varredura e integridade do catálogo

Comando executado em `gestor_futebol_dev`:

~~~powershell
npm run identity:scan
~~~

Na primeira varredura foram inicializadas 78.405 identidades. A repetição final retornou `initializedOccurrences: 0`, demonstrando que não foram criadas identidades ou candidatos duplicados.

| Medida | Resultado |
|---|---:|
| SHA-256 do catálogo | `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987` |
| Ocorrências processadas | 78.405 |
| Pares candidatos gerados e armazenados | 14.120 |
| Grupos de nome normalizado | 7.257 |
| Pares sinalizados por referência FC26 repetida | 3.700 |
| Grupos de referência recebidos da auditoria | 2.264 |
| Identidades unidas automaticamente | 0 |
| Decisões aplicadas no catálogo de desenvolvimento | 0 |

`identity:candidates -- --status undecided --page 1 --page-size 1` retornou `total: 14120`. São sinais algorítmicos armazenados sem decisão, não duplicidades confirmadas. Após a orientação de Lucas registrada abaixo, não constituem uma fila para revisão manual em massa. A auditoria anterior registra 7.255 grupos de possíveis homônimos, enquanto a normalização desta ferramenta gerou 7.257 grupos. Essa diferença de dois grupos de canonicalização está documentada; não alterou nem descartou ocorrências.

`npm run catalog:verify` confirmou que a versão e os dados publicados permanecem inalterados: 96 países, 200 divisões/grupos, 3.326 clubes, 3.326 treinadores, 3.326 estádios, 78.348 atletas vinculados, 57 livres, 78.405 ocorrências e 140.136 posições. O arquivo JSON de origem mantém o SHA-256 acima. O `.env` local permanece ignorado pelo Git.

## Uso

Todos os comandos usam `.env` na raiz. A varredura e as gravações usam o papel migrator em `gestor_futebol_dev`; as consultas da aplicação usam o papel runtime.

~~~powershell
# Gerar ou atualizar candidatos; filtros aceitam IDs de país ou clube.
npm run identity:scan
npm run identity:scan -- --country <country-id>
npm run identity:scan -- --club <club-id>

# Listar candidatos e filtrar por país ou clube.
npm run identity:candidates -- --status undecided --page 1 --page-size 25
npm run identity:candidates -- --country <country-id> --page 1 --page-size 25
npm run identity:candidates -- --club <club-id> --page 1 --page-size 25

# Consultar candidato, identidade de uma ocorrência ou histórico.
npm run identity:case -- --candidate <candidate-id>
npm run identity:result -- <occurrence-id>
npm run identity:history -- --candidate <candidate-id>

# Registrar uma decisão ou correção com evidência documentada em JSON.
npm run identity:decide -- --file .\decisao-identidade.json
~~~

As decisões suportadas são `same_person`, `different_people`, `incorrect_reference` e `pending_evidence`. A estrutura do arquivo de decisão, validações e exemplo executável estão documentados em [reconciliacao-identidades.md](../dados/reconciliacao-identidades.md). Reaplicar o mesmo conteúdo é idempotente; uma correção cria revisão auditável.

## Verificações executadas

Todas as verificações abaixo foram executadas com Node.js 26.14.0 e npm 11.21.3. Os testes de integração usam PostgreSQL real em `gestor_futebol_test`.

| Comando | Resultado |
|---|---|
| `npm run lint` | Aprovado |
| `npm run typecheck` | Aprovado |
| `npm run verify:architecture` | Aprovado; domínio puro, aplicação via portas e adaptadores externos |
| `npm test` | Aprovado; 5 arquivos e 21 testes |
| `npm run build` | Aprovado; TypeScript do backend e build Vite do frontend |
| `npm run catalog:verify` | Aprovado; hash, totais e consultas do catálogo conferidos no PostgreSQL de desenvolvimento |
| `npm run identity:scan` | Aprovado; repetição sem duplicação, 14.120 candidatos armazenados |
| `npm run identity:candidates -- --status undecided --page 1 --page-size 1` | Aprovado; retornou candidato e total de 14.120 pendentes |
| `npm run identity:case -- --candidate c544dd79bd383cacef19b4472ec95ba8f3513f0c6eb27d54937075ce2182c3b1` | Aprovado; caso consultado com as duas ocorrências, sinais e nenhuma decisão aplicada |
| `npm run identity:result -- j_296f2ee3671fb219` | Aprovado; retornou `personId`, ocorrência original, vínculo de origem e histórico vazio |
| `git diff --check` | Aprovado; sem erros de whitespace |

Os testes cobrem homônimos separados, atribuição de identidade após evidência conclusiva, conflito de clube que exige escolha explícita, retry sem duplicar decisão, correção com histórico preservado, referência incorreta e leitura de `personId` pelas consultas do catálogo. Também comparam as linhas originais antes e depois.

## Limitações e estado

A revisão manual dos 14.120 candidatos não faz parte desta entrega. Não foram feitas pesquisas externas nem resolvida a diferença de dois grupos de normalização. Os candidatos baseados em referência FC26 também exigem análise: referências reutilizadas não são prova de identidade. Não há interface gráfica nesta task.

**Estado técnico na entrega inicial: PRONTA_PARA_REVISAO.** O aceite foi registrado posteriormente, conforme a decisão vinculada abaixo. TASK-007 e demais tarefas ainda não haviam sido iniciadas naquele momento.

## Registro posterior de aceite e diretriz

Lucas aprovou esta entrega em 09/12/2026. Sua orientação posterior esclareceu que os 14.120 candidatos não são duplicidades confirmadas, não exigem revisão manual em massa e não bloqueiam tarefas seguintes. Os status de candidatos não foram alterados; a ferramenta fica disponível para casos concretos. Registro: [aceite e diretriz de Lucas](../decisoes/2026-12-09-aceite-task-006-e-diretriz-identidades.md).
