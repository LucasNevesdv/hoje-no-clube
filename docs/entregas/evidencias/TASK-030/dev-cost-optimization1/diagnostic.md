# TASK-030 — diagnóstico isolado do agregado

Uma medição por tamanho, primeiro V3 e depois V4, em processos separados com 32 aquecimentos cada. Massa sintética com clubes, atletas e partidas distintos, 15 reservas por equipe. Sem PostgreSQL, worker ou navegador; não é E2E.

|Partidas|V3 (ms)|V4 (ms)|Razão|JSON V3 (bytes)|JSON V4 (bytes)|Efeitos físicos V4|
|---|---:|---:|---:|---:|---:|---:|
|1|0.53|1.37|2.61|103|5056|22|
|100|36.62|68.50|1.87|15325|522904|2200|
|500|163.92|267.32|1.63|77599|2600727|11000|
|1000|241.34|387.11|1.60|155413|5205291|22000|
|1663|351.29|581.90|1.66|259939|8681721|36586|

Memória, CPU, serialização, identificação das fontes e paridade estão em diagnostic.json. Nenhuma taxa ou semente foi alterada em resposta ao desempenho. Este ensaio não mede perfil web nem custo SQL. Os limites de entrega exigem medição do fluxo completo com carga realista.
