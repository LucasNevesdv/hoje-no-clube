# TASK-029 R4 — Regressão de preparo da folha no CI

O preparo oficial do Browser E2E bloqueou em `refresh_catalog_monthly_payroll` nas execuções 52742372682 e 52743601737. A correção foi verificada no commit `b786833d4a7ac9dd17b3f8c627edc5005d89776d` em PostgreSQL 18.7 no PC T. As provas usaram clusters QA de identidade verificada em 55467, 55470 e 55471. Os controles do avanço usaram 55458 e a projeção em 55450. [CI 2f](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52742372682) · [CI f145](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52743601737)

## Reprodução e correção

O roteiro de escudos prepara a fixture pequena antes de importar o catálogo oficial. Nesse estado, o servidor tinha estatísticas de cinco jogadores e três clubes nas relações da folha. A chamada original da 0087 permanecia ativa após aproximadamente 42 segundos, com a sessão em CPU, sem espera registrada no PostgreSQL. Na repetição controlada, o plano estimou um jogador e escolheu `Nested Loop`. A função real foi cancelada por `statement_timeout` em 8.004,0 ms. Com as estatísticas das três fontes atualizadas na mesma transação, o plano estimou 78.339 jogadores e usou `Hash Join`. A mesma função terminou em 223,5 ms após o `ANALYZE`. O oráculo independente confirmou todos os 3.326 clubes, 78.348 vínculos e 568.541.245.000 centavos. [Contraprova e planos](contraprova-preparo-0087.json)

| Prova na candidata | Tempo observado | Resultado |
| --- | ---: | --- |
| Browser E2E de escudos, base oficial nova | 6.053 ms de preparo | 1/1 aprovados, 78.405 atletas, zero 5xx |
| Browser E2E de escudos, base oficial reutilizada | 137 ms de preparo | 1/1 aprovados, zero 5xx |
| Reuso após invalidar a época | 396,0 ms de preparo | A cobertura válida caiu a zero. A reconstrução refletiu +100 centavos e o restabelecimento recuperou o mesmo digest |
| Upgrade incremental de 0084 até 0088 | 4.291,3 ms no total, 217,2 ms na 0087 | As quatro migrations foram confirmadas no registro |

O Browser completo levou 104,5 s na primeira passagem e 43,9 s na reutilizada. Correu apenas `TASK-017.1: escudos oficiais`. O reuso invalidado foi provocado em uma ocorrência da base descartável de Browser e restaurado após a verificação. [Browser novo e reuso](browser-fresco-e-reuso.json) · [Reuso invalidado e planos](reuso-epoca-invalidada.json)

Na contraprova de upgrade, o banco 55471 recebeu o catálogo e a base do mundo ainda na 0084. O caminho histórico estimou um jogador com `Nested Loop` e a 0087 foi cancelada em 8.020,9 ms. O rollback preservou a 0084. O upgrade corrigido no mesmo banco estimou 46.082 jogadores por worker no nó paralelo com `Hash Join`. Após o commit, o oráculo confirmou zero diferenças e o mesmo digest `2a48b1946df9879cbcd3e0074603f6d7` do preparo novo. [Upgrade original](upgrade-original-0084-0087.json) · [Upgrade corrigido](upgrade-corrigido-0084-0088.json) · [Oráculo do upgrade](upgrade-oraculo.json)

## Controles focais do avanço

| Clique após aplicar a 0088 no QA 55458 | Tempo de navegador |
| --- | ---: |
| Dia comum | 337,8 ms |
| Fechamento e dez jogos da IA | 1.439,5 ms |
| Virada e dez jogos da IA | 547,8 ms |
| Dia frio com 1.663 jogos sintéticos | 1.376,9 ms |

