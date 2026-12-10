# Entrega TASK-005 — Importação do catálogo JSON para PostgreSQL e consultas básicas

**Estado técnico:** PRONTA_PARA_REVISAO.  
**Aceite do usuário:** não registrado.  
**Data:** 09/12/2026.

## Resultado

O catálogo oficial foi importado integralmente e publicado em `gestor_futebol_dev`. A camada de aplicação/persistência oferece consultas ao PostgreSQL para países e divisões, clubes por país/divisão, perfil do clube com estádio, treinador e elenco, jogadores livres e busca paginada de atletas. Nenhuma tela de gestão, autenticação, save ou funcionalidade esportiva foi implementada.

O arquivo de origem `data/source/futebas_base_completa.json` foi preservado. Seu SHA-256 antes e depois da importação é `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987` (138.202.431 bytes), usado como identidade imutável da versão importada.

## Planejamento e arquivos

A ficha TASK-005 foi atualizada para absorver a validação estrutural necessária e a importação versionada antes prevista na TASK-008. A TASK-008 fica aberta para as fixtures de desenvolvimento restantes. TASK-006 e TASK-007 continuam não iniciadas; nenhuma delas foi marcada como concluída.

Principais arquivos criados ou alterados:

- `backend/migrations/0002_versioned_catalog.sql` e `backend/migrations/0003_preserve_season_types.sql`: catálogo normalizado, versionamento, chaves estrangeiras, índices e preservação de temporada como string ou número.
- `backend/src/modules/catalog/domain/`: modelo e validação de tipos, campos obrigatórios, identificadores e referências.
- `backend/src/modules/catalog/application/`: portas e casos de uso de importação e consulta.
- `backend/src/modules/catalog/infrastructure/json/` e `postgres/`: leitura da fonte e adaptador PostgreSQL.
- `backend/scripts/catalog-cli.ts`: comandos de importação e verificação.
- `backend/tests/integration/catalog.integration.test.ts`: testes contra PostgreSQL real.
- `package.json`: scripts `catalog:import` e `catalog:verify`.
- `docs/dados/catalogo-json-v2.md`: mapeamento e garantias de preservação.
- `docs/dados/catalogo-consultas-pgadmin.sql`: consultas de conferência para pgAdmin.
- `docs/ambiente-local.md`, `README.md`, `docs/futebas/FUTEBAS_Tarefas.md`, `docs/futebas/controle/STATUS.md` e `docs/futebas/controle/tasks.json`: comandos, planejamento e estado.

As tabelas criadas são `catalog_import_versions`, `catalog_root_data`, `catalog_countries`, `catalog_divisions`, `catalog_clubs`, `catalog_stadiums`, `catalog_coaches`, `catalog_players` e `catalog_player_positions`. Países, divisões, clubes, estádio por clube, treinador e ocorrências de jogadores têm relações e chaves estrangeiras por versão do catálogo. Campos estruturados e atributos variáveis são preservados em JSONB e `extra_fields`; coleções aninhadas não foram reduzidas a um único JSON da base inteira. O mapeamento campo a campo está em `docs/dados/catalogo-json-v2.md`.

## Contagens reais em `gestor_futebol_dev`

| Entidade | Entrada e persistência |
|---|---:|
| Países | 96 |
| Divisões/grupos | 200 |
| Clubes | 3.326 |
| Estádios | 3.326 |
| Treinadores | 3.326 |
| Jogadores vinculados | 78.348 |
| Jogadores livres | 57 |
| Ocorrências de atletas | 78.405 |
| Posições principal/secundárias armazenadas | 140.136 |

As contagens coincidem com a entrada e a auditoria disponível. A auditoria informa `arquivo_origem_sha256` `1c78e1b3ca46fcb94a175394139b8bbc16d4e8f1b8f967536df7f27a8beb69d7`, que corresponde ao arquivo-fonte anterior `upload/futebas_paises_unificados.json`; não é o hash do JSON enriquecido importado. A versão importada registra separadamente o hash acima. Nenhuma divergência de registros foi encontrada.

