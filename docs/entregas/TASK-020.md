# TASK-020 — Livro financeiro e movimentos atômicos

**Estado:** implementação concluída; revisão de Lucas em aberto.
**Branch:** `homologação`.
**Escopo:** ledger e leituras de caixa/reconciliação. Nenhum pagamento, transferência ou financiamento foi lançado no save pessoal.

## Implementação

A migration `backend/migrations/0020_finance_ledger.sql` cria:

- `save_finance_openings`: abertura por conta, save, versão fixada do catálogo e clube, com saldo, origem e referência verificáveis;
- `save_finance_transactions`: cabeçalho imutável, data mundial, valor inteiro em centavos, moeda BRL, origem econômica, impressão digital, evento, recibo e vínculo opcional com o movimento original;
- `save_finance_entries`: lançamentos assinados por clube/conta, contrapartida e sequência.

As chaves estrangeiras mantêm isolamento por conta/save e catálogo fixado. Triggers diferidos validam que cada movimento fecha em zero, que transferências têm duas pontas recíprocas, que financiamento contrapõe caixa e dívida e que estorno reproduz exatamente os lançamentos originais com sinal invertido. Índice único impede mais de um estorno integral. O papel `futebas_app` tem leitura/inserção e não pode atualizar nem apagar o livro. A exclusão autorizada do save continua apagando seus dados por cascata.

### Saldos de abertura e leitura

- `snapshot_v1`: o saldo efetivo vem de `save_world_clubs.balance_cents`. A migration grava uma vez os saldos já materializados com origem `legacy_snapshot_transition`; saves legados existentes não são reinicializados.
- `catalog_base_v2`: a abertura não copia milhares de clubes por carreira. A central reconcilia de modo somente leitura contra a base de clube da versão/projeção fixada no save, aplicando `balanceCents` do override do save, inclusive zero. A primeira operação naquele clube materializa a abertura sob a transação e a chave única; overrides legados têm origem identificada. A migration converte somente overrides explícitos existentes.
- Nenhuma receita ou despesa histórica é estimada. Se ainda não houve operação, o saldo apresentado é a abertura efetiva; depois, é abertura mais lançamentos líquidos.

`GET /saves/:saveId` agora obtém `clubCashCents` da reconciliação financeira, mantendo o contrato de centavos como texto decimal. `GET /saves/:saveId/finance/clubs/:clubId?page=1&pageSize=50` exige sessão/propriedade do save e retorna abertura/origem, saldo, caixa líquido, dívida de infraestrutura, receita operacional separada e histórico paginado com as duas pontas, origem, evento e estorno. A rota de finanças é somente leitura; não há controles para crédito, débito ou estorno arbitrário no jogo.

## Convenções e operações

Todos os valores persistidos e retornados são strings inteiras em centavos; o domínio valida com `BigInt` e o banco usa `bigint`. Para caixa, valor positivo aumenta o saldo e negativo o reduz. Em transferência de `12535` centavos, clube A recebe lançamento de `-12535` e B `+12535`; a soma é zero. Financiamento de `50000` centavos lança `+50000` em caixa e `-50000` em dívida; a conciliação expõe dívida de `50000`, sem tratar o principal como receita operacional.

O comando roda no `PostgresUnitOfWork`, sob lock/revisão do save, e grava recibo idempotente, evento/outbox, cabeçalho e todas as pontas na mesma transação. Repetir a chave de comando reproduz o recibo. A chave da origem econômica também deduplica uma requisição com outra chave de transporte; a impressão digital rejeita a mesma origem com valores/dados incompatíveis. Identidades de parcela diferentes permitem duas parcelas legítimas de mesmo valor. Estorno é novo movimento inverso; o original não muda.

Os casos de uso internos oferecem transferência entre clubes do mesmo save, estorno integral e recebimento de financiamento de infraestrutura. Todos validam data mundial, clubes da carreira, valor positivo e saldo suficiente para pagamentos. Financiamento registra principal como dívida. Parcelas futuras, inadimplência, folha, receitas operacionais e controles de tela permanecem nos escopos próprios.

## Provas PostgreSQL

