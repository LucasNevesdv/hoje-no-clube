# TASK-024 — análise de engenharia para otimização sistêmica, PC T

Baseline de código: `fee6c4bf2d426a28282cbd7cefd396d019458818`. O `engenheiro_software` realizou leitura independente, sem alterar produto, dados ou documentos. O benchmark do PC casa (anual 404,877 s e cruzado 502,392 s até save pronto) confirma o bloqueio histórico; não é baseline controlado para esta máquina. O PC T medirá o mesmo catálogo, seed, clubes, períodos e worker CLI real.

## Caminho real e dados disponíveis

- `backend/src/workers/main.ts:64–87` sonda inicialização, recorrência, vencimentos e relógio a cada ciclo; `world-advance.ts:161–180` também drena recorrência/vencimentos antes de confirmar cada dia. Hipótese: no-ops duplicados custam chamadas e round trips; falta fração temporal medida.
- `finance-recurring-worker.ts:214` processa lotes de 16 clubes e assegura abertura por clube. `finance-obligations-application.ts:304–351` usa lotes de até 256 recebíveis externos e 16 grupos de pagadores, consultando grupos/saldos repetidamente. `postgres-finance-store.ts:665` agrega obrigações/ledger para pagadores restantes. São caminhos confirmados, não causas dominantes demonstradas.
- Deltas SQL do PC casa: `readDueScoped` 44,97 s; roster 43,15 s; grupos 39,46 s; UPDATE de liquidação 35,93 s; INSERT de obrigação 27,60 s; ledger 26,33 s; transação 25,65 s. Esses tempos incluem possível custo aninhado de triggers e não devem ser somados como exclusivos. A outbox antiga teve zero chamadas novas. O `UNION ALL` melhorou o plano de uma consulta, mas não o mês inteiro até 10 s.
- Para 88.326 liquidações em 10 s seriam necessárias mais de 8.800 por segundo; os benchmarks publicados ficaram abaixo de 220/s. Um índice isolado é improvável como solução suficiente.

## Medição antes de patch econômico

Instrumentar somente em QA e sob chave explícita: relógio monotônico, contagens, linhas e máximos por estágio, sem log por obrigação ou parâmetros sensíveis. Separar `pool.connect`/BEGIN/corpo/COMMIT/ROLLBACK na UoW; agrupar SQL por assinatura estável no executor, sem valores. Medir worker global, claim, recorrência, seleção de pagadores, abertura, saldo inicial/final, liquidação, alertas, checkpoint, consultas finais e cleanup. CPU, I/O, WAL e locks acompanham wall time. Tempo de transação e SQL são aninhados, não somáveis. Usar delta `pg_stat_statements` por queryid se disponível; sem extensão, registrar a limitação e obter perfil de aplicação/EXPLAIN no QA. Primeiro capturar poucos lotes reproduzíveis no fim do mês, inclusive se a prova expirar; só depois repetir mês completo.

## Alternativas condicionadas aos perfis

1. **Agrupar operações dentro dos lotes existentes.** Buscar abertura e saldos de clubes afetados no mesmo snapshot; reduzir consultas repetidas e, onde for matematicamente equivalente, derivar saldo final do saldo inicial mais deltas do lote. Manter reconciliação de teste contra o ledger. As escritas em conjunto de `settleDueBatch` já existem; medir COMMIT e triggers antes de alterar 256/16. Menor risco, ganho incerto.
2. **Onda econômica por data.** Planejar obrigações e saldos elegíveis em conjunto, aplicar uma onda em transações limitadas, reconsultar grupos após créditos interclubes e repetir até ponto fixo. Não marcar atraso antes de esgotar esse ponto fixo. Cursor/identidade de onda persistidos precisam suportar retry, rollback e dois workers. Risco alto; exige prova de cadeias/ciclos de solvência e caixa insuficiente.
3. Avaliar no-ops do worker, tamanho de lote por bytes/tempo, roster em conjunto, índices/triggers e salto entre datas somente se o perfil os apontar. Saldo materializado exigiria migração, rebuild, reconciliação, recuperação e ledger como fonte de verdade. Não desativar constraints, fsync, durabilidade ou processamento de outros clubes para alcançar a meta.

**Critério de escolha:** comparar antes/depois na mesma máquina e cenário, com oráculos de identidade econômica, centavos, duas partidas por liquidação, ordem D02, caixa zero/insuficiente, cadeia/ciclo, evento/outbox/recibo, concorrência, rollback e `snapshot_v1`. A meta de 10 s precisa ser observada nos avanços anual e cruzado completos, inclusive primeiro avanço e efeitos confirmados. Até lá, TASK-024 segue `EM_ANDAMENTO`.
