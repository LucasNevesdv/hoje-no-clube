# TASK-010 — Tela de login e sessão

**Estado técnico:** PRONTA_PARA_REVISAO.
**Aceite do usuário:** em aberto.
**Data:** 10/12/2026.

## O que foi construído

- Tela de login em português, responsiva e utilizável por teclado, ligada a `POST /auth/login`.
- Cliente web da API com `credentials: include` nas chamadas a `POST /auth/login`, `GET /auth/session` e `POST /auth/logout`.
- A sessão é obtida e revogada pelo servidor. Senha e token não são gravados em `localStorage` nem `sessionStorage`; o cookie de sessão é HttpOnly.
- A aplicação verifica a sessão antes de exibir “Meus saves”, revalida ao voltar o foco à página e durante a navegação. O histórico do navegador não reabre a área sem uma sessão válida.
- A área protegida apresenta somente o título “Meus saves” e a ação funcional “Sair”. Não mostra saves fictícios nem antecipa sua gestão.
- Mensagens distintas para credenciais inválidas, limitação de tentativas, falha de conexão, verificação indisponível e expiração da sessão. O logout só confirma a saída após a resposta de revogação do servidor.
- Harness E2E isolado para iniciar a API usando somente `gestor_futebol_test`, verificando identidade do banco e dos papéis antes de servir os testes.

## Arquivos criados ou alterados

- `frontend/src/api/auth-api.ts`
- `frontend/src/app.tsx`
- `frontend/src/main.tsx`
- `frontend/src/features/auth/login-screen.tsx`
- `frontend/src/features/auth/use-auth-session.ts`
- `frontend/src/features/saves/saves-screen.tsx`
- `frontend/src/styles.css`
- `frontend/index.html`
- `frontend/vite.config.ts`
- `frontend/tests/e2e/auth.spec.ts` (substitui o teste anterior da página inicial)
- `backend/scripts/auth-e2e-server.ts`
- `backend/scripts/check-architecture.mjs` (permite `fetch` somente no adaptador HTTP do frontend)
- `playwright.config.ts`
- `package.json` (carrega `.env` nos testes E2E)
- `README.md`, `docs/autenticacao-local.md`, ficha da TASK-010 e controles de tarefas
- `docs/decisoes/2026-12-10-aceite-task-009.md` (registro do aceite solicitado)

Não foram adicionadas dependências nem alterado o lockfile. Nenhuma migration ou JSON de alimentação foi alterado.

## Verificações executadas

Node.js 26.14.0 e npm 11.21.3.

| Comando | Resultado |
|---|---|
| `npm run lint` | Aprovado |
| `npm run typecheck` | Aprovado |
| `npm run verify:architecture` | Aprovado; fronteiras Clean Architecture verificadas |
| `npm test` | 9 arquivos e 46 testes aprovados; suíte usa PostgreSQL real de teste |
| `npm run build` | Build TypeScript do backend e build Vite do frontend aprovados |
| `npm run test:e2e` | 4 testes aprovados em Chromium com frontend, API Fastify real e PostgreSQL `gestor_futebol_test` |

O E2E criou contas temporárias aleatórias no banco de teste e removeu cada conta ao final. Não usou nem criou a conta pessoal do usuário. Os fluxos verificados foram:

- acesso direto a `/saves` sem sessão e redirecionamento ao login;
- navegação por Tab, foco visível, preenchimento por teclado, envio por Enter e bloqueio de reenvio enquanto a chamada real estava em andamento;
- login válido, cookie HttpOnly, ausência de senha/token em armazenamento web e sessão mantida após atualização;
- credenciais inválidas, limitação após oito tentativas e API indisponível;
- expiração da sessão registrada no PostgreSQL e remoção da área privada após revalidação;
- logout com `revoked_at` persistido, tentativa de reutilizar o cookie antigo recusada com HTTP 401 e retorno pelo histórico sem exibir “Meus saves”;
- ausência de rolagem horizontal em larguras de 320 px e 1440 px.

O servidor E2E valida banco `gestor_futebol_test`, papel de migration `futebas_migrator` e papel runtime `futebas_app` antes de iniciar. O teste expirou uma sessão no banco de teste e acionou a revalidação real da interface; não alterou `gestor_futebol_dev`.

## Como conferir localmente

Na raiz `C:\Users\Suporte4\FUTEBAS`, crie sua própria conta (o comando pede senha com entrada oculta):

```powershell
npm run account:create
```

Inicie a API em um terminal PowerShell:

```powershell
npm run dev:backend
```

Inicie o frontend em outro terminal:

```powershell
npm run dev:frontend
```

Abra exatamente **http://127.0.0.1:5173/**. Entre com a conta criada. “Meus saves” permanece vazio nesta etapa e “Sair” encerra a sessão pelo servidor. Para conferir API, sessão e revogação também por linha de comando, use `npm run auth:verify-local` com a API ativa.

## Limitações

- A TASK-010 entrega o acesso autenticado e a área inicial protegida, sem criar, listar ou carregar carreiras. O ciclo de vida dos cinco saves pertence à TASK-011.
- Não foram executados testes com conta pessoal; os testes E2E são independentes e usaram somente contas temporárias do banco reservado a testes.
- A suíte E2E rodou em Chromium headless; o fluxo foi testado em 320 px e 1440 px dentro desse navegador.

## Roteiro de revisão

1. Confirmar em `docs/autenticacao-local.md` a origem local `http://127.0.0.1:5173` e as rotas de sessão.
2. Rodar `npm run account:create`, iniciar API e frontend e abrir `http://127.0.0.1:5173/`.
3. Conferir login inválido, login válido, atualização em “Meus saves” e saída.
4. Abrir `/saves` em janela sem cookie ou após sair; o conteúdo protegido não deve aparecer.
5. Rodar as verificações listadas acima para repetir a evidência automatizada.

TASK-011 permanece `NAO_INICIADA`.