Nomes iguais não foram usados para unir ou excluir atletas: cada ocorrência e ID recebido foram preservados. A origem reutiliza IDs de estádio em 265 ocorrências; como esses IDs não são únicos, a associação persistida usa clube e versão, mantendo o ID original em `source_id`. Os valores `temporada_origem` e `temporada_competicao` aparecem como texto e número; a migration aditiva mantém ambos como valores JSONB sem coerção.

## Importação repetível e publicação

O comando `npm run catalog:import` carrega o `.env` único da raiz, aplica migrations pendentes com o papel migrator e importa para `gestor_futebol_dev`. A versão fica identificada pelo SHA-256. Lotes são gravados sem tornarem a versão consultável; a transação de publicação ativa o catálogo somente depois da conferência das contagens. Falha deixa a versão incompleta fora das consultas e mantém uma versão ativa anterior disponível. Reexecutar o mesmo hash concluído é idempotente.

O comando foi executado para a base completa e repetido. A segunda execução reconheceu o hash já importado e não duplicou registros. Não foram apagados ou recriados bancos; a credencial administrativa não foi usada pelo importador. `gestor_futebol_test` foi utilizado exclusivamente pela suíte automatizada.

## Consultas e roteiro de conferência

`npm run catalog:verify` conectou como runtime ao banco `gestor_futebol_dev`, conferiu hash e contagens e executou consultas pela aplicação. Resultado observado: 96 países com divisões; 16 clubes na divisão amostrada; perfil amostrado com elenco de 25 ocorrências; 57 jogadores livres; busca vinculada no país amostrado retornou 745 atletas. O SQL para pgAdmin está em `docs/dados/catalogo-consultas-pgadmin.sql` e cobre essas consultas.

No computador local, executar na raiz do projeto:

~~~powershell
npm run catalog:import
npm run catalog:verify
~~~

No pgAdmin, conectar a `gestor_futebol_dev`, abrir e executar o conteúdo de `docs/dados/catalogo-consultas-pgadmin.sql`. As consultas filtram somente `catalog_import_versions.status = 'complete' AND is_active`.

## Verificações executadas

- `npm run catalog:import`: passou; versão completa publicada no banco de desenvolvimento com o hash informado e contagens esperadas.
- Reexecução de `npm run catalog:import`: passou como operação idempotente, sem duplicação.
- `npm run catalog:verify`: passou; conectou ao banco de desenvolvimento pelo papel runtime e conferiu contagens e consultas reais.
- Runtime de verificação: Node.js `v26.14.0` e npm `11.21.3`, as versões fixadas pelo projeto.
- `npm run lint`: passou (`eslint .`).
- `npm run typecheck`: passou (`tsc --noEmit`).
- `npm run verify:architecture`: passou; fronteiras entre domínio, aplicação e adaptadores verificadas.
- `npm test`: passou — 4 arquivos, 16 testes, usando PostgreSQL real em `gestor_futebol_test`. A amostra cobre países/divisões, referências, clube/estádio/treinador/elenco, livres, paginação/filtros, homônimos com IDs distintos, reimportação sem duplicação e falha de escrita sem publicar catálogo incompleto.
- `npm run build`: passou para backend (TypeScript) e frontend (Vite).
- `git check-ignore .env`: confirmou que `.env` é ignorado pelo Git. O relatório não contém credenciais.
- SHA-256 do arquivo original conferido depois da importação: permanece igual ao valor usado para versioná-la.

Durante a primeira validação foi identificada variação legítima de tipo nos valores de temporada (texto e número). Em vez de converter a origem, a persistência foi ajustada por migration aditiva para preservar o tipo recebido; em seguida, validação e importação passaram. A migration anterior já aplicada não foi reescrita.

## Limites e pendências

Não houve pesquisa, correção editorial, fusão por nome, descarte de ocorrência ou recalibração de atributo estimado. O catálogo inicial não cria estado de carreira/save. O projeto não implementa telas de consulta, endpoint HTTP de catálogo nem ferramentas de importação de competição nesta task. CI não foi executada. Não há pendência impeditiva para revisão da TASK-005; a calibração/reconciliação futura de identidades e contratos de competições permanece nas tasks correspondentes.
