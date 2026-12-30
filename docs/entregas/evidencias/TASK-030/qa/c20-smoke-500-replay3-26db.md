# C20 — replay do mesmo corpus após snapshot canônico

**Verificações funcionais, semânticas e auditoria concluídas; C20 ainda não qualificado.** O caso 3 reutiliza a fonte e a carreira financeira da amostra 2, ambas intactas, com alvo novo. `seedSample = 2` conserva as sementes, tentativas e IDs de partidas dos índices 64400–64899. Não houve nova semente ou descarte.

Fonte publicada `26dbda4d5c42941e892e3800bd8be39fe7189454`, execução em `C:/w/q30uf`, sem `.env`. As 92 migrations LF foram conferidas e aplicadas apenas nos clusters QA autorizados; os inventários estão em `migration0092/`. O preflight do alvo novo, ainda na revisão 58 e data mundial 29/07, permaneceu igual após a 0092, incluindo 3.326 hashes por clube e origens próprias.

O artifact `c20-smoke-500-replay3-26db.json` e seu arquivo `.input.json` preservam fontes antes/depois, hashes SQL, método e sementes. A comparação automática confirmou o mesmo digest de todos os fatos, os mesmos bytes e os mesmos SHA256 e contagens dos estados físicos, disciplinares e das 500 origens persistidas da amostra 2. O alvo usado anteriormente não foi repetido.

| Medida | Antes: amostra 2, f9ce7fe | Depois: caso 3, 26dbda4 |
|---|---:|---:|
| Solicitação IPC → resultado essencial | 5.763,42 ms | 4.661,57 ms |
| Criação do processo → resultado essencial | 6.216,94 ms | 5.078,98 ms |
| Preparação da fonte | 921,71 ms | 1.606,09 ms |
| Leitura/normalização/validação inicial dos efeitos | 1.425,92 ms | 420,16 ms |
| Construção das consequências | 158,27 ms | 155,41 ms |
| Escrita até antes do commit | 1.414,89 ms | 1.131,72 ms |
| COMMIT dos efeitos | 2,53 ms | 2,30 ms |
| Releitura essencial reconciliada | 778,60 ms | 172,17 ms |
| Total do adapter dos efeitos | 3.781,20 ms | 1.952,19 ms |
| Consultas SQL no adapter antes da marca | 53 | 31 |
| Serialização medida para contar bytes | 90,50 ms | 27,50 ms |
| Auditoria integral após a marca | Sem fase separada de origens e dados não afetados | 115,99 ms |

Há uma observação por versão. Esta comparação reúne mudanças de produto e do harness; a atribuição de ganhos exige examinar as fases. A leitura inicial atual usa o helper canônico `fromPreparedRoster` sobre o roster completo já carregado, com revisão e hashes do preflight. A normalização levou 189,68 ms e a validação estrutural 230,30 ms. A validação real de `applyMany` sob lock e o commit continuam dentro do relógio.

A consulta essencial posterior ao commit leu e comparou exatamente 11.000 estados físicos e 1.459 estados disciplinares, conferiu a revisão 59, as 500 origens/hash/tentativas, 500 eventos, 500 linhas de outbox e um recibo. Somente depois o runner enviou `done`. A auditoria posterior confirmou todos os 500 payloads completos, os hashes dos dados não afetados e a preservação da fonte e dos efeitos da carreira financeira. A auditoria tem resultado próprio e invalida a execução caso falhe; o driver a aguardou antes da liberação do cenário.

Os três digests persistidos coincidiram integralmente com a referência: saúde `2f76fa0a201c4ee0af67157eed17eab63a987caffc07aa46b74b98487eaeea8c`, disciplina `7720c1093bb2fa7b1089091c70a10fc8e281f94894b6159381bdb768d1db47a4` e origens `8d302c97ddee00a59dd450bd293e293268cecac3b9c11119968ce445b0f775ff`. O inventário posterior preserva os sete escopos conhecidos e confirma zero resíduos da projeção auxiliar.

**Limitação de execução:** o processo PowerShell externo retornou 1 porque warnings de conversão LF/CRLF emitidos por `git diff` foram convertidos em `NativeCommandError`. O Node chegou ao fim, gravou a comparação e a auditoria aprovadas e observou a saída zero do processo filho. O log bruto foi preservado; essa passagem não é apresentada como lançamento limpo. O driver seguinte captura stderr do Git, mantém falhas de comando como exceções e desativa a conversão apenas para a consulta de proveniência. O alvo consumido não foi repetido para esconder a falha do launcher.

O resultado continua acima do limite comum de 1.500 ms. A preparação da fonte cresceu nesta observação e precisa ser investigada; o tempo de SQL é tempo observado pelo cliente, sem inferir um plano do PostgreSQL. Este ensaio não inclui navegador ou avanço financeiro pela API. Faltam os relógios completos e as repetições críticas, a massa de 1.663 jogos e as transições de recuperação e suspensões devidas. Não há aceite da TASK-030 nem afirmação de atomicidade oficial da TASK-032.
