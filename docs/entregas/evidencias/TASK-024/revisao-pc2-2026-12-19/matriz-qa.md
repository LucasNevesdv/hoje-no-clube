# TASK-024 — plano independente de QA no PC 2

Estado: **planejamento; nenhuma prova executada nesta rodada**. Referência inspecionada: `f891dcc0a41916b44bf2a59ce10847050281831f`, base `02d8a0f401971aa5f56a55a99c15f13319285745`. Especificação vigente: `FUTEBAS_PROMPT_COMPLETO_REVISAO_TASK024_E_TASK025.md`; o documento anterior foi descartado por Lucas. Este arquivo não registra aceite nem libera TASK-025.

## Ambiente e segurança

O coordenador verificará o cluster QA 5435 preparado antes de reservar uma suíte por vez. Até essa autorização, este agente apenas leu arquivos e escreveu este plano: nenhum acesso ao PostgreSQL, navegador, `.env`, credenciais ou bancos originais 5432/5433/5434. A existência de dados de QA anteriores não autoriza reset. Guardar identidade do cluster, porta, banco, owner, marcador, migrations, versões e contagens/digests de catálogo, contas, saves e cópias antes e depois. Limpeza somente por IDs criados pelo ensaio; nunca exigir que um banco preservado fique globalmente vazio.

Não executar os scripts históricos sem adaptação: muitos fixam cluster/porta do PC T, exigem 0/0/0 e sobrescrevem arquivos históricos. A adaptação pertence ao desenvolvedor ou a uma delegação posterior explícita de testes. Reservar evidências novas neste diretório; preservar as anteriores.

## Inventário observável

- UI: login → Meus jogos → Continuar jogo → central → Calendário da carreira; cartões Elenco e táticas/Financeiro e retorno à central. Calendário oferece `Continuar`, `Registrar alerta` e `Retomar solicitação`; estados consultando, sem compromisso, processando, concluído, parada manual, diagnóstico e erro de rede. O processamento bloqueia novo avanço; diagnóstico bloqueia comando.
- HTTP: `GET /saves/:saveId/world-time`, `POST /saves/:saveId/world-time/continue` com `expectedRevision` e `idempotency-key`. Rota pública não aceita destino arbitrário. Respostas previstas incluem 200/202, 409 de concorrência/barreira, 422 inválido e negação de acesso pela autenticação.
- Persistência: `saves`, `save_worlds`, `save_world_division_states`, `save_world_advance_jobs`, `save_contract_expiry_alerts`, recibos/eventos/outbox, obrigações/transações/entradas/aberturas financeiras. Comparar sempre por conta/save.
- Controles: clique/toque no botão visível; foco por Tab e ativação Enter/Espaço; histórico, reload, sair/entrar; duas abas e retry após perda real da resposta.
- Fora do fluxo atual: simulação definitiva de partida, writer jogável de renovação, produtor genérico recursivo, calendário integrado e competições completas. Fixtures especiais devem ser identificadas como tais.

## Matriz de execução proposta

Todos os resultados atuais abaixo são **NÃO EXECUTADO**. “Histórico” aponta cobertura previamente versionada, não reproduzida neste PC nesta rodada. P0 bloqueia o gate; P1 é necessário para completar as fronteiras solicitadas.

