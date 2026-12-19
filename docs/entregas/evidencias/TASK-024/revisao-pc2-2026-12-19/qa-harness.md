# Harness PC2 — preparação, ainda sem execução funcional

Criado em 19/12/2026 pelo agente QA. Escopo de escrita autorizado: somente arquivos novos `qa-*` nesta pasta. Nenhum produto/teste de outro autor alterado. Validação sintática `node --check` passou nos 14 módulos; não executa imports nem conecta ao banco. `git diff --check` passou no momento da preparação. Isso não comprova as asserções funcionais.

O coordenador informou cluster novo `7720998529297593604`, porta5437, banco `gestor_futebol_test`, owner/migrator `futebas_migrator`, marcador `futebas:task-004:test`,29migrations. Ainda depende de liberação de janela antes de qualquer execução. Todos os módulos importam direta/indiretamente `qa-guard.mjs`, que exige destino local5437 e identidade completa. Nunca apontar para outro cluster por adaptação improvisada.

Variáveis exigidas: `QA_EXECUTION_AUTHORIZED=task024-pc2-isolated`, `QA_EXPECTED_PORT=5437`, `QA_EXPECTED_CLUSTER_ID` igual ao cluster confirmado, URLs runtime/migrator de teste locais explicitamente injetadas pelo coordenador. Não carregar nem imprimir `.env`. Node compatível26 e dependências já instaladas. API3017/Vite5187 reservados. A fixture pequena é proposital para fronteiras; nenhum resultado destes scripts deve ser relatado como benchmark oficial.

## Scripts

- `qa-prepare-fixture.mjs`: apenas no cluster novo vazio, importação/identidades/preparação pelo código oficial, ativação da fixture pequena; recusa contas/saves/cópias/catálogo ativo preexistentes. Não reseta banco.
- `qa-service.mjs`: API real3017; `QA_START_WORKER=true` inicia o worker normal de produto com `--target=test`; falso mantém API sem consumidor para ensaios controlados. Encerramento aguarda worker e fecha pools. Vite deve ser iniciado pelo comando do projeto com porta5187, API3017 e bypass-lock de ambiente QA.
- `qa-browser.mjs`: serviço com worker normal; cria conta/save por caminhos existentes, login/formulário/menus; duas abas; finanças/elenco/ficha antes/depois; cinco reloads de alerta real; back/forward; segundo save avançado por toque844×390 e Enter; sessão expirada por alteração exclusivamente da conta própria, login e preservação. A alteração contratual para produzir alerta é fixture declarada.
- `qa-boundary-http.mjs`: API socket efêmero própria, sem worker concorrente externo; consulta três rotas em30/01 e31/01; cria origem persistida29/02/2028 somente em save QA, avança para01/03, reabre e copia preservando origem/fim28/02/2029. Datas/eventos de inicialização são fixture sintética explícita, não nova funcionalidade de escolha arbitrária de entrada.
- `qa-endmonth-alert.mjs`: reexecução adaptada do limiar comum/bissexto histórico, sem alterar fonte antiga.
- `qa-concurrent-workers.mjs` e `qa-worker-child.mjs`: dois processos disputam mesmo job, centavos/settlements/datas exatos.
- `qa-worker-restart.mjs`: processos encerrados e retomada do mesmo job/checkpoint. Não usar junto com serviço de worker contínuo.
- `qa-rollback-day.mjs`: trigger temporário filtrado por save próprio, rollback e retomada, limpeza dirigida.
- `qa-browser-retry.mjs`, `qa-browser-alert-retry.mjs`: serviço normal; abortam resposta real após commit para provar replay da mesma chave.
- `qa-browser-refresh-job.mjs`, `qa-paused-server.mjs`: API sem worker contínuo; reload de job pendente antes de consumir manualmente.

Scripts adaptados preservam as asserções de negócio históricas, mudam identidade de ambiente, rotas locais e destino de evidência. Contagens oficiais ausentes são permitidas apenas porque estes ensaios são de fixture: a quantidade existente deve permanecer igual após a prova. Pré/pós de contas/saves/cópias compara estado inicial, não exige apagar dados anteriores. Cleanup usa somente IDs criados no próprio ensaio.

Sequência proposta: preparar fixture → API/PG fronteiras/recovery → dois workers/restart/rollback → serviço normal+navegador/retries → serviço pausado+refresh → postflight. Rodar um ensaio por vez, guardar falha de harness separadamente antes de corrigir/repetir. Após execução, atualizar matriz com resultado real e limites; este documento sozinho não libera o gate.

## Ajustes de segurança após leitura do revisor

- `qa-worker-restart` e `qa-concurrent-workers` aguardam explicitamente o encerramento de todos os filhos também no `finally`. Se algum encerramento não puder ser confirmado, não executam o DELETE da conta; preservam a fixture e registram o bloqueio. Timeout do encerramento não equivale a processo terminado.
- O guard compara versões e checksums aplicados com o inventário SQL atual antes de permitir as escritas. `qa-endmonth-alert` registra inventários antes/depois e compara a quantidade com esse inventário, sem fixar29migrations. Uma migration aditiva requer aplicação pelo coordenador antes de testar.
- JSONs e capturas recebem diretório por invocação em `qa-runs/<data-UUID>/`. Falhas, êxitos e capturas parciais anteriores não são sobrescritos em rerun. Os scripts continuam na raiz desta pasta; apenas resultados ficam em subdiretórios.
- Depois desses ajustes, `node --check` passou nos16módulos e `git diff --check` passou. Nenhum teste funcional nem conexão PostgreSQL foi executado nessa verificação.
