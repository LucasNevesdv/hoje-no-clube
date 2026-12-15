# TASK-021 — Obrigações, vencimentos e inadimplência

**Estado técnico atual:** `EM_ANDAMENTO` — investigação do HTTP 500/pool ainda pendente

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

## Revisão independente e correções no PC 2 — 14/12/2026

### Ponto de partida e escopo já entregue no commit de emergência

A revisão partiu do commit publicado `c09f9e794134aeca872a21e84e9034732d17e06e`, mensagem `a`, sem reiniciar a implementação. Esse commit já continha a agenda persistente, as migrations 0023 e 0024, os contratos de aplicação e PostgreSQL, as rotas autenticadas de consulta/pagamento por categoria, o worker idempotente, o tratamento de obrigações no recovery v1/v2 e a primeira bateria de integração. Também já registrava a task pronta para revisão, sem aceite. O painel visual de obrigações segue fora desta task e permanece escopo futuro da TASK-023.

### Defeitos reproduzidos antes da correção

- **QA-47 — crédito interclubes do mesmo dia aplicado tarde demais (alta).** Em `gestor_futebol_test`, o clube A começou com caixa 0 e obrigação externa vencida de 40 centavos; B começou com 200 e devia 50 a A na mesma data. No commit de emergência, a ordenação por pagador processou A antes de B: o trabalhador registrou atraso e deixou a despesa de A sem pagamento, embora a liquidação válida de B levasse A a 50. O resultado correto é liquidar a obrigação de A depois de contabilizar o crédito interclubes: A termina em 10, a despesa de 40 é paga, B termina em 150 e nenhum atraso falso é criado. A prova PostgreSQL está em [`pc2-reproductions.json`](evidencias/TASK-021/pc2-reproductions.json) e na saída da integração.
- **QA-48 — alerta de atraso desatualizado após mudança do caixa e soma incompleta (média).** Com 40 centavos de atraso anterior, nova obrigação vencida de 80 e caixa que aumentou de 50 para 70 por transferência, o alerta persistido ainda informava 80 devidos, 50 de caixa e falta de 30. Além de não refletir o novo saldo, deixava de agregar as duas dívidas. O estado correto agrega vencimentos pendentes e recalcula o caixa e a falta após transferência, estorno, financiamento, pagamento de categoria e processamento de vencimentos; cada atualização é registrada na mesma transação financeira.
- **QA-49 — alerta aberto não acompanha o avanço da data mundial (média).** Em um save descartável, deixei um alerta de 01/01/2027 para 150 centavos vencidos, 100 em caixa e falta de 50; avancei a data do save e do mundo para 02/01 sem criar novo vencimento. Antes da correção, a agenda continuava com o dia 1 e `listDueWork` devolvia zero itens (`expected 1, received 0`), portanto o worker não reconcilava o alerta. O trabalho do worker agora inclui clubes que ainda têm alertas abertos de dia anterior. A execução abre o alerta atual em 02/01, marca a linha de 01/01 como `cleared` com evento `finance.obligation-alert-cleared`, preserva o saldo e deixa zero itens pendentes. A prova por HTTP, SQL e eventos está em [`qa-functional-pc2.json`](evidencias/TASK-021/qa-functional-pc2.json).

### Correções e comprovações

- O worker agora repete os grupos de pagadores ainda pendentes depois que liquida um grupo. Assim, créditos recíprocos válidos do mesmo dia são contabilizados antes de declarar inadimplência; o ciclo termina quando nenhum grupo adicional pode pagar. As obrigações sem cobertura permanecem pendentes/vencidas, sem caixa negativo ou crédito fabricado.
- Alertas persistidos são recalculados sobre todas as obrigações vencidas ainda abertas e o saldo efetivo do clube. Transferências entre clubes, estornos de movimentos, financiamento de infraestrutura, pagamento por categoria e o próprio worker atualizam o alerta e o evento na transação que mudou o caixa/obrigações. Uma tentativa de pagar categoria sem caixa também devolve o atraso remanescente e o alerta efetivo, sem criar débito.
- A agenda informa `futureCommitmentWarning` quando existem pagamentos futuros, deixando claro que o valor não foi reservado. A prova gastou os 2.000.000.000 centavos disponíveis apesar de um pagamento futuro de 1.500.000.000; `reservedCents` permaneceu `0` e a obrigação continuou agendada, conforme D02.
- Uma falha PostgreSQL injetada entre as pernas do ledger reverteu a liquidação inteira (0 transações, 0 entradas; obrigação ainda agendada). O worker retornou erro, mas a inicialização do mundo chegou a `ready`; após retirar a falha, duas tentativas produziram somente uma transação e duas entradas. Essa é uma prova de recuperação/resiliência adicionada nesta revisão, não um terceiro defeito declarado reproduzido no código original.
- A E2E de autenticação tinha uma corrida no teste: `page.goto("/saves")` aguardava `load` enquanto o redirecionamento para login já abortava a navegação, gerando `ERR_ABORTED`. O cenário isolado passou sem mudança de produto; o teste agora aguarda `commit` e continua validando a proteção da rota, o login e o destino. A suíte integral subsequente passou sem retries ou pulos.

