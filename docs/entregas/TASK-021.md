# TASK-021 — Obrigações, vencimentos e inadimplência

**Estado técnico:** `PRONTA_PARA_REVISAO`  
**Aceite de Lucas:** em aberto  
**Branch:** `homologação`  
**Base revisada:** `1e7b4b3363b2d6a5859d65998e28c36a14d4733b`

## Entrega

A agenda persistente registra contas a pagar e a receber por conta, carreira, clube, versão do catálogo, identidade da origem e parcela. Mantém beneficiário, credor/devedor, categoria, valor inteiro em centavos, vencimento pela data mundial e o estado da liquidação. Obrigações futuras aparecem na projeção, mas não reservam nem retiram caixa. Só recebíveis contratados são efetivados, no vencimento correto.

A migração `0023_finance_obligations.sql` criou as tabelas `save_finance_obligations` e `save_finance_obligation_alerts`, chaves estrangeiras, índices, guardas de consistência entre obrigação, evento e ledger e privilégios mínimos do papel de runtime. O worker independente processa vencimentos por save, em transação idempotente. O relatório de recovery v1/v2 agora inclui a agenda e os alertas.

A camada HTTP autenticada expõe:

- `GET /saves/:saveId/finance/clubs/:clubId/obligations` — agenda paginada, vencimentos, atrasos, alertas, saldo e `reservedCents: "0"`.
- `POST /saves/:saveId/finance/clubs/:clubId/obligations/pay-category` — escolha explícita de categoria para o clube controlado, com revisão e chave idempotente.

A criação é um contrato interno da aplicação para produtores futuros. Esta entrega não expõe cadastro público de obrigações, não implementa folha, bilheteria, TV, transferências, cobrança ou painel visual. A interface de agenda e pagamento continua FUTURA na TASK-023.

## Regra D02 e resultados conferidos

| Cenário em `gestor_futebol_test` | Resultado observado |
|---|---|
| Caixa 100; Folha: Ana 60, Bruno 50, Carlos 10; Tributos em outra categoria | Pagou Ana; parou em Bruno; manteve Bruno e Carlos pendentes e Tributos intacto; saldo final 40. |
| Caixa exato 110; Ana 60 e Bruno 50 | Pagou as duas obrigações integrais; saldo final 0; a categoria separada permaneceu vencida. |
| Caixa 109; Ana 60 e Bruno 50 | Pagou Ana, parou em Bruno, sem rateio; saldo final 49. |
| Obrigações futuras de 30 a pagar e 20 a receber, data mundial 01/01/2027 | Agenda mostrou compromissos futuros, `reservedCents: "0"`, saldo 100 e receita realizada 0 antes do vencimento. |
| Vencimento em 02/01/2027, após avanço da data mundial | Worker liquidou despesa contratada 50 e recebível contratado 30; saldo conciliado 80 e receita 30, sem antecipar receita. |
| Caixa inicial de 1 centavo; homônimos “Álex” e “Alex”, ambos 1 centavo | Pagou apenas o primeiro pela ordenação estável de nome normalizado e ID imutável; o segundo permaneceu pendente. Com caixa 0, não pagou nenhum. |
| Valor futuro no limite de `bigint` do PostgreSQL | Armazenado e consultado exatamente como `9223372036854775807`; acima do limite foi rejeitado antes da persistência. |

Datas são `date` sem horário e são comparadas à data mundial do save. A validação aceitou 29/02/2028 e rejeitou 29/02/2027 e timestamps com fuso.

## Achado de QA reproduzido e corrigido

O teste real interclubes reproduziu um defeito na função de validação SQL introduzida em 0023. Ela avaliava a linha positiva de caixa como débito e a negativa como crédito; o worker recusava uma transferência válida e revertia a transação. O achado foi registrado como **QA-46 (Alta)**.

Como 0023 já estava aplicada no PC 1, preservei seu conteúdo e acrescentei `0024_validate_interclub_obligations.sql`. A função agora valida apenas a perna negativa no teste de débito e a positiva no teste de crédito. Após a correção, o worker processou pagamento de 10 do clube A ao B e recebimento de 4 do B ao A: saldos conciliados A=74/B=106, duas transações, quatro lançamentos de caixa com contrapartes recíprocas. Reprocessar o worker manteve as mesmas duas liquidações e quatro linhas. Tentar estornar isoladamente uma obrigação liquidada foi recusado por `FinanceObligationHasSettlementError`.

O primeiro teste desse cenário falhou antes da migração 0024 com a mensagem SQL `club obligation payment postings must transfer cash between both clubs`. A transação foi revertida. O mesmo cenário passou após a migração incremental.

## Idempotência, concorrência e recuperação

- Repetir a criação com a mesma chave devolveu o mesmo resultado. Repetir a origem econômica com outra chave não duplicou a obrigação; alterar o payload da mesma origem resultou em conflito.
- Duas requisições concorrentes com a mesma chave receberam HTTP 200 e um único lançamento no ledger; uma resposta identificou o replay. Uma chave nova com revisão obsoleta recebeu HTTP 409.
- Duas instâncias reais do worker processaram em concorrência obrigações vencidas: duas liquidações, duas transações e dois eventos/outbox; nenhuma duplicação.
- Um trigger de falha inserido entre as pernas do ledger provocou rollback completo: zero transações, lançamentos, liquidações ou recibos. Após remover a falha, a retomada concluiu com saldo conciliado.
- Uma conta diferente recebeu HTTP 404 ao consultar a obrigação. A cópia e diagnóstico de snapshots v1 e v2 preservaram as linhas; valor malformado foi diagnosticado como `FINANCE_OBLIGATION_INVALID` e recusado pelo carregador.
- A integração confirma pagamentos entre clubes em duas pernas simétricas, renda/despesa externa em contrapartida contábil própria, ausência de crédito a clube externo e bloqueio de estorno isolado quando a liquidação depende do compromisso.