| ID/prioridade | Entrada e ação | Oráculo independente esperado | Cobertura existente e lacuna para esta rodada |
|---|---|---|---|
| PC2-01 P0 | Oficial anual e cruzado, mesmo clube/versão/semente/intervalo antes/depois; pedir próximo compromisso | Medir criação, POST, fila, execução, confirmação e UI separadamente; reconciliar toda massa financeira | Opt-in oficial existente usa chamada direta `runStep`, não Chromium/worker normal; tempo inclui criação |
| PC2-02 P0 | Avanço isolado e dois saves em concorrência | Tempos SQL/commits/pool quando mensuráveis, consultas, passos, linhas, locks; efeitos iguais | Relatório histórico 302/220 s não demonstra causa; massa pequena não substitui esta prova |
| PC2-03 P0 | Vencimento na data inicial e salto com vencimentos intermediários | Settlement na data devida, uma origem, saldo exato; data só após efeitos | `finance-ledger.integration.test.ts:375–407` confere obrigação de 1 centavo/data/uma transação; ampliar período |
| PC2-04 P0 | Checkpoint parcial; leitura e tentativa de escrita por API | Data confirmada preservada, leituras/mutações protegidas, nenhum efeito indevido | Integração financeira 422–503 verifica partial date, writes negadas e isolamento; HTTP temporal não é exercido nesse caso |
| PC2-05 P0 | Dois processos worker, mesmo job | Cada ocorrência/settlement/checkpoint uma vez; fechamento único | Histórico `qa-concurrent-workers.mjs`; integração usa duas promises na mesma composição, insuficiente sozinha |
| PC2-06 P0 | Dois comandos simultâneos, mesma chave e chaves distintas | Um job; replay estável ou conflito sem efeito; mesmas datas/IDs | Integração cobre replay sequencial e conflito; repetir por HTTP/duas abas |
| PC2-07 P0 | Matar worker antes/depois de checkpoint e reiniciar backend | Mesmo job/cursor, data e efeitos sem repetição | Histórico `qa-worker-restart`, `qa-backend-restart`; refazer em processo real isolado |
| PC2-08 P0 | Falha transacional injetada no save QA | Rollback e retomada do mesmo job, sem trigger/função residual | Histórico `qa-rollback-day`; não disparar em banco pessoal |
| PC2-09 P0 | Erro permanente vs SQL transitório | Permanente diagnostic sem claim repetido; transitório retomável | Unit `world-time-failure-classification` e histórico `qa-recurring-diagnostic`; confirmar PG/worker |
| PC2-10 P0 | Finança, alerta e jogo na mesma data; partidas inseridas fora de ordem | Efeitos devidos antes da parada, jogo mais cedo, sem placar e sem ultrapassar | Histórico `qa-match-alert-order`/`qa-manual-match`; preservar partida futura agendada |
| PC2-11 P0 | TV, patrocinador, staff e salários; receitas mensais e segunda parcela anual | Origem única, vencimentos, centavos e projeção/realizado conciliados | Histórico abundante; algumas provas de seleção não liquidam segunda parcela/staff — testar efeito, não só agenda |
| PC2-12 P0 | Caixa 0, 1 centavo abaixo, exato; categoria D02 com 60/50/10 e caixa100 | Paga60, para50, não salta10; sem saldo negativo/crédito fictício | Histórico `qa-insufficient-cash`, `qa-same-day-order`; repetir após otimização financeira |
| PC2-13 P0 | Saves A/B e outra conta | B conserva data/revisão/finanças; outra conta não lê nem avança A | Integração e histórico navegador; exigir GET e POST autenticados |
| PC2-14 P1 | 31/01→fevereiro, 28/02 comum/bissexto, 31/12→01/01 | Dias, competências e eventos exatos, sem saltos/duplicatas | Histórico `qa-calendar-boundaries`; repetir por worker/PG |
| PC2-15 P1 | Contrato termina31/01; consultar30/01 e31/01 | Roster/perfil/diretório de1dia para vencido, salário proporcional correto | D13 histórico apenas domínio; preencher API/PG |
| PC2-16 P1 | Fixture com origem real persistida29/02/2028, contrato1ano | Fim28/02/2029 estável após avanço/reabertura nas leituras | D15 histórico apenas função pura; não basta chamar helper |
| PC2-17 P0 | Limiar6meses com atleta23 e24, homônimos | Ambos alertados; somente24 elegível; IDs/termKey distintos | Unit e histórico `qa-contract-identity`/`qa-endmonth-alert` |
| PC2-18 P0 | Renovação simulada, termo futuro, vencido e desconhecido | Termo antigo inativo; futuro/desconhecido não alertam; prazos iguais nas3leituras | Histórico `qa-unknown-contract`/`qa-future-contract-api`; não chamar fixture de renovação jogável |
| PC2-19 P0 | Dois modelos, inclusive contratos legados disponíveis | snapshot_v1 e v2 preservam origem, salário e datas | Snapshot oficial histórico usa salário zero/2anos placeholder; complementar legado fiel, sem save pessoal |
| PC2-20 P0 | Cópia após avanço/alerta; cópia adulterada; cópia durante partial | Íntegra preserva dados, inválida rejeitada, partial bloqueado | Unit recovery + integração + histórico `qa-recovery-alerts`; distinguir loadCopy de restauração viva |
| PC2-21 P0 | Desktop1440×900: login→save→elenco/ficha→financeiro→central→Continuar→reabrir módulos | UI/API/PG concordam antes/depois, contratos e caixa mudam corretamente | Histórico `qa-browser`; E2E normal novo só verifica layout/foco, não executa avanço |
| PC2-22 P0 | Paisagem844×390 hasTouch/isMobile; tap no Continuar e nos menus | Mesmo fluxo completo, hitboxes/foco, sem sobreposição/overflow | Histórico celular toca financeiro após avanço desktop; não prova avanço por toque |
| PC2-23 P1 | Teclado: Tab e Enter/Espaço no avanço | Ação executada, feedback e persistência iguais ao mouse | E2E confere foco/hitbox, mas não ativa comando por teclado |
| PC2-24 P0 | Duplo clique e duas abas, reload durante job | Um job e uma sequência; estado confirmado reaparece | Histórico `qa-browser`/`qa-browser-refresh-job`; capturar requests e SQL |
| PC2-25 P0 | Abortar resposta real após commit; aguardar poll; Retomar | Mesma chave/revisão, um efeito/job, UI recupera | Histórico `qa-browser-retry` e alerta sem job; repetir os dois |
| PC2-26 P1 | Expirar sessão QA; back/forward; logout/login | Sem dado de outra conta, login claro, persistência e retomada | Relatório final diz expiração e histórico não exercitados |
| PC2-27 P1 | Alerta ativo; cinco reloads visuais e reinício | Mesma identidade/texto, contagens de alerta/evento/recibo estáveis | Cinco GETs históricos não substituem cinco reloads no Chromium |
| PC2-28 P0 | Agenda vazia, GET lento, rede indisponível, diagnostic | Loading honesto, vazio só após resposta, erro recuperável e diagnóstico sem loop | Histórico scripts específicos; evitar mocks no caminho principal (fault injection identificado) |
| PC2-29 P0 | Recorrências atuais encadeadas até drenar | Progresso finito, sem reprocessar competência; permanent diagnostic encerra claims | B15 genérico futuro; avaliar ausência de loop nos produtores entregues, sem inventar consumer |
| PC2-30 P0 | Gates completos em cluster novo e preparado | Contagens reais, nenhuma omissão, pós-check e CI SHA final | Resultados219/219 e18/18 são históricos; não copiar como resultado atual |

