# Entrega da TASK-004 — organização, Clean Architecture e PostgreSQL local

## Resultado

A organização executável foi consolidada em `backend/` e `frontend/`, conforme a orientação aprovada por Lucas. O backend está dividido em domínio, aplicação, infraestrutura PostgreSQL e apresentação HTTP. A API e o worker compõem as mesmas portas e casos de uso na inicialização; o worker continua sem jobs de negócio. O frontend permanece separado e não carrega configuração do backend.

O arquivo `.env` foi criado na raiz (`C:\Users\Suporte4\FUTEBAS\.env`), está ignorado pelo Git e fornece configurações específicas para provisionamento administrativo, migrations, runtime e integração de testes. O caractere reservado da senha administrativa foi codificado como componente de URL e a conexão foi validada pelo provisionador. Os segredos dos papéis runtime e migrator são distintos e locais. Nenhum segredo aparece neste relatório ou em `.env.example`.

Os bancos preexistentes `gestor_futebol_dev` e `gestor_futebol_test` foram preservados e adotados após verificar ausência de objetos de aplicação. Não foram apagados nem recriados. O provisionador atribuiu sua propriedade ao papel `futebas_migrator`, anotou os marcadores de identidade e concedeu conexão ao papel restrito `futebas_app`. `0001_persistence_core` está aplicada nos dois bancos.

TASK-004 permanece **PRONTA_PARA_REVISAO**, sem aceite registrado. As demais 175 tasks continuam `NAO_INICIADA`. O relatório original da TASK-003 foi preservado como evidência histórica; sua árvore antiga reflete a entrega aceita antes desta reorganização.

## Estrutura final

```text
backend/
  src/modules/save-context/
    domain/                   modelos e validação pura
    application/              casos de uso, erros e portas
    infrastructure/postgres/  pool, UoW, repositórios e adaptadores
  src/presentation/http/      config HTTP e healthcheck
  src/shared/                 configuração e composition root
  src/workers/                processo independente
  migrations/
  tests/unit/
  tests/integration/
  scripts/                    provisionamento e verificador de fronteiras
  package.json
frontend/
  src/
  tests/e2e/
  package.json
```

Pastas antigas `apps/`, `packages/` e `migrations/` foram removidas depois de realocar seus arquivos ativos; não há cópias de código executável ou pacotes vazios nesses caminhos. O diretório de build anterior e o cache da workspace web foram realocados para `frontend/` antes da instalação limpa.

## Fronteiras e composição

- `domain/` contém `SaveContext`, modelos e validação de UUID sem imports de ambiente, HTTP, Node.js ou PostgreSQL.
- `application/ports.ts` define interfaces para unidade de trabalho, saves, recibos idempotentes e eventos. Os casos de uso não contêm SQL nem instanciam adaptadores.
- `infrastructure/postgres/` implementa as portas. `PostgresUnitOfWork` mantém a mesma conexão em `BEGIN`, consultas, `COMMIT` e `ROLLBACK`.
- `presentation/http/` valida configuração HTTP e traduz a rota de healthcheck. Não importa PostgreSQL nem contém SQL.
- `backend/src/shared/composition.ts` cria pool, UoW e serviço de aplicação; `backend/src/main.ts` injeta o serviço na API. O worker independente usa a mesma composição e não duplica regras.
- `frontend/src/` não importa backend, não carrega `.env` e não possui chamadas HTTP ou regras de negócio.
- `backend/scripts/check-architecture.mjs` verifica automaticamente as principais restrições entre as camadas.

O diagrama e os contratos foram atualizados em `docs/adr/0001-arquitetura-e-contratos.md`. Os princípios funcionais e técnicos que continuam válidos foram preservados; a estrutura não introduz microserviços nem módulos vazios.

## Configuração e comandos locais

`.env` fica somente na raiz. Os comandos Node da raiz carregam esse arquivo com `--env-file-if-exists=.env`; o Vite está com `envDir: false`, então não existem arquivos de ambiente concorrentes. `DATABASE_ADMIN_URL` é lida apenas por provisionamento. Migrations usam `futebas_migrator`; API e worker usam `futebas_app`; os testes usam as conexões com prefixo `TEST_` e o banco `gestor_futebol_test`.

Iniciar em terminais PowerShell separados:

~~~powershell
npm run dev:backend
npm run dev:frontend
npm run dev:worker
~~~

