# TASK-024 — plano independente de QA para o gate inferior a 10 s

**Estado:** plano somente leitura. O QA5433 está sob uso do desenvolvedor; nada abaixo foi executado. A correção explícita mais recente de Lucas fixa o gate em **estritamente menos de 10 s** (10,000 s falha), preservando os cenários e três rodadas por cenário do adendo e sem apagar o histórico. Migration 0031 e protótipo 0032 estão apenas no PC T até publicação confirmada.

## Experimento A/B/C de 1.024 liquidações

1. Congelar uma fixture **própria** no QA, com mesma versão de catálogo, regras, seed, data, contratos, saldos e sequência ordenada de créditos. Verificar equivalência inicial por SQL. `CREATE DATABASE ... TEMPLATE` e reset global não fazem parte do plano. A recuperação/cópia de save própria só será usada após prova de identidade e efeito; se não criar estados equivalentes, a comparação fica bloqueada.
2. A é o writer atual completo; B é a candidata 0032 após diff e migration QA verificados; C persiste em SQL de conjunto o **plano de pagamentos já calculado pelo oráculo A**. Cronometrar produção do plano separadamente. C deve escrever eventos, outbox, obrigação, transação, duas partidas e liquidação pelas constraints/triggers reais e terminar em **COMMIT durável**. C é ensaio de limite de persistência, sem status de código de produto. Não desabilitar triggers nem usar ROLLBACK como medição do trigger diferido.
3. Alternar ordens A/B/C em fixtures equivalentes, registrar rodada fria/quente, p50/pior, cronômetro monotônico do início ao COMMIT, UoW corpo/COMMIT, número de UoWs e round trips, `pg_stat_statements`/`pg_stat_user_functions` após flush, WAL e bytes por obrigação. Tempos aninhados não são somáveis. No primeiro lote válido, verificar 1.024 liquidações exatas e 2.048 partidas. Só escalar para 4.096/volume representativo se oráculo e ganho justificarem. Se C não conseguir compor um evento/outbox válido sem mudar contrato, registrar o contrato faltante e bloquear C; não medir um atalho inválido.
4. Oráculo independente: por identidade econômica, comparar `account/save/source_type/source_id/installment_number`, club/beneficiário/contraparte, due/settled date, direction, valor em centavos, estado, evento/outbox e recibo, transação única, partidas `cash`/contrapartida com sinais e conta corretos. Exigir `EXCEPT` nos dois sentidos depois de normalizar apenas UUIDs gerados e timestamps técnicos. D02 Ana 60/Bruno 50/Carlos 10 com caixa 100 paga Ana e conserva 40; cadeia/ciclo interclubes preservam ordem de crédito. Nenhuma obrigação futura liquidada.

## Matriz negativa focal das migrations 0031/0032

| ID | Tentativa na fixture própria | Oráculo após COMMIT/rollback |
| --- | --- | --- |
| 31-R | Evento recorded sem campo ou com JSON null em `sourceType/sourceId/installmentNumber/amountCents/clubId`; valor divergente | COMMIT rejeitado `23514`, zero obrigação/evento/outbox persistido pela transação |
| 31-S | Evento settled sem campo/null/divergente em `obligationId/transactionId/amountCents/direction/settledGameDate/payerClubId/recipientClubId` | COMMIT rejeitado; obrigação anterior permanece scheduled/overdue, zero transação/ledger parcial |
| 31-N | Contraparte externa legitimamente nullable e payload com chave explícita JSON null | COMMIT válido se writer atual gera esse contrato; cents/ledger/extrato iguais |
| 31-X | Evento/outbox de outro save/conta, outbox ausente, origem duplicada | Rejeição e isolamento; nenhum estado alheio muda |
| 32-1 | Cabeçalho com apenas uma partida; duas com soma/sinal/conta/club errados | COMMIT rejeitado, nenhuma transação parcial |
| 32-3 | Terceira partida com `entry_number=3`, inclusive inserida depois de `SET CONSTRAINTS ... IMMEDIATE` | CHECK rejeita antes de COMMIT; nenhuma partida extra |
| 32-M | UPDATE/DELETE posterior de partida/cabeçalho previamente validado; reversão | Imutabilidade/privilegio/constraint rejeita estado inválido; reversão válida mantém duas partidas e conciliação |
| 32-R | `snapshot_v1`/`catalog_base_v2`, cópia íntegra/adulterada, interrupção entre lotes, replay e dois workers | Retomada idempotente; rollback total do lote falho; ledger/eventos/outbox iguais ao oráculo |

Cada caso registra estado PostgreSQL após a transação, revisão, data mundial e saldos; texto de erro isolado não basta. O QA não deve usar bancos originais nem QA dev para escrever.

## Cronometria de aceite

Com código final e `npm run dev` apontado ao QA identificado, testar pelo menu real: **véspera→primeiro dia do mês seguinte utilizável** e **mês oficial completo→carreira utilizável** em calendários anual e cruzado. Registrar também dia comum e primeiro avanço após reinício. Separar aceite HTTP, `job.completed` + data/financeiro persistidos e primeira tela/extrato corretos, sem deslocar custo para criação ou consulta posterior. Exigir pelo menos três execuções **por cenário**, inclusive primeira após reinício, publicar todas e o pior tempo. Oráculo oficial: 88.326 obrigações/transações, 176.652 partidas, 3.326/3.326 clubes reconciliados, soma zero, datas/categorias/origens sem duplicata ou evento futuro. O gate estritamente inferior a 10 s só passa quando ambos os avanços relevantes completam com efeitos consultáveis; caso contrário, TASK-024 continua `EM_ANDAMENTO`.
