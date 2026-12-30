# TASK-030 — regressão de consulta pequena e roteamento conservador

Base: `bd739b6a5890bcb683d3de07ae700ac7eefbf29f`. Escopo autorizado: world reader PostgreSQL e testes de integração; sem migrations, índices, pool, timeout, PRNG ou regra esportiva. Nenhum commit/push pelo desenvolvedor.

## Regressão reproduzida

QA55478, contexto 92 aprovado, `BEGIN READ ONLY`, ABBA com bytes/hashes iguais. Em 1/2/10 clubes, remover o CTE aumentou claramente o custo esportivo: primeira rodada cliente A 2,33/2,09/14,14 ms → B 58,29/96,57/96,12 ms. Segunda rodada reproduziu A 5,52/2,20/7,66 → B 138,98/129,62/56,85 ms. Os buffers e tempos PostgreSQL por amostra estão nos JSONs; a diferença não foi classificada como jitter.

Crossover adicional com 20/50/100/250/500 clubes: não houve vantagem suficientemente estável para habilitar o caminho sem CTE abaixo de 1.000 clubes. A carga de 250 regrediu de 128,98 para 165,89 ms. Mantêm-se todos os dados negativos em `small-roster-abba.json` e `small-roster-crossover.json`.

Contratos com filtro explícito de ocorrências foram mais rápidos sem CTE nos cenários pequenos testados, preservando todos os hashes. Os pedidos de subset 128 em 1/2 clubes tinham apenas 20/38 ocorrências efetivas disponíveis; em dez clubes o subset tinha 128. Essa cardinalidade efetiva está explícita no artefato.

## Correção

A consulta mantém o CTE original quando não há filtro de ocorrência e existem menos de 1.000 clubes **únicos**. O getter público já deduplica clubes. Em 1.000+ clubes ou com filtro explícito de ocorrências (inclusive vazio), mantém o caminho sem CTE. A estratégia depende só dos parâmetros da leitura, nunca de revisão global, cache de save ou tempo do relógio.

Não mudam projeções, joins restantes, filtros, CASE de clube efetivo, ordem, parâmetros, resolução de contrato ou elenco integral usado em `assignChosenClubContracts`. Snapshot v1 segue seu caminho anterior.

## Validação final

ABBA final executou o SQL **gerado pelo getter de produto** contra a base real; o adaptador apenas capturou a construção da consulta e a executou depois integralmente para comparar resultados. Para 1/2/10 clubes, A e B agora usam o mesmo CTE original, removendo a regressão do plano. Para 1.000 clubes, A 472,37 → B 371,95 ms cliente; PostgreSQL 176,68 → 147,34 ms. Todas as linhas, bytes e hashes são iguais. Artefato: `roster-routing-final-abba.json`. Sem nova execução C20.

Testes de fronteira: 999/1.000 clubes únicos em função pura de estratégia; getter real com 1.000 entradas repetidas representando dois clubes conserva CTE; listas vazias e filtro de ocorrências vazio. A pequena fixture de integração não inventa 1.000 clubes de catálogo: o caminho grande completo foi medido separadamente no catálogo real. A matriz de overrides executa ambas as formas SQL nos mesmos dados PostgreSQL reais por adaptador de consulta, comparando com a forma antiga: transferências dentro/fora, released/null, mesmo clube-base, flag ausente, estado parcial, múltiplos clubes e scope alheio.

`roster-routing-final-focal.json`: **69 aprovados, zero falhas, zero pulados**, incluindo 36 integrações PostgreSQL nos dois formatos. Lint, typecheck, arquitetura, build backend e diff check aprovados. Sem alteração de dados nos benchmarks; fixtures próprias são transacionais e revertidas por rollback.

Scripts preservados como `small-roster-proof.mts.txt`, `small-roster-crossover-proof.mts.txt` e `roster-routing-final-proof.mts.txt`. Estado: PRONTA_PARA_REVISAO do patch focal, não aceite do usuário. Limites de clique/worldReady continuam dependendo do C20 coordenado.
