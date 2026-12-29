# TASK-029 R3 · Perfil da preparação e execução a frio

Os pilotos em 1.663 partidas com 3.326 clubes distintos apontaram a formação das escalações como maior custo acumulado do worker. No perfil serial de três passagens, o algoritmo de atribuição somou cerca de 1.264 ms de amostras de CPU. A validação repetida das mesmas datas civis em três pontos da elegibilidade somou cerca de 1.328 ms. O recorte usa os mesmos elencos e sementes no mesmo PC T, sem depender de animação ou publicação de resultados.

A otimização reutiliza o espaço de trabalho do algoritmo de atribuição e descarta soluções que não superam a melhor formação pelo limite superior de pontuação. A formação preferida continua submetida ao critério de 99%. Datas civis já verificadas são reaproveitadas somente no contexto local de preparação. A comparação dos insumos e escalações por clube permaneceu integralmente igual. A elegibilidade continua a ser avaliada para cada confronto.

| Recorte pareado | Antes | Depois |
| --- | ---: | ---: |
| Preparação serial de 500, duas amostras | 476–519 ms | 273–285 ms |
| Preparação serial de 1.663, duas amostras | 1.617–1.943 ms | 980–1.013 ms |
| Preparação, motor e compacto de 500, quatro workers aquecidos e escalações recalculadas | 481 ms | 367 ms |
| Preparação, motor e compacto de 1.663, quatro workers aquecidos e escalações recalculadas, duas amostras | 1.354–1.619 ms | 793–1.063 ms |

Os dois lados da comparação de 1.663 conservaram 509.452 eventos, 15.148.326 bytes e o digest `4956766173b57efd2b10695670b7a998be0746c9ed12ca25f2d1260cfda0223f`. A prova do seletor reaproveitou a versão oficial já preparada em 55457, com 78.348 atletas associados aos 3.326 clubes. O digest de todas as recomendações permaneceu `433979cf44e290f635d05688824b66f904f810aecaa0cebefd000791cc980318`. A primeira seleção em processo separado durou 439 ms e as quatro repetições duraram 523, 540, 616 e 644 ms. Banco, motor e transporte ficaram fora do cronômetro do seletor.

Na passagem PostgreSQL com todos os 3.326 clubes oficiais distintos, o preparo individual do baseline levou 28.105,6 ms e o agrupado levou 2.887,5 ms, com igualdade integral. O motor compacto serial simulou os 1.663 confrontos técnicos em outros 1.395,5 ms, somando 4.283,0 ms na mesma passagem. Os confrontos formaram pares sintéticos dos clubes oficiais. Nenhum clube ficou sem uma equipe utilizável nessa passagem. [Dados brutos da carga oficial completa](prep-all-narrow-final.json)

O piloto com consumidor assíncrono simulado encontrou 1.317, 1.119 e 1.240 ms nos blocos 16, 32 e 64, após repor o trabalho do worker antes da entrega de cada bloco. Antes da reposição, as mesmas medições deram 1.564, 1.283 e 1.362 ms. A identidade das partidas e o digest foram iguais. A prova usou a pausa simulada de 0,2 ms por partida, arredondada por bloco. [Medições do piloto](r3-overlap-pilot.ndjson)

No perfil isolado da leitura, 78.348 atletas de 3.326 clubes chegaram em seis consultas. A consulta de elenco consumiu 1.801 ms dos 1.962 ms da operação. Um `EXPLAIN (ANALYZE, BUFFERS, SERIALIZE TEXT)` da mesma consulta em transação somente leitura mediu 1.371 ms de execução e relatou 364 ms de serialização, com 87.102 KiB de saída textual. Atributos e avaliação por posição representaram, em média, 598 e 154 bytes textuais por ocorrência. Os tempos vêm de duas passagens. [Perfil sanitizado da leitura](perfil-leitura-oficial.json)

Com escalações a frio e threads já carregadas, quatro e cinco workers conservaram 509.960 eventos e 15.157.038 bytes em 1.663 jogos. Cinco reduziram a mediana isolada de 1.295,4 para 1.237,4 ms em três passagens por lado. O pico de RSS subiu de 668 para 874 MiB. A pior amostra deixou 235 ms para o trabalho fora do ensaio. O teste usou um checkout separado e a configuração do produto permaneceu em quatro workers. [Amostras e CPU de processo](r3-cores-4-5.ndjson)

O protótipo do aditivo também foi executado em `022f210`, com perfis sintéticos já distribuídos em quatro workers e transferência dos buffers. Em V2, as cinco amostras para 1.663 jogos tiveram máximos de 1.113 ms com todas as recomendações recalculadas, 592 ms recalculando uma em cada dez e 525 ms com recomendações preexistentes. Em cada repetição os três modos entregaram os mesmos fatos. O piloto de compatibilidade V1 usou o mesmo procedimento. Esse cronômetro excluiu busca de elencos, validação por carreira, escrita e interface. [Saída V1](benchmark-anexo-022f210-v1.txt) · [Saída V2](benchmark-anexo-022f210-v2.txt)

### Custo observado da primeira impressão de elenco

Em `e8a684a`, o vínculo entre a saída do worker e o elenco autorizado introduziu uma impressão recursiva em JavaScript. Vinte pares com quatro workers e blocos de 32 mediram 2.904,7 ms de mediana e 3.693,2 ms no máximo em 1.663 jogos com recálculo das escalações. Com os 3.326 acertos no cache, a mediana ainda foi 2.461,9 ms e o máximo 2.922,3 ms. A série tornou visível a regressão em relação aos pilotos anteriores. O requisito de autenticar o elenco continua valendo na otimização seguinte. [Vinte pares](executor-qualified-20-e8a684a.json) · [Matriz de tamanhos](executor-size-matrix-e8a684a.json)

### Custo da serialização dos elencos no PostgreSQL

A consulta de `catalog_base_v2` agora devolve as sete colunas esportivas diretamente. A aplicação recompõe o objeto e aplica as sobrescritas do save por último. Foram preservados os filtros, a ordenação, a validação do contrato, a elegibilidade e o caminho legado `snapshot_v1`. O PostgreSQL deixou de construir um objeto JSONB por atleta para envolver valores que já eram armazenados em colunas próprias.

| Passagem em leitura somente | Consulta e montagem antes | Consulta e montagem depois | Mesmo conteúdo |
| --- | ---: | ---: | --- |
| Piloto em 78.348 atletas dos 3.326 clubes oficiais | 2.010,0–2.150,8 ms | 1.344,3–1.362,0 ms | Digest igual nos três pares |
| Comparação entre as duas classes publicadas no mesmo snapshot | 2.552,4–2.562,7 ms | 1.618,5–1.797,1 ms | Mesmo digest nos três pares |

No piloto, a consulta de maior volume caiu de 1.822,2–1.855,6 ms para 1.146,2–1.167,4 ms. A comparação entre as classes publicadas ocorreu enquanto rodavam verificações funcionais no PC T. Isso explica a separação dos dois conjuntos de tempos. O digest `ab5dcb5bd9e89edcf97f6deaaa00427e50a576ceec3a8401754d64e5bb4434b6` abrange a mesma ordem e todo o objeto esportivo devolvido para cada atleta. O Astra acrescentou contraprovas com campos nulos, campos preenchidos, conta e revisões divergentes. [Piloto](leitura-elencos-colunas-pilot.json) · [Comparação com os dois SHAs](leitura-elencos-colunas-paired.json) · [Parecer](../astra-rodadas-6-7.md)
