# TASK-024 — ajuste da guarda de QA no GitHub Actions — 22/12/2026

## Evidência do primeiro push

- Commit: `8eb173ad508c3e720b9bd1f87b284b9bec8646c8`.
- Workflow: [Verificações do workspace #76](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/51138881334).
- Setup, provisionamento/migrations, lint, typecheck e arquitetura passaram.
- `npm test` falhou em dois arquivos, com 258 testes passando: `ai-revenue-first-day.integration.test.ts` e `c5-small-day.integration.test.ts`.
- Causa reproduzida nos logs: ambas as guardas exigiam porta 5433 e identificador do cluster PC T, enquanto o workflow usa PostgreSQL descartável do container em `127.0.0.1:5432`. Os testes foram encerrados antes de escrever. E2E e build foram pulados pela falha anterior.

## Correção

As duas guardas reconhecem `GITHUB_ACTIONS=true` para selecionar a porta 5432 do serviço efêmero do workflow. A validação continua exigindo host loopback, banco `gestor_futebol_test`, usuário `futebas_migrator`, owner e marcador `futebas:task-004:test`. Fora do GitHub Actions, continuam exigindo a porta e o system identifier configurados para o cluster QA local. Variáveis `WORLD_TIME_EXPECTED_PORT` e `WORLD_TIME_EXPECTED_CLUSTER` permitem fixar identidade em ambos os ambientes.

## Verificações desta correção

- `npm run lint`: passou.
- `npm run typecheck`: passou.
- A suíte completa será reexecutada pelo workflow disparado pelo commit desta correção. Ainda não há resultado desse segundo workflow neste registro.

Nenhum banco local foi acessado ou alterado nesta correção. A TASK-024 não está aceita; TASK-025 continua não iniciada.
