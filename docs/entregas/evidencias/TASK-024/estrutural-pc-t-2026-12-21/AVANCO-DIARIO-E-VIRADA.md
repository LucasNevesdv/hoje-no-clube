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

O limite de até 10 s foi atendido por cada avanço individual nesta amostra, incluindo 31/01 (7,627 s) e a virada 01/02 (3,051 s). A soma de todos os dias de janeiro mais a virada foi 13.742 s; a soma mensal não é limite de aceite. Nenhuma regra financeira foi relaxada para atingir os tempos.

## Retomada e validação do critério — 22/12/2026

Os números acima são uma amostra anterior do autor, não três séries independentes e não uma medida completa do clique até a tela correta. O critério aprovado para esta revisão é **até 10 s por dia utilizável**, incluindo fechamento e virada; o total mensal pode superar 10 s. A decisão está em [2026-12-22-task024-avanco-diario-limite-10s.md](../../../../decisoes/2026-12-22-task024-avanco-diario-limite-10s.md).

O patch local acrescenta barra indeterminada ligada ao envio/job real, data-alvo acessível, tratamento de movimento reduzido e retry idempotente do mesmo job recuperável. O retry só muda o estado operacional desse job para permitir que o worker o reclame; preserva alvo, cursor e processing_date e não escreve ledger. A regressão unitária do caso de uso passou 5/5; lint, typecheck, arquitetura e build passaram. A regra do ESLint agora deixa os scripts avulsos de evidência fora da análise de código-fonte; esses artefatos ficaram intactos.

O QA de escrita ainda não foi executado. O URL de teste configurado conectou à porta protegida 5432 (cluster observado `7719533422155266944`) e parou após ler apenas a identidade. A instância separada em 5433 foi identificada como PostgreSQL local, mas a autenticação configurada falhou para o papel runtime e para administrador. Nenhuma contagem, migration, reset ou escrita foi feita em nenhum desses clusters; 5432 não será usado para QA. Isso está registrado em `qa-current-target-identity.mjs` e no relatório da entrega.

**PENDENTE / NÃO TESTADO:** PostgreSQL autorizado, retry com corrida real contra worker, resposta perdida/reload/duas abas no navegador, viewports desktop e telefone em paisagem, três séries anual e três cruzadas com cada avanço até 10 s, viradas/obrigações/ledger completo, `snapshot_v1`, `catalog_base_v2`, suíte integral local, revisão independente final e Actions do SHA publicado. Os tempos da amostra anterior não fecham esses gates. TASK-024 continua `EM_ANDAMENTO`; nenhum aceite foi registrado.

## Seis séries oficiais e custo acumulado do mês — PC T, 22/12/2026

As seis séries independentes medem do clique até data/efeitos utilizáveis na UI. Cada JSON ligado abaixo guarda as durações de todos os dias; `fechamento + virada` soma os dois últimos avanços. A soma de 31 avanços é informativa, não é o limite de aceite.

| Calendário/série | Fechamento (s) | Virada (s) | Fechamento + virada (s) | 31 avanços (s) | Máximo diário (s) | Evidência |
|---|---:|---:|---:|---:|---:|---|
| Anual 1 | 6,175 | 4,143 | 10,318 | 62,583 | 7,632 | [60 cliques](e2-normal-flow/2026-12-22T16-19-28-641Z-a62df58c/per-day-click-to-ui.json) |
| Anual 2 | 5,673 | 4,654 | 10,326 | 62,768 | 7,578 | [60 cliques](e2-normal-flow/2026-12-22T16-25-02-989Z-c86f7ef4/per-day-click-to-ui.json) |
| Anual 3 | 5,829 | 4,674 | 10,503 | 58,429 | 5,829 | [60 cliques](e2-normal-flow/2026-12-22T16-27-11-372Z-cc508ca0/per-day-click-to-ui.json) |
| Cruzado 1 | 7,727 | 4,663 | 12,390 | 64,775 | 9,235 | [63 cliques](e2-normal-flow/2026-12-22T17-11-41-867Z-ec6e964a/per-day-click-to-ui.json) |
| Cruzado 2 | 5,842 | 4,676 | 10,518 | 58,648 | 5,842 | [63 cliques](e2-normal-flow/2026-12-22T17-14-34-437Z-10d1acda/per-day-click-to-ui.json) |
| Cruzado 3 | 5,852 | 4,153 | 10,005 | 58,301 | 5,852 | [63 cliques](e2-normal-flow/2026-12-22T17-17-06-182Z-9101a5fb/per-day-click-to-ui.json) |

Todas as ações diárias, inclusive fechamentos e viradas, ficaram abaixo de 10 s. O maior foi 9,235 s. As somas de 31 avanços ficaram entre 58,301 e 64,775 s.

## Recuperação, regressões e gate final — 22/12/2026

No QA isolado 5434, o [cenário de recuperação](qa-resilience-2026-12-22/recovery-published-candidate/) passou com dblclick, duas abas, reload durante worker, polling desconectado/reconectado com a mesma chave e falha injetada seguida de retry. O [postflight final](qa-resilience-2026-12-22/qa-final-postflight.json) confirma 0 contas/saves/cópias/jobs e SHA do catálogo oficial ativo com contagens preservadas. `pg_hba.conf` voltou ao SHA `31D448B0A1AC990CEFCEDAF037BACE7EF9ADD9A3A57B5442A0F0FE3241621647`.

O E2E amplo Chromium passou 18 testes em 3,8 min, com dois skips intencionais: C5 oficial (coberto pelas seis séries) e recovery QA (executado pelo wrapper 5434). O E2E focal do retry de refresh passou 1/1; `npm test` passou 260/260 em 52 arquivos; lint, typecheck, arquitetura e build passaram. Uma falha E2E 503 reproduzida antes da correção agora apresenta erro e retry sem rejeição não tratada. A revisão independente não encontrou bloqueador; o recovery permanece opt-in e depende do wrapper guardado.
