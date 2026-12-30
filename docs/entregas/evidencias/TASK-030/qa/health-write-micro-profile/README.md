# Microperfil de escrita física — bloqueio do PostgreSQL

**Atualização:** a tentativa original abaixo foi preservada. O coordenador autorizou depois um parent também temporário, contendo por `SELECT` a chave real do save. A comparação A/B/C/A concluiu com rollback e integridade preservada; veja `resultado.md` e `attempt2.json`.

**Bloqueado antes da medição.** Na conexão nova de migrador ao QA 55478, o PostgreSQL rejeitou a FK da tabela temporária para o parent real:

`42P16: constraints on temporary tables may reference only temporary tables`

A instrução rejeitada foi `ALTER TABLE pg_temp.qa_t030_health_micro ADD CONSTRAINT qa_t030_health_micro_save_fk FOREIGN KEY(account_id,save_id) REFERENCES public.saves(account_id,id) ON DELETE CASCADE`.

O guard confirmou host `127.0.0.1`, porta `55478`, identificador `7725132425213907052`, diretório `C:/w/t030-runs/pg55478/data`, owner/marcador test e os 92 checksums LF. O escopo lido foi o alvo real da amostra 2, com 11.000 estados físicos. Credenciais ficaram privadas.

A sessão executou `BEGIN`, criou apenas `pg_temp.qa_t030_health_micro` com `LIKE public.save_player_health INCLUDING ALL` e verificou persistência temporária, namespace próprio, owner e nome exato. O CHECK estrito foi copiado e nenhuma FK havia sido copiada. A tentativa de adicionar a FK autorizada falhou; a sessão terminou com `ROLLBACK` no bloco de finalização.

Nenhum INSERT, TRUNCATE ou EXPLAIN foi executado, e nenhuma das variantes A/B/C foi medida. A tabela temporária ficou ausente após rollback. O fingerprint público do alvo permaneceu igual antes/depois: 11.000 linhas, SHA256 `2f76fa0a201c4ee0af67157eed17eab63a987caffc07aa46b74b98487eaeea8c`. Nenhum DDL/DML foi enviado a tabelas públicas, nenhum parent fictício foi criado e nenhuma configuração ou índice de produto foi alterado.

O resultado bruto está em `attempt1.json`; o harness é `backend/tests/qa/task030-health-write-micro.mjs`. O comando saiu com código 1, coerente com o bloqueio. Não há número para atribuir ao CHECK, à FK, ao heap ou ao WAL. Mesmo uma medição TEMP viável não equivaleria ao WAL/I/O de uma escrita persistente.

Parecer: este desenho TEMP com FK ao parent público não pode produzir a comparação pedida. Qualquer alternativa requer novo desenho e autorização do coordenador; nenhuma foi executada. O estado de C20 continua bloqueado por desempenho, sem aceite da TASK-030.
