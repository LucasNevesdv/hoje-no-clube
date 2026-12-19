# TASK-024 — desempenho no PC 2

## Medição inicial, antes das correções

Baseline de produto `f891dcc`, Node 26.14.0, PostgreSQL 18.6, Windows, Intel i5-12450H (8 núcleos/12 threads), 8.279.613.440 bytes de RAM física. Cluster QA 5435 reutilizado, catálogo oficial preparado de 78.405 atletas/3.326 clubes/8.232 partidas. A janela de avanço não concorreu com suíte ou teste pesado. Consultas leves de observabilidade/EXPLAIN sem ANALYZE foram identificadas separadamente. Não houve alteração de pool, timeout do produto ou regras econômicas.

O ensaio usa `backend/src/workers/main.ts --target=test --once --save-id=...`, subprocesso real, incluindo a consulta do consumidor de inicialização em cada ciclo. Isso difere do teste histórico que chamava diretamente `worldAdvance.runStep`. Não atribuir uma diferença de tempo entre PCs apenas ao hardware.

**Resultado: FALHOU / INCOMPLETO.** A execução anual foi interrompida controladamente depois de atingir o limite de medição; o Vitest registrou 540,776 s e erro de saída do worker encerrado. O teste não concluiu janeiro; o cruzado não foi executado nessa tentativa. Duração total com limpeza: 670,07 s. Não é um resultado funcional aprovado nem uma medição de mês concluído.

O [estado parcial](baseline/annual-partial.json), capturado antes da interrupção, tinha 30/01/2027 confirmado, 31/01 em processamento e 29 dias confirmados. Todas as 88.326 obrigações haviam sido materializadas: TV 3.326, patrocínio 6.652 e salário de jogadores 78.348. Na captura, 32.287 estavam liquidadas e 56.039 salários ainda agendados. A [origem do ensaio](baseline/annual-origin.json) registra clube, catálogo, semente e regras da carreira descartável. Esses valores parciais não devem ser comparados como totais finais da carreira otimizada.

[Log do teste](baseline-test.log), [log do worker](baseline/annual-worker.log) e [pós-check](baseline/oficial-anual-cruzado-post.json). O worker foi encerrado antes do DELETE da conta criada por este ensaio; nenhum worker concorria com a limpeza. Pós-check: 27 contas/63 saves/0 cópias, digests de saves/mundos/cópias idênticos aos iniciais, catálogo 78.405/8.232 preservado. A limpeza não foi reset global.

## Diagnóstico causal e limites

- O consumidor de inicialização percorre a outbox pendente, procurando o tipo do evento por PK a cada linha. O plano observado estimava 93.233 pendências; eventos financeiros permanecem nessa fila e são reexaminados em cada ciclo, mesmo sem pedido de inicialização. O índice seletivo e a seleção prévia dos eventos de inicialização devem evitar essa varredura, sem despachar eventos financeiros por outro consumidor.
- A validação diferida de obrigação chegou a 45.719 chamadas, 40.022 ms e 50.669.041 blocos encontrados em memória, zero leituras físicas, em uma amostra intermediária. Um lookup de obrigação fazia em média aproximadamente 1.108 acessos a blocos. Há evidência do custo; o mecanismo exato de cache do plano na sessão original não foi capturado. A correção candidata busca pela PK global e verifica explicitamente conta/save antes das validações restantes.
- O elenco preparado aplicava o clube efetivo depois dos joins e varria a massa oficial. EXPLAIN da consulta real mostrou custo estimado 41.427,54; seleção prévia dos candidatos pelos índices existentes apresentou custo 242,29. Custos estimados do otimizador não são milissegundos. Mapper, idade, contrato e precedência de overrides precisam permanecer iguais.

Os contadores `pg_stat_statements` medem SQL do servidor, incluindo consultas internas quando registradas. Não equivalem ao tempo de aquisição da conexão pelo cliente; não atribuir o restante do tempo a espera do pool sem instrumentação própria. Contadores globais não foram resetados. A comparação posterior deve usar deltas e explicitar consultas auxiliares.

## Comparação após correção

### Anual — não concluiu

Repetido em 19/12/2026 na mesma cluster QA5435, com o mesmo catálogo SHA, clube `c_000b22ada279b05f`, data 01/01/2027, projeção1, regras2 e semente `44e941e13ed83b6fbbc451468442f595884d5474354521e7f0f5f8bb327051f2`. Criação2,12s e pedido46,75ms. O worker consumiu o orçamento de540s; o teste Vitest terminou em723,32s incluindo ~3min de limpeza. A data confirmada ficou30/01, com31/01 em processamento, a mesma fronteira do baseline interrompido. Não houve captura de SQL pós-worker nem reconciliação final. Não demonstra melhora. [Início e estado](official-after-annual-2026-12-19/annual-start.json), [falha do teste](official-after-annual-2026-12-19/run.log), [worker](official-after-annual-2026-12-19/annual-worker.log), [pós-check](official-after-annual-2026-12-19/postflight.json).

### Cruzado — concluiu, ainda lento

Execução diagnóstica serial em19/12/2026, mesmo catálogo/projeção/regras/semente, clube `c_00190b8166af917c`, 01/07→31/07. A criação levou1,37s, pedido37,67ms, worker476,98s (7m57s), processamento total do save481,99s; Vitest669,68s incluindo ~3,2min para limpar a própria conta. Completou30 passos e liquidou as88.326 obrigações/transações:3.326 TV,6.652 patrocínios e78.348 salários. O oráculo veio dos campos financeiros brutos do catálogo e coincidiu em quantidade e centavos. Ledger teve176.652 entradas, soma zero; todos os3.326 clubes reconciliaram; saldo do clube escolhido102.100.000→109.295.000 centavos. Não houve evento futuro nem origem duplicada. O job concluiu e a data chegou31/07. [Resultado integral](official-crossed-diagnostic-2026-12-19/oficial-anual-cruzado.json), [SQL](official-crossed-diagnostic-2026-12-19/crossed-sql.json), [worker](official-crossed-diagnostic-2026-12-19/crossed-worker.log), [pós-check](official-crossed-diagnostic-2026-12-19/postflight.json).

O cruzado prova integridade para esse mês, mas leva quase oito minutos no worker. O relatório PC T registrou ~220s para seu cenário cruzado anterior; computadores, configuração e método de medição não são idênticos, então não atribuir a diferença a uma regressão sem controle. Não há medição anual completa após patch. Pool e custo do cliente de commits não foram isolados; SQL pós-worker existe para o cruzado apenas. O benchmark não demonstra entrada em segundos.

Pré/pós de ambos os ensaios: cluster QA manteve27 contas/63 saves/0 cópias e digests iguais; catálogo oficial permaneceu78.405 jogadores/3.326 clubes/8.232 partidas. Nenhum dado dos bancos originais foi escrito.

Conclusão: o custo continua impeditivo; desempenho anual e gate da TASK-024 permanecem **BLOQUEADOS**. Não registrar aceite técnico condicional e não iniciar a TASK-025. A próxima otimização depende da leitura dos deltas SQL e requer nova medição completa com reconciliação, não apenas um plano estimado.
