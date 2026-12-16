# TASK-024 — checkpoint de implementação e prova focal, PC T

Baseline: `02d8a0f401971aa5f56a55a99c15f13319285745`, branch `homologação`. Este registro não é aceite técnico.

## Ambiente e banco

Antes do teste, `qa-run.ps1` confirmou o cluster QA isolado `7719575185206327136` na porta 5433, owner e marcador do `gestor_futebol_test`, zero contas/saves/cópias, catálogo fixture ativo e catálogo oficial preparado `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987` (96 países, 200 divisões, 3.326 clubes, 78.405 atletas, 8.232 partidas). A migration aditiva `0028_world_advance` foi aplicada somente nesse banco, elevando 27 para 28 migrations. Nenhum reset foi executado. O QA dev com uma carreira e os originais 5432 não foram usados para escrita.

## Testes executados

- `npm run typecheck`: passou após as alterações do checkpoint.
- `npm run lint`: passou após o backend inicial; repetir após o patch final.
- `node node_modules/vitest/vitest.mjs run backend/tests/unit/world-time-contracts.test.ts`: 1 arquivo, 10 testes passaram; prazos civis, fevereiro, fim de mês, vencido e pré-contrato temporal.
- `qa-run.ps1 node node_modules/vitest/vitest.mjs run backend/tests/integration/finance-ledger.integration.test.ts --testNamePattern=TASK-024`: primeira tentativa falhou em `MANUAL_MATCH_BARRIER`, pois a fixture tinha uma partida manual antes do alvo. O teste foi corrigido para remover partidas agendadas **somente do save descartável criado por ele** e representar o cenário controlado sem compromisso. Segunda e terceira tentativas passaram, 1 cenário focal cada; 5 outros cenários do arquivo foram filtrados e não foram executados. A terceira prova inclui mesmo pedido idempotente, outra chave concorrente, estado antes do checkpoint, HTTP 409 durante dia parcial, bloqueio da cópia de recuperação, avanço confirmado, duas datas sincronizadas, divisão sincronizada, ausência de evento futuro, replay e isolamento de outro save.
- Após a limpeza do harness, nova leitura confirmou 0 contas/saves/cópias no QA test; catálogo oficial e base preparada mantiveram os mesmos totais. A fixture ativa continuou ativa. Não houve preparação de 48 minutos.
- `qa-run.ps1 node node_modules/vitest/vitest.mjs run backend/tests/integration/world-time-official.integration.test.ts`: primeira tentativa falhou por uma asserção de teste que contava as 560 partidas agendadas de **outros clubes** como partidas do clube do gestor; a consulta foi corrigida para filtrar o clube selecionado. As duas tentativas seguintes passaram 1/1. [Prova JSON](oficial-anual-cruzado.json): anual 01/01/2027 → compromisso financeiro 31/01/2027, primeiro step 403 ms; cruzado 01/07/2027 → compromisso financeiro 31/07/2027, primeiro step 414 ms. Em ambos, nenhuma partida agendada do clube selecionado, nenhum uso de fixture artificial no save oficial e data confirmada preservada após o primeiro step. O pós-teste manteve 0 contas/saves/cópias e os 78.405 atletas/8.232 templates da base oficial.

## Limites deste checkpoint

Ainda faltam provas causais de finanças em múltiplas competências, alertas em saltos/renovação, dois workers concorrentes, retomada pós-crash, recuperação de cópia, dois formatos de save, catálogo oficial anual/cruzado, navegador nos três viewports, suíte integral e CI. O código não deve ser classificado pronto para revisão até esses gates passarem ou serem tratados de forma explícita.
