# TASK-011 — Registro de saves e limite de cinco

**Estado técnico:** PRONTA_PARA_REVISAO.
**Aceite de Lucas:** em aberto.
**Data:** 10/12/2026.

## Resultado

O backend registra e lista os saves da conta autenticada, valida clube e versão do catálogo, reserva uma das cinco vagas durante a criação e expõe o estado real do ciclo de vida. O proprietário sempre vem da sessão; a guarda central da TASK-009 continua autorizando acesso aos IDs.

O registro inicial fica em `initializing`, revisão 1, com `worldDate` e `initializationCompletedAt` nulos. A mesma transação persiste a vaga, o recibo idempotente, o evento `save.initialization-requested` e sua entrada de outbox. A TASK-012 poderá consumir o evento e chamar as transições da aplicação; a criação do mundo não faz parte desta entrega.

## Operações HTTP

Todas exigem sessão autenticada. Escritas também exigem origem confiável, JSON e `Idempotency-Key`.

| Método e rota | Comportamento |
|---|---|
| `GET /saves` | Lista os registros não excluídos da conta da sessão. |
| `POST /saves` | Recebe `{ "name", "catalogVersion", "clubId" }`, cria em `initializing` e reserva uma vaga atomicamente; responde `201`. |
| `GET /saves/:saveId` | Retorna o estado e os metadados do save do proprietário; outro estado além de `ready` não é apresentado como carreira pronta. |
| `PATCH /saves/:saveId` | Renomeia com `{ "name", "expectedRevision" }`; responde `200`. |
| `POST /saves/:saveId/retry` | Recupera um save `failed`, com `{ "expectedRevision" }`, nova chave idempotente e vaga disponível; responde `202`. |
| `DELETE /saves/:saveId` | Exige `{ "confirm": true, "expectedRevision" }`, marca como excluído e libera vaga; responde `200`. |

O cabeçalho de idempotência precisa permanecer igual ao repetir a mesma operação. `POST /saves` deriva o mesmo ID por conta e chave e confere o hash do pedido no recibo já existente. Uma repetição válida retorna o mesmo registro e `Idempotency-Replayed: true`; reutilizar a chave com conteúdo diferente retorna conflito `409`. Revisões esperadas protegem alterações concorrentes.

## Vagas e ciclo de vida

A migration aditiva `backend/migrations/0008_save_lifecycle.sql` acrescenta os metadados às linhas de saves existentes e cria `account_save_slots`. A chave primária `(account_id, slot_number)` e a restrição `slot_number BETWEEN 1 AND 5` impõem no próprio PostgreSQL o máximo de cinco vagas por conta, inclusive em conexões concorrentes. Reserva e liberação usam a mesma transação do save, recibo e evento.

| Estado | Ocupa vaga | Pode carregar como carreira pronta |
|---|---:|---:|
| `initializing` | Sim | Não |
| `ready` | Sim | Sim |
| `failed` | Não | Não |
| `deleted` | Não | Não |

Uma inicialização que falha deixa o registro auditável em `failed`, com código de falha, e libera sua vaga. `POST /saves/:saveId/retry` volta a `initializing` somente se houver vaga disponível; se as cinco estiverem ocupadas, responde `409` e mantém o estado `failed`. Uma inicialização incompleta nunca recebe `worldDate` nem sinaliza `canLoadAsReady`. A transição para `ready` preenche a data do mundo, o horário de conclusão e a última persistência. A exclusão é lógica e requer confirmação explícita; a linha e seu histórico não são apagados fisicamente.

Os metadados do catálogo apontam para uma versão marcada como completa e para um clube dessa mesma versão. A migration não altera o catálogo importado. Renomeação, recuperação e exclusão atualizam a revisão e a última persistência, e publicam eventos pela infraestrutura existente.

## Arquivos desta entrega

- `backend/migrations/0008_save_lifecycle.sql` — metadados, validações, índice e slots limitados a cinco.
- `backend/src/modules/save-context/domain/model.ts` e `application/errors.ts`, `application/ports.ts`, `application/use-cases/manage-saves.ts` — modelo, contratos, regras do ciclo de vida e casos de uso.
- `backend/src/modules/save-context/infrastructure/postgres/` — derivação determinística de ID, transação e repositórios PostgreSQL para saves, slots e referências do catálogo.
- `backend/src/presentation/http/save-routes.ts`, `auth-routes.ts`, `server.ts` — rotas, sessão, autorização por proprietário, origem confiável e validação HTTP.
- `backend/src/shared/composition.ts` e `backend/src/main.ts` — composição das implementações na inicialização da API.
- `backend/tests/integration/save-lifecycle.integration.test.ts` — testes HTTP e PostgreSQL reais em `gestor_futebol_test`.
- `scripts/dev-supervisor.mjs` e `package.json` — `npm run dev` para API e frontend no mesmo terminal, preservando os comandos individuais.
- `README.md`, `docs/ambiente-local.md` e `docs/autenticacao-local.md` — inicialização local e cabeçalhos CORS atualizados.
- `docs/futebas/controle/STATUS.md` e `tasks.json` — somente aceite da TASK-010 registrado e estado técnico da TASK-011 atualizado.
- `docs/decisoes/2026-12-10-aceite-task-010.md` — evidência do aceite explícito anterior.

