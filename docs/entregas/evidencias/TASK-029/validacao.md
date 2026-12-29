# TASK-029 · Validação e publicação

O aceite pessoal da TASK-028 R3 foi publicado separadamente em `055b28f5f2b9a7eee2e22ac15a4bb58303c7e194`. A primeira candidata `edf3a77` passou o workflow ordinário #141, mas o GPT-6.2 Sol encontrou um caso válido que falhava ao registrar a tentativa. O QA confirmou o defeito e retestou a correção dos opcionais. O segundo adendo também acrescentou a prova de cronologia compacta reversível e o desenho do processamento simultâneo. [Primeiro parecer](parecer-sol-1.md)

O GPT-6.2 Sol emitiu parecer sem bloqueio funcional para `bc9ed1165a81fe101c32dee516784e538f254607`. O parecer contém o reteste independente de 11 casos em PostgreSQL, a prova de minutos em campo, a reconstrução de fatos após transporte e as limitações de desempenho. O QA concluiu 36 casos independentes e o desenvolvimento passou 12 testes autorais. O recorte de dependências passou 71 testes em dez arquivos. [Parecer técnico final](parecer-sol-2.md) · [Matriz de QA](QA-resultados.md)

| Ambiente | Vitest | Chromium | HTTP 5xx no backend |
|---|---|---|---|
| QA novo | 589 passaram | 53 passaram, 2 pulados | 1 previsto, 0 inesperados |
| QA reaproveitado | 589 passaram | 53 passaram, 2 pulados | 1 previsto, 0 inesperados |
| CI #144 | 589 passaram, 1 pulado | 53 passaram, 2 pulados | 1 previsto, 0 inesperados |

Os comandos apropriados incluíram npm ci, db:migrate:test, lint, typecheck, verify:architecture, build, git diff --check, Vitest e Playwright. Os testes locais usaram PostgreSQL 18.7 em loopback em instâncias de QA e a CI usou PostgreSQL 18.6. O provisionamento retornou as 84 migrations existentes. O perfil local executou `npm test -- --exclude **/task024-finance-http-worker.integration.test.ts` após confirmar porta, marcador, owner e identificação de cada cluster. Na CI esse teste especializado fica pulado pelo guard do próprio recorte, assim como os dois opt-ins de Chromium. Os ensaios do relógio e campanhas longas da TASK-024 não foram iniciados. O monitor de navegador e os testes de escudos permaneceram ativos. [CI da candidata](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52522633672)

O Vitest novo iniciou em 55449 sem contas ou catálogo. O reaproveitado em 55447 tinha 17 versões de catálogo, 18 projeções e zero contas, condição exigida pela regressão financeira ordinária. O Chromium novo usou 55445. O reaproveitado usou 55446 com duas versões de catálogo, uma projeção e uma carreira descartável. A leitura do catálogo oficial ocorreu em 55428 em transação somente leitura. A primeira revisão independente usou 55444 e o QA usou 55443, com dados exclusivamente sintéticos nas provas de escrita. Os bancos pessoais e o checkout original foram preservados.

O escopo de código executável ficou no módulo de partidas e testes, com a exportação do resolvedor existente da tática. A arquitetura de mundo simultâneo foi atualizada nas fichas futuras. As medições isoladas permitem dimensionar geração, consolidação e transporte. A jornada de oito segundos e a transição de até 200 ms dependem da integração e da prova em navegador das TASK-032 e TASK-033. [Lote serial com catálogo](QA-lote-oficial-serial.md) · [Transporte paralelo](lote-transporte.md) · [Decisão da janela visual](../../../decisoes/2026-12-29-task029-mundo-durante-a-partida.md)
