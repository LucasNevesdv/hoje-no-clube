# TASK-029 R3 · Qualificação do executor e da gravação

O PC T usou Windows, Ryzen 5 5600GT com seis núcleos e doze processadores lógicos, 15,37 GiB de RAM, NVMe, Node.js 26.14.0, npm 11.21.3 e PostgreSQL 18.7. O teste de CPU prepara atletas, escolhe a escalação, roda o motor V2, valida a cronologia, compacta e transfere os blocos. Fora desse relógio ficaram PostgreSQL, avanço diário, navegador e o digest independente de conferência do lote.

```powershell
node --import tsx backend/tests/qa/match-simulation-r3-executor-benchmark.ts 4 32 20 500,1663 participants
node --import tsx backend/tests/qa/match-simulation-r3-executor-benchmark.ts 4 32 3 0,1,10,50,100,250,1000 participants
```

As 20 repetições de cada tamanho alternaram a ordem da recomputação e do cache aquecido. A inicialização foi registrada em uma passagem separada. Mediana, p95 pelo posto mais próximo e máximo estão em milissegundos. O pico de RSS inclui as threads e os dois pools comparados no processo.

| Jogos / clubes sintéticos | Fria | Recomputa mediana / p95 / máximo | Cache mediana / p95 / máximo | Acima de 1.500 ms por modo | RSS máximo |
| --- | ---: | ---: | ---: | ---: | ---: |
| 500 / 1.000 | 1.059,4 | 672,5 / 845,0 / 930,1 | 549,2 / 646,7 / 648,8 | 0/20 e 0/20 | 733,1 MiB |
| 1.663 / 3.326 | 3.432,9 | 2.597,2 / 3.153,9 / 3.501,1 | 2.133,6 / 2.425,0 / 2.446,6 | 20/20 e 20/20 | 914,1 MiB |

Os 1.663 jogos produziram 509.452 eventos e 15.158.304 bytes. A corrida com gestor entregou o primeiro bloco em 134,0 ms e o lote em 3.020,2 ms. O relógio começou com elencos em memória e inclui inicialização do executor nesse recorte. A corrida equivalente de 500 jogos entregou o gestor em 124,5 ms e o lote em 889,6 ms. A amostra de zero jogos fez zero recomendações e despachos. No lote de 1.000, a primeira passagem levou 2.192,3 ms. Em 1.663 jogos, alterações reais de condição em 333 clubes causaram 333 invalidações e 2.993 acertos. Alterar 3.326 invalidou todos. Em ambos os casos, o digest final coincidiu com a recomputação integral. [Vinte pares](executor-qualified-20-07eca3f.json) · [Matriz e mudanças](executor-size-matrix-07eca3f.json)

A mediana com recálculo caiu de 2.904,7 ms no `e8a684a` para 2.597,2 ms após a revisão da impressão do elenco. Em cache aquecido caiu de 2.461,9 para 2.133,6 ms. O grupo de 500 permaneceu abaixo do teto no cronômetro do executor. [Série anterior](executor-qualified-20-e8a684a.json)

A integração L2 usou 32 jogos por bloco e até dois gravadores, com commit PostgreSQL real e LZ4 na projeção descartável. O pior caso de 1.663 jogos chegou ao commit em 2.089,5 ms, com 1.032,2 MiB de pico amostrado de RSS. A confirmação seguida de releitura integral demorou 2.514,6–2.761,0 ms. Foram validados 680 blocos pelo atestado de origem e conteúdo, com zero replay de contingência. Os cinco pares de dez jogos da agenda nativa de 01/08/2027 levaram 255,1 ms no primeiro commit e 73,0–89,2 ms nos demais. [Método, consultas, WAL e resultados brutos](../qa-aditivo/qa-astra-wire.md)

Os ensaios de estresse usam partidas sintéticas e o catálogo oficial da prova tem outro recorte de carga. A matriz L1 independe da consulta alterada em `6d94075`. A passagem L2 sintética usa elencos em memória e mantém as mesmas rotinas de cálculo, validação, transporte e escrita nesse commit. Em ambos os níveis, as passagens acima de 1.500 ms permanecem registradas como violações e o teste de clique usa um cronômetro próprio.