## Lacunas comprovadas por leitura

1. `backend/tests/integration/world-time-official.integration.test.ts` fixa `system_identifier=7719575185206327136`, exige banco sem contas/saves/cópias e escreve `oficial-anual-cruzado*.json` históricos. Isso impede executar legitimamente no QA5435 preservado. Adaptar com identidade esperada explicitamente provisionada, pré/pós preservado e caminho novo; não remover a proteção de destino.
2. O opt-in mede desde antes da criação; percorre `runStep` diretamente e apenas exige obrigações/transações positivas. Ele não prova tempo do worker normal nem equivalência integral financeira antes/depois. Medir os estágios separadamente e comparar somas/quantidades por categoria, competência, clube e origem; conservar amostra nominal e invariantes de todos os clubes.
3. O diff E2E da TASK-024 acrescenta screenshots, hitbox e foco do Continuar. Não clica nele. Provas operacionais históricas fora da suíte são úteis, mas precisam ser reexecutadas e lacunas visuais preenchidas.
4. O script histórico `qa-browser.mjs` testa paisagem depois do avanço desktop; toca Financeiro, mas não avança por toque. O cenário novo deve fazer a ação principal em ambos os dispositivos.
5. D13/D15, expiração de sessão, histórico e cinco reloads visuais estão explicitamente incompletos na entrega anterior. Isso é lacuna de prova, não defeito de produto reproduzido.

