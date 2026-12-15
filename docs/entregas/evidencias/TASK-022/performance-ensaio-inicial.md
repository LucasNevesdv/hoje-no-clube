# TASK-022 — ensaio inicial no catálogo oficial (parcial)

Ambiente: cluster QA isolado `127.0.0.1:5433`, sistema `7719575185206327136`, banco `gestor_futebol_dev` com 27 migrations e catálogo oficial ativo `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`. Antes da escrita, o [gate](qa-dev-work-gate-before.json) confirmou owner/marker, zero contas/saves/cópias e versão do catálogo. O desenvolvedor criou apenas a conta `69bc0957-e065-4752-9e4e-af799cb2d711` e o save descartável `17f41488-f66f-53d3-b0c4-b07aaa88e95c`, identificados `TASK022_DESCARTAVEL_DO_NOT_KEEP`. Os bancos originais 5432 não foram usados.

| Etapa | Resultado observado | Duração |
| --- | --- | ---: |
| Inicialização da carreira `catalog_base_v2` com base oficial preparada | `ready` | 202 ms |
| Primeira etapa da agenda de janeiro/2027 | 48 obrigações | 56 ms |
| Agenda de receitas do mês completo | 3.326 TV + 6.652 patrocínios = 9.978 obrigações; 208 lotes; cursor completo; zero bloqueios | 26,85 s após primeira etapa |
| Primeira etapa de folha em 31/01/2027 | 382 salários | 139 ms |
| Folha do mês completo | 78.348 salários de atletas vinculados; 208 lotes; cursor completo; zero bloqueios | 22,56 s após primeira etapa |
| Agenda total antes de liquidar | 88.326 obrigações | — |
| Liquidação serial inicial de 256 recebíveis | 256 liquidados, sem avançar o resto | **21,37 s** |

**Achado PERF-22-01 (bloqueante, em correção):** a geração em lote escala para o mês oficial, mas o primeiro lote de liquidação ainda chamou gravações individuais e levou 21,37 s para 256 recebíveis. O ensaio foi interrompido nesse ponto; extrapolação não é resultado de teste. O desenvolvedor está substituindo a liquidação por SQL em lote e usará o mesmo save para provar retomada sem repetir os 256 créditos. Nenhuma conclusão de desempenho final ou de reconciliação é feita antes da repetição medida e dos checks de ledger/eventos.

### Revalidação parcial após SQL em lote

No **mesmo** save, com 256 recebíveis anteriormente liquidados, o novo `settleDueBatch` liquidou os próximos 256 em **0,889 s** sem repetir os anteriores. Mais 37 lotes concluíram os **9.978 recebíveis**, com **27,864 s** medidos nessa sequência. A primeira leva salarial liquidou 382 obrigações em **0,770 s**; 50 levas seguintes liquidaram mais 19.030 salários em **25,607 s**. No checkpoint de 10.360 transações, havia 20.720 partidas com soma zero. O restante da folha, a transição para atraso e a recuperação ainda estão em execução; o achado permanece aberto até a prova integral.

Os **157 lotes restantes** levaram **84,143 s**. Ao fim, as **88.326/88.326 obrigações** de janeiro estavam `settled`: 78.348 salários, 6.652 patrocínios e 3.326 TV. O livro continha **88.326 transações e 176.652 partidas**, cuja soma global foi **zero**. O catálogo tinha caixa inicial suficiente para pagar todos os clubes nesse primeiro mês; por isso houve **zero alertas e zero eventos de salário atrasado**. Um cenário QA separado de insuficiência e a recuperação da cópia com esse volume ainda são gates abertos. O achado de liquidação serial foi corrigido no ensaio, mas só será fechado após esses gates e a revisão independente.
