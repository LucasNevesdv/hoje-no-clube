# TASK-024 — agregação de receitas recorrentes dos clubes da IA

Estado: **autorizada para implementação e validação**, sem aceite da TASK-024.

Lucas autorizou em 2026-12-21 agregar tudo que for possível nos outros clubes, mantendo separados os lançamentos do clube controlado. Esta decisão abrange a folha da IA já autorizada e permite agrupar os direitos de TV e patrocínios recorrentes de cada clube da IA. Não autoriza alterar valores, categorias econômicas, datas de vencimento, prioridade de pagamento, saldo ou detalhamento consultável. Não se deve compensar receitas com despesas: são movimentos econômicos distintos, e a liquidação da receita antecede a avaliação de caixa para despesas.

Para receitas, a unidade agregável é o mesmo clube, competência e vencimento. O crédito liquidado tem o total exato em centavos. Cada origem conserva tipo, identificador, categoria, valor, contraparte e vencimento em detalhe imutável, com unicidade por save e consulta paginada no extrato. Relatórios por categoria reconstituem TV e patrocínio pelos detalhes, sem duplicar o crédito agregado no saldo.

A implementação deve preservar os lançamentos individuais de saves antigos e do clube controlado; proteger contra materialização dupla entre forma individual e agrupada; assegurar idempotência, rollback, concorrência, duas partidas do ledger, cópia e recuperação; e provar os resultados em PostgreSQL QA isolado e no avanço oficial de mês completo. O limite exigido por Lucas continua **inferior a 10 segundos** até o COMMIT. A autorização de granularidade não representa aceite técnico nem permissão para alterar dados preservados.

Evidência e desenho: `docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/e4b-revenue-group-design-readonly.md` e `e4b-ai-revenue-aggregation-estimate.md`.
