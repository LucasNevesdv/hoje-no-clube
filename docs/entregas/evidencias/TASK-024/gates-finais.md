# TASK-024 — gates locais finais no PC T

Data: 16/12/2026. Comandos executados pelo coordenador em `C:\Pj\FUTEBAS`, branch `homologação`. Escritas de testes ocorreram exclusivamente no PostgreSQL QA 5433 por `qa-run.ps1`, que verifica `system_identifier` e marcador antes de injetar as URLs; nenhum comando de teste completo usou os bancos originais 5432.

| Gate | Resultado |
| --- | --- |
| `npm run lint` | exit 0 |
| `npm run typecheck` | exit 0 |
| `npm run verify:architecture` | exit 0 |
| `npm run build` | exit 0, backend e Vite frontend |
| `git diff --check` | exit 0 |
| `qa-run.ps1 npm test` | exit 0, 37/37 arquivos, 219/219 testes, 138,84 s |
| `qa-run.ps1 npm run test:e2e` | exit 0, Chromium 18/18, 2,7 min |
| `qa-run.ps1 npm run test:world-time:official` | exit 0, 1/1, 616,65 s incluindo limpeza; [resultado](oficial-anual-cruzado.json) |

Logs integrais dos três comandos longos permanecem locais no PC T em `AppData\Local\FUTEBAS\diagnostico-pool-pc1`, fora do Git. Seus SHA-256 são, respectivamente, `742708D719E57CD5D1EAC75B495FFB87D287ED39CFD3964BFD9336C0DAE66495`, `92E94487630A635910B120386BBB9E5E76A0F3746E6909FE15C95AAF49C26EA0` e `780CC0915C6278506BACC2D1C6793E692EE6CCDA788CC99386105B39445CDB50`. Os arquivos `.exit` correspondentes contêm `0`.

O postflight do QA test após as três suítes confirmou 29 migrations, zero contas/saves/cópias/sessões, fixture ativa, catálogo oficial 78.405 atletas/8.232 partidas e base preparada. Os [pré](original-pre-migrate.json)/[pós](original-post-migrate.json) dos originais 5432 e os [pré](qa-before-dev-migrate.json)/[pós](qa-after-dev-migrate.json) do QA dev documentam apenas a aplicação incremental das migrations 0028 e 0029, sem alteração dos dados preservados.

As primeiras rodadas com falha e os retestes causais estão separados no [relatório](../../TASK-024.md), na [matriz](matriz-qa.md) e no [parecer](parecer-revisor.md). O [workflow #62 do commit de produto](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/49842302222) concluiu `success`, inclusive suíte, E2E e build. O commit documental de fechamento terá sua própria execução de CI conferida antes da entrega.

O [relatório de 17/12/2026](retomada-2026-12-17.md) registra os testes independentes das duas correções. A CI #63 passou para o fechamento documental anterior; não inclui os ajustes locais.
