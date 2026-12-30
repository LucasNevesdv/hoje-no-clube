# Incremental 0093 nos clusters QA autorizados

Executado em 30/12/2026, fonte congelada `1871dc16a1d27f05793ca915de245f847691d427` em `C:/w/q30uf-93`, LF, sem `.env`, dependências por junction. Os checkouts anteriores foram preservados. PostgreSQL 18.7; Node 26.14.0. Nenhuma conexão5432/55475 e nenhum reset/cleanup.

Os contextos privados `ctx55477-93.ps1`, `ctx55478-93.ps1` e `ctx55480-93.ps1` apontam para os bytes SQL dessa árvore. `Confirm-Targets` validou as cinco URLs, host/porta, system identifier, diretório, roles, owner, marcadores e todos os checksums registrados antes e depois. Inventários **antes** foram persistidos antes da primeira migration.

| Cluster | System identifier | dev antes/depois | test antes/depois | Contas/saves test preservados |
| --- | --- | --- | --- | --- |
| 55477 | 7725105350507342928 | 92→93 | 92→93 | 0/0 |
| 55478 | 7725132425213907052 | 92→93 | 92→93 | 8/8 |
| 55480 | 7725135764208011556 | 92→93 | 92→93 | 0/0 |

Comandos normais: `node --import tsx backend/scripts/database-cli.ts dev` e `... test`, uma execução por destino, saída0. A única migration aplicada foi `0093_fast_health_validator`, SHA-256 `b37d1f2a5d72423e784db7200b8d4c21b31dddf66edae25d5c232a51a4d045bb`. Nenhum checksum histórico foi reescrito. A 0089 e a 0092 conservaram os hashes registrados.

Os seis inventários completos abaixo mostram igualdade exata de contagens de tabelas públicas, datas/revisões/saves, versões de catálogo e digests de saúde, disciplina, origens, eventos, outbox e recibos. Owner/ACL dos validadores permaneceram iguais; somente a definição da função de saúde mudou, conforme esperado. A definição de disciplina permaneceu igual. A criação do destino novo do smoke 5 ocorreu **depois** destes inventários e é setup QA separado.

- [55477 antes](55477-before.json) e [depois](55477-after.json).
- [55478 antes](55478-before.json) e [depois](55478-after.json).
- [55480 antes](55480-before.json) e [depois](55480-after.json).

## Contraprovas independentes da função pública instalada

Após o smoke 5, o harness `backend/tests/qa/task030-public93-counterexamples.mjs` comparou a função pública93 com a definição literal da0090, copiada apenas para `pg_temp` dentro de transação. Foram 11 entradas pequenas, incluindo SQL NULL, JSON null, buckets vazios/duplicados, data bissexta válida e século inválido, número enorme, overflow de parse e frações com 4.096 casas que não podem ser arredondadas pelo JavaScript. Os tokens numéricos são enviados como texto JSON exato.

Resultado: **11 comparações iguais, zero divergências**, saída0; erro de parse classificado separadamente da resposta do validador. ROLLBACK confirmado e referência temporária ausente. Owner, ACL, proconfig e definição pública93, bem como o fingerprint de todos os estados de saúde públicos, permaneceram iguais antes/depois. [Resultado e entradas exatas](public93-counterexamples.json). Lint passou. É uma contraprova independente pequena, com sobreposição deliberada nos controles básicos do autor; não substitui o corpus maior do autor, não prova equivalência universal e não mede custo da configuração pública.

O smoke 5 posterior mede a escrita com a função pública93 real; o microperfil TEMP anterior não foi usado para subtrair tempo ou declarar C20 aprovado.
