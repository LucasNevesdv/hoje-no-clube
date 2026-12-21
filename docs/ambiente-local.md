# Ambiente local

## Pré-requisitos

- Windows e PowerShell.
- Node.js 26.14.0 e npm 11.21.3.
- PostgreSQL 18 local acessível por TCP. Docker não é necessário.

Para uma instalação dedicada com o mínimo provisório do PC T (Ryzen 5 5600GT,
15,37 GiB de RAM e SSD NVMe), aplique o template
[`config/postgresql/futebas.conf`](../config/postgresql/futebas.conf) ao cluster do
FUTEBAS e reinicie o PostgreSQL. Confirme os valores efetivos em `pg_settings`
após o reinício. `wal_compression=lz4` exige que o build liste `lz4` nos valores
aceitos; se não listar, mantenha `off` e registre o ambiente. O `work_mem` de
32 MB vale apenas nas transações dos workers de avanço; demais sessões retêm
o padrão do servidor. `fsync` e `synchronous_commit` permanecem ligados.

Instale as versões fixadas pelo lockfile:

~~~powershell
node --version
npm --version
npm ci
~~~

Use Node.js `v26.14.0` e npm `11.21.3`, conforme `.node-version` e `package.json`. Se as versões exibidas forem diferentes, selecione as versões fixadas antes de instalar ou iniciar o projeto.

## Arquivo de ambiente único

A configuração fica em `.env`, na raiz do projeto. Esse arquivo é ignorado pelo Git. Neste workspace ele já contém as URLs locais; seus valores não devem ser copiados para relatórios ou exemplos.

Em uma cópia nova, crie `.env` apenas se ele ainda não existir e substitua os placeholders do exemplo:

~~~powershell
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
notepad .env
~~~

Os comandos executados a partir da raiz carregam esse mesmo arquivo com a opção de ambiente do Node.js. O backend não carrega um `.env` próprio. O Vite está configurado para não ler arquivos de ambiente; o frontend não recebe credenciais do backend.

| Variável | Papel e banco | Operação |
|---|---|---|
| `DATABASE_ADMIN_URL` | `postgres` / banco administrativo `postgres` | Apenas `db:provision` e `db:provision:adopt-empty`. |
| `MIGRATOR_DATABASE_URL` | `futebas_migrator` / `gestor_futebol_dev` | Migration de desenvolvimento. |
| `DATABASE_URL` | `futebas_app` / `gestor_futebol_dev` | Pool de runtime para backend e worker. |
| `TEST_MIGRATOR_DATABASE_URL` | `futebas_migrator` / `gestor_futebol_test` | Migration de teste e limpeza de fixtures geradas pela suíte. |
| `TEST_DATABASE_URL` | `futebas_app` / `gestor_futebol_test` | Testes de integração PostgreSQL. |
| `FUTEBAS_MIGRATOR_PASSWORD` | papel `futebas_migrator` | Senha do papel de migrations nos dois bancos. |
| `FUTEBAS_RUNTIME_PASSWORD` | papel `futebas_app` | Senha do papel de runtime nos dois bancos. |
| `API_HOST`, `API_PORT`, `API_LOG_LEVEL` | configuração HTTP | Interface e log da API. |
| `AUTH_ALLOWED_ORIGIN` | proteção de origem das rotas mutáveis | Origem web permitida; padrão local `http://127.0.0.1:5173`. |

URLs devem usar o mesmo host e porta. Senhas contendo caracteres reservados precisam ser codificadas como componentes de URL; `.env.example` contém placeholders, nunca credenciais reais. Não use o usuário `postgres` como papel de runtime.

## Bancos e migrations

Os bancos `gestor_futebol_dev` e `gestor_futebol_test` já existiam antes desta correção. A inspeção confirmou que não tinham tabelas nem dados de aplicação. O provisionador os adotou sem apagar ou recriar, atribuiu a propriedade ao papel `futebas_migrator` e adicionou marcadores de identidade. A migration `0001_persistence_core` foi aplicada nos dois bancos; uma segunda execução confirmou que já estavam atualizados.

Para um servidor novo em que os bancos ainda não existem:

~~~powershell
npm run db:provision
npm run db:migrate:dev
npm run db:migrate:test
~~~

Para bancos previamente criados, sem marcador e destinados ao projeto, o comando opcional `npm run db:provision:adopt-empty` aceita somente `gestor_futebol_dev` e `gestor_futebol_test` quando pertencem ao administrador configurado e não contêm schemas, relações, funções, tipos ou extensões de aplicação. Caso contrário, falha sem alterar bancos ou papéis. Não é necessário repetir o comando de adoção após os marcadores existirem.

O provisionamento normal não adota bancos sem marcador. Papéis com marcador diferente também são recusados. Migrations são numeradas, checksumadas e executadas em transação pelo papel `futebas_migrator`; o papel `futebas_app` não é superusuário, dono de tabela nem pode criar papéis, bancos ou tabelas.

Confira especificamente a conexão de runtime de desenvolvimento:

~~~powershell
npm run db:verify:dev
~~~

Esse comando usa só `DATABASE_URL` e confirma o nome do banco, seu marcador e o papel `futebas_app`. O papel administrativo não é lido pelas operações de runtime ou migration.

## Catálogo inicial

