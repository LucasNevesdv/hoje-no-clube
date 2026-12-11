# TASK-014 — Painel de saves e criação de carreira

**Estado técnico:** APROVADA.
**Aceite de Lucas:** aprovado em 11/12/2026; registrado em [2026-12-11-aceite-task-014.md](../decisoes/2026-12-11-aceite-task-014.md).
**Data:** 11/12/2026.

## Resultado

“Meus saves” consulta `GET /saves` antes de apresentar estado vazio e monta cinco posições numeradas pelo `slotNumber` do servidor. Mostra a vaga livre, preparação, carreira pronta, falha recuperável e formato incompatível. A carreira que falhou sem vaga continua na área de atenção.

“Novo jogo” carrega países e divisões pela API autenticada, busca clubes por texto e página e conserva os IDs e o hash do catálogo usados na seleção. A prévia da data vem do servidor, pela regra compartilhada com a inicialização do mundo. Anual começa em `01/01/2027`; cruzada começa no mês informado em 2027 ou em julho pela convenção vigente. A interface avisa que regulamentos e cobertura esportiva podem estar incompletos.

A confirmação envia `POST /saves` com cookie e chave idempotente. Uma resposta de rede incerta conserva o mesmo corpo e a mesma chave para repetição; mudar nome, clube ou versão cria nova intenção. A montagem da tela não envia criação. A rota de preparação lê `GET /saves/:saveId` periodicamente e mostra a etapa persistida pelo worker. Voltar, atualizar ou entrar novamente apenas retoma a leitura.

Carregar consulta o save protegido por proprietário e abre somente quando `canLoadAsReady` permite. A tela mínima mostra nome, clube e data mundial do PostgreSQL. Renomeação usa revisão como string e, em conflito, recarrega o save para decisão do usuário. Retry é explícito e idempotente. Exclusão só é enviada depois da confirmação nominal; cancelar não chama a API. Formato incompatível permanece preservado, sem ação de carregar ou mutações que o backend recusaria.

`npm run dev` inicia backend, frontend e o processo contínuo do worker, com prefixos `[backend]`, `[frontend]` e `[worker]`. `npm run dev:worker` continua disponível individualmente. O supervisor conserva o tratamento de Ctrl+C no PowerShell e encerra os três processos.

## Catálogo e limites de cobertura

No banco de desenvolvimento do PC 2 permanece o catálogo oficial já carregado: 96 países, 200 divisões/grupos e 3.326 clubes. A implementação não altera nem marca esse catálogo como cobertura esportiva validada. O formulário calcula a data com os dados disponíveis e avisa sobre lacunas; calendário não reconhecido não permite confirmar a carreira.

A prova ponta a ponta usou `catalog-small-v1`, identificada como fixture sintética exclusiva de teste (`fullCatalogEligible: false`), hash `526ea5a1ccb8ee9513b2b3e5ae37a1b4388d95a4e6c968a06ee2a4443f09160e`. O harness ativa essa versão apenas durante o E2E em `gestor_futebol_test`, inicializa as identidades de teste e restaura a versão ativa anterior ao encerrar. O banco `gestor_futebol_dev` não foi usado para criar saves de prova.

## Evidências

O Chromium usou frontend Vite real, API Fastify real, processo separado de `backend/src/workers/main.ts` e PostgreSQL real `gestor_futebol_test`. As contas foram temporárias e removidas ao final. Os fluxos da TASK-010 continuam na mesma suíte.