Os testes usaram somente `gestor_futebol_test`, carreira descartável e fixture de catálogo versionada. A migration foi aplicada em um schema novo vazio e após migrations até 0019 em um schema legado com saldos snapshot; segunda execução não duplicou aberturas nem alterou data, revisão ou gestor.

Exemplo reconciliado: A começou em `100000` centavos e B em `20000`; transferência de `12535` deixou A em `87465`, B em `32535`, soma `120000`. O estorno produziu novos lançamentos ligados ao original e restaurou A `100000` e B `20000`; repetir o estorno não duplicou efeitos. Financiamento de `50000` aumentou caixa de `100000` para `150000`, registrou dívida `50000`, manteve receita operacional `0` e foi desfeito por estorno.

A integração também verificou saldo zero, saldo inicial com centavos, override legado próprio, clube ainda sem movimentação, isolamento de clube em dois saves, acesso negado por outra conta (404), replay pela mesma chave e origem, parcela idêntica com origem distinta, conflito de origem incompatível, duas concorrências com uma gravação e um conflito de revisão cada, falha entre pontas com rollback de livro/recibo/evento/outbox/revisão, retry após rollback, histórico paginado e cópia de recuperação com movimentos. Os papéis de runtime não conseguiram atualizar/apagar as tabelas.

Resultados estruturados: [prova ledger HTTP/PostgreSQL](evidencias/TASK-020/postgres-ledger.json) e [migração/abertura do save pessoal antes](evidencias/TASK-020/personal-save-before.json) / [depois](evidencias/TASK-020/personal-save-after.json).

## Save pessoal do Novorizontino

Leitura antes/depois da migration em desenvolvimento: mesmo ID `2b0feaad-341d-5d87-881d-fad9ed1046ad`, gestor `teste`, clube `c_958561530db5b3b2`, slot 1, data mundial `2027-01-01`, revisão 2, modelo 1, caixa `5609700000` centavos, 78.405 jogadores, 78.348 contratos e escalação confirmada nula. Após migration, os mesmos valores permaneceram; foram reconhecidas 3.326 aberturas snapshot (incluindo `5609700000` para o clube do gestor) e zero transações financeiras. A consulta da central não escreveu no save.

## Verificações executadas

- Focados: `npm test -- backend/tests/integration/finance-ledger.integration.test.ts backend/tests/integration/finance-migration.integration.test.ts` — 2 arquivos/testes passaram.
- Suíte completa: `npm test` — 26 arquivos, 101 testes passaram.
- `npm run lint` — passou.
- `npm run typecheck` — passou.
- `npm run verify:architecture` — passou.
- `npm run test:e2e` — passou: 17 testes E2E com API, worker e PostgreSQL reais.
- `npm run build` — passou: TypeScript backend e build Vite frontend.
- `npm run db:migrate:dev` — aplicou `0020_finance_ledger` em desenvolvimento e preservou o save acima.
- `npm run db:migrate:test` e `npm run db:migrate:dev` — ambos confirmaram as migrations 0001–0020 atualizadas; checksum consistente.

## Roteiro de conferência

1. Entre em uma carreira descartável e consulte `GET /saves/:saveId`; compare `clubCashCents` com `GET /saves/:saveId/finance/clubs/:clubId`.
2. Passe `page`/`pageSize` para percorrer os movimentos; confira valores em centavos, pontas, origem e vínculo do estorno.
3. Compare o histórico de dois saves distintos do mesmo clube; os saldos e movimentos devem ser independentes.
4. Para revisão da escrita, execute `backend/tests/integration/finance-ledger.integration.test.ts` contra `gestor_futebol_test`; não faça lançamento demonstrativo no save pessoal.

**Limites da prova:** a validação de escrita foi feita nos casos de uso e diretamente no PostgreSQL real de teste; não há endpoint público de escrita financeira nesta task. O teste E2E existente percorre a central/rotas reais, mas não apresenta controles financeiros novos. Não foram lançados salários, despesas, receitas operacionais ou parcelas futuras.

## Revisão corretiva no PC 1 — 14/12/2026

Esta atualização complementa a entrega original e substitui seus números de testes para a revisão corretiva. Permanecem válidos o modelo do ledger, as rotas somente leitura e as evidências históricas acima. Nenhuma migration ou escrita foi feita no banco de desenvolvimento.

