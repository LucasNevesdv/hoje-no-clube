# TASK-030 — navegador preparado, execução pendente

Atualização: a preparação abaixo foi posteriormente executada em quatro casos aprovados no SHA `a7b4b2021c558b4af1ed81f29b377d7e566b55b0`. [Resultado, passagens preservadas e capturas](ui-a7/README.md). O texto restante conserva o checkpoint de preparação, não o estado atual da cobertura.

Os arquivos `frontend/tests/e2e/task030-players.spec.ts` e `backend/tests/qa/task030-browser-fixture.ts` preparam quatro cenários: `snapshot_v1` e `catalog_base_v2`, em desktop 1440 × 900 e Chromium móvel em paisagem 844 × 390 com toque. O fluxo passa por autenticação real, Meus jogos, Continuar jogo, clube, Elenco e táticas, busca e editor. A criação de conta reutiliza a aplicação normal de autenticação do helper existente; nenhum endpoint de signup inexistente foi simulado.

As fixtures de lesão e suspensão usam o store030 real em transação. A suspensão da liga é confrontada com a disponibilidade na copa pelo seletor existente e pela API autenticada. As tentativas de relacionar impedidos como titular e reserva precisam retornar especificamente `players_ineligible`, com a identidade e o motivo corretos, mantendo o estado SQL. O cenário verifica reload, reabertura, segunda aba, avanço real do worker e recuperação por efeito QA declarado. Não representa publicação oficial da TASK-032.

A seleção do modelo legado usa um trigger de teste limitado ao UUID da conta sintética e removido imediatamente após a criação. Isso evita a corrida com o worker antes da inicialização do snapshot. A limpeza do helper comum limita-se às contas que ele criou; nenhum catálogo original ou save pessoal é removido.

O cluster novo reservado para essa execução futura é o 55477: identificador `7725105350507342928`, PostgreSQL 18.7, diretório `C:/w/t030-runs/pg55477/data`, inicialmente zero contas e zero saves. As 90 migrations em LF foram conferidas contra os dois registros. O contexto privado é `C:/w/t030-runs/ctx55477.ps1`; Confirm-Targets deve passar antes da execução, a partir da candidata sem `.env`. Os guardas do helper exigem as cinco URLs no mesmo host/porta e o identificador esperado. [Preflight](pg55477-preflight.json).

**Não executado no navegador nesta preparação.** ESLint dos arquivos e typecheck passaram; isso não comprova os cenários funcionais. A execução aguarda estabilização do loader e autorização de início. Usar `npm run test:e2e -- task030-players.spec.ts` no contexto isolado, nunca diretamente no checkout principal com ambiente pessoal.
