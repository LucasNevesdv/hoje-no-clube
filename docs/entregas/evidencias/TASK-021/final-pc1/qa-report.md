# TASK-021 — validação final PC 1

**Parecer de QA:** não identifiquei defeito bloqueante nesta bateria. O HTTP 500 histórico não reapareceu; classificar `INC-TASK021-POOL-001` como `HISTORICO_NAO_REPRODUZIDO_MONITORADO`, com causa ainda indeterminada. O aceite técnico é decisão do coordenador com autorização expressa de Lucas, não deste agente.

## Ambiente, segurança e execução

Branch `homologação`, HEAD `55a21121fe6b3e0d7482e220bca5a7bca23c6e97`, PostgreSQL 18.7, Chromium do Playwright 1.65.0, catálogo oficial SHA `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987` com 78.405 ocorrências. A única escrita foi em `127.0.0.1:5433`, system ID `7719575185206327136`, `gestor_futebol_test`, owner `futebas_migrator`, marker `futebas:task-004:test`. `qa-gate.mjs` confirmou antes de cada execução 24 migrations e zero contas/saves/cópias; o wrapper privado injetou URLs do cluster QA. O servidor E2E usou API, frontend e worker reais. Nenhuma operação de escrita atingiu os originais `5432`.

Comando da bateria: `qa-run.ps1 node --env-file-if-exists=.env node_modules/@playwright/test/cli.js test --config docs/entregas/evidencias/TASK-021/final-pc1/playwright-final.config.ts`. A rodada principal passou **1/1 em 37,7 s**; follow-up focal do worker passou **1/1 em 32,7 s**; probe somente de login/console passou **1/1 em 4,5 s**. Zero falhas e zero pulos. A repetição focal foi necessária porque a rodada inicial não havia observado o estado do worker no instante da navegação. Não repeti a investigação forense nem o E2E integral.

| # | Passo solicitado | Oráculo observado | Estado |
|---|---|---|---|
| 1 | Login | Formulário real → painel “Meus jogos” | Passou |
| 2 | Listagem de saves | Cinco vagas vazias; depois dois cards | Passou |
| 3 | Criação de carreira | Bayern criado pelo formulário; Novorizontino legado criado pela API com gatilho QA temporário | Passou |
| 4 | Carregamento | As duas carreiras chegaram a `ready`; navegação abriu a central | Passou |
| 5 | Central | Painel real e card financeiro visíveis nos dois saves | Passou |
| 6 | Elenco | Card “Elenco e táticas” abriu linhas reais; refresh preservou a leitura | Passou |
| 7 | Escalação | Editor abriu, estilo foi alterado e salvo; refresh confirmou persistência | Passou |
| 8 | Financeiro | Card da central visível e `GET /finance/clubs/:clubId` retornou HTTP 200 com objeto `finance` | Passou |
| 9 | Retorno ao menu | Botão “Meus jogos” voltou aos dois cards | Passou |
| 10 | Troca entre carreiras | Visitas sequenciais a `snapshot_v1` e `catalog_base_v2`, ambos com central/elenco/escalação | Passou |
| 11 | Refresh | Elenco e escalação continuaram carregados; escolha salva persistiu | Passou |
| 12 | Duas abas | Ambas abriram o editor do mesmo save | Passou |
| 13 | Alteração enquanto outra aba consulta | Salvamento de escalação e GET de resumo simultâneos; GET HTTP 200, estado salvo após reload | Passou |
| 14 | Navegação durante worker | Follow-up observou `save_world_initializations.status='running'` imediatamente antes de navegar outra carreira; inicialização terminou `ready` | Passou no follow-up |

Rodada principal: **59 respostas de API, zero HTTP 500, zero `pageerror`**, 28 eventos `requestfailed` sem rota/causa individual armazenada. Houve dois erros de console. A probe leve capturou os dois como `Failed to load resource: 401 (Unauthorized)` em `/auth/session` antes do login: resposta esperada para sessão ausente, sem erro JavaScript de página. No follow-up: 20 respostas, zero 500, oito `requestfailed`; no probe: duas respostas 401, zero 500 e zero `requestfailed`. PostgreSQL amostrado na rodada principal: máximo 11 sessões agregadas, sete ativas e sete amostras com bloqueador; no follow-up, oito sessões, três ativas e cinco amostras com bloqueador. Não houve timeout/500 correlacionado. Os eventos `requestfailed` não foram classificados por rota nesta bateria; a navegação e persistência verificadas não falharam, mas esse detalhe limita a inferência sobre cada cancelamento.

O [resultado da rodada principal](result.json), [follow-up](followup.json) e [probe do console](console-probe.json) contêm apenas contagens, etapas e rotas sem IDs. O [postcheck](postcheck.mjs) confirmou zero contas/saves/cópias, 24 migrations, 78.405 atletas oficiais e **zero função/trigger QA temporários** após a limpeza. O catálogo ativo retornou à fixture original; o catálogo oficial completo permaneceu armazenado. Não criei roles nem alterei migrations ou catálogo original.

**Limite funcional:** esta bateria usou o financeiro pela central e por GET real; as matrizes D02 de caixa, vencimento, inadimplência, idempotência e concorrência já constam da entrega e da CI #51 (113 Vitest, 17/17 E2E) e não foram reexecutadas integralmente aqui. Não há interface detalhada de obrigações nesta task; ela pertence à TASK-023. A causa do 500 histórico segue desconhecida. Se reaparecer, reabrir a investigação com telemetria contemporânea de requisição, pool, transação e PostgreSQL.