### Diagnóstico E2E

Antes da correção, o cenário 7 (`cria no slot escolhido...`) retornou `GET /saves/:saveId` = 200, mas `GET /saves/:saveId/finance/clubs/:clubId` = 404; a paginação inválida também retornou 404 em vez de 400. A API de produção passa `financeApplication` a `buildServer`; o harness `backend/scripts/auth-e2e-server.ts` a omitia. Como as cenas compartilham um grupo serial, esse erro fez as dez cenas restantes serem puladas. O harness passou a receber a mesma composição financeira da API real. O registro da execução anterior está em [e2e-before-finance-route-fix.ndjson](evidencias/TASK-020/e2e-before-finance-route-fix.ndjson).

O trecho mais demorado não era uma consulta sem progresso. A telemetria identificou o cenário 17 (`lineupEditorScenario`) percorrendo 24 formações em dois viewports (1440×900 e 844×390), verificando hit-test, clique e confirmação por teclado nos marcadores de uma fixture com 50 atletas e no elenco oficial com 22. São 1.056 centros verificados. O cenário levou 328,5 s no banco novo e 446,9 s no reutilizado, dentro do timeout de 480 s já configurado. No cenário 15, a importação do catálogo oficial levou 56,7 s; análise, preparação da base e carreira `snapshot_v1` somaram 84,6 s em banco novo e 10,7 s no reutilizado. A suíte completa concluiu nos dois ciclos, sem alterar timeout, reduzir formações ou cortar a matriz.

### Reproduções antes e resultados depois

Os valores anteriores foram coletados em `gestor_futebol_test`, antes das correções, em [qa-baseline.json](evidencias/TASK-020/qa-baseline.json). A verificação posterior está em [qa-postfix.json](evidencias/TASK-020/qa-postfix.json).

| QA | Reprodução anterior | Resultado corrigido |
|---|---|---|
| QA-24 — estorno sem caixa | Estorno aceito após o caixa de B ser gasto; saldo de B ficou em `-9998` centavos. | Pré-valida o delta inverso de cada clube/conta `cash` e o limite `bigint` antes de mudar revisão ou gravar evento, recibo, cabeçalho ou partidas. Saldo insuficiente falha atomicamente. Passaram saldo exato, 1 centavo insuficiente, tentativas concorrentes (uma confirmação), principal de financiamento gasto, overflow e retry idempotente. |
| QA-25 — reconciliação e extrato | Intercalação entre duas conexões retornava saldo `10000`, net `0`, mas um item no extrato e total `1`, enquanto a escrita concorrente já tinha confirmado `9999`. | `readReconciliation` usa `REPEATABLE READ READ ONLY` apenas para a leitura financeira; saldo, total e página vêm do mesmo snapshot. A leitura intercalada retornou saldo `10000` e lista vazia coerentes. O isolamento padrão das outras operações continua `READ COMMITTED`. |
| QA-26 — abertura de clube inexistente | Cópia `snapshot_v1` e abertura em `catalog_base_v2` para clube fora da versão fixada recebiam lista de diagnósticos vazia. | Valida contra os clubes presentes no snapshot ou contra os IDs realmente referenciados da versão fixada. Produz `FINANCE_OPENING_INVALID`; entradas e overrides inválidos também são recusados. A cópia não materializa todos os clubes do catálogo. |
| QA-27 — número de partida repetido | Duas partidas do mesmo movimento com `entry_number` idêntico passavam no diagnóstico. | Produz `FINANCE_ENTRY_SEQUENCE_INVALID` e a cópia não carrega; sequência, domínio, cabeçalho e contrapartidas são validados. |
| QA-28 — data de movimento futura | Movimento efetivado em `2099-12-31` num mundo de 2027 não era diagnosticado. | Valida data ISO/calendárica, limite do mundo, evento e recibo; a cópia produz `FINANCE_TRANSACTION_INVALID`, `FINANCE_GAME_DATE_INVALID` e `FINANCE_RECEIPT_DIVERGED`. Não trata previsões futuras como movimentos realizados. |
| QA-29 — centavos malformados | `BigInt("valor inválido")` lançava `SyntaxError` durante `diagnoseSnapshot`. | Dez valores malformados ou fora de faixa geram códigos estruturados estáveis, sem float, exceção ou alteração da cópia original. |
| Evento/recibo órfãos | Remover cabeçalho e partidas mantendo referências de evento/recibo não era detectado. | Gera `FINANCE_EVENT_ORPHANED` e `FINANCE_RECEIPT_ORPHANED`; valida movimento↔evento e movimento↔recibo nos dois sentidos. Replays legítimos e chaves de transporte diferentes para a mesma origem permanecem válidos. |

