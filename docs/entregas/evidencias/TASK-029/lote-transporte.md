# Benchmark de transporte para a janela simultânea

No PC T, a prova preparou entradas com 26 escalações efetivas de 13 combinações de clubes do catálogo oficial. Cada compromisso de carga tem sua própria identidade, semente e conjunto de IDs. Os confrontos são diagnósticos. As combinações puxam atributos e táticas reais de clubes de 15 países, sem presumir que todos joguem na mesma data. O lote de 1.663 compromissos gerou 528.046 acontecimentos.

O processo principal carregou as entradas antes do cronômetro, reutilizou dois ou quatro workers Node aquecidos e enviou blocos de 24 partidas. Cada worker recebeu novo bloco só depois de entregar o anterior. O ensaio passou os dados de entrada ao worker e devolveu a saída real. O transporte JSON inclui a codificação no worker, a transferência do buffer e a decodificação no processo principal. Um teste separado calculou o SHA-256 da projeção canônica de todos os resultados trazidos e comparou com a execução direta. Os hashes coincidiram. A saída compacta voltou à cronologia completa antes da comparação.

| Execução | Partidas | Mediana | Pior amostra | Pico RSS observado |
|---|---:|---:|---:|---:|
| Serial, cronologia completa | 1.663 | 1.201 ms | 1.727 ms | Medido no ensaio serial dedicado |
| 2 workers, clonagem de objetos completos | 1.663 | 1.338 ms | 1.575 ms | 575 MiB |
| 4 workers, clonagem de objetos completos | 1.663 | 847 ms | 948 ms | 784 MiB |
| 4 workers, JSON completo com transferência e parse | 1.663 | 808 ms | 848 ms | 823 MiB |
| 4 workers, JSON compacto com transferência e reconstrução | 1.663 | 1.154 ms | 1.213 ms | 765 MiB |

Cada combinação paralela foi medida cinco vezes e a série serial intercalada teve dez passagens. O maior valor também é o p95 observado para essas amostras pequenas. O RSS é do processo Node com todos os workers e inclui memória já alocada por modos anteriores. O JSON compacto passou de 86,66 para 16,16 MiB de dados retornados, redução de 81,4%. A reconstrução imediata de toda a cronologia teve custo maior neste ensaio. O modo de consulta resumido está no JSON de evidência e descarta os fatos esportivos completos.

O cenário de quatro workers com transferência integral deixou 692 ms do limite de dia comum e 4.192 ms do financeiro na mediana. Com o pior valor de 848 ms, deixou 652 e 4.152 ms. Se esses 848 ms fossem somados aos máximos observados de R3, o total hipotético excederia o dia comum em 59 ms e o fechamento em 455 ms. Para a janela de oito segundos, os 848 ms deixam 7.152 ms teóricos para preparação, banco, confirmação e apresentação posterior. O objetivo de 200 ms para a transição após o fim visual depende de já haver uma visão publicada e de medir a consulta no navegador.

O Sol mediu a recomendação das 24 formações em elencos reais isolados. A ordem de 2,24 a 2,38 ms por clube, extrapolada linearmente, consumiria 7,44 a 7,90 s para 3.326 clubes antes do motor ou de persistir qualquer fato. A integração deve medir preparação antecipada com invalidação por revisão, elegibilidade e contexto e processar em paralelo somente conjuntos independentes. A decisão de concorrência deve considerar p95 e memória de toda a jornada. A TASK-029 usa o iterador puro em lote. Os workers e o transporte desta prova estão no harness de QA.

~~~powershell
node --import tsx backend/tests/manual/task029-official-corpus.ts $qaPort $qaCluster $qaSave | Set-Content -Encoding UTF8 $perfilLocal
node --import tsx backend/tests/qa/match-simulation-qa-world-transport.ts $perfilLocal
~~~

O procedimento de preparação consulta os elencos oficiais no QA em modo somente leitura e escreve os perfis no arquivo local fornecido ao harness. O repositório guarda os comandos, o conjunto de identificadores e as métricas. [Carregador dos perfis](../../../../backend/tests/manual/task029-official-corpus.ts) · [Harness de transporte](../../../../backend/tests/qa/match-simulation-qa-world-transport.ts) · [Medições brutas](lote-transporte.json)

Na amostra independente Bayern/Mirassol, os perfis congelados das duas equipes ocupam 37.046 bytes de JSON bruto. Replicar uma entrada equivalente 1.663 vezes corresponderia a 61,6 MB adicionais antes do histórico de acontecimentos. É uma estimativa de conteúdo da aplicação. O espaço real no PostgreSQL, compressão, WAL e índices precisam de uma medida separada no desenho da persistência mundial.
