# Complemento de engenharia — origem futura já materializada

Achado adicional do QA dentro de FIN-023-01: GET deduplicava o salário futuro corretamente, mas o worker tentava inserir outro ID para a mesma identidade econômica e falhava na chave única. A obrigação de agosto, todos os campos comparados e o cursor foram preservados para repetir a regressão. O engenheiro analisou somente código, sem testes/banco; o coordenador aprovou o plano abaixo.

1. Depois do lock existente do save, consultar em lote `(account_id,save_id,source_type,source_id,installment_number)`, incluindo liquidadas. Evitar N+1 e `ON CONFLICT DO NOTHING` silencioso.
2. Comparar equivalência econômica: catálogo, clube, direção, categoria, tipo/ID da contraparte, ID do beneficiário, origem, parcela, centavos, moeda e vencimento. A competência faz parte da origem determinística. Nomes/sort key são rótulos persistidos; não exigir igualdade do fingerprint que inclui nomes. Não alterar a regra do comando público `createObligation`.
3. Reutilizar integralmente ID, nomes, fingerprint, eventos e liquidação existentes. Não reabrir nem liquidar novamente uma obrigação já paga.
4. Se todo o lote já existe, atualizar somente o cursor operacional na mesma UoW/transação, como o caso vazio existente. Retornar `claimed:true,obligations:0`; nenhum novo evento, receipt, revisão, outbox, abertura ou pagamento. Queda antes do commit refaz a conferência; depois retoma o cursor.
5. No lote misto, apenas ausentes entram em IDs, contagem, payload e índices de eventos. O cursor avança pelos clubes examinados. Divergência econômica gera conflito e rollback integral, inclusive cursor.

Provas requeridas: mesma origem de agosto preservada até dezembro; reuso total sem efeito financeiro; lote misto; nomes distintos economicamente equivalentes preservados; conflitos de valor/data/categoria/partes revertidos; liquidadas e dois workers concorrentes sem duplicação. Nenhuma migration/tabela nova foi considerada necessária.
