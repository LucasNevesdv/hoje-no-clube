# TASK-030 — cache limitado da conversão ISO → ordinal UTC

Base: `26dbda4d5c42941e892e3800bd8be39fe7189454`. Patch de produto restrito a `player-health/domain/model.ts`; regressão em `backend/tests/unit/player-health.test.ts`. Sem commit/push pelo desenvolvedor.

`dayNumber` mantém no processo no máximo 512 strings ISO previamente validadas e seus ordinais UTC. Evicção FIFO explícita. Cache misses executam o mesmo regex, `Date.parse`, roundtrip ISO e `PlayerHealthError` anteriores. Entradas inválidas não entram no cache. O ordinal zero é um hit válido. Nenhum estado de saúde, pessoa, save, revisão, relógio atual ou coeficiente entra no cache. Nenhuma mudança SQL/DDL, PRNG ou recuperação.

Validação final: lint, typecheck, arquitetura, build backend e diff check aprovados. No checkout QA sem `.env`, com `Confirm-Targets` QA55476 aprovado, foram executados `player-consequences.integration.test.ts`, `consequence-snapshot.test.ts`, `match-simulation-r3-executor.test.ts` e `player-health.test.ts`: **65 aprovados, zero falhas e zero pulados**, incluindo 34 integrações PostgreSQL. Resultado: `day-parser-focal.json`. Não houve migration nova nesta rodada.

Os testes permanentes comparam o parser estrito anterior com datas dos anos 0000–9999, virada do epoch, anos bissextos, séculos, formatos e tipos inválidos. Spy do parser verifica 2.048 datas válidas, permanência das últimas 512, 2.048 entradas inválidas sem evicção das válidas e evicção FIFO real. O módulo não expõe nem permite limpar/manipular seu cache.

Prova isolada contra o `model.ts` exato de 26db (apenas caminho do import de posições relocado para execução): 2.079 entradas do parser, 80 recuperações com offsets 0/1/3/7, séculos, intervalos de staff e rejeição retroativa; quatro estados com datas malformadas. Zero diferenças em valores ou erros. Resultado: `day-parser-equivalence-bench.json`. Script local: `C:/w/t030-runs/day-parser-proof.mts`; baseline extraída via `git show 26dbda4:backend/src/modules/player-health/domain/model.ts` para `day-parser-baseline.mts`.

Microbenchmark sem banco, corpus sintético declarado antes da execução: 32 datas repetidas em um milhão de conversões; 11.000 estados com um bucket, data 2027-07-29 e offsets 0/1/3/7 (44.000 recuperações). Três pares em ordem AB/BA/AB. Medianas: parser **910,53 → 15,73 ms**; recuperação **279,88 → 39,06 ms**. Resultados individuais, dataset e checksum estão no JSON. Sem exclusão de amostras.

Limite: esse microbenchmark mede somente CPU e não qualifica clique, IPC, PostgreSQL, worldReady ou orçamento C20. O coordenador/QA realizará a medição do fluxo completo no SHA publicado. Estado técnico do patch: PRONTA_PARA_REVISAO, sem aceite atribuído ao usuário.
