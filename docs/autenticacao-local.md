# Autenticação local

A TASK-009 entrega autenticação e a guarda de autorização no backend. A TASK-010 acrescenta a tela de login e a área protegida inicial “Meus saves”; ainda não há gerenciamento de carreiras. Não existe cadastro público.

## Criar a conta inicial

Na raiz `C:\Users\Suporte4\FUTEBAS`, use o Node.js 26.14.0 e npm 11.21.3 indicados em [ambiente local](ambiente-local.md). Se a migration de autenticação ainda não foi aplicada ao banco de desenvolvimento, aplique-a primeiro:

~~~powershell
npm run db:migrate:dev
~~~

Crie a conta com:

~~~powershell
npm run account:create
~~~

O comando verifica que a conexão usa `gestor_futebol_dev` e o papel `futebas_migrator`, solicita login, senha e confirmação em prompts interativos, e não imprime os caracteres da senha. Senhas não podem ser passadas como argumentos. Senhas menores que 12 caracteres são recusadas. O backend grava apenas um hash scrypt com salt aleatório; logins normalizados repetidos são recusados sem substituir a conta existente.

O comando não usa `DATABASE_ADMIN_URL` nem a conta PostgreSQL `postgres`. Uma criação só afeta `accounts` e `account_credentials` em `gestor_futebol_dev`.

## Conferir login, sessão e logout

Para usar a interface local, inicie a API e o frontend em terminais separados:

~~~powershell
npm run dev:backend
npm run dev:frontend
~~~

Abra `http://127.0.0.1:5173/`. A tela envia as operações à API em `http://127.0.0.1:3000`, usa o cookie HttpOnly do servidor e não grava senha ou token no armazenamento do navegador. A rota “Meus saves” contém somente a saída nesta etapa.

Com a API ainda ativa, o cliente de linha de comando também pode conferir a sessão e revogação:

~~~powershell
npm run auth:verify-local
~~~

Ele solicita login visível e senha oculta, envia as requisições para a API em `http://127.0.0.1:3000` usando a origem configurada em `AUTH_ALLOWED_ORIGIN`, consulta a sessão, encerra-a e tenta reutilizar o cookie. Cookie e senha ficam somente em memória durante a execução do verificador; não são gravados em arquivo nem exibidos.

As operações disponíveis para clientes HTTP são:

| Operação | Método e caminho | Resultado |
|---|---|---|
| Entrar | `POST /auth/login` | Cria sessão e retorna cookie `HttpOnly`. |
| Sessão atual | `GET /auth/session` | Retorna a conta da sessão; sem sessão válida responde `401`. |
| Sair | `POST /auth/logout` | Revoga a sessão no servidor e expira o cookie. |

Os pedidos mutáveis precisam enviar `Origin: http://127.0.0.1:5173` no ambiente local. A origem exata vem de `AUTH_ALLOWED_ORIGIN`; preflight CORS aceita somente essa origem, credenciais, métodos GET/POST/PATCH/DELETE e os cabeçalhos `content-type` e `idempotency-key`. As operações mutáveis recusam origem ausente ou diferente. O cookie é `HttpOnly`, `SameSite=Strict`, usa `Secure` em HTTPS e expira após 12 horas. O limite padrão é oito tentativas em quinze minutos por login e endereço cliente; senha inválida e login inexistente compartilham a mesma resposta `401`.

## Limites desta entrega

A guarda de saves deriva `accountId` da sessão e consulta a propriedade com `account_id + save_id`; ausência, save alheio e ID inválido retornam o mesmo `404`. TASK-011 deve reaproveitar `requireSaveAccess(authApplication, "read" | "mutate", apiConfig)`; a variante `mutate` também exige origem confiável. Não foram criadas rotas de ciclo de vida de saves nem tabelas de estado de carreira.
