# TASK-030 — amostra estatística independente

Motor V3; família de exploração `discovery`; corpus SHA256 `9f3a2738646fcd4a666e6b1eaf0077aea8b2603d765626eb5f306999fa988169`. Quatro blocos iguais de 2.500 partidas por cenário.

|Cenário|Partidas|Mandante/empate/visitante|Maior margem|Placares distintos|Tempo (ms)|
|---|---:|---|---:|---:|---:|
|70-70|10000|3768/2439/3793|7|51|1942.2|
|70-70-home|10000|4282/2269/3449|8|53|1891.3|
|70-70-away|10000|4282/2269/3449|8|53|1752.5|
|80-65|10000|7563/1484/953|9|52|1734.7|
|85-35|10000|9185/623/192|13|51|1700.9|
|85-35-counter|10000|8836/850/314|11|47|1703.2|
|bayern-mirassol|10000|6453/1799/1748|9|65|4940.3|
|guadalajara-pachuca|10000|4899/1899/3202|9|76|5627.2|

Fatos naturais da V4 e testes de fronteira injetados são relatados separadamente. A V3 não gera saúde ou disciplina naturais. São dados de domínio isolado, sem perfil web ou custo SQL. As frequências descrevem a amostra; não são cotas de calibração para a V4.
