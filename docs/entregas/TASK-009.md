# Entrega — TASK-009: Autenticação e autorização no servidor

- **Estado técnico:** PRONTA_PARA_REVISAO
- **Aceite de Lucas para a TASK-009:** em aberto
- **Data:** 10/12/2026

## Resultado

Implementadas autenticação por senha e sessão de servidor no backend, com uma migration aditiva nos bancos existentes. O login usa scrypt com `N=32768`, `r=8`, `p=1`, salt aleatório de 16 bytes e derivação de 64 bytes. A conta inicial é criada por comando interativo que não aceita senha como argumento, não exibe a senha digitada e não substitui login já existente.

O login cria token opaco aleatório de 256 bits; PostgreSQL armazena somente SHA-256 do token. A sessão expira após 12 horas, o cookie é `HttpOnly` e `SameSite=Strict`, e recebe `Secure` quando a requisição usa HTTPS. Logout marca a sessão como revogada no servidor. Login inexistente e senha incorreta retornam `401` com o mesmo corpo. O limitador permite até oito falhas em uma janela de quinze minutos por login e endereço cliente. A origem mutável é comparada exatamente com `AUTH_ALLOWED_ORIGIN`; preflight CORS aceita somente essa origem, credenciais e métodos GET/POST.

`requireSaveAccess` deriva `accountId` da sessão verificada e consulta a propriedade com `account_id + save_id`. Sem sessão retorna `401`; save alheio ou identificador inválido retorna o mesmo `404`. A variante `mutate` também exige a origem configurada. A guarda está disponível para reutilização na TASK-011. Nenhuma rota de gerenciamento de saves ou funcionalidade de jogo foi criada em produção; os caminhos `/__test/saves/...` são registrados somente no teste de integração para exercitar a guarda.

O aceite explícito da TASK-008 foi registrado em `docs/decisoes/2026-12-10-aceite-task-008.md`; seu relatório e os dados da fixture foram preservados.

## Arquivos criados ou alterados

- `backend/src/modules/auth/domain/`, `application/` e `infrastructure/`: validação de login/senha, portas, casos de uso, scrypt, tokens e persistência PostgreSQL.
- `backend/src/presentation/http/auth-routes.ts`, `api-config.ts` e `server.ts`: login, sessão, logout, cookie, CORS e guardas de origem/save.
- `backend/src/shared/composition.ts` e `main.ts`: injeção dos adaptadores de autenticação na API.
- `backend/migrations/0007_server_authentication.sql`: credenciais, sessões e limitador de tentativas; o runtime só lê credenciais e grava/consulta suas sessões e tentativas.
- `backend/scripts/account-create-cli.ts`, `auth-smoke-cli.ts` e `terminal-prompts.ts`: criação segura da conta e conferência local sem persistir cookie.
- `backend/tests/unit/auth.test.ts` e `backend/tests/integration/auth.integration.test.ts`: hash, cookie, configuração, API e PostgreSQL real.
- `package.json` e `.env.example`: comandos `account:create`, `auth:verify-local` e origem web local; não foram adicionadas dependências nem alterado o lockfile.
- `docs/adr/0001-arquitetura-e-contratos.md`, `docs/autenticacao-local.md`, `docs/ambiente-local.md` e `README.md`: contratos, limites e instruções locais.
- `docs/futebas/FUTEBAS_Tarefas.md`: caminhos da ficha TASK-009 ajustados à organização `backend/` vigente.
- `docs/futebas/controle/STATUS.md` e `tasks.json`: TASK-008 aprovada e TASK-009 pronta para revisão; TASK-010 e TASK-011 continuam não iniciadas.

## Bancos e verificações realizadas

Node.js `v26.14.0`, npm `11.21.3` e PostgreSQL local configurado pelo `.env` foram usados. Migrations foram executadas pelos comandos existentes, que verificam nome do banco, marcador e papel antes de operar:

| Comando | Resultado |
|---|---|
| `npm run db:migrate:test` | Aplicou `0007_server_authentication` em `gestor_futebol_test`. |
| `npm run db:migrate:dev` | Aplicou `0007_server_authentication` em `gestor_futebol_dev`; nenhuma conta pessoal foi criada. |
| `npm run db:verify:dev` | Confirmou a conexão de runtime `futebas_app` ao banco de desenvolvimento correto. |
| `npm run catalog:verify` | Leitura confirmou SHA `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`, 96 países, 200 divisões, 3.326 clubes e 78.405 ocorrências; o catálogo de desenvolvimento não foi alterado. |
| Testes de autenticação focados | 2 arquivos e 11 testes passaram, com PostgreSQL real. |
| `npm run lint` | Aprovado. |
| `npm run typecheck` | Aprovado. |
| `npm run verify:architecture` | Aprovado; domínio puro, aplicação via portas e adaptadores fora da apresentação. |
| `npm test` | 9 arquivos e 46 testes passaram; inclui API real em socket loopback e PostgreSQL real em `gestor_futebol_test`. |
| `npm run build` | Backend TypeScript e frontend Vite construídos. O frontend não foi alterado. |
| `git diff --check` | Aprovado, sem erros de whitespace. O Git mostrou apenas avisos de normalização LF/CRLF do workspace Windows. |

Os cenários cobrem login correto, login ausente/senha errada com resposta idêntica, sessão sem autenticação, expiração no banco, logout e reutilização recusada do cookie, limite de tentativas, CSRF/origem e preflight. Com duas contas e dois saves criados para os testes, dono leu e alterou o próprio save; a outra conta recebeu `404` para leitura e alteração, sem mudança de revisão. Pedidos sem sessão foram recusados. O teste também verificou que o hash persistido usa scrypt e que login existente não substitui credencial.

Os testes confirmaram `gestor_futebol_test` e usaram `futebas_migrator` apenas para preparar/limpar suas contas e saves UUID próprios; leitura e alterações da aplicação usaram `futebas_app`. A limpeza removeu somente essas fixtures de autenticação. O relatório não registra senhas, cookies nem URLs de conexão.

## Como conferir no computador local

Na raiz do projeto, com PostgreSQL local e `.env` já configurado:

~~~powershell
npm run db:migrate:dev
npm run account:create
~~~

`account:create` solicita login e senha em prompts, pede confirmação e deixa a senha oculta. Lucas escolhe a senha ao executar o comando. Para impedir conta duplicada, repeti-lo com login existente retorna erro sem alterar credenciais. Não é necessário rodar novamente a migration se ela já estiver atualizada.

Em um terminal, inicie a API; em outro, confira login, sessão, logout e invalidação do cookie:

~~~powershell
npm run dev:backend
npm run auth:verify-local
~~~

O verificador solicita a senha sem eco e mantém cookie somente em memória. Esses comandos locais foram documentados, mas o verificador manual não foi executado nesta entrega porque nenhuma conta pessoal foi criada; os mesmos fluxos foram exercitados pela integração da API com duas contas temporárias no banco de teste.

## Limitações

- Não foi criada conta pessoal em `gestor_futebol_dev`; Lucas define a senha ao executar o comando documentado.
- Não foi implementado nem alterado o frontend. A tela pertence à TASK-010.
- Não foram criadas operações de lista/criação/arquivamento de saves; pertencem à TASK-011.
- O teste direto de atributo `Secure` verificou o formatador de cookie para HTTPS; a API local e o socket de teste usam HTTP.
- Cadastro público, recuperação de senha, OAuth e login social continuam fora do escopo.