## Sequência e comandos previstos — ainda não executados

1. Coordenador valida/reserva QA preparado e cluster novo. Aplicar migrations incrementais pelos comandos oficiais `npm run db:migrate:test` apenas após identidade confirmada e URLs de QA explicitamente injetadas no processo. Nunca `db:reset-test` no preparado. Conferir scripts de provisionamento/limpeza antes de executar.
2. Capturar baseline oficial no mesmo cenário que será repetido após correção. Registrar CPU/RAM/disco/Node/PG, catálogo e base, concorrência, jobs/passos/linhas e cronômetros separados. Amostragem SQL não deve incluir segredos. Sem outra suíte pesada concorrente.
3. Testes focais: `npm test -- backend/tests/unit/world-time-contracts.test.ts backend/tests/unit/world-time-failure-classification.test.ts backend/tests/unit/recovery-contract-alerts.test.ts`; integração `finance-ledger.integration.test.ts` e `world-queries.integration.test.ts`, sempre com ambiente QA validado e precedência explícita sobre a configuração local.
4. Rodar as provas operacionais adaptadas somente após delegação de escrita, na ordem P0 financeira/recovery/concorrência, fronteiras e navegador. Antes de declarar sucesso, comparar UI/HTTP/SQL e executar pós-check.
5. `npm ci`, `npm run lint`, `npm run typecheck`, `npm run verify:architecture`, `npm test`, `npm run build`, `npm run test:e2e`, `git diff --check`; reservar isoladamente E2E e suíte PostgreSQL. `npm run test:world-time:official` só após corrigir sua portabilidade e destino de artefatos. Verificar CI pelo SHA publicado pelo coordenador.

Parecer desta etapa: **gate ainda não comprovado**. Não houve teste executado nem defeito de produto reproduzido por este agente. As lacunas de portabilidade e de cobertura acima foram confirmadas por inspeção. TASK-025/026 não foram iniciadas por este agente; o aceite permanece exclusivamente condicionado às provas exigidas.

## Checkpoint de execução posterior no PC2

O planejamento acima é histórico desta rodada. A execução autorizada subsequente está registrada em [qa-resultados-parciais.md](qa-resultados-parciais.md), com links para cada tentativa. Estado por grupo, sem substituir limitações por aprovação integral:

