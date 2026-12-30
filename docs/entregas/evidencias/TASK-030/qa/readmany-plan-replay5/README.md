# C20 — planos das leituras de identidade e contratos do replay 5

Diagnóstico somente leitura em 30/12/2026, fonte congelada `1871dc16a1d27f05793ca915de245f847691d427`, `C:/w/q30uf-93`, sem `.env`. QA 55478, system identifier `7725132425213907052`, 93 migrations; `Confirm-Targets` aprovado. O alvo foi o destino já consumido do caso 5, sem nova carreira, efeito ou clock C20. As consultas foram executadas dentro de `BEGIN READ ONLY`, encerrado com `ROLLBACK`; revisão, data, fingerprint de saúde e quantidade de origens coincidiram antes/depois. Não houve DDL/DML, índice, ANALYZE, alteração de settings ou acesso aos originais.

## Reconstrução da carga

O harness `backend/tests/qa/task030-readmany-plan.mjs` leu os 500 payloads imutáveis na ordem `events.aggregate_revision,event_index`, extraindo os primeiros IDs distintos como faz o envelope original: **11.000 pessoas e 1.459 ocorrências com disciplina**. A identidade foi capturada diretamente de `PostgresPlayerConsequenceStore.readMany`; não houve reimplementação do SQL. Depois de uma materialização real das 11.000 identidades, o getter `getContractMembershipData` recebeu seus 1.000 clubes e 11.000 ocorrências e forneceu o segundo SQL por captura. A materialização adicional foi necessária para reconstruir o argumento exato do getter; não é parte de um novo avanço.

O SQL de identidade não tem ORDER BY, portanto sua ordem de retorno e o hash do array contratual podem variar entre chamadas; os IDs da entrada esportiva foram reconstruídos em ordem definida. Não existe hash de parâmetros capturado no smoke original que permita alegar igualdade byte a byte com aquele request. As cardinalidades, escopo, origem dos IDs e SQL de produto são demonstrados nesta prova. Os planos mantêm os valores QA necessários à auditoria; nenhuma senha/URL de credencial foi gravada.

## Tentativas preservadas

1. [result.json](result.json): a identidade foi medida; a captura contratual não reconheceu espaços iniciais do SQL e o getter terminou seu SELECT normal. A asserção de captura falhou, saída 1. ROLLBACK e integridade passaram. É falha do harness, sem diagnóstico de defeito de produto.
2. [attempt2/result.json](attempt2/result.json): capturador corrigido somente com `trimStart`; os dois EXPLAIN concluíram, saída 0. Nenhuma tentativa foi apagada. Os números abaixo usam esta segunda tentativa completa.

## Resultado observado

| Medida | Identidade | Contratos |
| --- | ---: | ---: |
| Parâmetros em arrays | 11.000 pessoas / 1.459 ocorrências / zero clubes | 1.000 clubes / 11.000 ocorrências |
| Linhas retornadas pelo plano | 11.000 | 11.000 |
| Estimativa no nó superior | 12.255 | 5.500 |
| Planning Time | 16,335 ms | 4,214 ms |
| Execution Time do servidor | 173,684 ms | 81,843 ms |
| Elapsed do cliente para EXPLAIN | 221,092 ms | 94,089 ms |
| Shared buffer hits | 45.517 | 45.522 |
| Shared reads / temp read / temp written | 0 / 0 / 0 | 0 / 0 / 0 |

A materialização normal da identidade, separada do EXPLAIN, levou **129,150 ms** no cliente e retornou **2.211.001 bytes de JSON reserializado**. Esse tamanho é diagnóstico, não byte de protocolo. EXPLAIN ANALYZE executa a consulta sem enviar suas 11.000 linhas ao cliente; seu elapsed mede envio/parse do plano, portanto não deve ser comparado diretamente ao elapsed do SELECT do smoke. Planning Time é separado de Execution Time. Instrumentação e paralelismo também distinguem esse plano da execução original.

### Identidade

`Gather → Append` executa os dois braços da view. O braço snapshot não encontrou linhas neste save preparado. No braço preparado, a leitura sequencial de `catalog_world_player_base` visitou **78.405 linhas** no total (39.202,5 por loop, dois loops). Após join com overrides, o filtro de escopo/IDs removeu aproximadamente 67.404 linhas; 11.000 seguiram para buscas em `catalog_players_pkey`. Foram **11.000 Index Scans**, com 44.001 shared buffer hits nesse nó. O laço de materialização de `save_worlds` aparece 78.405 vezes, com uma linha já materializada; não corresponde a 78.405 requests SQL.

O plano sustenta que o filtro `person_id OR occurrence_id OR club_id`, através da view, não limitou a leitura inicial do catálogo a 11.000 linhas. Ele não demonstra sozinho ausência de índice apropriado nem que uma reescrita com UNION será melhor. Nenhum índice ou reescrita foi aplicado.

### Contratos

`Gather Merge` produz 11.000 linhas, contra 5.500 estimadas. A leitura sequencial do catálogo também visita 78.405 linhas; o filtro de ocorrências retém 11.000 antes das buscas por pessoa. Há **11.000 Index Scans** em `catalog_players_pkey`, novamente 44.001 shared buffer hits. O sort usa **quicksort em memória, 2.629 kB**; o hash de overrides tem um batch e 8 kB. Overrides estavam vazios para este alvo QA.

Os dados não sustentam hipótese de spill/hash em disco ou I/O frio nesta amostra: shared reads e buffers temporários foram zero. A subestimativa contratual de duas vezes é observável, mas este perfil não demonstra que corrigir estimativas eliminaria o custo. As buscas e a projeção dos campos contratuais continuam trabalho real.

## Interpretação e limites

O replay 5 registrou 204,819 ms para identidade e 176,212 ms para contratos no cliente durante escrita, além de outras parcelas do adapter. O perfil atual está aquecido, fora daquele lock/UOW e após os efeitos; health mudou, mas identidade, clubes e contratos permanecem compatíveis. A diferença de tempos não foi classificada como simples jitter. Os planos demonstram varreduras amplas e buscas repetidas; não isolam todo o custo de rede, parse, concorrência de fases, GC ou contenção daquela execução.

O candidato de separar seleção por pessoa e ocorrência em braços disjuntos permanece **não testado**. Uma eventual investigação deve preservar escopo, duplicação/nulos e ordem quando contratada; a view completa também possui o braço snapshot. Este relatório não recomenda mudança de produto sem comparação de resultados e planos pequenos/grandes.

SQL completo: [identidade](attempt2/identity.sql) e [contratos](attempt2/contract.sql). `attempt2/result.json` guarda hashes dos SQL e parâmetros, cardinalidades, planos completos e fingerprints. Lint do harness passou após importar explicitamente `node:buffer`. CPU e QA 55478 foram liberados após o diagnóstico. C20 continua bloqueado, sem clock 6 e sem aceite da TASK-030.
