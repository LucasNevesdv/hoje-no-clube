# TASK-024 — recorrência indexada por clube

O planejador indexa os termos por clube uma vez e preserva a ordem original ao selecionar cada lote de 16 clubes. A geração candidata feita no loader é reutilizada na etapa de cálculo após confrontar as origens materializadas. O oráculo unitário comparou os lotes indexados com o filtro antigo e os resultados com o candidato reutilizado; o teste pequeno em PostgreSQL passou.

No mês anual oficial, o tempo de gerar novamente a recorrência caiu de 1.253,3 ms para 66,5 ms; a geração candidata do loader caiu de 1.549,3 ms para 964,2 ms. O cálculo total do dia caiu de 4.591,3 para 3.624,1 ms. O worker completo levou **44.408,3 ms** contra **43.835,5 ms** na rodada anterior, pois a escrita variou de 29.368,8 para 30.810,5 ms; portanto não há ganho líquido demonstrado no tempo final. O oráculo anual concluiu com 88.326 pagamentos e 3.326 clubes conciliados. A meta inferior a 10 s continua aberta.

Evidências: `e4-recur-annual-clean/` e `backend/tests/unit/daily-recurring-plan.test.ts`. O pós voo do QA confirmou zero contas/saves/cópias e catálogo preservado.
