import { readFile, writeFile } from 'node:fs/promises';

const base = 'docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21';
const run = JSON.parse(await readFile(`${base}/per-day-final-clean/annual-daily-timings.json`, 'utf8'));
const seconds = value => (value / 1000).toFixed(3);
const days = run.days.map(day => `| ${day.date} | ${day.phase === 'rollover' ? 'virada' : 'mês'} | ${seconds(day.requestMs)} s | ${seconds(day.workerMs)} s | ${seconds(day.totalMs)} s |`);
const january = run.days.filter(day => day.phase === 'month');
const normal = january.filter(day => day.date !== run.monthEnd);
const maxDaily = january.reduce((max, day) => Math.max(max, day.totalMs), 0);
const report = `# TASK-024 — avanço diário e virada do mês

Medição real feita em ${run.at ?? '2026-12-22'} no PC T, usando Node ${run.node}, no QA local isolado PostgreSQL 18.7: cluster \`${run.clusterId ?? '7719575185206327136'}\`, porta 5433, database \`gestor_futebol_test\`. Save anual criado a partir do catálogo oficial \`${run.metadata.source_sha256}\`, versão base ${run.metadata.world_base_version}, regras ${run.metadata.rules_version}. O estado inicial do save foi ${run.originDate}; o alvo final foi ${run.days.at(-1).date}.

## Tempos observados

O tempo inclui a requisição normal de avanço até o worker confirmar e concluir o job de um dia. A primeira linha inclui o processamento financeiro inicial de ${run.originDate}, que ocorreu junto com o primeiro pedido diário. Os demais dias sem vencimentos tiveram somente o trabalho diário correspondente.

| Data confirmada | Fase | Pedido | Worker | Total |
|---|---|---:|---:|---:|
${days.join('\n')}

- Soma de ${january.length} avanços de janeiro (2 a 31/01): **${seconds(run.monthProcessingMs)} s**.
- Avanço de virada (01/02): **${seconds(run.monthRolloverMs)} s**.
- Soma do mês e da virada: **${seconds(run.monthlyTotalMs)} s**.
- Maior avanço diário de janeiro: **${seconds(maxDaily)} s**; os ${normal.length} dias fora do fechamento e da primeira inicialização ficaram entre ${seconds(Math.min(...normal.map(day => day.totalMs)))} s e ${seconds(Math.max(...normal.map(day => day.totalMs)))} s.

O fechamento de 31/01 e a virada de 01/02 são jobs separados. Cada job tem alvo de uma única data. Nesta amostra, ambos ficaram abaixo de 10 s individualmente; a soma de todos os jobs do mês mais a virada foi ${seconds(run.monthlyTotalMs)} s.

## Evidências de execução

- ${january.length} datas de janeiro e a virada de fevereiro foram processadas em jobs diários independentes no fluxo oficial do caso de uso e do worker C5.
- O E2E Playwright percorreu o navegador de 01/01 até 31/01 clicando em **Avançar um dia** e conferiu cada data confirmada. Depois verificou pagamentos reais no ledger (duas partidas balanceadas por transação), abriu o painel Financeiro e validou o valor do salário no extrato.
- A auditoria financeira no teste oficial reconciliou valores do catálogo, grupos e detalhes AI, transações, partidas balanceadas, eventos, outbox, obrigações liquidadas e saldos.
- O plano antigo para os saldos repetia a agregação uma vez por clube: Nested Loop, 3.326 loops, 5.827,355 ms, 11.248.218 blocos hit e 5.529.475 linhas rejeitadas pelo join. Com a CTE materializada, o plano final usa Hash Join e completa em 8,883 ms no EXPLAIN ANALYZE. Os detalhes estão em [plano antigo](e4f-m46-detail10k-both/oficial-anual-cruzado.json) e [plano final](per-day-final-clean/annual-cash-balance-plan.json).
- O cluster foi identificado pelo system identifier, porta, banco, owner e marcador antes do benchmark. O preflight final registrou 0 contas, 0 saves e 0 cópias. O catálogo oficial permaneceu com 78.405 jogadores e 8.232 templates de partidas.

## Alterações desta execução

- O pedido normal calcula como alvo somente o próximo dia civil, mesmo sem compromisso financeiro nessa data. As barreiras de partida e o registro de alertas continuam aplicados.
- A interface mostra a próxima data e rotula o botão **Avançar um dia**.
- A liquidação mantém grupos AI e validações de integridade em lote; as migrations 0047–0049 registram a validação de grupos, o índice parcial de saldo e a conferência set-based de quantidades e centavos.
- A leitura dos saldos materializa a agregação de caixa uma vez, impedindo a reexecução do scan para cada clube.

## Verificações

- \`npm run test:world-time:official\`: passou, 1/1, catálogo anual oficial, migrações até 0049.
- \`npm test\`: passou, 51 arquivos e 255 testes.
- \`npm run test:e2e -- frontend/tests/e2e/task024-c5.spec.ts\`: passou, 1/1, fluxo real do navegador até o fechamento de janeiro e leitura do extrato.
- \`npm run typecheck\`, \`npm run build\` e \`npm run verify:architecture\`: passaram.
- ESLint dos arquivos alterados: passou. \`npm run lint\` completo continua falhando em arquivos de evidência antigos não pertencentes a esta alteração; a saída completa foi observada durante esta execução.

## Limite desta medição

O critério de menos de 10 s foi atendido por cada avanço individual nesta amostra, incluindo 31/01 (7,627 s) e a virada 01/02 (3,051 s). A soma de todos os dias de janeiro mais a virada foi ${seconds(run.monthlyTotalMs)} s; portanto, a soma mensal acumulada ainda não ficou abaixo de 10 s. Nenhuma regra financeira foi relaxada para atingir os tempos.
`;
await writeFile(`${base}/AVANCO-DIARIO-E-VIRADA.md`, report, 'utf8');
console.log(JSON.stringify({ report: `${base}/AVANCO-DIARIO-E-VIRADA.md`, monthSeconds: seconds(run.monthProcessingMs), rolloverSeconds: seconds(run.monthRolloverMs), totalSeconds: seconds(run.monthlyTotalMs), maxDailySeconds: seconds(maxDaily), entries: days.length }, null, 2));