O JSON oficial permanece em `data/source/futebas_base_completa.json` na cópia local fornecida. Para distribuição no GitHub, o repositório contém a cópia `data/source/futebas_base_completa.json.gz`; o importador prefere o original se presente e, caso contrário, lê a cópia comprimida em memória. O SHA-256 é calculado sobre os bytes descompactados, preservando a versão do catálogo. O comando abaixo aplica migrations pendentes e importa para `gestor_futebol_dev` com o papel `futebas_migrator`. A versão é identificada pelo SHA-256; repetir o comando para o mesmo arquivo não duplica linhas. A publicação só ocorre depois da conferência de contagens. A aplicação e as consultas usam `futebas_app` e leem as tabelas PostgreSQL.

~~~powershell
npm run catalog:import
npm run catalog:verify
~~~

`catalog:verify` confere a versão ativa pelo papel de runtime e executa consultas de país/divisões, clubes, perfil com estádio/treinador/elenco, livres e busca paginada. Exemplos SQL para pgAdmin estão em `docs/dados/catalogo-consultas-pgadmin.sql`; o mapeamento completo está em `docs/dados/catalogo-json-v2.md`. Esses comandos não importam dados no banco de teste. `npm test` usa `gestor_futebol_test` exclusivamente e só manipula as próprias fixtures identificadas.

**`gestor_futebol_test` deve permanecer exclusivo para testes.** Antes da suíte e antes de cada remoção de fixture, o teste verifica banco, marcador e papel `futebas_migrator`. A limpeza remove apenas contas criadas pela suíte nessa execução. Não aponte as URLs `TEST_*` para bancos com dados a preservar.

## Processos

Na raiz do projeto, use este comando para iniciar backend e frontend juntos no mesmo terminal PowerShell:

~~~powershell
npm run dev
~~~

Os logs são identificados por `[backend]` e `[frontend]`. Um Ctrl+C encerra os dois processos e libera as portas; se um processo falhar, o outro é encerrado e o comando termina com código de falha. Os scripts individuais continuam disponíveis quando for útil iniciar um processo sozinho:

~~~powershell
npm run dev:backend
npm run dev:frontend
~~~

O worker continua independente e pode ser iniciado em outro terminal com `npm run dev:worker`. Ele consome a solicitação persistida da TASK-011 e prepara a carreira em etapas retomáveis. Use `npm run dev:worker -- --once` para processar pedidos pendentes e sair; acrescente `--save-id=<UUID>` para limitar uma carreira. A opção `--target=test` existe para verificações automatizadas e exige `gestor_futebol_test`.

| Processo | Endereço | Papel atual |
|---|---|---|
| Backend/API | http://127.0.0.1:3000/healthz | Healthcheck HTTP e composição com as portas de aplicação e adaptador PostgreSQL. |
| Frontend | http://127.0.0.1:5173 | Tela de login e área protegida inicial; usa cookie de sessão do backend. Não carrega `.env`. |
| Worker | sem porta | Processo independente; materializa o estado inicial por save e publica pronto somente após conferência de integridade. |

O endpoint `/healthz` responde `status: ok`; ele é liveness e não verifica a disponibilidade do banco. Use `npm run db:verify:dev` para testar a conexão PostgreSQL com o papel de runtime. Ao usar `npm run dev`, Ctrl+C encerra backend e frontend. O worker encerra com Ctrl+C no terminal em que foi iniciado. Se for interrompido, o lease expira e outra execução retoma da última etapa confirmada.

## Verificações

~~~powershell
npm run lint
npm run typecheck
npm run verify:architecture
npm test
npx playwright install chromium
npm run test:e2e
npm run build
~~~

`npm test` executa testes unitários e integração contra PostgreSQL real. `npm run verify:architecture` verifica que o domínio é puro, a aplicação não importa adaptadores, presentation não contém SQL e o frontend não importa o backend.

## Conta e autenticação local

Aplique a migration em `gestor_futebol_dev` com `npm run db:migrate:dev`; crie a conta com `npm run account:create`. O comando solicita a senha sem eco e recusa login existente. Inicie a API com `npm run dev:backend` e use `npm run auth:verify-local` para conferir login, sessão e logout sem gravar o cookie em disco. Consulte [autenticação local](autenticacao-local.md) para os detalhes.

## Fixture de catálogo para desenvolvimento

O cenário sintético de clubes, elencos, estádio, treinador, atleta livre e homônimos está documentado em [fixtures do catálogo](dados/fixtures-catalogo.md). Para carregá-lo e consultar os registros no banco exclusivo de teste:

~~~powershell
npm run catalog:fixture:verify
~~~

O comando valida banco, marcador e papéis antes de gravar; não limpa dados. Ele não conecta nem grava no banco de desenvolvimento.

## PC 2 — configuração de 11/12/2026

Raiz: `C:\Users\Inclu\Projetos\FUTEBAS`. PostgreSQL 18.6 na porta 5432, com os bancos dedicados verificados pelo provisionador. Node 26.14.0 e npm 11.21.3 estão disponíveis em uma instalação local do usuário. Para selecioná-la no terminal do PC 2:

```powershell
$env:Path = "$env:LOCALAPPDATA\Futebas\tooling\node-v26.14.0-win-x64;$env:Path"
node --version
npm --version
npm run dev
```

O worker continua separado: `npm run dev:worker -- --once`. A recuperação administrativa está em [recuperacao-save.md](recuperacao-save.md).

No PC 1, atualize a branch `homologação` com `git pull --ff-only`, aplique `npm run db:migrate:dev` e `npm run db:migrate:test`. Execute `npm ci` se o lockfile mudou. O Git sincroniza código e migrations; saves pessoais permanecem no PostgreSQL de cada computador.