### Prova por API e navegador

Com API real e PostgreSQL, o ledger retornou 200, `page=0` retornou 400, uma tentativa de rota de escrita financeira retornou 404 e `reconciled=true`. No Chromium, o caixa apresentado na central coincidiu com `clubCashCents` da API. Evidências: [finance-browser.json](evidencias/TASK-020/finance-browser.json), [finance-home-1440x900.png](evidencias/TASK-020/finance-home-1440x900.png), [qa-lineup-browser.json](evidencias/TASK-020/qa-lineup-browser.json), [QA-05](evidencias/TASK-020/qa05-official-22-landscape.png), [QA-44](evidencias/TASK-020/qa44-two-tabs-desktop.png) e [QA-45](evidencias/TASK-020/qa45-retry-desktop.png). A task não cria operações públicas de escrita financeira nem controles de movimentação na interface.

### Verificações finais

| Comando/verificação | Resultado real |
|---|---|
| `npm ci` | 212 pacotes instalados, zero vulnerabilidades; lockfile sem alteração. |
| `npm run lint` | Passou. |
| `npm run typecheck` | Passou. |
| `npm run verify:architecture` | Passou. |
| `npm test` | 26 arquivos e 108 testes passaram em PostgreSQL real de teste. |
| `npm test -- backend/tests/integration/finance-ledger.integration.test.ts backend/tests/integration/finance-migration.integration.test.ts` | 2 arquivos/testes passaram. |
| `npm run build` | TypeScript do backend e Vite do frontend passaram. |
| `npm run test:e2e` — banco novo | 17/17, 0 pulados, código de saída 0; 10,3 min; preparação registrou `reutilizada=false`. |
| `npm run test:e2e` — banco reutilizado | 17/17, 0 pulados, código de saída 0; 11,3 min; base oficial registrou `reutilizada=true`. |
| Limpeza do banco descartável | `db:reset-test` validou nome, proprietário e marcador; 22 migrations reaplicadas; zero contas, saves, sessões e catálogos completos depois. |
| Banco de desenvolvimento e `.env` | Hash oficial/contagens e SHA-256 do `.env` permaneceram iguais. Nenhuma conta ou carreira de desenvolvimento foi criada ou removida. |

Os logs integrais estão em [banco recém-preparado](evidencias/TASK-020/e2e-complete-fresh-lifecycle.ndjson) e [banco reutilizado](evidencias/TASK-020/e2e-complete-reused-lifecycle.ndjson). Os snapshots antes/depois estão em [database-before-test-cleanup.json](evidencias/TASK-020/database-before-test-cleanup.json) e [database-after-test-cleanup.json](evidencias/TASK-020/database-after-test-cleanup.json). Antes da limpeza, o teste continha 26 contas e 54 saves descartáveis. Depois, ficou sem registros de teste e com migrations 0001–0022 aplicadas. Desenvolvimento preservou o catálogo oficial SHA `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`: 96 países, 200 divisões, 3.326 clubes e 78.405 ocorrências; 0 contas e 0 saves locais. O hash local do `.env` continuou `D43690E7CF278E715EB7BDD7E3E8055B2A658A04F7C73C13A3BF96F15FBE500D`.

TASK-020 permanece `PRONTA_PARA_REVISAO`, sem aceite de Lucas registrado. QA-24–29 foram corrigidos; os outros 16 achados (QA-15–19, QA-21–23, QA-35 e QA-36–42) continuam nos lotes respectivos. TASK-021 permanece `NAO_INICIADA`.
