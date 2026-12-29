# Gestor de Futebol

Projeto de um jogo de gestão de clubes de futebol para navegador. **Gestor de Futebol** é o nome público; FUTEBAS permanece nos identificadores técnicos e nos documentos recebidos.

## Estado atual

TASK-001 a TASK-014 foram aprovadas por Lucas, incluindo a correção de calendário no complemento da TASK-012. A TASK-015 está PRONTA_PARA_REVISAO, com aceite em aberto; veja [a entrega](docs/entregas/TASK-015.md). Os candidatos de identidade não foram confirmados como duplicidades e não exigem revisão em massa.

O frontend oferece login conectado à API, sessão do servidor e o painel protegido “Meus saves”, com cinco vagas, criação a partir do catálogo, preparação, carregamento, renomeação e exclusão confirmados. O backend oferece healthcheck, autorização por sessão e proprietário, limite transacional de cinco vagas e inicialização retomável com estado próprio por save. Gestão esportiva e progressão de competições pertencem a tarefas futuras.

## Organização

- `backend/src/modules/save-context/domain/`: modelos e validação pura de contexto.
- `backend/src/modules/save-context/application/`: casos de uso e portas de repositórios/unidade de trabalho.
- `backend/src/modules/save-context/infrastructure/postgres/`: pool, migrations, repositórios e transações PostgreSQL.
- `backend/src/modules/catalog/`: importação versionada e consultas do catálogo PostgreSQL.
- `backend/src/modules/identity-reconciliation/`: detecção de candidatos e decisões auditáveis entre occurrence_id e person_id.
- `backend/src/presentation/http/`: configuração HTTP, healthcheck, saves e consulta autenticada do catálogo para seleção.
- `backend/src/modules/world-initialization/`: regras puras de calendário, idade e contratos, caso de uso e adaptador PostgreSQL para inicialização retomável.
- `backend/src/workers/`: processo separado que consome eventos de inicializacao e atualiza o ciclo de vida do save.
- `backend/src/shared/`: configuração compartilhada e composition root que injeta adaptadores.
- `backend/migrations/`, `backend/tests/` e `backend/scripts/`: migrations, testes e ferramentas locais.
- `frontend/src/api/` e `frontend/src/features/auth/`: clientes HTTP e fluxo de login/sessão.
- `frontend/src/features/saves/`: painel de vagas, criação, progresso, carregamento e ações de save.
- `frontend/tests/e2e/`: verificações de autenticação e do ciclo de vida de carreira no Chromium real.
- `docs/`, `data/`, `upload/` e `work_enrichment/`: documentação e insumos preservados.

O ADR em [docs/adr/0001-arquitetura-e-contratos.md](docs/adr/0001-arquitetura-e-contratos.md) explica os limites entre as camadas. Não há pacotes vazios para módulos futuros.

## Documentos e dados

- `AGENTS.md`: regras de execução, uma task por vez e entrega de evidências.
- `docs/futebas/FUTEBAS_Tarefas.md`: protocolo e fichas integrais das TASK, DAT e CON.
- `docs/futebas/referencias/`: escopo funcional, origem e limitações dos dados e levantamento de regulamentos.
- `docs/decisoes/`: decisões e aceites registrados por Lucas.
- `docs/entregas/`: relatórios das tasks.
- `docs/futebas/controle/STATUS.md` e `tasks.json`: estado das tarefas.

A base enriquecida em `data/source/` contém 96 países, 200 divisões/grupos, 3.326 clubes, 78.405 ocorrências de atletas e 57 jogadores livres. Ela foi importada para PostgreSQL como catálogo versionado e as consultas de aplicação leem o banco; o arquivo original permanece imutável. Para distribuição no GitHub, a cópia de 138 MB é armazenada comprimida como `.json.gz`; o importador calcula o mesmo hash após descompactar e prefere o original quando ele está presente localmente. Atributos estimados são tratados como estimativas; nomes iguais isoladamente não justificam unificar ou excluir atletas. A ferramenta da TASK-006 preserva candidatos sem confirmar identidades; não há revisão em massa pendente. A TASK-007 define os contratos esportivos e o inventário regulatório sem substituir o trabalho futuro de DAT/CON. Veja [mapeamento do catálogo](docs/dados/catalogo-json-v2.md), [cobertura esportiva](data/catalog/schema/coverage-inventory-v1.json), [contrato do catálogo esportivo](docs/dados/contrato-catalogo-esportivo.md), [reconciliação de identidades](docs/dados/reconciliacao-identidades.md), [fixtures de catálogo](docs/dados/fixtures-catalogo.md), [consultas para pgAdmin](docs/dados/catalogo-consultas-pgadmin.sql) e as entregas em `docs/entregas/`.

