# C20 — replay com cache limitado de datas

**Execução limpa e verificações aprovadas; limite de desempenho ainda não atingido.** O caso 4 terminou com saída 0, sem repetir os alvos consumidos. Node v26.14.0, Windows x64, quatro workers. SHA publicado `0e045dd4a6d09d958a949e40c62be5563903a5a5`, checkout isolado `C:/w/q30uf`, sem `.env`, 92 migrations LF conferidas pelo guard de 55478.

O caso mantém a fonte e a carreira financeira da amostra 2, usa alvo novo e conserva `seedSample = 2`, índices 64400–64899. A comparação automática confirmou novamente fatos, bytes, digest de todos os jogos e SHA256/contagens dos estados físicos, disciplinares e das 500 origens persistidas, exatamente iguais à referência. Não houve descarte ou troca de sementes.

| Medida | Caso 3, 26dbda4 | Caso 4, 0e045dd |
|---|---:|---:|
| Solicitação IPC → resultado essencial | 4.661,57 ms | 3.332,12 ms |
| Criação do processo → resultado essencial | 5.078,98 ms | 3.744,04 ms |
| Preparação da fonte | 1.606,09 ms | 759,84 ms |
| Normalização canônica do snapshot | 189,68 ms | 96,21 ms |
| Validação estrutural no caminho crítico | 230,30 ms | 94,54 ms |
| Construção das consequências | 155,41 ms | 98,31 ms |
| Escrita até antes do commit | 1.131,72 ms | 1.037,42 ms |
| COMMIT dos efeitos | 2,30 ms | 3,85 ms |
| Releitura essencial | 172,17 ms | 167,38 ms |
| Total do adapter | 1.952,19 ms | 1.568,72 ms |
| Auditoria posterior | 115,99 ms | 242,43 ms |

Há uma observação por versão, sem inferência de percentis. A comparação reúne o cache matemático limitado a 512 datas validadas e uma alteração explícita de instrumentação QA. Os hashes por clube do snapshot original retido passaram a ser calculados na auditoria posterior; neste ensaio levaram 135,27 ms. O cálculo esportivo, a normalização canônica, os guards de contexto/revisão, a validação sob lock, o commit e a consulta essencial continuaram antes de `done`. Nenhum tempo foi subtraído dos ensaios anteriores para declarar aprovação.

Antes da marca, a consulta real confirmou exatamente 11.000 estados físicos, 1.459 disciplinares, revisão 58 → 59, 500 origens/hash/tentativas, 500 eventos, 500 linhas de outbox e um recibo. O adapter fez 31 chamadas SQL; a contagem de bytes consumiu 24,57 ms medidos. O INSERT de saúde continua sendo a chamada mais cara, com 397,65 ms. Os tempos das consultas são observados pelo cliente; não são planos do PostgreSQL nem bytes físicos do protocolo.

A auditoria terminou antes de liberar o cenário e confirmou os 500 payloads completos, o snapshot original contra o preflight, os dados não afetados e a preservação da fonte e dos efeitos da carreira financeira. Qualquer falha dessa auditoria invalida o ensaio. O trabalho posterior é exclusivamente verificação QA, sem cálculo ou aplicação esportiva diferida.

Os artefatos completos são `c20-smoke-500-replay4-0e045.json` e seu `.input.json`. O resultado ainda supera 1.500 ms e não inclui clique de navegador nem avanço financeiro pela API. C20 permanece bloqueado; faltam os relógios completos, as repetições críticas, 1.663 jogos e as transições de recuperação e suspensões devidas. Não há aceite da TASK-030 ou afirmação de publicação oficial da TASK-032.
