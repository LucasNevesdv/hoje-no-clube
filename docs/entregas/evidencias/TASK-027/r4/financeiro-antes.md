# TASK-027 R4 · reprodução financeira no PC T

Base `5e03be463740fa3586412786afe5b77814fb1823`. PostgreSQL 18.7 descartável em `127.0.0.1:55428`, identificador `7724405684746170900` e diretório `C:\w\t027r4-pg\data`. Banco de teste com proprietário `futebas_migrator`, marcador `futebas:task-004:test` e 81 migrations na entrada. A primeira operação partiu de zero contas e saves.

A consulta mensal de resumo para o clube sintético `fixture-club-northvale` devolveu 12 HTTP 500 com `FINANCE_RECURRING_UNDATED_CONTRACT_OVERRIDE`. O comando `npm run test:e2e -- frontend/tests/e2e/saves.spec.ts --grep 'TASK-017:|TASK-019:'` encerrou com dois testes aprovados em 1,8 min. Confirma que a execução verde não cobria a resposta de prévia com falha.

| Cenário | Linha 163 | Linha 170 | Estado lido no PostgreSQL de QA |
| --- | ---: | ---: | --- |
| TASK-017, 50 → 49 → 0 | 2 | 4 | Ao esvaziar, havia 50 overrides do clube sem vínculo, apenas um contrato explicitamente liberado e nenhum corte salarial. |
| TASK-019, 50 → 22 | 6 | 0 | A consulta deixou sem clube 28 atletas do elenco escolhido, dois de outro clube e um originalmente livre. Havia zero contratos de liberação e zero cortes para o conjunto atingido. |

Nos jobs #115, #116 e #117, o mesmo erro aparece 12 vezes por execução, oito na linha 163 e quatro na 170. Os logs brutos ficaram fora do Git, em `C:\w\t027r4-pg\finance-baseline.log`. [CI #115](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52333729361) · [CI #116](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52338710118) · [CI #117](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52340298783)

O reprodutor nativo `npm test -- qa-r4-finance-temporal --no-color` encontrou quatro falhas de asserção nos dois formatos de save. Com o jogador liberado em 20/01 e corte só em 01/02, a apuração devolveu 400.000 centavos em janeiro e o GET retornou 200. Os controles de corte em 16/01 e 20/01 conferiram 193.548 e 245.161 centavos. O caso também confere o saldo lógico de gravações na consulta e a independência do outro save. [Teste temporal](../../../../../backend/tests/integration/qa-r4-finance-temporal.integration.test.ts)
