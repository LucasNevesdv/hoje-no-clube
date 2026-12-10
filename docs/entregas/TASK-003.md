# Entrega da TASK-003 — Estrutura executável e verificações básicas

## Resultado

Foi criado um workspace npm/TypeScript com web, API, worker e pacotes compartilhados. A tela inicial diz **Gestor de Futebol** e informa que o projeto ainda está em preparação. A API oferece somente GET /healthz. O worker inicia, permanece ocioso e encerra por sinal. Os pacotes de domínio, aplicação e contratos não contêm funcionalidades de negócio.

TASK-002 consta como APROVADA no controle. A TASK-003 está PRONTA_PARA_REVISAO, sem aceite de Lucas registrado.

## Arquivos criados

- Raiz: package.json, package-lock.json, .node-version, .gitignore, .env.example, eslint.config.js, playwright.config.ts, vitest.config.ts, tsconfig.json, tsconfig.api.build.json e tsconfig.worker.build.json.
- CI: .github/workflows/ci.yml, limitada à instalação, Chromium, lint, tipos, testes e build.
- Web: apps/web/package.json, index.html, vite.config.ts, src/main.tsx, src/styles.css e e2e/home.spec.ts.
- API: apps/api/package.json, src/config.ts, src/server.ts, src/main.ts e src/server.test.ts.
- Worker: apps/worker/package.json e src/main.ts.
- Pacotes vazios para expansão autorizada posterior: packages/contracts/, packages/domain/ e packages/application/, cada um com package.json e src/index.ts; o pacote de domínio também contém src/index.test.ts.
- Documentação: README.md e docs/ambiente-local.md.
- Evidência desta entrega: docs/entregas/TASK-003.md.
- Controle: docs/futebas/controle/STATUS.md e docs/futebas/controle/tasks.json, somente para atualizar o estado da TASK-003.

Nenhum JSON de alimentação foi editado. Nenhum banco foi conectado ou alterado. Não foram criados migrations ou recursos de jogo.

## Versões fixadas

| Componente | Versão |
|---|---:|
| Node.js | 26.14.0 |
| npm | 11.21.3 |
| React / React DOM | 19.3.0 |
| Vite / plugin React | 8.4.0 / 6.3.1 |
| Fastify | 5.12.8 |
| TypeScript | 6.0.3 |
| ESLint / @eslint/js | 10.16.0 / 10.0.1 |
| typescript-eslint | 8.74.0 |
| Vitest | 5.1.0 |
| Playwright | 1.65.0 |
| tsx | 4.23.15 |
| @types/node / React / React DOM | 26.6.11 / 19.3.3 / 19.3.0 |

As dependências diretas estão fixadas sem faixas abertas e o package-lock.json fixa a árvore transitiva. As compatibilidades de Node, Vite, Vitest, ESLint, TypeScript e plugin React foram consultadas nos metadados oficiais dos pacotes. O Node 26.14.0 foi executado de uma cópia portátil temporária do arquivo oficial para Windows; o SHA-256 do ZIP coincidiu com o manifesto oficial. A instalação global do computador não foi substituída.

## Verificações executadas

Com Node 26.14.0 e npm 11.21.3:

| Comando ou ação | Resultado |
|---|---|
| npm install --no-audit --no-fund | Gerou e atualizou o lockfile. |
| npm install-scripts approve esbuild | Aprovou o script de instalação do esbuild 0.28.2, usado para preparar e validar o binário da plataforma; nenhum outro script ficou pendente. |
| npm ci --no-audit --no-fund | Passou após as versões finais; instalou 202 pacotes conforme o lockfile. |
| npm run lint | Passou com ESLint 10.16.0. |
| npm run typecheck | Passou com TypeScript 6.0.3. |
| npm test | Passou: 2 arquivos e 4 testes. Cobriu a resposta de healthcheck via Fastify inject, rejeição de porta e nível de log inválidos e importação do domínio sem listener de SIGINT. |
| npm run build | Passou: compilação TypeScript da API e do worker e build de produção Vite da web. |
| npx playwright install chromium | Instalou Chromium para a execução local. |
| npm run test:e2e | Passou em Chromium real headless: 1 teste, título, conteúdo, heading semântico e ausência de rolagem horizontal em 320 px e 1440 px. O teste subiu a web e abriu a página pelo navegador. |
| API ao vivo | Iniciou em 127.0.0.1:3000; Invoke-RestMethod para /healthz retornou {"status":"ok"}. Ctrl+C acionou o fechamento Fastify e a mensagem “API encerrada corretamente.”; depois, não havia listener na porta 3000. |
| Worker ao vivo | Iniciou com a mensagem de processo ocioso; Ctrl+C acionou o encerramento SIGINT. A verificação posterior não encontrou processo do worker. |
| Dados e PostgreSQL | Nenhum JSON de dados foi alterado e nenhum comando de conexão ao banco foi executado. |

Os testes transversais de autorização/isolamento por conta e save, dinheiro, datas de jogo, transações, idempotência, recuperação e aleatoriedade não se aplicam a esta estrutura sem domínio ou persistência. Catálogo versionado também não foi carregado nem consumido. Esses comportamentos continuam para as tasks que implementarem tais módulos.

## Passo a passo para conferência local

1. Instalar Node.js 26.14.0 e npm 11.21.3; conferir com node --version e npm --version.
2. Na raiz do projeto, executar npm ci.
3. Copiar o exemplo local: Copy-Item .env.example .env.
4. Em terminais PowerShell separados, executar npm run dev:web, npm run dev:api e npm run dev:worker.
5. Abrir http://127.0.0.1:5173 e conferir a página inicial neutra.
6. Executar Invoke-RestMethod http://127.0.0.1:3000/healthz e conferir status igual a ok.
7. Conferir no terminal do worker a mensagem de inicialização; usar Ctrl+C em cada processo e observar as mensagens de encerramento.
8. Rodar npm run lint, npm run typecheck, npm test, npx playwright install chromium, npm run test:e2e e npm run build.

Portas, variáveis, conexão PostgreSQL futura e os comandos também estão documentados em docs/ambiente-local.md e no README.md.

## Limitações e pendências

- A tela é somente a página inicial da estrutura; não há dashboard, botões de negócio ou funcionalidades de gestão.
- O worker não possui fila, job, processamento de temporada ou conexão externa.
- O PostgreSQL local previsto no projeto não é necessário nesta etapa. A URL de conexão em docs/ambiente-local.md é apenas referência com placeholders; nenhuma conexão, banco ou esquema foi criado.
- Os contratos transversais documentados na ADR aguardam as tasks de domínio e persistência; nenhum comportamento futuro foi simulado.
- CI foi configurada, mas não foi executada em um runner remoto; as mesmas verificações foram executadas localmente no Windows.
- Nenhuma publicação, commit, push, PR ou deploy foi feito.

## Conferência da TASK-002 e controle

A consolidação documental e o aceite da TASK-002 permanecem registrados em docs/decisoes/2026-12-07-aceite-task-002.md e nos dois arquivos de controle. A TASK-003 é marcada como PRONTA_PARA_REVISAO somente após as verificações acima. Seu campo de aceite continua vazio; as demais tasks não avançaram.
