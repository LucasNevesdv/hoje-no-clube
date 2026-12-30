# TASK-030 — diagnóstico isolado do agregado antes da otimização

Uma medição por tamanho, primeiro V3 e depois V4, em processos separados com 32 aquecimentos cada. Massa sintética com clubes, atletas e partidas distintos, 15 reservas por equipe. Sem PostgreSQL, worker ou navegador; não é E2E.

|Partidas|V3 (ms)|V4 (ms)|Razão|JSON V3 (bytes)|JSON V4 (bytes)|Efeitos físicos V4|
|---|---:|---:|---:|---:|---:|---:|
|1|0.85|2.87|3.35|103|10837|52|
|100|39.69|137.72|3.47|15325|1106503|5200|
|500|172.53|538.79|3.12|77599|5545126|26000|
|1000|245.39|880.74|3.59|155413|11100690|52000|
|1663|409.56|1309.01|3.20|259939|18529926|86476|

Memória, CPU, serialização, identificação das fontes e paridade estão em `diagnostic.json`. Nenhuma taxa ou semente foi alterada em resposta ao desempenho. Este ensaio não mede perfil web nem custo SQL. Uma passagem por tamanho não demonstra quantis de latência nem garante os tetos do produto; estes exigem medição do fluxo completo com carga realista. O diagnóstico anterior está preservado para comparação com a otimização.
