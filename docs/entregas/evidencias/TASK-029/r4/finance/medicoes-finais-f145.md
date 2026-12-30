# TASK-029 R4 — Desempenho e integridade no commit f1452de6

O QA registrou 131 cliques no Chromium no PC T, com zero HTTP 5xx e todos os cliques da candidata dentro do teto de seus cenários. O pior clique combinado foi 1.314,0 ms no dia frio com 1.663 partidas. O relógio começa no clique e termina quando a central mostra data e caixa coerentes, o comando volta a ficar disponível e a projeção, quando presente, confirma o commit e relê os resultados. As verificações com recarga da página foram executadas depois do clique medido.

O avanço do calendário e o financeiro rodaram no fluxo normal da carreira. Os jogos foram processados no mesmo intervalo pelo motor e publicados numa projeção PostgreSQL de QA. O calendário oficial usado como fonte foi consultado em modo somente leitura. A carga sintética exercitou o motor com os 3.326 clubes. Em ambos os braços, o ambiente usou Node 26.14.0 e PostgreSQL 18.7. O cluster R3 em 55457 tinha 84 migrations, o da candidata em 55458 tinha 87 e a projeção esportiva em 55450 usou commits síncronos. Os manifestos de acesso ficaram fora do Git.

## Fechamentos com entradas equivalentes

A matriz comparou `3a6044e` e `f1452de6` em 15 pares de carreiras novas, com cinco pares por cenário. Os dados iniciais foram reconferidos antes dos relógios. A ordem física foi A1, B1, B2, A2, A3, B3, B4, A4, A5, B5. Os tempos estão em milissegundos, na ordem mínimo, mediana e máximo.

| Cenário | R3 | f1452de6 | Acima do teto na candidata |
| --- | ---: | ---: | ---: |
| Fechamento anual isolado | 2.770,0 / 2.992,7 / 3.219,9 | 853,6 / 976,9 / 1.071,5 | 0/5 acima de 5.000 |
| Fechamento cruzado isolado | 2.725,9 / 2.987,0 / 3.034,7 | 875,7 / 1.011,1 / 1.167,2 | 0/5 acima de 5.000 |
| Fechamento cruzado e dez jogos | 2.462,4 / 2.763,4 / 3.377,2 | 1.007,4 / 1.143,6 / 1.253,6 | 0/5 acima de 1.500 |

No combinado pareado, a projeção dos dez jogos ficou pronta entre 252,1 e 601,3 ms. Três cliques da candidata iniciaram o subprocesso durante o avanço e dois usaram um subprocesso iniciado antes. O pior dia comum sem carga esportiva foi 330,8 ms. Os máximos da virada foram 258,8 ms no anual, 290,9 ms no cruzado isolado e 532,6 ms na virada cruzada com dez jogos. A recarga validou a data e o caixa em cada carreira.

[Anual pareado](f145-pares-anual.json), [cruzado isolado pareado](f145-pares-cruzado-controle.json) e [cruzado pareado com carga](f145-pares-cruzado-carga.json)

## Estresse, maior dia nativo e repetição de julho

Nos casos frios identificados abaixo, o subprocesso esportivo foi criado durante o clique. Na série com cinco cliques por classe, o primeiro avanço com 500 partidas iniciou o subprocesso. Os dias de 1.663 partidas dessa série usaram o mesmo subprocesso já ativo. O ensaio frio de 1.663 foi medido em execução separada.

| Cenário | Mínimo / mediana / máximo em ms | Acima de 1.500 |
| --- | ---: | ---: |
| Dia comum com 500 partidas, primeiro clique frio | 337,1 / 341,5 / 673,4 | 0/5 |
| Dia comum com 1.663 partidas, processo ativo | 931,6 / 1.018,3 / 1.114,2 | 0/5 |
| Dia comum com 1.663 partidas, arranque frio | 1.314,0 | 0/1 |
| Fechamento com 500 partidas | 997,7 / 1.019,7 / 1.300,2 | 0/5 |
| Maior dia nativo anual, dez jogos em 27/01 | 525,4 | 0/1 |
| Fechamento cruzado com dez jogos, coorte adicional | 996,3 / 1.026,9 / 1.277,2 | 0/5 |

No frio de 1.663 jogos, a central ficou pronta em 380,2 ms. A leitura da projeção confirmou as 1.663 partidas de 3.326 clubes e a mesma impressão do ensaio anterior. No maior dia nativo anual, a central ficou pronta em 313,7 ms, a projeção concluiu dez partidas da IA e a recarga confirmou data e caixa. Na coorte adicional de julho, cada índice de semente produziu a mesma impressão esportiva do `2f44584`.

[Estresse](f145-populoso.json), [frio de 1.663](f145-frio1663.json), [dia nativo](f145-nativo.json) e [coorte adicional de julho](f145-julho.json)

## Integridade financeira e da projeção

Os nove oráculos da matriz confirmaram, em 15/15 pares, igualdade dos fatos financeiros de 3.326 clubes, do conteúdo e da ordem dos 637 recibos e do valor, origem e referência das 3.326 aberturas materializadas por carreira. A coorte adicional de julho confirmou a mesma equivalência contra as cinco execuções equivalentes da R3. [Oráculo adicional de julho](f145-julho-oraculo.json)

A alteração salarial na véspera foi repetida em duas novas carreiras de QA. O controle pagou 3.100 centavos e a carreira alterada pagou 3.300, com diferença de −200 no caixa e 3.324 lançamentos da IA iguais. O Chromium completou quatro avanços até a virada, com máximo de 1.182,8 ms e zero HTTP 5xx. O PostgreSQL confirmou as vigências e as épocas 1 e 3. [Véspera financeira](f145-vespera-folha.json) e [cliques de véspera](f145-vespera-relogio.json)

Os três controles `witness-faults`, `authority-faults` e `version-faults` passaram no PostgreSQL real do QA. As contraprovas recusaram adulteração de bytes, origem, versão, ordem, semente e elenco antes de confirmar efeitos. O gravador lento, a queda e a retomada preservaram a invisibilidade de uma projeção parcial e evitaram efeitos duplicados. [Testemunho](f145-witness-faults.json), [autoridade](f145-authority-faults.json) e [versões](f145-version-faults.json)

Para reproduzir os pares, `backend/tests/qa/run-r4-finance-pairs.ps1` recebe `Prepare`, `Measure` e `Audit` com a mesma `-Series` e o calendário `anual`, `cruzado-controle` ou `cruzado-carga`. O runner aceita os checkouts congelados, o contexto isolado e o diretório local de artefatos. O manifesto esportivo é exigido para o cruzado com carga.

A criação real e a abertura da carreira foram medidas em uma rodada complementar de três pares. A mediana até a central utilizável foi de 1.622,3 para 1.582,0 ms na criação e de 147,9 para 129,8 ms na reabertura. [Medições do ciclo da carreira e reprodução](ciclo-carreira-reproducao/README.md)