Integração adicional conferiu primeira/segunda página, página final vazia, página inválida (400), snapshot consistente durante escrita concorrente, isolamento de outra conta (404), recuperação v1/v2, alertas após funding total/estorno/financiamento, dívida recíproca sem caixa e não reserva de compromissos futuros. Valores antes/depois: [`pc2-reproductions.json`](evidencias/TASK-021/pc2-reproductions.json) e [`qa-functional-pc2.json`](evidencias/TASK-021/qa-functional-pc2.json).

### QA de navegador, testes e bancos do PC 2

No Chromium, a central existente foi aberta no desktop e em 844×390, e o fluxo autenticado percorreu save, livro financeiro e agenda de obrigações. A agenda respondeu 200; página inválida respondeu 400; pagamento sem caixa suficiente respondeu 200 sem débito; repetir a chave idempotente respondeu 200 com `idempotency-replayed: true`; o livro reconciliou em 100 centavos e zero lançamentos. A página atual continua sendo um resumo financeiro, não uma tela de contas a pagar. As capturas PC2 da central foram deliberadamente excluídas do commit porque exibiam nomes de atletas da carreira pessoal; para esta task de backend, os registros HTTP/JSON e a suíte E2E são a evidência de navegador pertinente. O protocolo integral pode ser consultado em [`pc2-finance-browser.json`](evidencias/TASK-021/pc2-finance-browser.json).

| Verificação no PC 2 | Resultado |
|---|---|
| `npm run test -- backend/tests/integration/finance-ledger.integration.test.ts` | Após adicionar QA-49 e a evidência de histórico do alerta, 1 arquivo/2 testes passou; PostgreSQL 18.6 real. |
| `npm test` | Após a correção de produção QA-49, 27 arquivos/113 testes passaram; a última alteração acrescentou asserts/evidência a esse mesmo caso e a integração focada foi repetida com sucesso. |
| `npm run lint` | Passou. |
| `npm run typecheck` | Passou. |
| `npm run verify:architecture` | Passou. |
| `npm run build` | Compilação backend e build Vite passaram. |
| E2E Chromium completo (rodada de fechamento após QA-49) | Banco recém-provisionado: 17/17, zero falhas/pulos, 9,23 min; preparação oficial 101,946 s (catálogo 65,802 s, identidades 10,981 s, análise 4,871 s, projeção 17,466 s; 78.405 atletas; `reutilizada=false`). Banco reutilizado: 17/17, zero falhas/pulos, 8,29 min; projeção reutilizada em 0,241 s. Cada rodada conferiu 528 pontos da fixture e 528 pontos oficiais em desktop 1440×900 e paisagem 844×390; QA-44/45 passaram. O caso TASK-017.1 que falhou uma vez no ciclo diagnóstico também passou isolado e nas duas suítes completas. Resumo: [e2e-final4-summary.json](evidencias/TASK-021/e2e-final4-summary.json); logs fresh/reused de ciclo de vida e PostgreSQL ao lado. |

A porta padrão 3000 já pertencia ao `npm run dev` local; a suíte foi executada em Chromium usando as portas E2E 3001 e 5174, sem encerrar o servidor existente.

O estado do PC 2 difere legitimamente do PC 1 e substitui os números históricos de bancos escritos na seção anterior: antes das migrations, `gestor_futebol_dev` tinha 1 conta e 3 saves, incluindo a carreira pessoal da vaga 1; permanece com os mesmos saves, slot, gestor, clube, data mundial, revisão, catálogo, semente e hashes do save. A vaga 1 continua Novorizontino/`teste` em 01/01/2027, pronta; vagas 2 e 3 também permanecem intactas. O snapshot final confirma 1 conta/3 saves, SHA oficial `d57a1f…31987`, 96 países, 200 divisões, 3.326 clubes, 78.405 ocorrências e 140.136 posições. A comparação completa do save pessoal após as migrations já registrava `unchanged=true`; os ciclos E2E, Vitest, lint/build e as leituras do catálogo apontaram exclusivamente para o banco de teste ou foram somente leitura. Evidências: [pc2-preflight.json](evidencias/TASK-021/pc2-preflight.json), [pc2-post-migrations.json](evidencias/TASK-021/pc2-post-migrations.json), [pc2-database-restored-runtime-verified.json](evidencias/TASK-021/pc2-database-restored-runtime-verified.json) e [pc2-test-database-reset.json](evidencias/TASK-021/pc2-test-database-reset.json).

