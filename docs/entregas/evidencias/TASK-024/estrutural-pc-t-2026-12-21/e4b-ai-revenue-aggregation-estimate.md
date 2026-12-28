# TASK-024 — hipótese de agrupar receitas recorrentes dos clubes IA

Estado: **diagnóstico local; nenhuma regra ou persistência alterada**. Fonte: execução anual oficial E4b com oráculo de domínio, `e4b-annual-hotloop-1/oficial-anual-cruzado.json` e `annual-worker.log` (QA isolado, catálogo SHA `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`). Esta hipótese exige decisão expressa do usuário; a autorização recebida foi apenas para folha salarial IA.

| Fonte | Linhas atuais | Clube controlado | Clubes IA | Se 3 receitas IA virassem 1 grupo por clube |
| --- | ---: | ---: | ---: | ---: |
| TV | 3.326 | 1 | 3.325 | detalhe de 3.325 |
| Patrocínio | 6.652 | 2 | 6.650 | detalhe de 6.650 |
| Total receitas | 9.978 | 3 | 9.975 | 3.328 obrigações e pagamentos; 9.975 detalhes |

Há 3.325 clubes IA, cada qual com 1 TV e 2 patrocínios no catálogo oficial deste ensaio. Mantendo 3.325 grupos de folha IA e 20 salários individuais do clube controlado, as obrigações/transações do mês cairiam de **13.323 para 6.673** (menos 6.650); as partidas do ledger cairiam de 26.646 para 13.346. Os centavos por clube e a consulta dos três componentes precisariam permanecer exatos.

## Parede medida e teto linear

Jan 1 gerou as 9.978 receitas: `events` 282,35 ms, `outbox` 107,34 ms, `obligationInserts` 1.014,51 ms; escrita total 1.508,94 ms, COMMIT 150,04 ms. Se o custo por linha fosse perfeitamente linear, reduzir 6.650 de 9.978 economizaria no máximo **676 ms em obrigações, 188 ms em eventos e 71 ms em outbox**, cerca de 935 ms nessas três etapas. Receipts, cálculo, commit e detalhe adicional não estão incluídos.

Jan 31 pagou 13.323 obrigações: `events` 486,03 ms, `outbox` 174,41 ms, `transactions` 932,47 ms e `entries` 954,77 ms. O `existingSettlementUpdates` de 985,90 ms atualizou essencialmente as 9.978 receitas criadas em Jan 1. Sob linearidade, menos 6.650 pagamentos dariam economia máxima aproximada de **242 + 87 + 466 + 477 + 657 = 1.929 ms** nessas cinco etapas. Receipts e validação no COMMIT podem variar; persistir 9.975 detalhes traria custo adicional.

Soma otimista das etapas explicitadas: **~2,86 s** antes do custo de detalhes. É uma extrapolação, não uma medição causal A/B: menos linhas mudam planos, WAL, índices, triggers e commit. Com worker atual de 14,399 s, a hipótese isolada ainda ficaria acima de 10 s. Um proxy teria de provar custo de grupos e detalhes com validação equivalente antes de qualquer promessa de ganho.

## Invariantes para eventual decisão

O clube controlado mantém TV e patrocínios individuais. Para cada clube IA e competência, o grupo deve preservar três origens consultáveis, nomes, categorias, parcelas, vencimentos e centavos. A obrigação do grupo só pode virar caixa no vencimento; receita não pode financiar salário antes disso. Eventos, outbox, ledger, recuperação, cópia, idempotência, autorização e saves legados exigem adaptação e prova independente.
