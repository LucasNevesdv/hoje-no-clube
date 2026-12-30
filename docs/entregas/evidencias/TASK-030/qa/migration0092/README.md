# Migration 0092 nos clusters QA autorizados

Aplicação incremental concluída em **55477, 55478 e 55480**, nos bancos `gestor_futebol_dev` e `gestor_futebol_test` de cada cluster. Nenhuma conexão com a porta 5432. A fonte SQL congelada é `C:/w/t30sql26`, SHA `26dbda4d5c42941e892e3800bd8be39fe7189454`, checkout LF sem `.env`.

A 0092 conserva o SHA256 `28a8b0b2dbf0cccd9420cf7fc72989b2533dbbebf60801073b3fec1aa6afb931`. As 92 migrations foram comparadas byte a byte com os registros, antes e depois, sem reescrever checksums. A 0089 continua com seu hash congelado. `Confirm-Targets` verificou host, porta, identificador, diretório, papéis, owner e marcador em cada destino.

| Porta | Identificador PostgreSQL | Antes dev / test | Depois dev / test | Contas e saves no test |
|---|---|---|---|---|
| 55477 | 7725105350507342928 | 90 / 91 | 92 / 92 | 0 / 0 |
| 55478 | 7725132425213907052 | 91 / 91 | 92 / 92 | 7 / 7 |
| 55480 | 7725135764208011556 | 91 / 91 | 92 / 92 | 0 / 0 |

O dev de 55477 ainda não tinha a 0091; o runner normal aplicou seu `REVOKE DELETE` e depois a 0092. A 0091 não executa DML. Nos demais bancos foi aplicada apenas a 0092. Foram usados `database-cli.ts dev` e `database-cli.ts test`, sem reset ou limpeza.

Os arquivos `*-before.json` e `*-after.json` comprovam igualdade dos inventários de tabelas base, IDs/datas/revisões dos saves, versões de catálogo e digests de saúde, disciplina, origens, eventos, outbox e recibos. Nenhuma dessas informações foi alterada pela migration. O catálogo oficial já preparado em 55480 foi preservado; seus bancos continuam sem contas ou saves. Os sete saves QA de 55478 foram preservados, incluindo alvos já consumidos.

Contextos privados novos: `ctx55477-92.ps1`, `ctx55478-92.ps1` e `ctx55480-92.ps1`, fora do Git. Todos apontam seus guards para a mesma fonte SQL congelada. O checkout antigo de execução foi preservado integralmente em `C:/w/q30uf-f9`, com seu WIP QA, e `C:/w/q30uf` foi criado no SHA 26dbda4; nenhum reset foi usado.

O preflight do caso 3 foi registrado novamente após a 0092, sem reinicializar saves ou mudar sementes. Os 3.326 hashes estruturais por clube permaneceram iguais aos anteriores, assim como as revisões 58 da fonte e do alvo, a data mundial 29/07 e as origens próprias. Credenciais e perfil completo ficaram privados.