Nenhum arquivo de implementação do frontend nem JSON do catálogo foi alterado nesta task.

## Verificações executadas

- `npm run lint` — aprovado.
- `npm run typecheck` — aprovado.
- `npm run verify:architecture` — aprovado; domínio puro, aplicação por portas e adaptadores externos.
- `npm test` — 10 arquivos e 50 testes aprovados. Inclui integração HTTP com a API real e PostgreSQL em `gestor_futebol_test`.
- `npm run test:e2e` — 4 testes de navegador aprovados para regressão do fluxo de autenticação da TASK-010.
- `npm run build` — builds de backend e frontend aprovados.
- `npm run db:verify:dev` — conexão do papel de runtime ao banco de desenvolvimento aprovada.
- `npm run catalog:verify` — catálogo preservado em `gestor_futebol_dev`: SHA-256 `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`; 96 países, 200 divisões, 3.326 clubes, 3.326 treinadores, 3.326 estádios, 57 jogadores livres, 78.348 atletas vinculados, 78.405 ocorrências e 140.136 posições.

O teste de concorrência começou com quatro vagas ocupadas e enviou duas criações diferentes em paralelo. Uma respondeu `201`, outra `409`; a consulta posterior encontrou cinco registros listados e exatamente cinco linhas em `account_save_slots`. A repetição da chave vencedora devolveu o mesmo ID com indicador de repetição, sem consumir outra vaga.

O teste com duas contas ocupou cinco vagas para cada uma e recusou a sexta criação de ambas. Cada conta listou seus cinco saves; leitura, renomeação e exclusão do save alheio responderam `404`, enquanto o proprietário conseguiu ler o próprio. O teste de falha confirmou `initializing → failed`, slot liberado, retorno de `failed` pela API e recuperação para `initializing` somente após reservar novamente. Depois da transição para `ready`, a API retornou `canLoadAsReady: true`. A exclusão sem confirmação foi recusada; a confirmada liberou a vaga.

### Inicialização local (`npm run dev`)

Iniciei `npm run dev` na raiz. Os dois processos apareceram com os prefixos `[backend]` e `[frontend]`; `GET http://127.0.0.1:3000/healthz` respondeu `200` com `{"status":"ok"}`. Abri `http://127.0.0.1:5173/` em Chromium via Playwright, em viewport de 320 px; a página respondeu `200`, título “Gestor de Futebol” e cabeçalho visível.

Encerrei com Ctrl+C e confirmei que as portas 3000 e 5173 ficaram sem listeners; iniciei novamente com sucesso. Também simulei a falha de inicialização do frontend com código 23: o comando retornou código diferente de zero, encerrou o backend e liberou ambas as portas. O teste inicial antes de separar os grupos de processos mostrou que processos filhos podiam permanecer ativos; `scripts/dev-supervisor.mjs` foi ajustado com grupos de processo separados e o ciclo final passou.

## Comandos para conferência local

Na raiz do projeto, em PowerShell:

~~~powershell
npm run dev
~~~

Abra `http://127.0.0.1:5173/`. A API responde em `http://127.0.0.1:3000/healthz`. Também permanecem disponíveis `npm run dev:backend` e `npm run dev:frontend`. Para conferir a conexão PostgreSQL sem expor credenciais, use `npm run db:verify:dev`; as operações de saves requerem uma sessão autenticada.

## Limites e roteiro de revisão

A TASK-012 ainda precisa implementar o consumidor da solicitação de inicialização, criar o mundo e chamar as transições internas `markReady`/`markFailed`. Nenhum mundo, contrato, cópia de elenco ou persistência específica do mundo foi criado aqui. Não há tela de gerenciamento de saves nesta entrega. A conta pessoal de Lucas não foi criada nem usada nos testes.

Para revisar: confira `0008_save_lifecycle.sql`; acompanhe `save-routes.ts` até `manage-saves.ts` e os repositórios; confirme que a identidade vem da sessão e que consultas com proprietário incorreto falham; execute a suíte com PostgreSQL de teste; use `npm run dev` para observar os dois processos e as portas. A TASK-011 não possui aceite de Lucas registrado.
