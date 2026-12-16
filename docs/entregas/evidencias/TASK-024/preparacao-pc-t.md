# Preparação do PC T para a TASK-024 — 16/12/2026

## Repositório e ferramentas

- O checkout `C:\Pj\FUTEBAS` estava em `homologação`, no commit `40576abf79ce242ddc7efd7594d585511e60895e`, sem alterações rastreadas. O arquivo local não rastreado `.vscode/settings.json` foi identificado e preservado.
- `git fetch origin homologação`, verificação de ancestralidade e `git merge --ff-only origin/homologação` levaram o checkout a `02d8a0f401971aa5f56a55a99c15f13319285745`, igual ao remoto esperado. Não houve merge commit nem perda do arquivo local.
- Node.js `26.14.0`, npm `11.21.3`, PostgreSQL `18.7` e Git instalado foram confirmados neste PC. O workflow [#61](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/49720532241) do HEAD sincronizado concluiu com sucesso.
- `npm ci --ignore-scripts --no-audit --no-fund` instalou as 212 dependências do lockfile localmente (exit 0). O Chromium `1254` e o headless shell `1254` usados pelo Playwright estão presentes no cache local. Os testes posteriores conferirão a execução, além da presença dos binários.
- Os quatro TOMLs profissionais em `.codex/agents/` estão versionados no HEAD e sem diff local; a configuração habilita os agentes. A validação operacional ocorre durante a TASK-024, nas convocações expressamente autorizadas. Nenhum agente participou da preparação do ambiente.

## Clusters e proteção de dados

- O cluster original PostgreSQL 18 na porta 5432 tem `system_identifier=7719533422155266944`. Antes e depois das migrations, foram verificados nome, owner, marcador, role e porta dos bancos `gestor_futebol_dev` e `gestor_futebol_test`.
- O banco original de desenvolvimento mantém o catálogo oficial ativo e a base mundial preparada: 96 países, 200 divisões, 3.326 clubes, 78.405 atletas, 2.400 linhas de calendário, 24 edições e 8.232 partidas. Não foi repetida a preparação. O banco original de teste mantém duas cópias de recuperação; o resumo criptográfico de seus snapshots permaneceu idêntico (`47ffb7da611527052c0058f9ccc75906`). Contas, saves, sessões, catálogos e bases preparadas ficaram com os mesmos totais após as migrations.
- As migrations incrementais `0025`–`0027`, previamente inspecionadas quanto à natureza aditiva, foram aplicadas de 24 para 27 em cada banco original, em transação pelo migrador oficial. Não houve reset, truncate ou teste com escrita nos originais. [Antes](original-before-migrations.json) e [depois](original-after-migrations.json) contêm as medições de leitura.
- Foi localizado e iniciado o cluster QA isolado na porta 5433, `system_identifier=7719575185206327136`. Nenhum cluster nas portas 5434–5436 foi identificado neste PC. O wrapper local `qa-run.ps1` verifica a identidade exata do cluster e o marcador do banco de teste antes de injetar as conexões QA no processo, sem imprimir credenciais.
- O banco QA de desenvolvimento tem uma conta e um save preexistentes, preservados. O QA de teste tinha zero contas, saves e cópias, 24 migrations, catálogo fixture ativo e catálogo oficial completo com base mundial preparada. Apenas as migrations `0025`–`0027` foram aplicadas nele; a [conferência posterior](qa-after-migrations.json) confirma 27 migrations e os mesmos dados. Testes com escrita devem usar somente esse QA de teste, após conferir novamente a identidade e a ausência de dados pessoais.
- Os arquivos `.env`, credenciais privadas e dados de saves não foram copiados para evidências nem versionados. Arquivos não rastreados preexistentes permanecem preservados.

## Contexto recuperado

Foram lidos `AGENTS.md`, tarefa oficial, controle de estados, ADR, decisões e entregas relevantes das TASK-022 e TASK-023. A TASK-022 está aprovada tecnicamente; a TASK-023 estava pronta para revisão no HEAD sincronizado, com revisão independente e workflow #61 verde. O pedido atual de Lucas autoriza expressamente seu aceite técnico, registrado em [decisão própria](../../../decisoes/2026-12-16-aceite-tecnico-task-023.md). A TASK-024 foi iniciada, sem aceite; a TASK-025 permanece não iniciada.
