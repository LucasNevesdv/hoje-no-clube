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

## Segundo workflow e ajuste da fixture

- Commit testado: `cb3fdc09ed1da7acccbab0fffd89b1fd34b26d7e`.
- Workflow [#77](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/51140176910) validou a nova guarda: o teste C5 passou e 259/260 testes passaram.
- O teste de receita falhou antes de criar conta porque esperava 78.405 jogadores do catálogo oficial, que não é semeado pelo provisionamento do CI. A fixture `fixture-club-northvale` usada pelo teste C5 está disponível.
- Ajustado `ai-revenue-first-day.integration.test.ts` para resolver o SHA e os jogadores a partir do clube fixture já presente. O teste continua verificando criação, avanço real, ledger e recuperação de cópia, sem tornar a semente oficial uma pré-condição.
- `npm run lint`: passou após a troca para a fixture.
- `npm run typecheck`: passou após a troca para a fixture.
- Não há resultado final do workflow do commit atual neste checkpoint.

## Quarto workflow e campos monetários obrigatórios

- Commit testado: `e5617839b0fa557b2a7b12a11c65045e9ef137ca`.
- Workflow [#79](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/51142870661) passou em 259/260 testes. O teste isolou a causa: o contrato de receita lê `valor_anual` mesmo quando o pagamento é mensal.
- Incluídos os valores anuais correspondentes à TV e aos dois patrocínios sintéticos. O próximo Actions valida essa correção.

## Resultado final da CI — workflow #80

- Commit: `62173551014460f73d79df61ec2ca9c24328fd16`.
- [Workflow #80 passou integralmente](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/51144062135): migrations/provisionamento, lint, typecheck, arquitetura, `npm test` (52 arquivos/260 testes), Browser E2E (18/18), limpeza do banco E2E e build.
- A variante financeira sintética do teste passou e foi removida pelo `afterAll`; a limpeza do banco E2E também passou.
- Nenhum aceite de Lucas foi registrado. TASK-024 fica `PRONTA_PARA_REVISAO`; TASK-025 continua `NAO_INICIADA`.

## Terceiro workflow e catálogo financeiro autocontido

- Commit testado: `9714848da3f4430fe803e79ef62cf20ed98b57d9`.
- Workflow [#78](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/51141366807) passou em 259/260 testes. O avanço funcionou, mas a fixture genérica não contém TV/patrocínios; por isso não gerou os grupos financeiros que o teste precisava auditar.
- A correção cria uma variante exclusiva do fixture dentro do banco temporário de teste, com TV mensal e dois patrocínios sintéticos por clube. Importa e prepara essa versão sem ativá-la, executa o avanço, confere dois grupos de IA, seis detalhes e as três receitas do clube controlado, e remove as linhas/projeções daquela versão no `afterAll`.
- O arquivo fixture compartilhado e o catálogo oficial não são alterados. `npm run lint` e `npm run typecheck` passaram após essa alteração.
- A confirmação da suíte/Actions dessa correção continua pendente neste checkpoint.

Nenhum banco local foi acessado ou alterado nesta correção. A TASK-024 não está aceita; TASK-025 continua não iniciada.
