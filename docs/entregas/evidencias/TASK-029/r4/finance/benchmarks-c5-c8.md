# TASK-029 R4 — Reteste de julho, janeiro e dia populoso

Todos os tempos abaixo vão do clique Chromium até data, caixa, prévias, comando disponível e, no braço esportivo, commit e releitura da projeção QA. Foram feitos na mesma máquina com a CPU reservada. Os ensaios C5 e C6 históricos usaram coortes equivalentes e sequenciais.

| SHA e condição | Passagens | Fechamento com dez jogos em ms | Acima de 1.500 |
| --- | ---: | --- | ---: |
| `95d665d`, projeção TS | 3 | 1.385,2 / 1.524,6 / 2.055,5 | 2 |
| `ee1106c`, projeção TS | 5 | 1.176,3 / 1.278,5 / 2.146,5 | 1 |
| `ee1106c`, projeção compilada | 5 | 1.128,7 / 1.268,8 / 1.522,1 | 1 |
| `8b50eed`, projeção compilada | 5 | 1.131,1 / 1.222,2 / 1.680,1 | 1 |
| `a562e22`, piloto compilado frio | 1 | 1.669,3 | 1 |
| `45cd915`, piloto compilado frio | 1 | 1.040,5 | 0 |

As três colunas de tempo são mínimo, mediana e máximo. No `ee1106c` compilado, a primeira passagem reduziu o arranque esportivo de 969,8 para 271,3 ms e a projeção de 1.421,5 para 508,2 ms, comparada à mesma produção com executor TS. Na passagem fria de `8b50eed`, a notificação chegou 2 ms após a aceitação, enquanto uma etapa recorrente ocupava 233 ms dos 253 ms até a transação. No piloto `45cd915`, a fila durou 13 ms, a transação 872,4 ms e a projeção 557,3 ms, dos quais 366,8 de arranque no clique. A única amostra de `45cd915` cumpre o teto e precisa de confirmação em série.

[C5 TS](c5-julho-carga.json), [C6 TS](c6-julho-carga.json), [C6 compilado](c6-julho-compilado.json), [8b compilado](8b-julho-compilado.json), [piloto C8](c8-julho-frio.json) e [piloto 45](45-julho-frio.json)

## Controle financeiro, reabertura e dados confirmados

Na C6 sem sobreposição, cinco fechamentos cruzados levaram 1.128,1 / 1.230,4 / 1.590,8 ms. Os cinco anuais levaram 1.206,5 / 1.487,8 / 1.753,1 ms e a virada anual com releitura após reabrir levou 253,8 / 267,3 / 385,7 ms. O maior dia oficial anual verificado, 27/01, teve dez jogos e completou com reabertura em 634,4 ms. O subprocesso esportivo compilado foi iniciado no clique e seu arranque de 392,9 ms está dentro desse tempo. [Controle cruzado](c6-julho-controle.json), [anual](c6-anual.json) e [nativo](c6-nativo.json)

Nos braços C6 cruzado de controle, TS e compilado, cruzado sob estresse e anual de controle, cinco carreiras por braço foram comparadas à R3. Cada carreira teve equivalência estrita dos fatos dos 3.326 clubes, do conteúdo e da ordem dos 637 recibos e das 3.326 aberturas materializadas com seus valores, fontes e referências. O relógio do navegador retornou zero HTTP 5xx. [Oráculo C6](c6-oraculo-completo.json)

Na prova dirigida em `a562e22`, o contrato vigente de um funcionário da IA foi dividido na véspera do fechamento. O controle pagou 3.100 centavos. A carreira alterada pagou 3.300 centavos, relativos a 29 dias a 100 centavos mais dois a 200 centavos. A diferença de 200 centavos apareceu no caixa do clube, com os outros 3.324 lançamentos da IA idênticos. O navegador avançou e o PostgreSQL confirmou as duas vigências e suas épocas de entrada. [Véspera](c8-vespera-folha.json)

O reprodutor `backend/tests/qa/match-simulation-r4-eve-salary.mjs` aceita `prepare` e `check`, seguidos do manifesto privado de duas carreiras em 30/07, o plano local e o SHA. Entre as duas ações, o spec de relógio avança o fechamento e a virada pelo Chromium. A captura `check` exige 01/08 confirmado em ambos os saves e usa SQL somente leitura.

## Dia populoso no mesmo clique

| Cenário | C6 TS | 8b compilado | Fora do limite em 8b |
| --- | --- | --- | ---: |
| Comum com 500 | 517,2 / 545,4 / 1.093,0 | 446,9 / 519,7 / 890,8 | 0 de 5 |
| Comum com 1.663 | 1.465,7 / 1.530,9 / 1.665,3 | 1.353,1 / 1.388,1 / 1.566,0 | 1 de 5 |
| Fechamento com 500 | 1.308,1 / 1.378,0 / 1.410,6 | 1.179,9 / 1.281,4 / 1.408,8 | 0 de 5 |