Os valores, IDs e resultados da integração estão em [`qa-functional.json`](evidencias/TASK-021/qa-functional.json). O teste usa PostgreSQL real, API Fastify e subprocessos reais do worker.

## QA de navegador e cobertura visual

Pelo navegador Chromium, percorri a central pelo caminho existente do menu e abri a página financeira atual. O contrato da agenda retornou HTTP 200; paginação inválida retornou 400. O pagamento por categoria sem caixa retornou 200 sem alterar saldo ou ledger; repetir a mesma chave retornou o mesmo resultado com `idempotency-replayed: true`. A conciliação permaneceu em 100 centavos com zero lançamentos.

As capturas reais da central existente são [desktop 1440×900](evidencias/TASK-021/central-finance-1440x900.png) e [telefone paisagem 844×390](evidencias/TASK-021/central-finance-844x390.png). Elas mostram apenas o resumo financeiro que já existe. Não há controle visual de obrigações nesta task; não apresento a central como uma interface de pagamentos.

A suíte `npm run test:e2e` passou no Chromium e PostgreSQL reais em dois ciclos, sem pulos: **17/17 no banco recém-provisionado** (7,1 minutos; catálogo oficial preparado, `reutilizada=false`) e **17/17 no banco reutilizado** (5,1 minutos; catálogo oficial `reutilizada=true`). Ambos repetiram QA-05/44/45; QA-05 conferiu 528 alvos nos viewports desktop e telefone em paisagem. Os logs de ciclo, progresso e observação PostgreSQL estão em [`evidencias/TASK-021/`](evidencias/TASK-021/).

Durante a execução, a E2E emitiu uma resposta de catálogo-base indisponível em um caso negativo previsto; o worker retomou a preparação e o cenário passou. Não houve cenário E2E falho ou pulado.

## Verificações executadas

Ambiente usado: Node 26.14.0, npm 11.21.3 e PostgreSQL 18.6. O lockfile não mudou.

| Comando/verificação | Resultado |
|---|---|
| `npm ci` | Instalação pelo lockfile concluída; 212 pacotes, zero vulnerabilidades. |
| `npm run lint` | Aprovado. |
| `npm run typecheck` | Aprovado após corrigir o tipo da fixture interclubes. |
| `npm run verify:architecture` | Aprovado: domínio puro, aplicação por portas e adaptadores externos. |
| `npm test` | 27 arquivos e 113 testes aprovados, incluindo a nova integração entre clubes e upgrade de migration. |
| `npm run build` | Build TypeScript do backend e build Vite do frontend aprovados. |
| `npm run test:e2e` | 17/17 em banco novo e 17/17 em banco reutilizado; zero pulos. |
| `npm run db:verify:dev` | Conexão verificada para `gestor_futebol_dev` antes e depois da migração. |
| `npm run db:migrate:dev` | Aplicou apenas `0024_validate_interclub_obligations` ao desenvolvimento, sem reiniciar saves. |
| `npm run catalog:verify` | 96 países, 200 divisões, 3.326 clubes, 78.405 ocorrências, 78.348 vinculadas, 57 livres e 140.136 posições; SHA oficial preservado. |
| `npm run db:reset-test` + `npm run db:migrate:test` + `npm run catalog:fixture:verify` | Reset protegido no banco `gestor_futebol_test`; 24 migrations; fixture importada e repetida sem mudança nas contagens. |

O processo E2E final deixou o banco de teste com dados descartáveis; depois, `db:reset-test` verificou banco, owner e marcador antes da limpeza. O estado final foi novamente migrado e preparado com a fixture de catálogo pequena para conferência local.

## Integridade e pendências

- `gestor_futebol_dev` manteve SHA `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`, as contagens oficiais, zero contas, zero saves e zero obrigações/alertas. A migration 0024 apenas atualizou a função SQL.
- `gestor_futebol_test` terminou com fixture sintética SHA `526ea5a1ccb8ee9513b2b3e5ae37a1b4388d95a4e6c968a06ee2a4443f09160e`, três clubes, cinco ocorrências, zero contas/saves/obrigações/alertas e 24 migrations.
- `.env` permaneceu ignorado pelo Git e seu SHA-256 permaneceu `d43690e7cf278e715eb7bdd7e3e8055b2a658a04f7c73c13a3bf96f15fbe500d`; valores de conexão não foram incluídos no relatório nem nas evidências.
- Os 16 achados QA-15–19, QA-21–23, QA-35 e QA-36–42 continuam pendentes nos seus lotes. QA-24–29 seguem corrigidos; QA-46 foi corrigido e está documentado no controle QA. Nenhum outro defeito de produto apareceu na exploração desta task.
- UI de agenda/pagamentos e produtores econômicos como folha, TV e transferências continuam fora desta entrega. A TASK-022 permanece `NAO_INICIADA`.

O estado final dos bancos, versões de migrations e marcadores está em [`database-environment.json`](evidencias/TASK-021/database-environment.json) e [`database-final.json`](evidencias/TASK-021/database-final.json). O estado de controle da task está atualizado, sem aceite de Lucas.