`gestor_futebol_test` tinha 26 contas e 52 saves antes da execução. O snapshot após os testes registra temporariamente 26 contas/54 saves, todos concluídos e sem jobs ativos; veja [pc2-after-final4-tests.json](evidencias/TASK-021/pc2-after-final4-tests.json). O dump original foi verificado pelo SHA-256 `DA9844C6…`; após E2E e Vitest, restaurei esse dump em uma transação com as ACLs do arquivo e apliquei somente as migrations incrementais 0023–0024. A primeira checagem de runtime detectou que a restauração sem privilégios não liberava as tabelas para `futebas_app`; repeti a restauração com as ACLs originais e confirmei a leitura de 26 contas, 52 saves, 50 vagas ocupadas e zero obrigações. O snapshot final também confirma 52 inicializações concluídas, zero jobs ativos, 24 migrations e 13 versões completas de catálogo. A prova de runtime está em [pc2-test-runtime-restoration.json](evidencias/TASK-021/pc2-test-runtime-restoration.json), e o snapshot final em [pc2-database-restored-runtime-verified.json](evidencias/TASK-021/pc2-database-restored-runtime-verified.json). Os estados antes/depois e o hash do dump estão em [pc2-test-database-reset.json](evidencias/TASK-021/pc2-test-database-reset.json). Nenhum reset ou teste atingiu `gestor_futebol_dev`.

Uma tentativa diagnóstica anterior à rodada final falhou no cenário TASK-017.1: o painel recebeu HTTP 500 e não renderizou os três cartões esperados. O registro do servidor contém `pg-pool: timeout exceeded when trying to connect`; o observador PostgreSQL registrou leituras simultâneas do elenco preparado e espera por locks durante a inicialização da carreira snapshot com o catálogo de 78.405 atletas. Isso é compatível com saturação transitória de conexões sob a carga combinada, mas não prova uma causa de produto persistente. O mesmo cenário passou isolado em 98,3 s e voltou a passar nas duas suítes integrais final4, sem mudar o tamanho ou o timeout do pool; ambas terminaram 17/17 e sem pulos. O resultado da tentativa e a interpretação estão em [e2e-final3-diagnosis.json](evidencias/TASK-021/e2e-final3-diagnosis.json); as medições integrais estão em `e2e-pc2-fresh-final3-lifecycle.ndjson` / `e2e-pc2-fresh-final3-postgres.ndjson`, `e2e-pc2-fresh-final4-*` e `e2e-pc2-reused-final4-*`. Não foi feita alteração de produto por esse evento isolado.

Os novos achados estão registrados como QA-47, QA-48 e QA-49 no controle [`QA-757b3dc.md`](../futebas/controle/QA-757b3dc.md). Os 43 achados originais continuam rastreados e os 16 pendentes de outros lotes não foram alterados. TASK-021 permanece `PRONTA_PARA_REVISAO`, com aceite de Lucas em aberto; TASK-022 continua `NAO_INICIADA`.


### Revalidação final PC 2 no runtime fixado — 14/12/2026

Depois de identificar que o shell inicial selecionava Node 24 apesar do `.node-version`, repeti a validação no runtime declarado: Node 26.14.0, npm 11.21.3 e PostgreSQL 18.6. Lint, typecheck, arquitetura, build e verificação do banco de desenvolvimento passaram; a suíte completa passou em 27 arquivos/113 testes (167,8 s), registrada em [vitest-pc2-node26.log](evidencias/TASK-021/vitest-pc2-node26.log).

O primeiro E2E integral neste runtime terminou 16/17: a navegação inicial para `/saves` retornou `ERR_ABORTED` aguardando `commit` no teste de autenticação. O teste isolado passou em 1/1 (2,2 s) e a suíte integral subsequente passou em 17/17, zero pulos, em 5,3 min. Essa rodada reutilizou a preparação oficial de 78.405 atletas em 10,0 s (3,187 s identidades, 6,501 s análise do vínculo, 0,193 s projeção); QA-44/45 e as matrizes de escalação passaram com 528 alvos da fixture e 528 oficiais em 1440×900 e 844×390 paisagem. Os registros do primeiro ciclo, retry focado e repetição completa estão em [e2e-pc2-node26-summary.json](evidencias/TASK-021/e2e-pc2-node26-summary.json) e nos logs referenciados. Não houve alteração de produto em resposta a essa falha transitória.

