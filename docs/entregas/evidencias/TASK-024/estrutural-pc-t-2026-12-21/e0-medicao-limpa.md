# TASK-024 E0 — janela anual exclusiva

Estado: medição limpa de referência, **não** medição de aceite da C5. Código local `82fe9ec` com instrumentação opt-in de teste, PostgreSQL 18.7 no cluster QA 5433 `7719575185206327136`, 35 migrations, Node 26.14.0, catálogo oficial com 3.326 clubes, 78.405 jogadores e 8.232 partidas modelo. O QA dev protegido permaneceu com 1 conta/1 save; não houve escrita nele ou na 5432.

Antes do worker, o teste verificou identidade e inventário, executou `pg_stat_statements_reset()` e `pg_stat_reset()` e começou amostragem de `pg_stat_activity` a cada segundo. **176 amostras; 0 inválidas**: apenas `gestor_futebol_test`, todas as conexões do run com `application_name=task024-e0-annual-b`. O snapshot SQL foi gravado imediatamente após o worker, antes das consultas de reconciliação. A consulta de texto normalizado posterior apenas mapeou os `queryid` do snapshot, sem substituir seus tempos.

| Medida | Resultado |
| --- | ---: |
| Worker, calendário anual 01/01→31/01 | 176.008 ms |
| Até estado utilizável, incluindo preparação e pedido | 177.416 ms |
| `worker.world` inclusivo | 164.804 ms |
| `worker.recurring` fora de `world` | 9.237 ms |
| `worker.due` fora de `world` | 711 ms |
| `uow.commit:worker.world` | 34.686 ms |
| `validate_finance_batch` (`pg_stat_user_functions`) | 663 chamadas; 33.843 ms |
| FK `events → command_receipts` (queryid `-4016585190887850185`) | 707.560 chamadas; 28.595 ms |
| INSERT de obrigações | 416 comandos; 88.326 linhas; 21.686 ms |
| INSERT de outbox | 663 comandos; 176.652 linhas; 15.466 ms |

`worker.world` inclui várias unidades de trabalho e o tempo da função de validação está dentro do COMMIT; **não somar** essas linhas. Ainda não há instrumentação separada de planejamento, leitura e escrita porque a C5 não está ligada ao worker. A discrepância entre duração do teste e `workerMs` inclui preparação, pedido, asserts e limpeza.

O teste oficial passou: 3.326 clubes reconciliados, 176.652 partidas com soma global zero. Pós-teste: contas/saves/cópias `0/0/0`, digests dos saves iguais ao pré-teste, catálogo oficial intacto. Dados brutos em `e0-annual-clean-b/`. A tentativa anterior `e0-annual-clean/` foi invalidada porque o pool fixava `application_name=gestor-de-futebol`; não foi usada para atribuição.
