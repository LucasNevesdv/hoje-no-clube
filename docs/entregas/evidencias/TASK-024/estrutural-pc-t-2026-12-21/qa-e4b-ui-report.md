# TASK-024 E4b — QA independente da consulta financeira de clube IA

## Ambiente e segurança

- PC T, PostgreSQL QA isolado `127.0.0.1:5433/gestor_futebol_test`, identidade de cluster `7719575185206327136`, marcador `futebas:task-004:test`, 42 migrations, catálogo oficial com 78.405 jogadores.
- Fixture criada pelo fluxo normal em conta/save descartáveis: Sandefjord Fotball controlado, APEA Akrotiriou IA, avanço 2027-01-30 → 2027-01-31. Nenhum banco na porta 5432 foi acessado.
- Pré e pós: 0 contas, 0 saves, 0 cópias, 0 registros nas filas `finance_validation_queue` e `finance_validation_arm`; catálogo e migrations preservados.

## Oráculos e resultado

| Cenário | Resultado | Evidência |
| --- | --- | --- |
| Worker oficial liquida grupo IA | PASSOU: 18 detalhes, 11.815.000 centavos; obrigação settled; ledger de duas partidas −11.815.000/+11.815.000, soma zero | `qa-e4b-ui-official/result.json` |
| Overview direto e HTTP autenticado | PASSOU: 60,86 ms direto; 182,63/75,19 ms HTTP sequencial, 200, 4 movimentos, `groupObligationId` uma vez | `qa-e4b-overview-probe.json`, `qa-e4b-http-probe.json` |
| Detalhe API paginado | PASSOU: páginas de 10 e 8 salários, 18 origens únicas, soma 11.815.000 centavos | `qa-e4b-http-probe.json` |
| Navegador desktop 1440×900 | PASSOU: menu real → Financeiro → busca IA → extrato → abre 18 salários → volta ao clube controlado | `qa-e4b-ui-official/probe-browser-desktop-detail.png`, `qa-e4b-http-probe.json` |
| Telefone paisagem com toque | PASSOU: 844×390 e 667×375, 18 detalhes carregados, sem overflow horizontal | `qa-e4b-ui-official/probe-browser-phone844.png`, `qa-e4b-ui-official/probe-browser-phone667.png` |

## Defeitos e limite

- **S1 corrigido e validado:** a primeira rodada recebeu HTTP 404 ao escolher IA porque `query-finance-overview.ts` exigia `selectedClubId === clubId`. O desenvolvedor ajustou o guard; a mesma consulta passou no HTTP e no navegador em fixture oficial.
- **Timeout não explicado:** uma rodada com GET explícito do Playwright em paralelo ao GET da tela excedeu 30 s. A fixture foi limpa. Na mesma massa oficial recriada, a consulta direta, o HTTP sequencial e o navegador isolado foram rápidos. Sem reprodução e análise causal, não é correto atribuir o timeout ao PostgreSQL ou declarar esse comportamento corrigido.
- A captura de tela confirma dados e interação, mas a validação visual final ainda pertence ao coordenador e a Lucas. Este QA não registra aceite da TASK-024.

Scripts: `qa-e4b-ui-official.mjs`, `qa-e4b-overview-probe.mjs`, `qa-e4b-http-probe.mjs`. Todos exigem o wrapper QA privado e verificam host, porta, banco e identidade antes de acessar a fixture.
