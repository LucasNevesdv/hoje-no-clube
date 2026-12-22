# TASK-024 — avanço diário e virada do mês

Medição real feita em 2026-12-22 no PC T, usando Node v26.14.0, no QA local isolado PostgreSQL 18.7: cluster `7719575185206327136`, porta 5433, database `gestor_futebol_test`. Save anual criado a partir do catálogo oficial `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`, versão base 1, regras 2. O estado inicial do save foi 2027-01-01; o alvo final foi 2027-02-01.

## Tempos observados

O tempo inclui a requisição normal de avanço até o worker confirmar e concluir o job de um dia. A primeira linha inclui o processamento financeiro inicial de 2027-01-01, que ocorreu junto com o primeiro pedido diário. Os demais dias sem vencimentos tiveram somente o trabalho diário correspondente.

| Data confirmada | Fase | Pedido | Worker | Total |
|---|---|---:|---:|---:|
| 2027-01-02 | mês | 0.011 s | 2.323 s | 2.335 s |
| 2027-01-03 | mês | 0.009 s | 0.018 s | 0.027 s |
| 2027-01-04 | mês | 0.009 s | 0.018 s | 0.027 s |
| 2027-01-05 | mês | 0.008 s | 0.018 s | 0.027 s |
| 2027-01-06 | mês | 0.008 s | 0.018 s | 0.026 s |
| 2027-01-07 | mês | 0.009 s | 0.017 s | 0.026 s |
| 2027-01-08 | mês | 0.009 s | 0.017 s | 0.026 s |
| 2027-01-09 | mês | 0.008 s | 0.019 s | 0.028 s |
| 2027-01-10 | mês | 0.009 s | 0.017 s | 0.026 s |
| 2027-01-11 | mês | 0.008 s | 0.017 s | 0.025 s |
| 2027-01-12 | mês | 0.008 s | 0.016 s | 0.024 s |
| 2027-01-13 | mês | 0.010 s | 0.018 s | 0.028 s |
| 2027-01-14 | mês | 0.009 s | 0.017 s | 0.026 s |
| 2027-01-15 | mês | 0.008 s | 0.016 s | 0.024 s |
| 2027-01-16 | mês | 0.008 s | 0.016 s | 0.024 s |
| 2027-01-17 | mês | 0.008 s | 0.017 s | 0.026 s |
| 2027-01-18 | mês | 0.009 s | 0.016 s | 0.025 s |
| 2027-01-19 | mês | 0.008 s | 0.016 s | 0.024 s |
| 2027-01-20 | mês | 0.008 s | 0.017 s | 0.025 s |
| 2027-01-21 | mês | 0.008 s | 0.015 s | 0.023 s |
| 2027-01-22 | mês | 0.008 s | 0.015 s | 0.024 s |
| 2027-01-23 | mês | 0.008 s | 0.015 s | 0.023 s |
| 2027-01-24 | mês | 0.009 s | 0.016 s | 0.024 s |
| 2027-01-25 | mês | 0.010 s | 0.016 s | 0.026 s |
| 2027-01-26 | mês | 0.009 s | 0.016 s | 0.024 s |
| 2027-01-27 | mês | 0.008 s | 0.017 s | 0.025 s |
| 2027-01-28 | mês | 0.008 s | 0.016 s | 0.024 s |
| 2027-01-29 | mês | 0.009 s | 0.028 s | 0.038 s |
| 2027-01-30 | mês | 0.011 s | 0.022 s | 0.032 s |
| 2027-01-31 | mês | 0.010 s | 7.617 s | 7.627 s |
| 2027-02-01 | virada | 0.009 s | 3.042 s | 3.051 s |

- Soma de 30 avanços de janeiro (2 a 31/01): **10.691 s**.
- Avanço de virada (01/02): **3.051 s**.
- Soma do mês e da virada: **13.742 s**.
- Maior avanço diário de janeiro: **7.627 s**; os 29 dias fora do fechamento e da primeira inicialização ficaram entre 0.023 s e 2.335 s.

O fechamento de 31/01 e a virada de 01/02 são jobs separados. Cada job tem alvo de uma única data. Nesta amostra, ambos ficaram abaixo de 10 s individualmente; a soma de todos os jobs do mês mais a virada foi 13.742 s.

## Evidências de execução

- 30 datas de janeiro e a virada de fevereiro foram processadas em jobs diários independentes no fluxo oficial do caso de uso e do worker C5.
- O E2E Playwright percorreu o navegador de 01/01 até 31/01 clicando em **Avançar um dia** e conferiu cada data confirmada. Depois verificou pagamentos reais no ledger (duas partidas balanceadas por transação), abriu o painel Financeiro e validou o valor do salário no extrato.
- A auditoria financeira no teste oficial reconciliou valores do catálogo, grupos e detalhes AI, transações, partidas balanceadas, eventos, outbox, obrigações liquidadas e saldos.
- O plano antigo para os saldos repetia a agregação uma vez por clube: Nested Loop, 3.326 loops, 5.827,355 ms, 11.248.218 blocos hit e 5.529.475 linhas rejeitadas pelo join. Com a CTE materializada, o plano final usa Hash Join e completa em 8,883 ms no EXPLAIN ANALYZE. Os detalhes estão em [plano antigo](e4f-m46-detail10k-both/oficial-anual-cruzado.json) e [plano final](per-day-final-clean/annual-cash-balance-plan.json).
- O cluster foi identificado pelo system identifier, porta, banco, owner e marcador antes do benchmark. O preflight final registrou 0 contas, 0 saves e 0 cópias. O catálogo oficial permaneceu com 78.405 jogadores e 8.232 templates de partidas.

## Alterações desta execução

- O pedido normal calcula como alvo somente o próximo dia civil, mesmo sem compromisso financeiro nessa data. As barreiras de partida e o registro de alertas continuam aplicados.
- A interface mostra a próxima data e rotula o botão **Avançar um dia**.
- A liquidação mantém grupos AI e validações de integridade em lote; as migrations 0047–0049 registram a validação de grupos, o índice parcial de saldo e a conferência set-based de quantidades e centavos.
- A leitura dos saldos materializa a agregação de caixa uma vez, impedindo a reexecução do scan para cada clube.

## Verificações

- `npm run test:world-time:official`: passou, 1/1, catálogo anual oficial, migrações até 0049.
- `npm test`: passou, 51 arquivos e 255 testes.
- `npm run test:e2e -- frontend/tests/e2e/task024-c5.spec.ts`: passou, 1/1, fluxo real do navegador até o fechamento de janeiro e leitura do extrato.
- `npm run typecheck`, `npm run build` e `npm run verify:architecture`: passaram.
- ESLint dos arquivos alterados: passou. `npm run lint` completo continua falhando em arquivos de evidência antigos não pertencentes a esta alteração; a saída completa foi observada durante esta execução.

## Limite desta medição

O critério de menos de 10 s foi atendido por cada avanço individual nesta amostra, incluindo 31/01 (7,627 s) e a virada 01/02 (3,051 s). A soma de todos os dias de janeiro mais a virada foi 13.742 s; portanto, a soma mensal acumulada ainda não ficou abaixo de 10 s. Nenhuma regra financeira foi relaxada para atingir os tempos.
