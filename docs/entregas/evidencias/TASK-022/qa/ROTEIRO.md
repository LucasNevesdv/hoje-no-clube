# Roteiro independente de execução — TASK-022

**Estado:** scripts preparados; nenhuma execução ou resultado validado até a liberação do patch pelo coordenador. A matriz está em `matriz-planejada.md`.

1. Reservar uso exclusivo do cluster QA. Confirmar `system_identifier=7719575185206327136`, `127.0.0.1:5433`, owner `futebas_migrator`, marcadores `futebas:task-004:test` e `futebas:task-004:development`, versões de migrations e ausência de contas/saves/cópias inesperados. Capturar snapshot dos bancos originais 5432 somente leitura antes/depois. Nunca usar o `.env` original para comandos que escrevem.
2. Aplicar migrations novas apenas via `qa-run.ps1` ao QA; preparar/ativar catálogo oficial SHA `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987` no QA dev. Confirmar 96 países, 200 divisões, 3.326 clubes e 78.405 atletas.
3. Iniciar `& 'C:\Users\user\AppData\Local\FUTEBAS\diagnostico-pool-pc1\qa-run.ps1' npm run dev` em sessão própria; confirmar API `3000/healthz` e frontend `5173`. Num segundo terminal com o mesmo wrapper: `$env:QA22_BROWSER_APPROVED='1'`; `& 'C:\Users\user\AppData\Local\FUTEBAS\diagnostico-pool-pc1\qa-run.ps1' node node_modules/@playwright/test/cli.js test --config docs/entregas/evidencias/TASK-022/qa/browser.config.ts`. O spec confirma novamente o cluster, gera conta descartável e a remove; os nomes, credenciais e cookies não entram no relatório.
4. Para cada save financeiro descartável, fixar `$env:QA22_DB_TARGET='test'` (ou `dev` apenas se o caso ocorrer no navegador), `$env:QA22_SAVE_ID='<UUID QA>'` e `$env:QA22_CLUB_IDS='<id1>,<id2>'`. Rodar `& 'C:\Users\user\AppData\Local\FUTEBAS\diagnostico-pool-pc1\qa-run.ps1' node docs/entregas/evidencias/TASK-022/qa/finance-snapshot.mjs` após cada competência. Redirecionar JSON para arquivos `month-01.json` … `month-60.json` em pasta de evidências. O coletor usa transação `REPEATABLE READ READ ONLY`; confere soma zero e cobertura de outbox. Comparar o saldo derivado e a agenda com resultados HTTP/worker e cálculo independente dos contratos.
5. Exercitar 60 competências diferentes em carreiras anual e cruzada com o produtor e worker reais. Registrar contrato ativo, corte, obrigação, data, pagamento, inadimplência, valor e eventos em cada mês. Repetir meses selecionados sem efeito extra. Medir separadamente um mês completo do catálogo oficial para avaliar o volume de 78.405 atletas; não usar a amostra de clubes como prova de carga global.
6. Executar as suítes oficiais, incluindo E2E com base QA nova e reutilizada, apenas após a exclusividade e as portas de segurança. Relatar aprovados/falhos/pulados e duração real. Registrar cada defeito com ID, severidade, ambiente/SHA, passos, esperado, observado, SQL/HTTP/trace, correção e revalidação; não inferir sucesso de um teste não executado.

Antes da suíte completa, executar Q22-38/39/40 em saves QA separados: cópia íntegra com termos/cursor/obrigações, cópia adulterada em termo e cursor rejeitada pelo diagnóstico e save legado v2 com override ativo/liberado sem data. O mecanismo de geração da cópia e a forma de adulteração serão adaptados à API final de recuperação; nenhuma cópia original da porta 5432 será tocada.

## Dependências para liberar a execução

- Patch do desenvolvedor estável, incluindo schema de migrations 0025+ e interface do produtor recorrente.
- Acesso exclusivo ao cluster QA durante testes pesados; nenhum outro worker ou E2E simultâneo.
- Mecanismo de avanço controlado da data mundial no QA definido e documentado pelo desenvolvedor/coordenador. A TASK-024 ainda não implementa o relógio completo.
- Catálogo oficial ativo no QA dev para `npm run dev`; conta criada apenas pelo spec em banco descartável.
