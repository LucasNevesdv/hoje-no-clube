# TASK-029 R4 — Criação e abertura da carreira no PC T

Em 30/12/2026, o Chromium criou seis carreiras oficiais e reabriu as mesmas seis pela lista de jogos. O ensaio alternou três pares entre a R3 `3a6044e26d4b622648159bb9659f04cda7724375` e a candidata `f1452de6e777e53682280dba6c00bc701da1cd9a`. Todos usaram Eintracht Frankfurt, a data inicial de 01/07/2027 e o mesmo catálogo. A ordem física foi A1, B1, B2, A2, A3, B3. Os resultados receberam identificadores opacos até o encerramento dos quatro grupos.

O relógio monotônico do Chromium começou no clique confiável. Na criação, ele registrou o POST, a rota liberada após o estado `ready` e o primeiro quadro em que data, caixa e botão de avanço ficaram disponíveis. Na reabertura, ele começou em **Continuar jogo** após voltar à lista por uma nova navegação. A leitura PostgreSQL confirmou a mesma carreira, a data selecionada e `ready` com modelo `catalog_base_v2`. Houve seis respostas HTTP 201 e zero HTTP 5xx. [Amostras e pareamento](../f145-ciclo-carreira.json)

| Intervalo | R3, mínimo / mediana / máximo em ms | f1452de6, mínimo / mediana / máximo em ms |
| --- | ---: | ---: |
| POST de criação, início à resposta | 24,5 / 36,4 / 66,3 | 23,1 / 36,0 / 42,0 |
| Clique de criação à rota pronta | 1.271,6 / 1.312,0 / 2.549,6 | 1.256,6 / 1.308,0 / 1.308,5 |
| Clique de criação à central utilizável | 1.441,1 / 1.622,3 / 2.896,8 | 1.439,6 / 1.582,0 / 1.585,0 |
| Clique de reabertura à central utilizável | 138,2 / 147,9 / 153,1 | 114,4 / 129,8 / 210,5 |

A mediana caiu 40,3 ms na criação e 18,1 ms na reabertura. Em cada métrica, dois dos três pares melhoraram. A criação do terceiro par levou 140,9 ms a mais e a reabertura do segundo, 72,3 ms a mais. A amostra descreve as passagens observadas. O teto de 1.500 ms rege o avanço diário, enquanto este ensaio usa uma guarda técnica de 60 segundos para esperar a central.

Os registros anteriores da R3 e de `f1452de6` mediam o clique de avanço em carreiras já preparadas. Os logs do preparo registravam dias e revisões e o log HTTP registrava falhas. Como referência histórica, duas execuções da TASK-024 em 23/12/2026 no PC T registraram 1.394,1 e 1.382,2 ms até a rota de uma carreira nova, seguidos de 268,5 e 350,9 ms até o calendário utilizável. Elas usaram outra revisão e outro critério de prontidão. [Primeira execução histórica](../../../../TASK-024/estrutural-pc-t-2026-12-21/e2-normal-flow/2026-12-23T17-25-46-865Z-0a37745c/initial-calendar-readiness.json) e [segunda execução histórica](../../../../TASK-024/estrutural-pc-t-2026-12-21/e2-normal-flow/2026-12-23T17-26-32-458Z-a25febb3/initial-calendar-readiness.json)

## Reprodução

Use os dois checkouts limpos nos SHAs acima, com Node 26.14.0, dependências instaladas e Chromium do Playwright. Os clones QA 55457 e 55458 precisam do catálogo oficial, das migrations 0084 e 0087 respectivamente, dos papéis `futebas_app` e `futebas_migrator` e da identidade conferida. O contexto privado recebe a porta como argumento e disponibiliza `Confirm-Targets`, que verifica papéis, owner, marcador e identidade. Reserve a CPU e mantenha livres as portas locais de teste 4417, 4418, 5417 e 5418.

Execute em PowerShell. A pasta privada deve ficar fora dos três checkouts. O spec arquivado conserva os bytes executados com SHA-256 `C89AAF7F370805D974367A796D87C1FCCB2F666F8F1EFA0625A3FDE5D4A05AB2`. O reprodutor confere esse valor, instala uma cópia temporária no diretório de testes de cada checkout e remove apenas a cópia idêntica após o Playwright. Logs, alocação e resultados brutos ficam na pasta privada.

```powershell
$ErrorActionPreference = 'Stop'
$archive = 'C:/w/t029r3/docs/entregas/evidencias/TASK-029/r4/finance/ciclo-carreira-reproducao'
$privateRun = 'C:/w/t029r4-runs/lifecycle-repro'
New-Item -ItemType Directory -Path $privateRun | Out-Null
Copy-Item -LiteralPath "$archive/snapshot.spec.ts.txt" -Destination "$privateRun/task029-career-lifecycle.local.spec.ts"
Copy-Item -LiteralPath "$archive/run.ps1" -Destination "$privateRun/run.ps1"
Set-Location -LiteralPath $privateRun
& "$privateRun/run.ps1" -BaselineTree 'C:/w/t029r4-base' -CandidateTree 'C:/w/r4start' `
  -EvidenceTree 'C:/w/t029r3' -QaContext 'C:/w/t029r3-runs/ctx.ps1' -OutputDirectory $privateRun `
  -ReservationMarker 'C:/w/t029r4-runs/reserva-latencia' -RunId 'lifecycle-f145-repro'
```

[Runner](run.ps1) e [snapshot do spec](snapshot.spec.ts.txt)