O primeiro clique destas séries de estresse iniciou o subprocesso para 500 partidas. Os lotes de 1.663 da tabela pegaram o mesmo subprocesso já ativo. Entre C6 TS e 8b compilado, o preparo sintético mediano de 1.663 caiu de 206,3 para 154,5 ms e o tempo acumulado do motor caiu de 1.068,3 para 700,9 ms. A comparação muda a fixture, o motor e o runtime. Ela descreve a decomposição observada. A prova da fixture separada verificou o mesmo conteúdo serializado e as mesmas saídas em casos amostrais.

Em séries com 1.663 como primeira ação, o frio compilado levou 2.279,2 ms em `8b50eed` e 1.937,2 ms em `45cd915`. O arranque foi de 377,4 e 411,6 ms. O preparo no processo caiu de 202,7 para 65,3 ms. Em `45cd915`, a projeção confirmou o commit em 1.472,9 ms no relógio do subprocesso e a releitura levou 25,0 ms. A central do jogo ficou pronta em 352,1 ms no navegador e a projeção permaneceu no caminho final. [C6 populoso](c6-populoso.json), [8b populoso](8b-populoso.json), [8b frio](8b-frio-1663.json) e [45 frio](45-frio1663.json)

Em `8d36f59`, o primeiro clique com 1.663 partidas levou 1.895,4 ms, 395,4 ms acima do teto. A central ficou pronta em 348,5 ms. O processo compilado foi iniciado no clique e ficou disponível após 216,7 ms. No relógio interno da projeção, o preparo levou 84,9 ms, o vínculo da autorização ficou pronto em 601,2 ms, o manifesto em 647,8 ms e a primeira escrita ocorreu em 769,3 ms. O commit foi confirmado em 1.610,2 ms e a projeção releu os resultados em 33,9 ms. Os 52 blocos tiveram atestado válido e a releitura retornou a mesma impressão de 1.663 partidas, 3.326 clubes e 4.960 gols observada em `45cd915`. Houve zero HTTP 5xx. [8d frio](8d-frio-1663.json)

### Integridade da projeção em `8d36f59`

Três execuções focalizadas passaram no PostgreSQL 18.7 do QA 55450. O gate confirmou o cluster `futebas_t029r3qa55450`, zero contas e saves de produto e `fsync`, `synchronous_commit` e `full_page_writes` ativos. Cada execução incluiu concorrência, transação de bloco, retomada em novo processo e reabertura após perda da resposta.

| Execução | Resultado observado |
| --- | --- |
| `witness-faults` | Pacote adulterado, revisão, origem e ordem incorretas foram recusados. O clone íntegro percorreu o decoder. O pacote testemunhado percorreu a verificação autenticada. Gravador lento e falha tardia mantiveram a projeção invisível até a publicação. O worker interrompido retomou com os mesmos bytes. |
| `authority-faults` | Cinco casos de atleta intruso, semente incorreta ou ausência de autoridade foram recusados, todos com zero linhas preparadas e publicadas. O replay autorizado confirmou uma partida. |
| `version-faults` | A tentativa de injetar atletas pelo envelope de versões foi recusada antes de preparar linhas. O pacote válido confirmou uma partida sem atletas injetados. |

O reprodutor `backend/tests/qa/match-simulation-r3-qa-publication.ts` recebe `55450 futebas_t029r3qa55450` seguidos do modo da tabela, com as conexões de QA verificadas previamente. [Testemunho](8d-witness-faults.json), [autoridade](8d-authority-faults.json) e [versões](8d-version-faults.json)

## Reprodução pareada

`backend/tests/qa/run-r4-finance-pairs.ps1` aceita `Prepare`, `Measure` e `Audit`. Use o mesmo `-Series` nas três ações. `-Calendar` separa `anual`, `cruzado-controle` e `cruzado-carga`. Informe os checkouts e o SHA real, o contexto local já verificado e uma pasta de saída fora de ambos os worktrees. Para o cruzado com carga, informe também `-SourceManifest` e configure as credenciais da projeção QA antes de chamar a rotina. `-CompiledProjection` usa o mesmo runtime para os braços com projeção. Quando a candidata congelada tiver outro SHA, `-PreparedCandidateSha` autoriza reutilizar apenas os estados com a foto inicial novamente conferida.

A sequência é A1, B1, B2, A2, A3, B3, B4, A4, A5, B5. A coluna `trial` preserva a posição no processo local do navegador. `projectionSeedIndex` une as mesmas entradas esportivas de cada par. `Audit` compara as três capturas em SQL somente leitura. [Planos de ordem e entradas verificadas](pares-financeiros-preparados.json)
