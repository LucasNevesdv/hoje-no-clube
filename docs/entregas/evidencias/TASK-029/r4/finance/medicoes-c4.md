# Avanço pelo calendário no PC T

Cronômetro do Chromium desde o clique até data, caixa, prévias e comando novamente disponíveis. Nas colunas com partidas também se exige que a projeção esportiva de QA tenha confirmado, relido e validado os resultados no PostgreSQL. O SHA medido é `a5303f6`, em cinco carreiras equivalentes por série.

| Cenário | Mínimo | Mediana | Máximo | Acima de 1.500 ms |
| --- | ---: | ---: | ---: | ---: |
| Fechamento de julho com 10 partidas reais de 1º de agosto sobrepostas | 1.681,9 ms | 1.797,4 ms | 2.064,0 ms | 5/5 |
| Dia comum com 500 partidas sintéticas | 576,0 ms | 645,3 ms | 1.456,1 ms | 0/5 |
| Dia comum com 1.663 partidas sintéticas | 1.598,9 ms | 1.751,0 ms | 2.019,0 ms | 5/5 |
| Fechamento com 500 partidas sintéticas | 1.451,8 ms | 1.999,2 ms | 2.176,6 ms | 4/5 |

A virada civil sem partidas na série de estresse levou de 265,8 a 563,8 ms. As duas séries somaram 35 cliques e zero respostas HTTP 5xx. Na C4 o pós-estado de julho coincidiu com o da R3 por clube e categoria. O cenário de 1.663 partidas teve a central pronta entre 309,6 e 339,1 ms. O último resultado disponível ao navegador foi o esportivo nas cinco passagens. A primeira passagem com 500 partidas inclui a inicialização fria do subprocesso. As de 1.663 reutilizaram o processo. [Medição de julho](c4lf-julho-carga.json) · [Amostras do estresse](c4lf-populoso.json) · [Oráculo independente](julho-checkpoint.md)

O inventário da agenda publicada dos dois saves oficiais chegou a dez jogos em um dia. Há 120 modelos de jogos coincidentes no catálogo bruto. No save anual, o preparo efetivo de 27/01 retornou dez jogos, vinte clubes, nenhuma pendência e nenhuma partida do gestor. O calendário cruzado teve dez jogos em 01/08. A carga de 500 ou 1.663 é sintética. [Inventário por carreira](nativo-top-agenda-efetiva.json) · [Preparação do dia 27/01](nativo-2027-01-27-inventario.json)

O controle R3 de janeiro com quinze cliques teve cinco fechamentos de 2.770,2 a 3.279,6 ms, mediana de 3.012,1 ms. O valor é a referência anual antes das otimizações. [Controle de janeiro](r3-anual-retake.json)

A C5 reutiliza na recorrência as datas e parcelas exatas de TV e patrocínio. Em quatro pares alternados sobre 3.326 clubes e 9.978 entradas por passagem, o estágio levou 159,4 → 83,4, 175,3 → 74,1, 224,0 → 85,7 e 125,8 → 53,5 ms. A saída de cada par coincidiu. São tempos exclusivos desse estágio; o teto só pode ser avaliado repetindo o clique completo.

Na validação de lançamentos da IA, duas consultas identificadas por plano puderam reutilizar o evento e a posse na data de vencimento. Em 3.325 linhas de julho, a verificação do evento levou 13,615 ms e passou a 4,562 ms. A consulta do histórico levou 28,272 ms e passou a 5,170 ms. A migration 0086 mantém os bloqueios do save e a validação de origens. O teste em PostgreSQL 18.7 recusou um lote misto com clube controlado ou evento de data divergente e aceitou um lote válido de dois saves.
