# TASK-029 R3 · Carga técnica simultânea ao clique

Primeira prova executada em `022f210c5dbbf92c4399fb5a9d5b58a6593d1c46`. Catálogo oficial preparado e PostgreSQL 18.7 em clusters exclusivos de QA. O navegador avançou cinco carreiras equivalentes em 55458, com três cliques por carreira. Na virada civil, o evento de clique real disparou também a prova do executor em outra carreira equivalente, somente leitura, cuja agenda continha dez jogos de vinte clubes em 01/08/2027. O executor gravou e releu a projeção de QA em 55450. Nenhuma interface ou projeção normal consumiu resultados parciais desse ensaio. O fechamento e o dia comum daquela agenda tinham zero jogos devidos.

O navegador acompanhou o mesmo relógio monotônico desde o clique até a central com as prévias coerentes e o retorno da projeção durável relida. Na primeira passagem, o filho IPC foi iniciado após o clique. Nas outras quatro, o processo de QA inicializou a infraestrutura antes do clique e o trabalho esportivo começou pelo evento do navegador. O tempo de inicialização foi registrado em separado. A carga e a data oficiais ficam separadas da publicação de resultados no save, que pertence à integração futura.

| Amostra | Central e prévias | Retorno da projeção durável já relida | Mesmo clique até ambas |
| ---: | ---: | ---: | ---: |
| 1 | 429,9 ms | 798,2 ms | 798,2 ms |
| 2 | 393,6 ms | 316,4 ms | 393,6 ms |
| 3 | 393,3 ms | 312,8 ms | 393,3 ms |
| 4 | 509,1 ms | 330,2 ms | 509,1 ms |
| 5 | 295,6 ms | 360,9 ms | 360,9 ms |

O controle comparável da virada na referência `ae00d0d` mediu 325,5–515,2 ms para central e prévias sem a prova esportiva em paralelo. A candidata mediu **360,9–798,2 ms**, com mediana de 393,6 ms, até as duas condições no mesmo clique. Houve zero HTTP 5xx nos 15 cliques. A montagem do IPC, o início da consulta, o commit e a confirmação do estado visual foram todos exercitados.

A releitura confirmou os 15 avanços concluídos no PostgreSQL. Da criação do job ao evento de início, o maior intervalo foi de 292,4 ms no próprio relógio do banco. A amostra contém a espera na fila e o início do trabalho anterior ao evento.

O Astra encontrou posteriormente uma lacuna de validação do conteúdo **antes** da confirmação na projeção deste SHA. Este registro mede a execução realizada e serve de comparação. A aceitação do custo da projeção exige repetir o clique com a validação prévia corrigida. [Amostras sanitizadas da candidata](avanco-combinado-022f210.json) · [Parecer do Astra](../astra-rodada-2.md)

## Repetição com validação prévia e fechamento sob carga

Em `07eca3f`, com a validação do conteúdo corrigida e testemunhada, a central e a projeção da virada ficaram prontas em 355,3–934,9 ms. O dia comum levou 393,5–564,1 ms e o fechamento sem partidas devidas levou 2.457,2–2.675,5 ms. Os 15 avanços foram confirmados diretamente no PostgreSQL, com zero HTTP 5xx. [Amostras sanitizadas](avanco-combinado-07eca3f.json)

Em `6d94075`, cinco novas carreiras equivalentes repetiram os 15 cliques. Na virada civil observaram-se os dez jogos realmente devidos na agenda da fonte. Em 31/07/2027, a agenda oficial observada tinha zero jogos devidos. Para medir competição por CPU e banco, o mesmo conjunto de dez jogos de 01/08 rodou em paralelo ao fechamento real em uma projeção de QA separada, com a carga marcada como `qa-finance-overlap`. O catálogo, a data esportiva e a carreira ativa foram preservados. O navegador observou a central e o retorno da releitura durável no mesmo relógio de clique. Na primeira amostra de cada tipo de carga, a inicialização do cliente de QA ficou dentro do cronômetro.

| Ação observada | Mínimo | Mediana | Pior | Violações |
| --- | ---: | ---: | ---: | --- |
| Dia comum sem jogos | 284,4 ms | 329,8 ms | 529,0 ms | 0/5 acima de 1.500 ms |
| Virada civil e dez confrontos da agenda nativa em projeção QA | 360,2 ms | 523,6 ms | 654,9 ms | 0/5 acima de 1.500 ms |
| Fechamento e dez jogos sobrepostos no ensaio contrafactual | 2.527,5 ms | 2.776,7 ms | 3.340,7 ms | 5/5 acima de 1.500 ms |

O fechamento chegou à central em 2.527,5–3.340,7 ms sob carga. A prova esportiva chegou ao navegador antes da central nas cinco amostras, em 327,3–1.258,0 ms. A maior transação financeira foi de 2.930,5 ms incluindo 101,6 ms de commit. A leitura financeira ocupou 1.263,7–1.831,5 ms dentro da transação. O fechamento respeitou o teto histórico de 5.000 ms e a ação combinada excedeu o limite de 1.500 ms nas cinco amostras. Os 15 jobs fecharam uma etapa na data esperada e toda a carga atestada passou pelo PostgreSQL. Não houve HTTP 5xx. [Amostras com correlação de API, worker e commit](avanco-combinado-6d94075.json)

Para reproduzir a sobreposição, prepare novas carreiras de QA e execute o spec de referência com `FUTEBAS_TASK029_FINANCIAL_LOAD=1` e o manifesto da projeção validada. O teste mantém separados a confirmação do avanço real e os resultados da projeção técnica de outra carreira. A publicação oficial na mesma revisão, o botão Jogar e a saída com classificação pertencem à integração posterior.
