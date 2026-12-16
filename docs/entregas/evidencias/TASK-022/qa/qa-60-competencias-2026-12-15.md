# QA TASK-022 — 60 competências financeiras

Data: 15/12/2026 · PC 2 · PostgreSQL QA isolado

## Ambiente

- Branch `homologação`, HEAD `40576abf79ce242ddc7efd7594d585511e60895e` (patches TASK-022 no worktree).
- Node 26.14.0; Vitest 5.1.0; PostgreSQL 18.6 em `127.0.0.1:5433`, system identifier `7719628721548576588`.
- Marker/owner de `gestor_futebol_test`: `futebas:task-004:test` / `futebas_migrator`; 27 migrations até `0027_recurring_schedule_progress`.
- Antes da prova focada: 5 contas, 12 saves, 14 cópias, 27 obrigações, 21 transações, 5 sessões; zero backend ativo. O primeiro processo de suíte completa perdeu o resumo da sessão e elevou as cópias para 16. Antes da repetição verificável da suíte, os demais totais permaneciam iguais. Após a repetição: 5 contas, 12 saves, 18 cópias, 27 obrigações, 21 transações, 5 sessões e zero backend ativo. As quatro cópias QA permanecem preservadas; nenhum fingerprint pós-execução foi calculado nesta extensão.
- Nenhuma escrita em dev, 5432, reset global, dump, credencial ou save pessoal.

## Execução

```text
npm exec --yes --package=node@26.14.0 -- node node_modules/vitest/vitest.mjs run backend/tests/integration/finance-ledger.integration.test.ts --testNamePattern='preserves initial payroll through renewal and blocks undated club changes' --reporter=dot
```

Resultado: 1 passou, 2 filtrados, 53,70 s. A fixture customizada por execução contém quatro clubes por divisão; o mesmo caso avança um save `catalog_base_v2` e um `snapshot_v1` de 01/01/2027 a 31/12/2031, usando o worker real (`backend/src/workers/main.ts`). No v2, um processo grava dez passos e termina; um processo novo retoma o progresso persistido e conclui o período. O v1 também conclui a mesma janela, até `2031-12-01`, com o progresso persistido completo.

## Valores observados e reconciliados

| Item | Resultado observado |
|---|---|
| Agenda e vencimentos — ambos os formatos | Em `catalog_base_v2` e `snapshot_v1`: 60 competências distintas e 60 batches/outbox por etapa, de 2027-01 a 2031-12; terminal `2031-12-01`, `completed=true`, cursor nulo |
| Retomada após parada limitada | Após 10 passos: agenda em 2027-06 e vencimentos em 2027-05; processo novo concluiu ambos até dezembro de 2031 |
| Direitos de TV | Em v2 e v1: 12/12 parcelas liquidadas, 12.000.001 centavos, vencimentos 31/01/2027–31/12/2027; parcelas distintas, sem receita após a 12ª |
| Patrocínio master | Em v2 e v1: 24/24 parcelas liquidadas, 24.000.014 centavos, vencimentos 31/01/2027–31/12/2028; parcelas distintas, sem receita após a 24ª |
| Rateio em centavos | TV anual 12.000.001 centavos; patrocínio anual 12.000.007 centavos. Em ambos os formatos, o resto foi distribuído nas primeiras parcelas de cada ciclo; o total anual informativo não foi creditado novamente |
| Folha com corte | Em v2 e v1, staff a 301 centavos/mês com corte em 15/02/2027: janeiro 301, fevereiro 151, total 452 centavos; ambas as parcelas liquidadas |
| Folha inicial e cortes A→B→livre | Em `catalog_base_v2`, o atleta tem 36 competências históricas/iniciais em A, totalizando 15.000.000 centavos. Em `snapshot_v1`, o contrato inicial tem 24 competências em A, 9.600.000 centavos, de 31/01/2027 a 31/12/2028. A cadeia separada A→B→livre registra nos dois formatos A com 18 competências/7.500.000 centavos até 30/06/2028 e B com 24/12.000.000 até 31/12/2030; não há salário após os cortes. A fixture mantém as vigências armazenadas sem sobreposição, conforme a limitação S2 abaixo |
| Caixa do clube A — v2 | Abertura 1.000.000.000; movimento líquido +10.799.563; saldo final 1.010.799.563; 99/99 obrigações liquidadas e zero vencidas |
| Caixa do clube A — v1 | Abertura 1.000.000.000; movimento líquido +14.099.563; saldo final 1.014.099.563; 92/92 obrigações liquidadas e zero vencidas |
| Reexecução ociosa — v2 | Obrigações/transações 675→675 e batches 120→120; sem duplicação |
| Reexecução ociosa — v1 | Obrigações/transações 116→116 e batches 120→120; sem duplicação |

A reconciliação usada foi `saldo final = abertura + movimentos líquidos`; os movimentos do caixa do clube A também igualaram `recebíveis liquidados − folha paga`. As assertions conferiram unicidade por `source_type/source_id/installment_number`, vencimentos distintos e settlements relacionados a transações distintas.

## Limites desta prova

- Os 60 meses são uma fixture pequena; não medem carga do catálogo oficial inteiro.
- A integração não prova transferência persistida começando exatamente na data de um corte. O trigger `save_finance_salary_terms_no_overlap` valida as vigências armazenadas sem considerar o corte; a tentativa no mesmo dia foi bloqueada. A fixture mantém os termos armazenados sem sobreposição. Esta limitação S2 permanece pendente para o writer de contratos/transferências.
- Esta fixture pequena não mede carga do catálogo oficial. A leitura e os números agregados mensais do catálogo de desenvolvimento foram conferidos separadamente no QA final da TASK-022; não houve escrita em `gestor_futebol_dev`.

## Regressão após a extensão do formato legado

Comando da suíte completa, serial e com URLs QA explícitas para `127.0.0.1:5433`:

```text
npm exec --yes --package=node@26.14.0 -- node node_modules/vitest/vitest.mjs run --maxWorkers=1 --reporter=dot
```

Resultado verificável: 28/28 arquivos, 121/121 testes, zero pulados, exit 0, 201,39 s. A saída da integração incluiu o registro `TASK022_SNAPSHOT_V1_60_MONTH_PROOF`, confirmando no v1 a janela até 31/12/2031, 60 batches de agenda e 60 de vencimentos, TV 12/12, patrocínio 24/24, staff 301→151 centavos, cadeia salarial e retry sem novas obrigações/transações/batches. Um processo de suíte iniciado antes dessa repetição perdeu a sessão sem resumo recuperável; ele não foi contado como gate aprovado.

### Repetição final após fixar os saldos esperados

- A integração `finance-ledger.integration.test.ts` completa passou 3/3 em 121,66 s. Além da conciliação por movimentos, as assertions fixam o saldo `catalog_base_v2` em 1.010.799.563 centavos e `snapshot_v1` em 1.014.099.563 centavos.
- A suíte completa foi repetida depois das assertions: 28/28 arquivos, 121/121 testes, zero pulados, exit 0, 329,16 s (Node 24.16.0). Lint e typecheck também passaram após essa alteração.
- O postflight QA preservou as quatro recovery copies incrementais geradas na repetição; o banco ficou com 5 contas, 12 saves, 22 copies, 27 obrigações, 21 transações e 5 sessões, sem outros backends ativos.
