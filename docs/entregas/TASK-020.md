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
