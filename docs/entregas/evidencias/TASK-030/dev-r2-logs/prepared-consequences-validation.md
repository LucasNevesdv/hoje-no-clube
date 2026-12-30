# TASK-030 — proveniência crua e conversor da preparação

Base de produto: `f331481861ce55bced9e52ccae1a768279e35a92`. Desenvolvedor não realizou commit/push. Fontes congeladas para revisão do coordenador.

`fromPreparedRoster(roster: WorldMatchPreparationData): PlayerConsequenceSnapshot`, exportado por `player-health/application/consequence-snapshot.ts`, usa o elenco completo e a nova `consequenceSourceMap`. A captura existe somente em `getMatchPreparationData`, antes da projeção física, por referências aos estados já lidos. Inclui estado inicial efetivo cru, saúde canônica crua e disciplina persistida. A preparação por prioridade une os mapas do gestor e dos demais clubes.

A saúde canônica permanece na data original para que o chamador use a porta de fisioterapia existente com os intervalos anteriores à projeção. O helper não recebe origem de outra carreira nem transforma `MatchInput` filtrado. Normalização de saúde legada e precedência da disciplina foram extraídas para funções puras usadas também pelo store; `applyMany` mantém a leitura e validação sob trava do save.

`getRoster` e os DTOs públicos não recebem o novo mapa. O worker serializa apenas os campos esportivos explícitos do roster e a identidade do dia, inclusive quando o caller fornece um dia preparado com propriedades adicionais. O teste compara digest e bytes esportivos com/sem proveniência e inspeciona o IPC real.

## Defeito encontrado e migration 0092

O parser PostgreSQL confirma que a expressão publicada em 0089 era `(COALESCE(p.initial_state,'{}') || o.state_overrides) -> 'initialState'`. Um override `{initialState:{}}` descartava condição e moral da base. A hipótese inicial de concatenação produzindo array com null foi retificada: não era a evidência observada.

0092 usa `CREATE OR REPLACE VIEW`, mantém nomes, ordem, tipos, owner, ACL, joins e filtros. Só mescla dois objetos; nos demais casos mantém o override literal por presença, inclusive null e material inválido. Snapshot v1 permanece com a mesma projeção. 0089–0091 não foram alteradas. 0092 tem LF explícito em `.gitattributes`.

Aplicação autorizada apenas ao **gestor_futebol_test QA55476**, por `runMigrations`, após `Confirm-Targets`. Prova em `migration92-before-after.json`: 91→92; repetição sem migrations novas; oito casos SQL comparados com `resolvePlayerState`; owner/ACL/colunas e contagens de contas, saves, catálogos, jogadores, saúde e disciplina preservados. Nenhuma escrita 5432/55478, nenhum update de catálogo ou dado de negócio pela migration.

## Validação

Comandos finais: `npm run typecheck`, `npm run lint`, `npm run verify:architecture`, `npm run build:backend`, `git diff --check`; todos aprovados. Vitest no checkout QA sem `.env`, guardado pelo contexto privado QA55476:

`node node_modules/vitest/vitest.mjs run backend/tests/integration/player-consequences.integration.test.ts backend/tests/unit/consequence-snapshot.test.ts backend/tests/unit/match-simulation-r3-executor.test.ts --reporter=json`

Resultado final `prepared-consequences-final92.json`: **51 aprovados, zero falhas, zero pulados**, sendo 34 integrações PostgreSQL, sete testes do helper e dez do executor/worker. Provas incluem:

- igualdade helper/store nos dois formatos, com estados legados ausentes/null/inválidos, reservas lesionadas e suspensas, saúde e disciplina canônicas;
- saúde canônica anterior à data projetada e consumo da porta de fisioterapia alimentada por dados PostgreSQL persistidos; o resultado continua diferente do caminho neutro quando a lesão ainda exige recuperação;
- conflito de estado para pessoa repetida, identidade inválida e proveniência ausente rejeitados;
- origem, estado cru, revisões, aliases idempotentes, recuperação de save, rollback e validação contratual preservados;
- orçamento de consultas 18/19 constante entre uma e 128 partidas, incluindo a releitura sob trava.

Tentativas preservadas: primeira 49/49; segunda e terceira 47/49 falharam porque o teste avançava só `saves.world_date`, sem o correspondente header `save_worlds.world_date`. O fixture foi corrigido para avançar ambos dentro da transação que termina em rollback, sem mudar a projeção de produto. Quarta 49/49. Matriz ampliada seguinte 50/51 revelou a perda de merge na view, sem dispensar a asserção. Após 0092, 51/51 em duas rodadas. Na prova auxiliar da migration houve falhas de execução CJS/URL Windows e nome de tabela do inventário; ocorreram antes da migration e foram corrigidas. O resultado final do inventário inclui todos os controles indicados.

Não executados neste patch: novo benchmark C20 completo, browser/E2E e suíte integral. O coordenador/QA controla o próximo SHA e a medição. A união priority/other foi corrigida por inspeção do consumidor real; a rodada focal não chama o callback PostgreSQL de prioridade separadamente. Nenhum ganho de latência foi declarado antes da medição.

Estado: PRONTA_PARA_REVISAO do patch focal, sem aceite atribuído ao usuário.
