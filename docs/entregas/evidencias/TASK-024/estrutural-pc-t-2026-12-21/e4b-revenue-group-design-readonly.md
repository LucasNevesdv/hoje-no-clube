# TASK-024 — desenho de hipótese, receitas recorrentes dos clubes IA

Estado: **somente análise; decisão de produto pendente**. Não há migration, código ou dado de produto para esta hipótese. A medição e o limite de ganho estão em `e4b-ai-revenue-aggregation-estimate.md`.

## Contrato econômico proposto para decisão

Na competência do catálogo oficial medida, cada clube IA recebe 1 direito de TV e 2 patrocínios. Uma obrigação agregada por `(account_id,save_id,club_id,competence)` teria soma exata dos 3 membros, mesmo vencimento e estado de liquidação. O clube controlado manteria as 3 obrigações individuais. Cada detalhe reteria `source_type`, `source_id`, parcela, categoria, contraparte, valor em centavos, vencimento, nome e fingerprint. O grupo só vira caixa no vencimento; nenhuma antecipação. Origem individual previamente materializada exige fallback para os demais membros no save legado, como no desenho da folha IA; não criar grupo parcial.

Isso **não** transforma TV e patrocínio na mesma categoria de relatório. A apresentação de composição financeira precisa explodir os detalhes por categoria: TV mantém 3.326 origens e 486.280.290.000 centavos; patrocínio mantém 6.652 origens e 306.301.630.000 centavos no ensaio anual, apesar de menos obrigações e transações físicas. O extrato pode mostrar um crédito agregado de clube IA com expansão paginada das três fontes, enquanto os relatórios de origem mostram linhas separadas.

## Persistência e integridade exigidas

Um header de grupo de receita teria chave de negócio única por clube/competência e referência à obrigação. A tabela de detalhe teria origem econômica única por save, FK ao header, checagem de soma/contagem/categoria/vencimento no COMMIT, imutabilidade após COMMIT e proteção cruzada contra obrigação individual com a mesma origem. Cabeçalho, detalhe, obrigação, transação, duas partidas, recibos, evento e outbox pertencem à mesma transação do dia. Idempotência e retry repetem os mesmos IDs e fingerprints; tentativa parcial faz rollback integral. Concorrência usa o lock do save.

O evento de criação do grupo precisa carregar contagem, soma e IDs/fingerprint auditáveis; o evento de liquidação precisa conciliar exatamente o grupo. Uma UI de detalhe lê por conta/save/clube e pagina sem vazamento entre contas. Em estorno, a transação agregada conserva duas partidas e o vínculo de origem; valores por fonte continuam no detalhe. Cópia, snapshot_v1 e recuperação incluem header/detail em ordem de FK, reatribuem xid de criação e validam soma, contagem, clube, origens e categoria antes de declarar cópia utilizável. Saves antigos sem grupos continuam individualizados.

## Proxy falsificável antes de implementação

No QA5433 verificado e vazio, criar save descartável e usar transações com rollback. A/B com 3.325 grupos IA, 9.975 detalhes, 3 créditos individuais do controlado e os mesmos centavos. Comparar `writeMs`, WAL, COMMIT, custos de FK/trigger e `pg_stat_statements` contra o baseline oficial de 9.978 receitas individuais. Testar origem duplicada entre formas, soma errada, grupo parcial, clube controlado, corrida de dois jobs, falha antes do COMMIT, retry e cleanup em cascata. Um proxy sem as garantias novas oferece somente limite otimista, não aceite técnico.

## Limite de desempenho

Extrapolação linear das etapas medidas sugere ganho otimista de ~2,86 s antes da escrita adicional de 9.975 detalhes. O worker atual ficou em 14,399 s. Mesmo autorizada e implementada corretamente, essa alteração isolada não comprovaria o limite de 10 s; precisa de A/B oficial com todas as garantias.
