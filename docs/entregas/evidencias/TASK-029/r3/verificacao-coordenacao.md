# TASK-029 R3 · Verificação do coordenador

Referência `ae00d0d18262f18439fb0071159b865ccbf87d72`. Ensaios no PC T, Windows, Node.js 26.14.0, npm 11.21.3 e PostgreSQL 18.7. O PC usa Ryzen 5 5600GT, 6 núcleos, 12 threads, 15,37 GiB de memória visível e armazenamento SSD. Os ensaios são da seleção e do motor da TASK-029, separados do calendário e do financeiro.

## Seleção dos clubes da IA

A recomendação reutiliza a avaliação do mesmo atleta na mesma posição durante a chamada. As 24 formações preservam o cálculo original, a ordenação estável, os pesos separados de titulares e reservas e a preferência do treinador. A comparação inclui formação, posições, papéis, tática, banco e ordenação completa do elenco.

| Dados de seleção | Clubes | Atletas | Primeira chamada por processo, antes → depois | Mediana de quatro repetições, antes → depois | Maior RSS ao fim de uma repetição, antes → depois |
| --- | ---: | ---: | ---: | ---: | ---: |
| Sintéticos com semente 32 e 16–32 atletas por clube | 3.326 | 79.883 | 23,48 → 1,55 s | 11,66 → 2,41 s | 221 → 481 MiB |
| Catálogo oficial, projeção 1 | 3.326 | 78.348 | 9,36 → 1,71 s | 10,03 → 1,53 s | 253 → 258 MiB |

Os números são de processos distintos com o catálogo ou a fixture já carregados. Cada série compara os resultados exatos de todas as repetições. A rodada cruzada oficial, no mesmo processo e com ordem alternada, mediu 7,86 → 1,05 s na primeira passagem e 10,40 → 1,46 s na mediana quente. A carga de dados, a validação por partida e o motor foram medidos separadamente. O pico residente sintético aumentou. A amostragem de RSS inclui heap reservado pelo runtime e as saídas da comparação, de modo que ela mede o processo que executou o benchmark.

Os hashes SHA-256 das recomendações completas coincidiram em cada corpus, antes e depois. Sintético `b5b31d83c5ebc40cff60f0e61a1cda1c14d828c60dde4da1489a20f5c4ab5398`. Oficial `433979cf44e290f635d05688824b66f904f810aecaa0cebefd000791cc980318`. A consulta oficial somente leitura confirmou 78.405 ocorrências base, das quais 78.348 vinculadas aos 3.326 clubes. Para o microbenchmark da seleção, esse vínculo é o filtro de entrada. A elegibilidade por data, edição e competição pertence ao preparo da partida.

Pré-requisitos do comando oficial são o PostgreSQL QA isolado, o catálogo preparado `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`, os papéis verificados e as variáveis do banco no processo. Execute cada variante em processo próprio.

```powershell
node --import tsx backend/tests/qa/match-simulation-r3-selector-benchmark.ts $Ref synthetic $PgPort $Cluster reference
node --import tsx backend/tests/qa/match-simulation-r3-selector-benchmark.ts $Ref synthetic $PgPort $Cluster candidate
node --import tsx backend/tests/qa/match-simulation-r3-selector-benchmark.ts $Ref official $PgPort $Cluster reference
node --import tsx backend/tests/qa/match-simulation-r3-selector-benchmark.ts $Ref official $PgPort $Cluster candidate
```

## Preparação agrupada no PostgreSQL

O adaptador agrupa clubes únicos, carrega dados do save em uma transação somente leitura com snapshot `REPEATABLE READ` e monta a elegibilidade de cada confronto. A integração de três confrontos mediu 51 → 6 `SELECT` em `snapshot_v1` e 57 → 7 em `catalog_base_v2`. Duplicar o lote manteve as contagens agrupadas. As equipes coincidiram integralmente com a preparação individual. A suíte testou também inversão, ampliação do lote e acesso por conta divergente. O cálculo de lances opera sobre insumos em memória.

Uma carreira descartável preparada com o catálogo oficial permitiu medir o preparo e o motor no dia 2027-08-01. Os 26 perfis do corpus alternaram em confrontos de diagnóstico para formar os lotes maiores. Houve três amostras por tamanho e comparação integral das equipes com a referência. A saída do motor contém os fatos compactos em todos os confrontos desta amostra.

| Partidas | Preparo individual | Preparo agrupado | Motor V2 compacto | Total agrupado + motor | Pior total | Maior RSS de fim observado |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 34 ms | 15 ms | 3 ms | 18 ms | 35 ms | 94 MiB |
| 100 | 2.079 ms | 258 ms | 93 ms | 323 ms | 417 ms | 207 MiB |
| 500 | 10.543 ms | 793 ms | 443 ms | 1.219 ms | 1.558 ms | 345 MiB |
| 1.000 | 20.755 ms | 1.338 ms | 674 ms | 2.057 ms | 2.190 ms | 518 MiB |
| 1.663 | 44.547 ms | 2.164 ms | 1.126 ms | 3.291 ms | 3.797 ms | 716 MiB |

As medianas foram calculadas por coluna. O total agrupa as duas fases da mesma amostra. O teste executa leitura e cálculo, incluindo a produção do pacote de fatos. A integração mundial, a gravação dos acontecimentos, o commit e a publicação da rodada pertencem às tarefas seguintes. Para reproduzir, use uma carreira descartável `catalog_base_v2` da versão exportada no corpus e no mesmo dia da exportação. A medição entra em uma transação somente leitura.

```powershell
node --import tsx backend/tests/qa/match-simulation-r3-preparation-benchmark.ts $Ref $Corpus $PgPort $Cluster $QaSave sample
```

## Reprodução de recibos V1

Dois recibos foram gerados com o código do commit de referência no PostgreSQL QA 18.7, em duas carreiras descartáveis, uma `snapshot_v1` e outra `catalog_base_v2`. Cada tentativa tirou o goleiro aos 10 minutos para incluir a antiga representação de `keeperId: null`. A candidata retomou os recibos em um novo processo Node com as portas de geração de semente e carregamento de elenco configuradas para falhar se chamadas. Os resultados coincidiram integralmente com os anteriores, com **311 eventos**, placar **1 × 8** e SHA-256 `a5cf9df7c1f6fa769348ac6671efb8bf80f31a7e3eee4c93d1bfd676f3a90c20`. Os valores JSON persistidos permaneceram iguais em ambos os saves. Os testes de tentativas também exercitam sobrevivência à reinicialização, conflito de carga e segregação por save.
