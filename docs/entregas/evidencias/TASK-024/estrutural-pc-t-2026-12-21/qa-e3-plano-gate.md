# TASK-024 E3 — plano QA para INSERT direto no estado final

Estado: **planejado, não executado**. Nenhuma escrita no QA nesta preparação.

## Porta de segurança

Antes de cada execução confirmar QA `127.0.0.1:5433/gestor_futebol_test`, cluster `7719575185206327136`, owner `futebas_migrator`, marker `futebas:task-004:test`, catálogo 78.405 jogadores/8.232 partidas modelo, migrations esperadas, zero contas/saves/cópias e filas `finance_validation_queue`/`finance_validation_arm` vazias. Criar somente conta/save descartáveis próprios. Pós-teste exige os mesmos contadores e catálogo; nunca escrever em 5432 ou QA dev.

## Casos discriminantes (ordem)

| ID | Situação | Oráculo obrigatório |
| --- | --- | --- |
| E3-01 | Competência do dia gera obrigação de 1 centavo e a liquida no mesmo plano. | No COMMIT, uma obrigação `settled` criada diretamente, **zero UPDATE dessa linha** (contador por SQL/fase), uma transação, exatamente duas partidas somando zero, evento `finance.obligation-recorded` e `finance.obligation-settled` com respectivos outbox; payload, clubes, valor e data exatos. Extrato/API após reabrir save mostra pagamento. |
| E3-02 | Obrigação já agendada antes do dia, vencendo nesse dia. | Caminho de UPDATE preservado: `scheduled→settled`, mesmo ID/termos, evento de criação original, um evento de liquidação, uma transação/duas partidas, sem duplicar obrigação. Cobrir também `overdue→settled` se o plano aceita esse estado. |
| E3-03 | Criada no dia e sem caixa; outra obrigação menor vem depois. | Estado `overdue` com colunas de liquidação nulas, nenhum ledger de pagamento; ordem para no primeiro impagável, alertas/eventos/outbox coerentes. Um crédito interclubes na mesma data deve ser aplicado na ordem oficial se pertinente ao plano. |
| E3-04 | INSERT final falsificado: evento de origem ausente/divergente, evento de liquidação ausente/divergente, uma perna, soma não zero, mesmo clube como pagador e recebedor. | Cada variação retorna 23514/55000 ou FK pertinente **no COMMIT** e reverte também recibo, eventos, outbox, ledger, obrigação, revisão e progresso. Manter controle válido no mesmo fixture. |
| E3-05 | Falha injetada depois de todos os INSERTs e antes do COMMIT; repetir com mesma chave após rollback. | Nada persiste na primeira tentativa; segunda produz exatamente um resultado. Repetir após COMMIT com resposta perdida: replay idempotente, sem novos IDs, eventos, pagamentos ou revisão. |
| E3-06 | Cópia/recuperação do save liquidado e retomada. | `catalog_base_v2`: cópia utilizável com obrigação final, ledger e outbox; restaurar e comparar IDs/centavos/estado. `snapshot_v1`: testar em fixture realmente compatível e pequena; o teste anterior em conversão artificial de save oficial falhou 54000 por JSONB >256 MiB, portanto esse resultado não aprova nem reprova a candidata E3. |

## Evidência e limites

Registrar `qa-e3-*.mjs` e `qa-e3-*.json` nesta pasta, incluindo SHA, migration, identidade do cluster, contagens antes/depois, SQLSTATE, filas, revisão, IDs sanitizados e tempo separado de escrita/COMMIT. Para E3-01 comparar plano antigo/novo em save oficial pequeno equivalente, e só então executar o mês oficial completo com oráculo anual/cruzado; esse benchmark pertence a etapa posterior. Capturas HTTP/navegador somente quando o fluxo do jogador for acionado. A mudança de ordem observada no diff atual do writer ainda **não prova** INSERT direto no estado final: ela move INSERT de obrigação para depois de transações/partidas, mas mantém UPDATE posterior.