Os quatro cliques retornaram HTTP 202 e zero HTTP 5xx. Os resultados dos dez jogos e dos 1.663 jogos tiveram os mesmos digests de `f1452de6` com as mesmas sementes. A confirmação durável e a releitura da projeção entraram no relógio combinado. O inventário de saves e do catálogo foi conferido imediatamente antes e depois da migração incremental do QA. [Julho focal](relogio-julho-focal.json) · [Dia frio focal](relogio-frio1663-focal.json)

### Cinco pares após reconstrução na própria 55458

No controle inicial, a 0088 foi aplicada e a projeção existente continuava válida na época implícita 0. Na rodada complementar, introduzimos a época derivada 1 na base QA e reconstruímos a projeção em 255,9 ms numa única transação. O `analyze_count` das três relações passou de 0 para 1. A cobertura passou de zero linhas atuais durante a invalidação para 3.326 ao reconstruir. Os digests das fontes, dos saves e da folha, os 78.348 vínculos e os 568.541.245.000 centavos foram conferidos antes e depois. [Reconstrução e estatísticas](epoch-rebuild-55458.json)

As cinco carreiras novas foram pareadas às da `f1452de6` pelo estado inicial e pela semente. As duas coortes foram executadas em momentos distintos no PC T. Os digests dos dez jogos, os fatos financeiros, a ordem e conteúdo dos 637 recibos, os 497 eventos e as 3.326 aberturas de cada carreira coincidiram. Foram 15 cliques e zero HTTP 5xx. [Amostras, fases e oráculos](relogio-cinco-pares.json)

| Fechamento com dez jogos | Mínimo / mediana / máximo em ms | Acima de 1.500 ms |
| --- | ---: | ---: |
| f1452de6 | 996,3 / 1.026,9 / 1.277,2 | 0/5 |
| b786833 com época reconstruída | 894,5 / 1.010,5 / 1.548,3 | 1/5 |

A mediana dos deltas pareados foi de −90,7 ms. O intervalo de 95% por reamostragem exata dos cinco pares foi de −129,9 a +271,1 ms. A primeira passagem fria ultrapassou o teto em 48,3 ms, com a central em 1.548,3 ms e a projeção esportiva em 701,7 ms. A transação financeira levou 1.400,7 ms, com 290,4 ms de leitura, 155,8 ms de cálculo, 831,8 ms de escrita e 81,9 ms de commit. As outras quatro passagens ficaram entre 894,5 e 1.127,3 ms.

Na passagem fria, o SQL de escrita dos 3.325 lançamentos da IA consumiu 437,6 ms, contra 214,4 ms na passagem equivalente de `f1452de6`. O volume de linhas, as 14 consultas do gravador e os 3.252.810 bytes serializados coincidiram. O PostgreSQL registrou início de checkpoint periódico às 09:42:04,457 (UTC−03) e a transação medida começou às 09:42:09,574. A proximidade temporal é uma hipótese de interferência para investigar. O pico permanece registrado como violação do teto.

## Comandos de reprodução

Use os checkouts sem `.env` dos commits R3 `3a6044e`, base da regressão `f1452de6` e correção `b786833`. O contexto privado de cada porta deve implementar `Confirm-Targets`, verificar identificador e diretório do cluster, marcador, owner e papéis. Use a conta migradora no banco de teste, PostgreSQL 18.7, dependências instaladas e o Chromium do Playwright. Copie os arquivos `.txt` para a pasta privada de execução, retirando apenas o sufixo `.txt`. O arquivo de saída de cada ensaio recebe um nome novo. As bases de origem e os arquivos brutos ficam fora do Git.

### Preparo original e upgrade em QA descartável