- **Criação e retomada:** conta vazia apresentou cinco vagas; seleção anual escolheu Testland, Annual Test League e Northvale FC; a prévia foi janeiro de 2027. A criação chegou a `ready`; voltar pelo histórico, atualizar e retornar não duplicou o save nem o job. A consulta ao PostgreSQL confirmou `world_date = 2027-01-01`. Carregar e atualizar a rota exibiram Northvale FC e a mesma data.
- **Busca e página:** o filtro encontrou Northvale FC sem trazer Eastfield; a consulta HTTP da página 2 retornou `page = 2`, total correto e nenhum item para aquela página.
- **Cinco vagas:** cinco criações concorrentes ocuparam no banco os slots 1 a 5; os cinco números foram exibidos na interface. A interface informou o limite e desabilitou “Novo jogo”; a sexta tentativa real recebeu HTTP 409 `save_limit_reached`.
- **Falha e retry:** remover temporariamente uma identidade na fixture fez o worker marcar `IDENTITY_ASSIGNMENT_MISSING` e liberar a vaga. A tela preservou a carreira na área de atenção. Após restaurar a identidade de teste, o retry pelo navegador concluiu o mesmo job e preservou a semente original.
- **Proteção e ações:** renomear persistiu após recarregar. Cancelar exclusão não emitiu DELETE; confirmar marcou o save como excluído e liberou a vaga. Formato 999 não apresentou “Carregar”. Outra conta recebeu 404 ao abrir a URL da carreira.
- **Falhas e acessibilidade:** falha de rede em `GET /saves` ofereceu retry e não apareceu como painel vazio. Teclado percorreu o formulário; o E2E conferiu ausência de rolagem horizontal em 320 px e 1440 px.
- **Servidor local:** `npm run dev` iniciou os três processos; `/healthz` e `/` responderam HTTP 200. Ctrl+C encerrou o supervisor; as portas 3000 e 5173 ficaram sem listeners e o processo Node do worker foi encerrado.

## Verificações executadas

Ambiente: Node.js 26.14.0, npm 11.21.3 e PostgreSQL local. O lockfile não mudou e nenhuma dependência foi reinstalada. Esta tarefa não exigiu migration.

| Comando | Resultado |
|---|---|
| `npm run lint` | Aprovado |
| `npm run typecheck` | Aprovado |
| `npm run verify:architecture` | Aprovado |
| `npm test` | 63 testes em 14 arquivos aprovados; inclui a prova PostgreSQL de concorrência no limite de saves e integrações do worker |
| `npm run test:e2e` | 7 testes Chromium aprovados com frontend, API, worker e PostgreSQL reais |
| `npm run build` | Build TypeScript do backend e build Vite aprovados |
| `npm run db:verify:dev` | Conexão do papel runtime ao banco de desenvolvimento verificada |
| `git diff --check` | Aprovado |

## Como conferir no PC 2

Na raiz do projeto, crie a conta local se ainda não existir e inicie a aplicação:

~~~powershell
npm run account:create
npm run dev
~~~

Abra `http://127.0.0.1:5173/`, entre com sua conta e use “Novo jogo”. Escolha país, divisão e clube; confira a data do servidor e confirme. Acompanhe a etapa, volte ao painel e carregue a carreira quando estiver pronta. Ao reiniciar o navegador, entre novamente: o painel consulta o mesmo save no banco local. Para excluir, confirme o nome da carreira no diálogo.

O catálogo oficial do desenvolvimento contém dados esportivos incompletos. A fixture usada no E2E permanece somente no banco de teste e não aparece como opção no PC 2.

## PC 1 e bancos locais

Esta execução está no PC 2 e não tem acesso ao processo local do PC 1. TASK-014 não criou migrations; a branch publicada já contém as migrations até `0013`. No PC 1, preserve `.env` e os bancos próprios, atualize a branch e execute as migrations idempotentes existentes:

~~~powershell
git pull --ff-only
npm run db:migrate:dev
npm run db:migrate:test
~~~

Os bancos não são sincronizados entre computadores; conta e carreira permanecem locais a cada instalação.

## Arquivos

- `frontend/src/features/saves/`, `frontend/src/api/saves-api.ts`, `frontend/src/app.tsx`, `frontend/src/features/auth/use-auth-session.ts` e `frontend/src/styles.css`.
- `backend/src/presentation/http/catalog-selection-routes.ts`, `backend/src/presentation/http/server.ts`, consultas do catálogo e projeção da etapa do worker.
- `backend/scripts/auth-e2e-server.ts`, `backend/src/workers/main.ts`, `scripts/dev-supervisor.mjs`, `frontend/tests/e2e/saves.spec.ts` e configuração do script E2E.
- Registros de aceite e estado em `docs/decisoes/2026-12-11-aceite-task-013.md`, `docs/futebas/controle/STATUS.md` e `docs/futebas/controle/tasks.json`.

O commit publicado foi `64e32c0aa6fcb1cda34517ad70f5bc8fda42df28`. A TASK-015 começou após o aceite explícito de Lucas.
