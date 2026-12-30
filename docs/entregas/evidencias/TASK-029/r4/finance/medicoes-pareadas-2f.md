# TASK-029 R4 — Quinze pares no Chromium

A matriz comparou a R3 `3a6044e` à candidata `2f44584`, com cinco pares em cada cenário. Foram 30 carreiras de QA, 90 cliques e zero HTTP 5xx. No PC T, a API R3 usou o PostgreSQL 18.7 na porta 55457 com 84 migrations e a candidata usou a porta 55458 com 87. O manifesto esportivo oficial foi lido em transação somente leitura da porta 55458. As duas versões gravaram os resultados esportivos paralelos na projeção da porta 55450, com `fsync`, `synchronous_commit` e `full_page_writes` ativos.

Cada grupo seguiu a ordem A1, B1, B2, A2, A3, B3, B4, A4, A5, B5. O SHA de cada checkout e os fatos iniciais dos 3.326 clubes por carreira foram reconferidos antes da execução. O relógio foi do clique confiável ao retorno do botão com data, caixa e prévias atualizados, incluindo commit e releitura da projeção quando executada. Após a virada, a página foi recarregada e reconfirmou data e caixa. O JSON registra quais subprocessos iniciaram no clique e o tempo de arranque. R3 usa motor V2 e R4 usa V3. Os braços com jogos usaram as mesmas entradas de agenda e índices de semente por par.

## Latência

Tempos em milissegundos na ordem mínimo, mediana e máximo.

| Cenário | R3 | 2f44584 | Acima do teto na candidata |
| --- | ---: | ---: | ---: |
| Fechamento anual sem jogos | 2.675,2 / 3.304,9 / 3.320,8 | 974,0 / 1.114,6 / 1.388,5 | 0/5 acima de 5.000 |
| Fechamento cruzado sem jogos | 2.777,1 / 3.040,3 / 3.094,5 | 1.136,6 / 1.163,6 / 1.315,3 | 0/5 acima de 5.000 |
| Fechamento cruzado com dez jogos em paralelo | 2.795,7 / 3.028,4 / 3.874,3 | 1.160,9 / 1.440,2 / 1.560,7 | 1/5 acima de 1.500 |
| Dia comum anual | 319,6 / 378,5 / 488,3 | 251,9 / 277,8 / 285,1 | 0/5 acima de 1.500 |
| Dia comum cruzado sem jogos | 394,0 / 441,1 / 604,5 | 296,4 / 316,0 / 383,5 | 0/5 acima de 1.500 |
| Dia comum da coorte cruzada combinada | 403,3 / 458,3 / 508,9 | 285,4 / 336,8 / 400,2 | 0/5 acima de 1.500 |
| Virada anual sem jogos | 367,6 / 397,0 / 530,2 | 257,4 / 259,9 / 272,6 | 0/5 acima de 1.500 |
| Virada cruzada sem jogos | 277,2 / 398,8 / 423,3 | 274,4 / 276,5 / 318,8 | 0/5 acima de 1.500 |
| Virada cruzada com dez jogos em paralelo | 313,7 / 626,8 / 638,5 | 290,9 / 490,8 / 679,2 | 0/5 acima de 1.500 |

[Anual](2f-pares-anual.json), [cruzado sem carga](2f-pares-cruzado-controle.json) e [cruzado com carga](2f-pares-cruzado-carga.json)

Na candidata, os dez jogos paralelos ao fechamento ficaram prontos em 246,8 / 505,1 / 576,7 ms do clique. A central financeira determinou o tempo total em cinco de cinco cliques desse fechamento. Na passagem de 1.560,7 ms, a transação levou 1.317,1 ms, incluindo 271,1 ms de leitura, 259,9 ms de cálculo, 622,4 ms de escrita e 125,0 ms de commit. Os maiores itens da escrita foram 312,1 ms para lançamentos diários da IA e 144,4 ms para aberturas. A quinta passagem ficou a 0,4 ms do teto.

## Igualdade financeira e integridade

Os nove oráculos em PostgreSQL somente leitura confirmaram fatos financeiros, recibos e aberturas nos 15 pares. Cada braço preservou os valores dos 3.326 clubes, a ordem e o conteúdo dos 637 recibos e os valores, origens e referências das 3.326 aberturas materializadas por carreira. As impressões, contagens e datas constam nos JSONs da matriz.

As três sondas adversariais `witness-faults`, `authority-faults` e `version-faults` passaram. Cada uma comprovou atomicidade de bloco, continuidade após perda de resposta e replay após reinício. As contraprovas específicas rejeitaram bytes, escopo, versão, ordem, elenco ou semente adulterados antes de confirmar efeitos. O modo de testemunho também confirmou a invisibilidade da projeção incompleta. [Testemunho](2f-witness-faults.json), [autoridade](2f-authority-faults.json) e [versões](2f-version-faults.json)

## Primeiro dia com 1.663 partidas

No clique frio compilado com 1.663 jogos e 3.326 clubes sintéticos, a central ficou pronta em 442,8 ms e a projeção com commit e releitura encerrou o clique em 1.749,9 ms. O arranque de 319,9 ms ocorreu dentro do clique. No relógio do subprocesso, o vínculo ficou pronto em 153,0 ms, a primeira escrita em 317,1 ms e a confirmação durável em 1.364,4 ms. A releitura levou 33,7 ms. A projeção teve 52 blocos autenticados e reproduziu a mesma impressão do piloto `8d36f59`. O fechamento cruzado combinado e este clique frio ficaram acima do teto. [Frio com 1.663](2f-frio1663.json)