Após Vitest e E2E, restaurei novamente o dump validado `DA9844C6…` em transação única com suas ACLs, apliquei somente 0023–0024 e confirmei a leitura como `futebas_app`: 26 contas, 52 saves, 50 slots e zero obrigações. O snapshot final confirma 24 migrations e 52 inicializações concluídas. O banco de desenvolvimento segue com 1 conta/3 saves; a vaga 1 permanece Novorizontino/`teste`/2027-01-01/ready e ligada ao catálogo oficial original. Evidências atualizadas: [pc2-test-database-reset.json](evidencias/TASK-021/pc2-test-database-reset.json), [pc2-test-runtime-restoration.json](evidencias/TASK-021/pc2-test-runtime-restoration.json) e [pc2-database-restored-runtime-verified.json](evidencias/TASK-021/pc2-database-restored-runtime-verified.json).

Código, testes e evidências desta revisão foram publicados em `origin/homologação` no commit `40ed829487741f511a8d87e55cc971ead9a82fa6`; ele parte do commit emergencial `c09f9e794134aeca872a21e84e9034732d17e06e`.

### Investigação forense do HTTP 500 no PC 1 — 15/12/2026

O erro real do PC 2 (`pg-pool: timeout exceeded when trying to connect` em `/saves` e `/saves/:id/tactics/summary`) foi investigado no PC 1 sem presumir que os E2E verdes posteriores o corrigiram. O banco de teste original continha duas cópias de recuperação, apesar de zero contas/saves; por isso foi preservado. Os experimentos de escrita usaram apenas um PostgreSQL QA independente na porta 5433, com identidade verificada, 24 migrations e catálogo oficial completo por SHA. Os bancos originais na porta 5432 mantiveram marcadores, migrações, contas/saves, cópias e catálogos antes/depois.

O engenheiro mapeou os pools por processo, o checkout e o lock de save durante a composição do resumo de táticas. O QA executou controle de uma carreira (1/1, dez GET 200), cenário fiel TASK-017.1 fresh (corpo sem 500; **run falhou 1/1 no `afterAll` diagnóstico**, por exclusão em cascata prolongada) e reused (1/1 passou; 24 respostas monitoradas sem 500). A falha de limpeza pertence ao script criado para esta investigação; sua relação causal com o HTTP 500 histórico **não foi demonstrada**. As amostras de lock/I/O e sessões PostgreSQL não medem clientes emprestados do pool da API. Não houve interleavings adicionais, suíte integral PC1, patch de produto, ajuste de pool/timeout ou revisão de patch.

Conclusão: **HTTP 500 não reproduzido no PC 1; causa raiz não comprovada; incidente pendente**. `desenvolvedor` e `revisor` não foram convocados porque não se comprovou defeito do código vigente que justificasse correção. A investigação permanece `EM_ANDAMENTO`, sem aceite de Lucas; TASK-022 permanece `NAO_INICIADA`. O relatório, a matriz, os dois pareceres de agentes e o comparativo sanitizado dos bancos estão em [diagnostico-pool-pc1/resultado.md](evidencias/TASK-021/diagnostico-pool-pc1/resultado.md).

### Correção da CI e coleta instrumental delimitada no PC 1 — 15/12/2026

