# TASK-030 — migration 0093: validador estrito de saúde

Base publicada: `a1e1c5310c34161469c300409560611cb397f805`. Patch restrito a `.gitattributes`, `backend/migrations/0093_fast_health_validator.sql` e `player-consequences.integration.test.ts`. Sem commit/push pelo desenvolvedor.

0093 substitui somente `public.valid_player_health_state(jsonb)` por `CREATE OR REPLACE FUNCTION`. Mantém assinatura, retorno booleano, `IMMUTABLE`, predicados, limites, distinção SQLNULL/JSONnull e `EXCEPTION WHEN OTHERS THEN RETURN false`. A iteração por buckets usa índices inteiros e cada conversão numérica/data é reutilizada em variáveis. Sem mudança de tabela, CHECK, FK, índice, flags ou dados de negócio. 0089–0092 permanecem imutáveis.

O candidato veio do experimento QA TEMP, cujo relatório independente registrou 11.000 estados reais e 177 entradas adversariais sem diferenças e ABBAABBA favorável. Esses números são evidência do QA, não foram reatribuídos ao desenvolvedor nem apresentados como clique C20.

Endurecimento autorizado: `SET search_path = pg_catalog`. Auditoria: funções `jsonb_typeof`, `btrim`, `trunc`, `to_char`, `jsonb_array_length`, `array_append`, casts para jsonb/numeric/date/text/integer, operadores e tipos são nativos de `pg_catalog`; a função não resolve tabelas, funções de aplicação ou extensões. O search path anterior implícito era desnecessário. Owner, ACL armazenada, privilégio efetivo EXECUTE do runtime, retorno e volatilidade foram comparados e preservados. O teste verifica o proconfig final.

Arquivo LF, SHA256 `b37d1f2a5d72423e784db7200b8d4c21b31dddf66edae25d5c232a51a4d045bb`.

## Ambientes e inventário

Somente cluster QA55476 (systemid `7725104752679114748`, diretório `C:/w/t030-runs/pg55476/data`), checkout sem `.env`, contexto privado e `Confirm-Targets`. URLs, usuários, owners, marcadores e hashes aplicados foram verificados. Nenhuma aplicação em 5432, 55477, 55478 ou 55480 pelo desenvolvedor.

TEST: 0093 foi aplicada normalmente e as assertions de owner/ACL/dados antes/depois passaram, mas o primeiro script falhou depois ao converter uma entrada de JSON intencionalmente malformada (`22P02`, `The input string ended unexpectedly`) antes de persistir seu relatório. O inventário pré-0093 dessa primeira tentativa ficou em memória e NÃO está sendo apresentado como artefato de upgrade. `migration93-before-after.json` e `migration93-inventory-recheck.json` mostram honestamente o recheck já em 93, com reaplicação vazia.

DEV, aplicação adicional explicitamente autorizada para obter prova persistida do upgrade: inventário revelou baseline real 89 e função ainda ausente. `migration93-dev-initial.json` foi gravado antes de migrar. 90/91/92 foram aplicadas primeiro pela coleção LF congelada até 92; a etapa está separada em `migration93-dev-baseline92.json`. Depois foi persistido `migration93-dev-before.json` contendo baseline 92 e definição anterior da função, ANTES de aplicar 93. `migration93-dev-before-after.json` registra aplicação de 93, repetição vazia, owner/ACL/volatilidade/EXECUTE preservados e fingerprints de saúde/disciplina e contagens de contas/saves/catálogos/jogadores iguais. As primeiras tentativas auxiliares usando o nome de target incorreto e regprocedure não existente falharam antes de qualquer migration; foram corrigidas sem modificar o banco.

O script usa SAVEPOINT para distinguir erros de parse JSON que ocorrem antes da função de um retorno booleano. Todos os 177 casos QA tiveram resultados iguais entre a função TEMP extraída literalmente da migration 0090 e a função pública 0093, em TEST e DEV.

## Testes

Nova regressão permanente em ambos formatos: referência TEMP extraída de 0090, 190 entradas JSON e SQLNULL por execução, positivos explícitos de fronteira, campos ausentes/null/tipos incorretos, decimais/overflow, datas bissextas/séculos/malformadas, buckets duplicados/futuros, lesões incompletas e todos os estados canônicos já persistidos na carreira de teste. Os casos SQL inválidos existentes continuam exigindo rejeição pelo CHECK, sem afrouxar expectations.

`validator93-focal.json`: **71 aprovados, zero falhas e zero pulados** (38 integrações PostgreSQL e 33 unitários). Lint, typecheck, arquitetura, build backend e diff check aprovados. Scripts de inventário preservados como `.mts.txt` na mesma pasta. Nenhuma alteração de coeficientes, recuperação em TypeScript, PRNG, pipeline TASK-032, UI ou TASK-031.

Estado: PRONTA_PARA_REVISAO do patch focal. Sol revisará o SHA publicado. Novo clique C20 e ganho persistente completo ainda dependem da rodada coordenada; o benchmark TEMP não foi chamado de ganho de produto medido.
