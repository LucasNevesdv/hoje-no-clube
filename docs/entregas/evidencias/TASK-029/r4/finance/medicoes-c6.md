# Avanço pelo navegador no PC T, C6

## Controles financeiros e agenda oficial

No fechamento puramente financeiro, julho levou 1.128,1 / 1.230,4 / 1.590,8 ms (mínimo / mediana / máximo) e janeiro levou 1.206,5 / 1.487,8 / 1.753,1 ms. Todos os dez passaram na referência de 5.000 ms. Em 27/01 a ação com dez jogos nativos, reabertura e arranque compilado frio durou 634,4 ms. [Controle cruzado](c6-julho-controle.json) · [Controle anual](c6-anual.json) · [Pico nativo](c6-nativo.json)

O oráculo comparou cinco carreiras equivalentes por braço entre C6 e R3 nos controles de janeiro, julho e nas três séries carregadas de julho. Em cada uma, conferiu os 3.326 clubes, 637 recibos e 3.326 saldos de abertura, com as respectivas fontes e referências. Houve igualdade em todas as comparações. As coortes históricas foram executadas em sequência, sem alternância temporal de cada par. [Verificação por braço e digest](c6-oraculo-completo.json)

## Cliques com partidas simultâneas

O fechamento cruzado com dez partidas levou 1.522,1 ms no primeiro clique com o executor esportivo compilado. As quatro repetições ficaram entre 1.128,7 e 1.407,0 ms. A primeira excedeu o teto combinado em 22,1 ms. A interface do gestor mostrou a nova data, revisão, caixa e prévias. No mesmo clique a projeção paralela de QA confirmou os resultados no PostgreSQL e os releu. A jornada esportiva persistida no save pertence à integração posterior.

| Cenário no Chromium | Passagens | Mínimo (ms) | Mediana (ms) | Máximo (ms) | Acima do teto |
|---|---:|---:|---:|---:|---:|
| Julho, fechamento com dez partidas, executor TSX | 5 | 1.176,3 | 1.278,5 | 2.146,5 | 1 |
| Julho, fechamento com dez partidas, executor compilado | 5 | 1.128,7 | 1.268,8 | 1.522,1 | 1 |
| Dia comum anterior ao fechamento, série compilada | 5 | 309,6 | 415,0 | 439,7 | 0 |
| Virada para agosto com partidas nativas, série compilada | 5 | 281,9 | 316,8 | 632,0 | 0 |
| Dia comum com 500 partidas sintéticas, TSX | 5 | 517,2 | 545,4 | 1.093,0 | 0 |
| Dia comum com 1.663 partidas sintéticas, TSX | 5 | 1.465,7 | 1.530,9 | 1.665,3 | 3 |
| Fechamento com 500 partidas sintéticas, TSX | 5 | 1.308,1 | 1.378,0 | 1.410,6 | 0 |

O primeiro fechamento de cada série incluiu a inicialização do executor esportivo após o clique. O arranque foi de 969,8 ms em TSX e de 271,3 ms com JavaScript compilado do mesmo código. A projeção esportiva terminou em 1.421,5 e 508,2 ms, respectivamente. Em ambos os casos a central marcou o fim do clique. Na passagem compilada, decorreram 259 ms da aceitação da API ao início da aquisição do job. A transação do dia levou 1.106,2 ms, com 359,9 de leitura, 168,0 de cálculo, 486,1 de escrita e 64,8 de commit. São medições em carreiras distintas com entradas equivalentes. Banco, sistema operacional e caches podem variar entre séries.

Na série de estresse, o primeiro lote de 1.663 reutilizou o processo aberto para 500 partidas. Os cinco cliques incluem criação dos dados sintéticos, persistência, validação e releitura no PostgreSQL de QA. O catálogo das duas carreiras mede até dez partidas num dia nativo. A carga de 1.663 representa a capacidade para 3.326 clubes. A C6 usou o produto `ee1106c`, antes da otimização das escolhas por faixa do campo em `2670bd6`.

As três séries C6 desta tabela somam 50 cliques e zero respostas HTTP 5xx. As amostras incluem as violações, fases internas, bytes, WAL e RSS da projeção. [Julho com TSX](c6-julho-carga.json) · [Julho compilado](c6-julho-compilado.json) · [Estresse](c6-populoso.json) · [Verificação da migration 0086](c6-migration-0086.json) · [Piloto C5](c5-julho-carga.json) · [Referências R3 e C4](medicoes-c4.md)