## Ambiente local

Pré-requisitos: Windows com PowerShell, Node.js 26.14.0, npm 11.21.3 e PostgreSQL 18 local. Docker não é necessário.

O arquivo de configuração fica na raiz em `.env` e é ignorado pelo Git. Neste workspace ele já está configurado. Para uma cópia nova, crie-o somente se ainda não existir:

~~~powershell
npm ci
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
~~~

O provisionamento administrativo usa `DATABASE_ADMIN_URL` somente nos comandos `db:provision*`. Migrations usam `futebas_migrator`; backend e worker usam `futebas_app`; os testes apontam exclusivamente para `gestor_futebol_test`. Consulte [docs/ambiente-local.md](docs/ambiente-local.md) para variáveis, papéis, adoção segura de bancos vazios e comandos.

Os bancos `gestor_futebol_dev` e `gestor_futebol_test` já existem neste PostgreSQL. O catálogo oficial está persistido em `gestor_futebol_dev`; para importar novamente de forma idempotente use `npm run catalog:import`, e para conferir versão, contagens e consultas use `npm run catalog:verify`. `gestor_futebol_test` é reservado aos testes automatizados. Para conferir a conexão do papel de runtime, use `npm run db:verify:dev`.

Na raiz do projeto, inicie API, frontend e worker com um comando no PowerShell.

~~~powershell
npm run dev
~~~

Os logs recebem prefixos `[backend]`, `[frontend]` e `[worker]`. Ctrl+C encerra os três processos; se um falhar, os demais também são encerrados e o comando termina com erro. Frontend: http://127.0.0.1:5173. Healthcheck da API: http://127.0.0.1:3000/healthz. A API compõe a aplicação com o adaptador PostgreSQL, mas `/healthz` é liveness e não substitui `db:verify:dev`.

Os scripts individuais `npm run dev:backend`, `npm run dev:frontend` e `npm run dev:worker` continuam disponíveis. O worker separado pode processar pedidos pendentes e sair com `npm run dev:worker -- --once`, ou limitar a uma carreira com `--save-id=<UUID>`.

Comandos de banco para um novo ambiente:

~~~powershell
npm run db:provision
npm run db:migrate:dev
npm run db:migrate:test
~~~

Se os dois bancos tiverem sido criados manualmente, ainda estiverem vazios e sem marcador FUTEBAS, `npm run db:provision:adopt-empty` pode marcá-los e atribuir a propriedade ao migrator sem apagá-los ou recriá-los. A adoção recusa objetos de aplicação e só considera os dois nomes configurados.

Verificações:

~~~powershell
npm run lint
npm run typecheck
npm run verify:architecture
npm test
npx playwright install chromium
npm run test:e2e
npm run build
~~~

`npm test` usa PostgreSQL real. A suíte remove somente fixtures geradas por ela em `gestor_futebol_test`, após verificar nome, marcador e papel da conexão; nunca configure esse papel para uma base com dados a preservar.

A criação segura da conta, a verificação local de login, sessão e logout e o uso da tela do navegador estão em [docs/autenticacao-local.md](docs/autenticacao-local.md).

A tela de login e a sessão foram entregues na TASK-010; o registro e o ciclo de vida dos saves estão documentados em [docs/entregas/TASK-011.md](docs/entregas/TASK-011.md). A inicialização está descrita em [docs/entregas/TASK-012.md](docs/entregas/TASK-012.md), o painel de saves em [docs/entregas/TASK-014.md](docs/entregas/TASK-014.md) e a central da carreira em [docs/entregas/TASK-015.md](docs/entregas/TASK-015.md).

## Histórico do projeto

O aceite da TASK-003 está em `docs/decisoes/2026-12-07-aceite-task-003.md`. A organização atual preserva a entrega aprovada e seus registros históricos; não recupera a implementação antiga. A branch `homologação` mantém os commits anteriores e recebe as entregas aprovadas em commits separados. Veja também o [cenário de fixtures do catálogo](docs/dados/fixtures-catalogo.md) e o [relatório da TASK-008](docs/entregas/TASK-008.md).

## Recuperação local

Consulte [o procedimento executável](docs/recuperacao-save.md). Use `npm run save:recover -- diagnose --save-id=UUID` para diagnóstico e `npm run save:recover -- copy --save-id=UUID --destination=NOME` para criar uma cópia isolada. A cópia não substitui o original nem ocupa vaga.
