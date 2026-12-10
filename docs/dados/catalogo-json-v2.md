# Mapeamento do catálogo JSON v2

## Versão e publicação

O arquivo de entrada é `data/source/futebas_base_completa.json`, no formato `futebas-paises-enriquecidos-v2`. Para distribuição no GitHub, o arquivo de 138 MB também é armazenado como `data/source/futebas_base_completa.json.gz`; `catalog-cli` prefere o original local e usa a cópia comprimida quando o original não está presente. O leitor descompacta antes de calcular SHA-256, portanto o hash da fonte lógica continua `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`. Cada importação recebe uma versão pelo SHA-256 dos bytes originais descompactados. A versão só passa a `complete` e `is_active = true` depois de os lotes e as contagens persistidas serem conferidos em uma transação de publicação. Consultas usam exclusivamente essa versão ativa completa.

O arquivo é somente leitura. Repetir o mesmo hash concluído não insere linhas novamente. Uma falha deixa a versão em `failed` ou `importing`, que permanece fora das consultas; uma versão ativa anterior continua disponível.

## Mapeamento relacional

| Origem | Persistência | Mapeamento e preservação |
|---|---|---|
| `formato` e hash do arquivo | `catalog_import_versions` | Hash SHA-256 como chave da versão; formato, arquivo, bytes, estado e contagens esperadas/importadas. |
| Demais campos da raiz | `catalog_root_data` | Uma linha por chave de preparação, regras, patrocinadores e parâmetros. O valor JSONB preserva o tipo e a estrutura originais. |
| `paises[]` | `catalog_countries` | ID recebido, nome, arquivo de origem, parâmetros econômicos JSONB e campos adicionais. `temporada_origem` é JSONB escalar para manter string ou ano numérico. |
| `paises[].divisoes[]` | `catalog_divisions` | ID, país, nome, temporada original JSONB, nível, ordem de origem, parâmetros financeiros JSONB e campos adicionais. |
| `divisoes[].clubes[]` | `catalog_clubs` | ID, país e divisão por chaves estrangeiras, nome, ordem, reputação, força do elenco, dados financeiros e base inicial JSONB, além dos campos adicionais. |
| `clubes[].estadio` | `catalog_stadiums` | Uma associação por versão e clube. Guarda ID de origem, nome, capacidade, conforto, ocupação, preços, melhorias e campos adicionais. O ID de estádio recebido **não é único na origem**; não é usado como chave. |
| `clubes[].perfil_treinador` | `catalog_coaches` | ID do perfil, clube, nome, overall, estrelas, estilo, formação, domínio de estilos, atributos, salário e origem editorial. A string original `treinador` do clube também permanece nos campos adicionais. |
| `clubes[].jogadores[]` e `jogadores_livres[]` | `catalog_players` | Uma linha por ocorrência e pelo ID recebido. Campos físicos, idade-base, overall, atributos, resumo, overall por posição, potencial, perfil, estado inicial, finanças, contrato e origem são colunas ou JSONB por grupo. `is_free` diferencia livres; livres mantêm `club_id` nulo e `previous_club_id` quando fornecido. |
| Posição principal e posições secundárias | `catalog_player_positions` | Linhas ordenadas por ocorrência, com código da posição e indicador de posição principal. Também há os códigos em `primary_position`/`secondary_positions` para montar os resultados de consulta. |

As tabelas de entidades não guardam o documento inteiro em uma coluna. Coleções aninhadas foram separadas por relacionamento; grupos variáveis e campos recebidos são preservados em JSONB. `extra_fields` contém qualquer campo da entidade não listado como coluna/grupo normalizado. Dados financeiros não são arredondados durante a importação.

Chaves estrangeiras incluem a versão do catálogo: um clube não pode apontar para país/divisão de outra versão e uma ocorrência vinculada não pode apontar para clube inexistente. A chave de atleta é a ocorrência fornecida, não um `person_id`; nomes iguais não geram fusão ou exclusão.

## Índices de consulta

- Países e clubes têm índices de prefixo por nome.
- Divisões e clubes têm índices por país, divisão e ordem de origem.
- Atletas têm índices por clube/ordem, atleta livre/overall, idade-base e overall.
- Posições têm índice por código e atleta, incluindo posições secundárias.

Busca por nome usa prefixo (`namePrefix`) para aproveitar o índice. Filtros disponíveis na aplicação: país, divisão, clube, nome-prefixo, posição, overall mínimo/máximo, idade-base de 2026, condição de atleta livre e paginação até 100 itens. Filtros de país/divisão em atleta livre usam o clube anterior, quando presente; isso é apenas a origem do registro, não vínculo atual.

## Integridade e auditoria da entrada

A importação confere formato, tipos usados no mapeamento, campos obrigatórios, unicidade de IDs de país/divisão/clube/treinador/ocorrência e referências recebidas. Não recalcula atributos, não corrige transferências e não resolve identidade por nome.

A auditoria existente registra 96 países, 200 divisões/grupos, 3.326 clubes, 78.405 ocorrências, 78.348 vinculadas, 57 livres e 3.326 perfis de treinador. Ela também registra 7.255 grupos de nomes normalizados repetidos e 2.264 referências FC reutilizadas; esses dados permanecem como ocorrências separadas. A auditoria informa o hash do arquivo-base anterior usado na preparação; o hash da versão enriquecida importada é registrado separadamente em `catalog_import_versions`.
