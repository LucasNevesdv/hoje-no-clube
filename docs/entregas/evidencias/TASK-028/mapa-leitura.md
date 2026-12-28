# TASK-028 · mapa das consultas esportivas

O engenheiro de software inspecionou a R4 em `ee22c4df53875dff987e08fb8ba3a6cb7cd704d5`. A API anterior já registrava classificação por divisão e porta de leitura de calendário, e a central ainda deixava os cartões Calendário e Competições sem destino.

| Informação | Fonte efetiva |
| --- | --- |
| Data e clube atual | Carreira autorizada e pronta, com `current_club_id` quando disponível. O clube de origem da projeção não identifica uma carreira após troca de controle. |
| Próximo compromisso e atraso | Visão efetiva de datas indexada, escopo por clube e ordenação por data e identificador. O primeiro jogo vencido é separado do primeiro jogo de hoje ou futuro. |
| Resultado e pendência | Mescla por edição e confronto. Uma confirmação nativa é fonte autoritativa. A publicação corrente fornece datas corrigidas, pendências e confrontos externos, inclusive os confirmados que não aparecem no índice esparso. |
| Classificação | Campos e ordem de `save_world_standings.table_rows`. No grupo externo, uma regra existente só pode produzir classificação quando participantes, placares e critério estão disponíveis na fonte autorizada. |
| Agregado e pênaltis | O resultado da partida traz gols e pênaltis separadamente. A ligação confirmada da volta com a ida informa quais jogos compõem o confronto. |
| Catálogo do explorador | País, divisão e estados esportivos do save. Metadados complementares explícitos ficam vinculados à versão do catálogo em `catalog_root_data`. O catálogo oficial consultado cobre 96 países e 200 registros de divisão ou grupo. As três definições oficiais de alinhamento têm origem no Brasil e na Alemanha. |

A decisão de implementação é uma leitura consistente e curta por conta e save. A API deve verificar a carreira e usar a mesma visão da data, clube, revisões e dados consultados. Paginação e filtros recebem a versão do recorte. As chaves públicas de edição e confronto preservam o par sem expor o identificador interno de copas com conta embutida. A consulta de nomes e escudos ocorre em lote. O produto apresenta indisponibilidade se a liga, grupo, fase ou torneio não existe no save. Os alcances internacional e secundário serão exercitados com catálogo sintético de QA, separado do catálogo oficial.

O caminho do relógio, a view indexada, o worker e as regras financeiras ficam fora da implementação do leitor. Ao retornar da central, apenas os dados esportivos pertinentes são solicitados. A comparação dirigida verifica se a atualização das prévias introduz custo confirmado no avanço.
