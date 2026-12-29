# C4 e qualificação de estresse

O checkout Windows de `73daaff` foi rejeitado antes de qualquer clique porque materializou 0085 em CRLF. O commit `a5303f6` fixou LF e produziu o mesmo checksum registrado em 55458, `2cd3f473aba3de25eba5c107cc982b537dff9a83ee402a095913af3c6de2d881`. O reteste usou as mesmas cinco carreiras, sem alterar o registro da migration.

A primeira tentativa anual R3 chegou a 30/01 com data e caixa confirmados. O harness exigia uma tabela de classificação que aquela carreira não oferecia. O reteste aceitou o estado vazio válido com a data da prévia confirmada. Foram outras cinco carreiras com a mesma foto inicial. As tentativas incompletas foram preservadas localmente.

| Série | Dia comum (ms) | Fechamento (ms) | Virada (ms) |
| --- | --- | --- | --- |
| R3 anual controle | 282,7 / 389,4 / 548,3 | 2.770,2 / 3.012,1 / 3.279,6 | 254,7 / 290,6 / 483,7 |
| C4 cruzado com dez jogos | 316,2 / 319,9 / 356,5 | 1.681,9 / 1.797,4 / 2.064,0 | 359,7 / 392,5 / 744,1 |

Mínimo, mediana e máximo de cinco passagens por cenário. Julho C4 teve 15 cliques, zero HTTP 5xx e 5/5 fechamentos acima de 1.500 ms. A projeção fria iniciou no clique e concluiu em 1.638,8 ms. Nas outras quatro passagens levou 319,5 a 560,6 ms. O oráculo confirmou os mesmos resultados financeiros da R3 em 3.326 clubes de cada uma das cinco carreiras. [Janeiro R3](r3-anual-retake.json) e [julho C4](c4lf-julho-carga.json)

| Mesmo clique com estresse | Mínimo (ms) | Mediana (ms) | Máximo (ms) | Acima de 1.500 ms |
| --- | ---: | ---: | ---: | ---: |
| Comum com 500 | 576,0 | 645,3 | 1.456,1 | 0 de 5 |
| Comum com 1.663 | 1.598,9 | 1.751,0 | 2.019,0 | 5 de 5 |
| Fechamento com 500 | 1.451,8 | 1.999,2 | 2.176,6 | 4 de 5 |
| Virada sem projeção | 265,8 | 298,8 | 563,8 | 0 de 5 |

O subprocesso de projeção usou quatro workers, até dois escritores e blocos de 32. Iniciou no primeiro clique de 500 e foi reutilizado nos demais. Nos 1.663, a central ficou pronta entre 309,6 e 339,1 ms. A projeção concluiu por último, com confirmação durável de 1.563,8 a 1.967,8 ms e releitura de 32,7 a 52,2 ms. O preparo sintético levou 203,8 a 260,6 ms. A atestação acumulou 370,6 a 461,1 ms. A publicação levou 51,8 a 95,7 ms. Os 20 cliques terminaram sem HTTP 5xx. [Amostras de estresse](c4lf-populoso.json)

A consulta da agenda efetiva em dois saves oficiais da R4, um anual e um cruzado, encontrou máximo de 10 partidas por dia. O pico de 27/01 foi preparado e revalidado com dez jogos, 20 clubes, nenhuma partida do gestor e nenhuma dependência pendente. O pico cruzado de 01/08 passou pelo Chromium. O máximo global de 120 templates por data pertence a outra cobertura. [Agenda efetiva](nativo-top-agenda-efetiva.json) e [preparação de 27/01](nativo-2027-01-27-inventario.json)

O comando `backend/tests/qa/run-r4-finance-clock.ps1` parte de um checkout verificado e de um manifesto local de QA. `scenarios` codifica o estresse por data e `-FinancialOverlap` habilita a sobreposição de julho. O harness passou lint, typecheck isolado e parser PowerShell. Os tetos do fechamento combinado e de 1.663 partidas sob carga permaneceram ultrapassados nesta candidata.
