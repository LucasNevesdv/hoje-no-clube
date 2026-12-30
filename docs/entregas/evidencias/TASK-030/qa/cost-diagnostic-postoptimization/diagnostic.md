# TASK-030 — diagnóstico isolado do agregado

Uma medição por tamanho, primeiro V3 e depois V4, em processos separados com 32 aquecimentos cada. Massa sintética com clubes, atletas e partidas distintos, 15 reservas por equipe. Sem PostgreSQL, worker ou navegador; não é E2E.

|Partidas|V3 (ms)|V4 (ms)|Razão|JSON V3 (bytes)|JSON V4 (bytes)|Efeitos físicos V4|
|---|---:|---:|---:|---:|---:|---:|
|1|0.54|1.35|2.52|103|5056|22|
|100|33.99|67.03|1.97|15325|522904|2200|
|500|235.72|253.14|1.07|77599|2600727|11000|
|1000|244.88|395.65|1.62|155413|5205291|22000|
|1663|341.43|585.41|1.71|259939|8681721|36586|

Memória, CPU, serialização, identificação das fontes e paridade estão em diagnostic.json. Nenhuma taxa ou semente foi alterada em resposta ao desempenho. Este ensaio não mede perfil web nem custo SQL. Os limites de entrega exigem medição do fluxo completo com carga realista.