| Grupos | Estado atual | Prova e limite |
|---|---|---|
| PC2-01/02 | Responsabilidade do coordenador/desenvolvedor | Benchmark oficial separado; estes harnesses usam fixture pequena |
| PC2-03/04 | PASSOU nos cenários executados | Vencimentos, interleaving HTTP, rollback, data parcial e finanças em duas carreiras; integração de regressão ainda pendente |
| PC2-05 | PASSOU | Dois processos,4settlements únicos,−800000centavos,30dias únicos |
| PC2-06 | PASSOU nos fluxos browser executados | Resposta perdida e replay com mesma chave/revisão, 1 receipt/job; passagens específicas com API/PG |
| PC2-07/08 | PASSOU | Reinício de worker antes/depois decheckpoint e SQL transiente com rollback/retomada; reinício próprio backend separado ainda pendente |
| PC2-09 | PASSOU |100/101 current/processing diagnostic sem alteração de estado e sem reclaim após lease vencido; SQL transitório retomável |
| PC2-10 | PASSOU |13asserções de finanças/alerta/barreira em mesma data, sem placar |
| PC2-11 | PASSOU | TV/patrocínio mensal/segunda parcela anual2028 e staff futuro5484centavos efetivamente liquidados |
| PC2-12/13 | PASSOU nos cenários executados | Caixa0/99, projeção/realizado e isolamento; completar regressão D02 e conta alheia por navegador |
| PC2-14 | PASSOU nas fronteiras comum/bissexta | Limiar de fevereiro e passagem de ano durante scripts longos; não equivale a temporadas oficiais |
| PC2-15/16 | PASSOU |32asserções HTTP/PG,31/01 e origem29/02, worker e cópia; fixture sintética declarada |
| PC2-17/18 | PASSOU |23/24anos, homônimos, renovação simulada, desconhecido e salário vencido |
| PC2-19 | PASSOU PARCIAL | focused finance reconciliation `snapshot_v1`: 1 passed, 6 filtered/skipped; authenticated snapshot API read test: 1 passed | Ledger snapshot/prepared, cents, origin and save isolation proved in PostgreSQL; HTTP query path separately passed. A combined HTTP world-time advance + finance post-advance assertion on one snapshot save remains unproved. |
| PC2-20 | PASSOU | `qa-corrupted-recovery-copy.mjs`: diagnostic rejection + `SNAPSHOT_STRUCTURE_INVALID`; source and second save digests unchanged; preexisting inventory restored | Disposable own account/saves only; evidence [qa-corrupted-recovery-copy.json](qa-runs/2026-12-19T15-06-58.468Z-cd26e6a3-b630-4ec1-8287-f469de169b41/qa-corrupted-recovery-copy.json). `loadCopy` rejection tested; live restore path is not claimed. |
| PC2-21/22/23/24/26/27 | PASSOU nos fluxos executados | Navegador terminal34/34: desktop1440, paisagem844/667, mouse/toque/Enter, reload, voltar/avançar, expiração/relogin; capturas reais |
| PC2-25/28 | PASSOU | Replay do job e alerta após resposta perdida; refresh de job aceito e conclusão após reload;7/7,7/7,6/6 |
| PC2-29 | PARCIAL | Conflito permanente e cadeia financeira concluídos; produtor genérico continua futuro |
| PC2-30 | PARCIAL pelo QA | QA focado passou; E2E fresh/reused e gates completos são responsabilidade do coordenador |

Nenhum aceite registrado. Os testes focados foram executados após o benchmark: browser principal34/34, alerta retry7/7, avanço retry7/7 e refresh6/6. Os dois testes preliminares que falharam foram defeitos do harness (Vite iniciou com root incorreto; injeção de sessão expirou antes de `created_at`) e passaram após correção do harness. A primeira repetição do retry de avanço esperava botão após o job já completar; foi alterada para replay da chave original e oráculo de persistência. As falhas e capturas parciais permanecem preservadas.

Final post-check QA5437: 2 contas/2 saves/0 copias; digests de saves/worlds iguais ao baseline; carreiras preexistentes e datas preservadas; 0 jobs ativos. Worker/API/Vite encerrados; portas 3017/5187 sem listener. Leitura snapshot_v1 focada e copia adulterada concluidas; E2E fresco/reutilizado passou 18/18 cada em QA5438. Permanece sem prova apenas o cenario combinado de avanco mundial snapshot_v1 via HTTP e consulta financeira posterior.

Detalhes de cada fluxo e evidências por viewport: [qa-resultados-parciais.md](qa-resultados-parciais.md). O relatório de teste não registra aceite; TASK-024 continua bloqueada pelo desempenho e pelas provas/gates pendentes, e TASK-025 não foi iniciada.