A execução [#49](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/49604053550), no commit `a04fc5a80b318ba691147af785bf4e58d2e3a12f`, falhou no lint por seis usos de `process` sem import nos scripts diagnósticos `pg-sample.mjs` e `qa-gate.mjs`. O coordenador corrigiu apenas esses dois arquivos no commit `2b723d46fb37c2db6cef61677177d186cf7af350`. A execução [#50](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/49609926524) concluiu com sucesso todos os passos: instalação, provisionamento/migrations, Chromium, lint, typecheck, arquitetura, Vitest **27 arquivos/113 testes**, Browser E2E **17/17**, limpeza protegida e build. [Registro estruturado](evidencias/TASK-021/diagnostico-pool-pc1/ci-fix.json).

Após esse gate, o `desenvolvedor` adicionou telemetria **temporária e opt-in** por processo, pool, rota template e request ID para checkout, empréstimo, transação, lock, elenco e término HTTP. O `qa_tester` verificou a identidade do cluster QA isolado `5433`, executou controle leve, fresh fiel e reused, incluindo o contexto de telefone, e documentou cada repetição motivada por uma lacuna de observabilidade ou por asserção diagnóstica. A primeira fresh passou com 42 requisições da API sem evento terminal; a correção temporária de medição de abortos fechou **120/120** na repetição fresh e **123/123** no reused confirmado. O primeiro reused falhou **1/1 apenas na asserção imediata de requisição pendente do harness**; a confirmação com espera limitada passou **1/1**. Nenhuma rodada observou HTTP 500 ou erro de checkout. Na fresh final, p95 da espera foi 0,11 ms, do empréstimo 182,29 ms e `waitingCount` máximo zero (333 aquisições/liberações); no reused final, 0,12 ms, 199,29 ms e zero (334 aquisições/liberações). Amostras de espera por lock no PostgreSQL não coincidiram com 500. [Relatório QA](evidencias/TASK-021/diagnostico-pool-pc1/qa-tester-b2.md) e [matriz numérica](evidencias/TASK-021/diagnostico-pool-pc1/qa-b2-summary.json).

Sem mecanismo causal demonstrado, **não houve correção permanente de produto**: o mesmo `desenvolvedor` removeu integralmente a instrumentação e os testes temporários, deixando `backend/` idêntico ao commit base. O `revisor` não foi convocado porque não há patch de produto retido. Os [snapshots anteriores](evidencias/TASK-021/diagnostico-pool-pc1/before-original.json) e [posteriores](evidencias/TASK-021/diagnostico-pool-pc1/after-original.json) confirmam os dois bancos originais `5432` intactos, inclusive as duas cópias de recuperação; [QA anterior](evidencias/TASK-021/diagnostico-pool-pc1/before-qa.json) e [posterior](evidencias/TASK-021/diagnostico-pool-pc1/after-qa.json) mostram zero contas/saves/cópias e catálogo oficial completo preservado. O incidente [INC-TASK021-POOL-001](evidencias/TASK-021/diagnostico-pool-pc1/incidente-http500.md) continua **histórico não reproduzido / causa indeterminada**. TASK-021 permanece `EM_ANDAMENTO`, sem aceite de Lucas; TASK-022 segue `NAO_INICIADA`.

### Validação final e aceite técnico — 15/12/2026

Lucas autorizou expressamente o aceite técnico da TASK-021 se a validação final atendesse aos critérios funcionais sem defeito bloqueante. O [`qa_tester` percorreu os 14 fluxos pedidos](evidencias/TASK-021/final-pc1/qa-report.md) com backend, frontend, worker, PostgreSQL e Chromium reais, catálogo oficial e carreiras descartáveis `snapshot_v1` e `catalog_base_v2`. A rodada principal passou **1/1 em 37,7 s**, com 59 respostas de API, zero HTTP 500 e escalação persistida após refresh; houve escrita de escalação enquanto outra aba lia o resumo. O follow-up focal passou **1/1 em 32,7 s**, observando o worker `running` antes de navegar outra carreira. A probe leve passou **1/1 em 4,5 s** e identificou os dois avisos de console como `401` esperados de `/auth/session` antes do login. Não houve erro JavaScript de página. Os eventos `requestfailed` da navegação não foram classificados individualmente; esse limite está registrado, sem apagar o resultado dos fluxos.

O [postcheck](evidencias/TASK-021/final-pc1/postcheck-result.json) confirmou 24 migrations, catálogo oficial completo (78.405 atletas), zero contas/saves/cópias QA e ausência da função/trigger temporária. O [snapshot dos bancos originais](evidencias/TASK-021/final-pc1/original-after.json) confirmou a preservação do catálogo e das duas cópias de recuperação. A CI [#51](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/49617055515) estava verde com 113 Vitest, 17/17 E2E, limpeza e build. As matrizes D02 anteriores permanecem como prova funcional de pagamentos e inadimplência; esta bateria final as complementou pelo navegador e pela leitura financeira real, sem repetir a forense.

Conforme a [decisão autorizada de Lucas](../decisoes/2026-12-15-aceite-tecnico-task-021.md), a TASK-021 passa a **`APROVADA` tecnicamente**. O incidente [INC-TASK021-POOL-001](evidencias/TASK-021/diagnostico-pool-pc1/incidente-http500.md) fica `HISTORICO_NAO_REPRODUZIDO_MONITORADO`: a causa do HTTP 500 antigo permanece indeterminada, sem afirmação de correção causal. A TASK-022 está autorizada para esta execução; a TASK-023 permanece `NAO_INICIADA`.