```powershell
$qa = 'C:/w/t029r4-runs'
Set-Location 'C:/w/r4start'
. "$qa/ctx-payroll-55467.ps1" 55467
Confirm-Targets
$cluster = (Get-Content "$qa/pg55467/id" -Raw).Trim()
node --import tsx "$qa/payroll-study.mts" baseline 55467 $cluster "$qa/repro-baseline.json"

Set-Location 'C:/w/t029r4-base'
. "$qa/ctx-payroll-55471.ps1" 55471
Confirm-Targets
$cluster = (Get-Content "$qa/pg55471/id" -Raw).Trim()
node --import tsx "$qa/payroll-study.mts" upgrade-seed 55471 $cluster "$qa/repro-upgrade-seed.json"
Set-Location 'C:/w/r4start'
node --import tsx "$qa/payroll-upgrade.mts" baseline $cluster "$qa/repro-upgrade-original.json"
Set-Location 'C:/w/r4pgb'
node --import tsx "$qa/payroll-upgrade.mts" candidate $cluster "$qa/repro-upgrade-corrigido.json"
node --import tsx "$qa/payroll-study.mts" verify 55471 $cluster "$qa/repro-upgrade-oraculo.json"
```

### Browser E2E novo, reutilizado e reuso com época invalidada

A bancada 55470 parte de um cluster QA novo, provisionado e migrado pelo CLI. Para manter a contraprova de estatísticas pequenas, desligue o analyze automático somente nas três tabelas da bancada antes da importação. A 0088 executa o `ANALYZE` durante a reconstrução. Rode o mesmo teste duas vezes com arquivos de log HTTP distintos para preservar as fases nova e reutilizada.

```powershell
Set-Location 'C:/w/r4pgb'
. "$qa/ctx-payroll-55470.ps1" 55470
Confirm-Targets
node --import tsx backend/scripts/database-cli.ts test
$psql = 'C:/Program Files/PostgreSQL/18/bin/psql.exe'
& $psql -h 127.0.0.1 -p 55470 -U futebas_migrator -d gestor_futebol_test -X -w -v ON_ERROR_STOP=1 `
  -c 'ALTER TABLE catalog_world_player_base SET (autovacuum_enabled=false); ALTER TABLE catalog_initial_player_salary SET (autovacuum_enabled=false); ALTER TABLE catalog_clubs SET (autovacuum_enabled=false);'
$env:E2E_API_PORT = '4420'
$env:E2E_WEB_PORT = '5420'
$env:E2E_USE_OFFICIAL_CATALOG = '0'
$env:E2E_RETAIN_TEST_ACCOUNTS = '1'
foreach ($phase in 'fresh','reused') {
  $env:FUTEBAS_E2E_HTTP_LOG = "$qa/repro-browser-$phase-http.ndjson"
  npm.cmd run test:e2e -- saves.spec.ts --grep 'TASK-017.1: escudos oficiais' --output "$qa/repro-browser-$phase"
}
$cluster = (Get-Content "$qa/pg55470/id" -Raw).Trim()
node --import tsx "$qa/payroll-study.mts" reuse-stale 55470 $cluster "$qa/repro-reuso-invalidado.json"
```

Para os relógios, use a 55458 e o sink 55450 de QA, com a CPU reservada. `payroll-r4-controls.ps1` verifica os destinos, aplica a migração incremental, cria as carreiras exclusivas e invoca o relógio Chromium já versionado. Os manifestos de leitura oficial e as credenciais privadas são fornecidos pelo mesmo contexto de QA usado no R4.

Para a coorte seguinte, `payroll-epoch-clocks.ps1` chama `payroll-epoch-55458.mts` para atualizar a época derivada na 55458, verificar as três estatísticas e comparar os digests das fontes. Em seguida, o runner cria cinco carreiras novas e é o único processo de benchmark na janela. Ele usa os manifestos e as capturas pareadas de `f1452de6` no diretório privado do R4 para validar entradas, fatos, recibos e aberturas.

[Preparação, oráculo e reuso](payroll-study.mts.txt) · [Upgrade](payroll-upgrade.mts.txt) · [Relógios focais](payroll-r4-controls.ps1.txt) · [Reconstrução controlada da época](payroll-epoch-55458.mts.txt) · [Relógios após reconstrução](payroll-epoch-clocks.ps1.txt)
