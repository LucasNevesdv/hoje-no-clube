# TASK-024 — correção de compatibilidade do CI

Data: 2026-12-23\
Baseline: `8ae3362e17a6cb1d7d9813e9d51e89ea8375b51c`\
Branch: `homologação`

## Falha observada

O GitHub Actions run **#82** (`51325126700`) executou lint, typecheck e arquitetura com sucesso, mas `npm test` terminou com falha. O log do job `158557936195` mostrou duas premissas locais nos testes:

- `ai-revenue-first-day.integration.test.ts` esperava exatamente 50 migrations, enquanto o runner aplicou as 53 migrations versionadas.
- `controlled-club.integration.test.ts` exigia o system identifier e a porta do QA PC T (5434); no runner, o serviço PostgreSQL efêmero usava outra identidade e porta (5432).

Essas falhas eram guards de ambiente obsoletos, não falhas nos fluxos de domínio. Os testes agora derivam a porta da URL configurada, com override explícito opcional, e verificam o cluster apenas quando ele é fixado por variável de ambiente. Continuam exigindo loopback, banco `gestor_futebol_test`, usuário e proprietário `futebas_migrator` e marcador QA. O teste de receita exige ao menos 53 migrations e verifica que a contagem não mudou durante a execução.

O workflow **#83** (`51330034288`) passou os guards de identidade, mas mostrou a premissa local em `controlled-club.integration.test.ts`: o teste procurava clubes pelo hash do catálogo oficial, ausente no PostgreSQL efêmero do CI. O teste agora importa `catalog-small-v1.json` como variante exclusiva, prepara as atribuições e a base de mundo que usa, e remove somente o catálogo criado por aquela execução. A revisão também identificou que `ai-revenue-first-day.integration.test.ts` verificava um clube antes de importar seu próprio fixture; essa consulta foi movida para depois da importação e agora filtra pelo hash próprio. Ambos os testes deixam de depender da ordem ou do catálogo semeado por outros arquivos. A causa foi reproduzida pelo CI; as correções passaram localmente e aguardam novo workflow.

## Verificação no QA isolado PC T

Executado em série por `controlled-club-qa-preflight.ps1`, exclusivamente no cluster QA `127.0.0.1:5434`:

| Teste | Resultado | Duração |
|---|---:|---:|
| `controlled-club.integration.test.ts` completo | 11/11 passaram | 36,95 s |
| `ai-revenue-first-day.integration.test.ts` completo | 1/1 passou | 0,795 s |

O pós-flight dos dois testes encontrou zero contas, saves, cópias de recuperação, jobs e clientes. O cluster manteve o identificador `7722108184948354668`, a migration `0053_recovery_chunk_limit` (53 migrations), e o catálogo oficial em 96 países, 200 divisões, 3.326 clubes, 78.405 jogadores e 8.232 partidas; uma versão ativa.

Saídas e resumo da identificação/pre/pós-flight anteriores estão em [qa-regression-82-controlled-club-2026-12-23.log](qa-regression-82-controlled-club-2026-12-23.log), [qa-regression-82-ai-revenue-2026-12-23.log](qa-regression-82-ai-revenue-2026-12-23.log) e [qa-regression-82-summary-2026-12-23.json](qa-regression-82-summary-2026-12-23.json). Após os guards dinâmicos, self-bootstrap do catálogo e cleanup exclusivo dos fixtures, a rodada QA final passou: 11/11 em 1,67 s e 1/1 em 0,766 s. Identidade, catálogo oficial preservado, migration e limpeza pre/pós-flight constam em [qa-ci-compat-final-2026-12-23.json](qa-ci-compat-final-2026-12-23.json).

## Verificações de código

- `npm run typecheck` — passou.
- `npm run lint` — passou.
- `npm run verify:architecture` — passou.
- Revisão independente — sem bloqueio identificado; ressalva S2 registrada abaixo.
- Workflow GitHub Actions do commit de correção — pendente do push.

## Cobertura de recuperação

O teste de troca de clube continua cobrindo ambos os modelos de save, pagamentos após retorno ao clube e histórico de controle. A cópia `snapshot_v1` que materializa o catálogo oficial inteiro (mais de 197 MB) saiu deste caso específico para evitar duplicação de carga. O caminho de `PostgresSaveRecovery.copy`/`loadCopy` com `snapshot_v1` continua exercitado em `backend/tests/integration/finance-ledger.integration.test.ts`; o teste de recuperação em blocos e rejeição de gravação parcial continua em `controlled-club.integration.test.ts`.

**Ressalva S2 da revisão:** não há hoje um teste integrado que combine `copy`/`loadCopy` real de um save `snapshot_v1` já submetido à troca de clube. O caso preparado (`catalog_base_v2`) verifica a cópia real de `save_controlled_club_history` e `control_epoch`; a conversão sintética em memória também verifica os campos; a cobertura `snapshot_v1` existente exercita cópia/recuperação financeira geral. Portanto, permanece uma lacuna de regressão específica para serializar a transição de clube no modelo legado. A revisão não observou defeito de produto e considerou a lacuna não bloqueante. Ela foi mantida para evitar repetir a serialização do catálogo completo que levou até 185 s em uma execução focal, sem evidência de causalidade sobre oscilação do host.

## Limites

O workflow completo ainda precisa ser executado sobre o commit desta correção. A execução local focal confirma os testes modificados no cluster QA do PC T, mas não substitui o `npm test`, E2E e build executados no GitHub Actions.