O healthcheck fica em `http://127.0.0.1:3000/healthz`; a tela inicial em `http://127.0.0.1:5173`. `/healthz` é liveness e não confirma acesso ao banco. Para validar o papel de runtime no banco de desenvolvimento:

~~~powershell
npm run db:verify:dev
~~~

O banco de teste deve ser exclusivo. Antes da suíte e antes de cada remoção de fixtures, os testes verificam o banco, o marcador de identidade e o papel `futebas_migrator`. A limpeza só remove contas criadas pela suíte naquela execução.

## Verificações executadas

| Comando/ação | Resultado |
|---|---|
| `npm install --package-lock-only --ignore-scripts` | Passou; lockfile atualizado para `backend/` e `frontend/`, 0 vulnerabilidades reportadas. |
| `npm ci` | Passou pelo lockfile; 212 pacotes instalados, 215 auditados, 0 vulnerabilidades reportadas. |
| `npm run db:provision:adopt-empty` | Passou nos dois bancos existentes após pré-verificação de ausência de objetos de aplicação; nenhum banco foi recriado. |
| `npm run db:migrate:dev` e `npm run db:migrate:test` | Aplicaram `0001_persistence_core` nos bancos correspondentes. Repetidas depois; ambas responderam que já estavam atualizadas. |
| `npm run db:verify:dev` | Passou com `futebas_app` em `gestor_futebol_dev`; identidade, marcador, privilégios restritos e consulta `SELECT 1` verificados. |
| `npm run lint` | Passou. |
| `npm run typecheck` | Passou. |
| `npm run verify:architecture` | Passou: domínio puro, aplicação via portas, apresentação sem SQL e frontend sem import do backend. |
| `npm test` | Passou: 3 arquivos, 14 testes. Inclui as integrações com PostgreSQL real para rollback, isolamento, concorrência, revisão, eventos e idempotência. |
| `npm run build` | Passou para backend e frontend. |
| `npm run test:e2e` | Passou em Chromium real headless; 1 teste da página em 320 px e 1440 px. |
| API ao vivo | Iniciou em `127.0.0.1:3000`; `/healthz` retornou HTTP 200 e `{"status":"ok"}`; Ctrl+C encerrou a API e o pool. |
| Worker ao vivo | Iniciou sem jobs de negócio; Ctrl+C encerrou o processo e o pool. |
| Importação do domínio | O teste unitário existente passou sem iniciar API, worker ou conexão. |
| `.env` / Git | `DATABASE_ADMIN_URL` conectou no provisionamento; `.env` está coberto por `.gitignore`. Valores não foram impressos. |

A suíte de integração usou o PostgreSQL local real, não mocks. O provisionamento administrativo foi executado somente sobre os dois bancos nomeados e os dois papéis FUTEBAS; nenhuma base de outro projeto foi alterada.

## Arquivos criados ou alterados

- Raiz: `.env` (local/ignorado), `.env.example`, `.gitignore`, `package.json`, `package-lock.json`, `tsconfig.json`, `vitest.config.ts`, `playwright.config.ts` e `.github/workflows/ci.yml`.
- Backend: `backend/package.json`, `backend/tsconfig.build.json`, camadas em `backend/src/`, migrations, testes e scripts.
- Frontend: `frontend/package.json`, `frontend/vite.config.ts`, `frontend/index.html`, `frontend/src/` e `frontend/tests/e2e/`.
- Documentação: `README.md`, `docs/ambiente-local.md`, `docs/adr/0001-arquitetura-e-contratos.md` e este relatório.
- Controles: a TASK-004 permaneceu `PRONTA_PARA_REVISAO`; não foi registrado aceite. TASK-003 permaneceu `APROVADA`; demais tasks não avançaram.

## Limitações

- O Node.js e npm globais disponíveis no host desta sessão eram 24.19.0 e 11.17.0, fora dos pins do projeto. `npm ci` e as verificações foram executados com Node.js 26.14.0 e npm 11.21.3 obtidos no cache npm, sem alterar versões globais. Em novos terminais, é necessário ativar as versões registradas em `.node-version` e `package.json` antes de executar os comandos.
- Não foram implementadas autenticação, gerenciamento de saves, funcionalidades de gestão, jobs ou novas regras de jogo.
- `/healthz` não é verificação de prontidão PostgreSQL; `npm run db:verify:dev` faz essa verificação com o papel de runtime.
- A CI foi atualizada, mas não foi executada em runner remoto. As verificações listadas foram executadas localmente.
- Nenhum commit, push, PR ou deploy foi feito.
