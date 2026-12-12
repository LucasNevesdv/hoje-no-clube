# TASK-016 — Consultas de clubes e jogadores

**Estado atual:** APROVADA por Lucas em 11/12/2026 ao autorizar a TASK-017; [decisão de aceite](../decisoes/2026-12-11-aceite-task-016.md). As referências a aceite em aberto abaixo descrevem a situação histórica da entrega. O guia visual continua aguardando aceite visual.
**Escopo:** backend e leitura HTTP; não foram adicionadas telas.
**Dados:** catálogo oficial SHA-256 `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`.

## Rotas entregues

Todas as rotas exigem sessão e autorização de leitura do save. Respostas privadas usam `cache-control: no-store`. A guarda valida a conta antes de consultar entidades; para save de outra conta, lista e perfil devolvem `404 save_not_found`, sem revelar se o jogador existe. Sem sessão, a resposta é `401 authentication_required`; mundo ainda em preparação devolve `409 career_world_not_ready`.

| Rota | Comportamento |
|---|---|
| `GET /saves/:saveId/world/clubs` | Página de clubes com `countryId`, `divisionId`, `name`, `page` e `pageSize`. O nome usa correspondência case-insensitive por trecho. |
| `GET /saves/:saveId/world/clubs/:clubId` | Perfil do clube no catálogo fixado pela carreira, com país, divisão e os campos disponíveis de treinador e estádio. O elenco fica na busca paginada por `clubId`. |
| `GET /saves/:saveId/world/players` | Busca de jogadores com filtros combináveis abaixo. Cada ocorrência aparece uma vez e as páginas são ordenadas por nome e `occurrenceId`. |
| `GET /saves/:saveId/world/players/:occurrenceId` | Perfil individual, identificado pela ocorrência retornada na busca, com estado efetivo da carreira. Homônimos têm perfis separados. |

As listas seguem o padrão `{ saveId, worldDate, catalogVersion, worldBaseVersion, rulesVersion, items, page, pageSize, total }`. Página padrão: 1; tamanho padrão: 25; máximo: 100.

### Filtros de jogadores

`countryId` representa o país do clube atual, não nacionalidade. Um jogador livre não tem país/clube corrente e continua acessível pela busca mundial ou por `marketStatus=free`. `name` segue a convenção de prefixo case-insensitive do catálogo. `position` procura posição principal ou secundária. `minimumOverall`, `maximumOverall`, `minimumAge` e `maximumAge` são inclusivos e aplicados ao valor efetivo antes da contagem e da paginação. Idade é calculada para `worldDate`; nascimento ausente mantém `ageYears: null` e `ageBasis: "unknown"`, e por isso não satisfaz um limite numérico.

`marketStatus` aceita `free`, `contracted`, `listed_for_transfer` e `listed_for_loan`. Clube corrente nulo produz `free`; clube corrente presente produz `contracted`, salvo estado explícito de listagem. A listagem é suportada pelo estado explícito `marketStatus` do override da carreira (`save_world_player_overrides.state_overrides` para base preparada; `base_state.marketStatus` em snapshot). Não há heurística por idade, fama ou overall. Estado inválido não é convertido silenciosamente em listagem. Faixas mínima/máxima invertidas recebem `400 invalid_player_filter_range`; intervalo válido sem resultado recebe página vazia.

O perfil expõe identificação, clube atual, idade/base, posições, overall, atributos, overall por posição, intervalo e confiança de potencial quando disponíveis e contrato efetivo. Salários permanecem em centavos como string. O histórico contém `preCareer` e `career` em seções separadas. Ambos indicam `status: "unknown"` com motivo quando não há cobertura individual: resultados de clubes não demonstram participações de um jogador, e o save ainda não persiste estatísticas individuais confirmadas. O contrato não inventa zero partidas ou gols.

## Dados por save e compatibilidade

- `snapshot_v1`: elenco, clube, pessoa e contrato vêm das tabelas persistidas na carreira; atributos estáticos são completados pela versão de catálogo daquela carreira.
- `catalog_base_v2`: consulta a projeção e a versão fixadas no save, aplicando os overrides apenas para o `accountId`/`saveId` autorizados. `club_override_present=true, club_id=null` mantém a liberação; o override de contrato `released` resulta em contrato nulo. Overall, posições, atributos, potencial, data de nascimento e idade-base com override são usados antes de filtrar.
- O perfil de atleta do clube originalmente escolhido recompõe a distribuição inicial de contrato a partir do elenco completo daquele clube e da semente persistida; perfis não sorteiam novamente com base apenas na página.
- A busca de linha não retorna atributos, potencial, estado interno nem o corpo do perfil. O PostgreSQL limita e ordena páginas, com SQL parametrizado. A migration `0018_world_player_directory_indexes.sql` adiciona o índice de nome/ID necessário à ordenação estável.
- Um saldo explícito de `"0"` continua diferente de ausência de alteração no domínio de clubes. Nesta task, não se alterou saldo.

## Evidências em `gestor_futebol_test`

`backend/tests/integration/world-queries.integration.test.ts` inicia o servidor HTTP, autentica duas contas, cria carreiras descartáveis e verifica as rotas contra o PostgreSQL e o worker real. A conta e as carreiras de fixture são removidas ao final.

- **Mesmo atleta, dois saves do mesmo clube:** `fixture-player-homonym-a` liberado no save A aparece como livre, sai do elenco e apresenta contrato nulo; no save B permanece em Northvale com o salário de `400000` centavos. O overall 74 explicitamente alterado em A só satisfaz o filtro de overall naquele save.
- **Homônimos e páginas:** `Alex Example` retorna duas ocorrências distintas; página 1 e 2 (`pageSize=1`) mantêm ordem repetível, e cada ID abre seu próprio perfil.
- **Filtros combinados:** país atual, clube, prefixo de nome e limites de overall; posição secundária `RB`; intervalos inclusivos; posição sem resultado; página além do fim; faixa inválida.
- **Idade:** no save de prova, a ocorrência nascida em 30/12 tem 26 anos em 29/12/2027 e 27 no aniversário. Um jogador sem nascimento nem idade-base conserva idade desconhecida e não satisfaz filtro numérico.
- **Mercado e histórico:** o estado explícito `listed_for_loan` foi encontrado na busca e no perfil de teste. O atleta livre de origem e o recém-liberado têm contrato nulo. Potencial de fixture mantém intervalo 60–67 e confiança 0,5; os dois históricos indicam desconhecido, sem estatística inventada.
- **Clube e ciclo de vida:** filtros de país/divisão/nome encontram o clube e o perfil inclui treinador/estádio. Sessão ausente, outra conta, mundo em preparação e ocorrência inexistente recebem os erros esperados.
- **Legado:** uma carreira inicializada em `snapshot_v1` devolve listagem e perfil com clube, versão base 0 e contrato corretos. As carreiras novas de comparação usam `catalog_base_v2`.

## Prova com catálogo oficial em `gestor_futebol_dev`

Usei `npm run dev` (API, frontend e worker normais), uma conta descartável e o caminho HTTP de sessão → `POST /saves` → worker normal → consultas autorizadas. A conta e o save foram apagados depois da medição. A carreira pessoal do Novorizontino foi comparada antes/depois e manteve ID, vaga 1, data, status, catálogo, seed e modelo `snapshot_v1`.

Versão usada: SHA acima; carreira em `2027-01-01`, `worldBaseVersion=2`, `rulesVersion=2`, `catalog_base_v2`.

| Consulta HTTP | Tempo observado | Resultado |
|---|---:|---|
| `POST /saves` até `ready` pelo worker normal | 2.619 ms na primeira medição / 1.985 ms na segunda | carreira descartável pronta |
| `GET /world/clubs?countryId=<id do Brasil>&name=Novorizontino&pageSize=10` | 22 ms antes / 14 ms depois do índice | 1 clube |
| primeira página mundial `GET /world/players?page=1&pageSize=25` | 1.609 ms antes / 254 ms depois do índice | 25 de 78.405 ocorrências |
| perfil da primeira ocorrência da página | 22 ms antes / 18 ms depois | contrato, potencial e motivos de histórico retornados |
| `marketStatus=free&pageSize=25` | 226 ms / 290 ms | 57 livres |
| `marketStatus=listed_for_transfer&pageSize=25` | 207 ms / 112 ms | 0 listados na base oficial |
| `marketStatus=listed_for_loan&pageSize=25` | 222 ms / 216 ms | 0 listados na base oficial |

O tempo de criação pelo worker normal foi 2.619 ms na primeira carreira medida e 1.985 ms na segunda, ambas prontas em segundos.

A primeira execução da página, antes do índice, levou 1.609 ms. `EXPLAIN (ANALYZE, BUFFERS)` mostrou varredura paralela e ordenação externa, com 501 páginas temporárias lidas e 820 gravadas; a ordenação da página no plano levou cerca de 724 ms. Depois da migration 0018, o plano passou a usar `catalog_players_world_name_order_idx` e busca indexada da projeção: a execução equivalente da página caiu para 11 ms no plano e a consulta HTTP completa com contagem ficou em 254 ms. A contagem continua refletindo todos os 78.405 resultados antes do `LIMIT`.

A primeira linha foi registrada de modo anonimizado como exemplo: ocorrência contratada, clube corrente preenchido, idade baseada em nascimento e overall 55. O relatório individual confirmou salário em centavos, faixa de potencial e ausência explícita de histórico individual. A fonte oficial não tinha listagens para transferência ou empréstimo; o teste positivo usa o estado explícito da fixture, não uma inferência.

## Verificações executadas

- `npm run lint` — passou.
- `npm run typecheck` — passou.
- `npm run verify:architecture` — passou; fronteiras Clean Architecture verificadas.
- `npm test` — 18 arquivos e 78 testes passaram.
- `npm run build` — backend e frontend passaram.
- `npm run test:e2e` — 11/11 passaram, sem cenários pulados.
- `npm run db:migrate:dev` e `npm run db:migrate:test` — migration 0018 aplicada nos bancos locais.
- `npm run db:verify:dev` — conexão ao banco de desenvolvimento verificada.
- Contas descartáveis `task016_*` restantes após cleanup: 0 em desenvolvimento e 0 em teste.
- `git diff --check` — sem erros de whitespace após a revisão final.

## Decisões e controles

O aceite técnico explícito da TASK-015 por Lucas, em 11/12/2026, está registrado em [decisão](../decisoes/2026-12-11-aceite-tecnico-task-015.md), `STATUS.md` e `tasks.json`. O guia visual segue **aguardando aceite visual**; esta task é exclusivamente backend.

As fichas TASK-029 e TASK-035 e seus registros em `tasks.json` agora dizem que força, mando e contexto devem aparecer nas jogadas; o placar decorre dos eventos. Não há cota de placares, meta de sete em dez, compensação de frequência nem mecanismo para forçar variedade. TASK-053 (moral/crise), TASK-054 (relações/promessas) e TASK-055 (repercussão de eventos) estão vinculadas como futuras fontes contextuais e continuam NAO_INICIADA.

**Estado final:** TASK-016 PRONTA_PARA_REVISAO, aceite de Lucas em aberto. TASK-017 continua NAO_INICIADA.

## Revisão TASK-016 — consistência da idade e nomes de divisão

`readSnapshotRoster` agora recalcula a idade com `calculatePlayerAgeAtWorldDate`, usando nascimento/idade-base presentes no snapshot e recorrendo ao registro do catálogo fixado quando os campos não existem no snapshot legado. No modelo `catalog_base_v2`, o elenco calcula a idade depois de resolver os overrides por save. Busca e perfil mantêm o cálculo SQL no PostgreSQL; a integração HTTP confirma que o filtro de idade, o elenco e o perfil retornam a mesma idade na mesma data. A presença de `birthDate`/`baseAge2026` com valor `null` representa remoção explícita e não cai de volta para o catálogo.

| Modelo e carreira | Data mundial | Elenco | Busca filtrada | Perfil |
|---|---|---:|---:|---:|
| `snapshot_v1`, nascimento `2000-12-30` | 2027-12-29 | 26 | 26 | 26 |
| `snapshot_v1`, nascimento `2000-12-30` | 2027-12-30 | 27 | 27 | 27 |
| `snapshot_v1`, nascimento corrigido no snapshot para `2001-01-02` | 2027-01-01 | 25 | 25 | 25 |
| `snapshot_v1`, nascimento corrigido no snapshot | 2027-01-02 | 26 | 26 | 26 |
| `catalog_base_v2`, save A com nascimento corrigido para `2001-01-02` | 2027-01-01 | 25 | 25 | 25 |
| `catalog_base_v2`, save A corrigido | 2027-01-02 | 26 | 26 | 26 |
| `catalog_base_v2`, save A remove nascimento e conserva idade-base estimada | 2027-01-02 | 27 | 27 | 27 |
| `catalog_base_v2`, save B original `2000-01-02` | 2027-01-01 | 26 | 26 | 26 |
| `catalog_base_v2`, save B original | 2027-01-02 | 27 | 27 | 27 |

Também foram conferidos idade estimada (`baseAge2026=26` resulta em 27 na carreira em 2027), idade desconhecida e filtro numérico que não inclui idade desconhecida. No save A, remover explicitamente só `birthDate` usa a idade-base efetiva (27); remover também `baseAge2026` resulta em idade desconhecida. O save B mantém a data original. Para compatibilidade com snapshots antigos, o teste retirou `birthDate` e `baseAge2026` da projeção de uma ocorrência e confirmou fallback para os dados disponíveis no catálogo fixado. Outra ocorrência confirmou que `birthDate` presente no snapshot tem precedência sobre o catálogo e sobre `age_years` persistido.

Todas as quatro respostas novas passam `divisionName` por `formatDivisionDisplayName`: lista e perfil de clube, lista de jogadores e perfil individual. No PostgreSQL de teste, a divisão armazenada como `serie_a` retornou `Série A` nas quatro respostas, mantendo `divisionId`; `Bundesliga`, já pronta para exibição, permaneceu igual. Atleta livre continuou com `club: null`.

Leitura adicional, sem escrita, no catálogo oficial de `gestor_futebol_dev` pelo leitor da aplicação: Novorizontino, `divisionId=d_c283d95199dd85d7`, retornou `divisionName=Série A` na lista e no perfil em `2027-01-01`. A carreira pessoal permaneceu intacta.

Verificações desta revisão: `npm test -- backend/tests/integration/world-queries.integration.test.ts --reporter=verbose` passou; `npm run lint`, `npm run typecheck`, `npm run verify:architecture`, `npm test` (18 arquivos, 78 testes, sem skips na execução final), `npm run build` e `npm run test:e2e` (11/11) passaram. A primeira execução integral teve timeout transitório no hook de `prepared-world.integration` e em um teste de autenticação; ambos passaram isoladamente antes da execução integral final aprovada.

**Correção publicada em `origin/homologação`:** `ed714da` (`fix(task-016): align career ages and division names`).

**Estado da revisão:** TASK-016 PRONTA_PARA_REVISAO; aceite de Lucas em aberto. TASK-017 permanece NAO_INICIADA.

### Verificação em checkout limpo

Na [execução do GitHub Actions em `49962e5`](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/48909724279), a integração HTTP das quatro consultas passou com PostgreSQL. A suíte parou em dois testes de ciclo de vida e alinhamento porque os processos filhos exigiam um arquivo `.env` mesmo com as conexões fornecidas pelo ambiente. Os três lançamentos desses testes (API, worker e CLI de recuperação) agora usam a mesma opção `--env-file-if-exists=.env` do comando principal. As credenciais continuam vindo do ambiente ou do arquivo local de cada máquina. Nenhuma configuração de banco foi alterada.

No runner Linux, o teste de recuperação mantém uma transação de teste bloqueando o worker até ele sair. A interrupção simulada agora usa `SIGKILL` somente nesse processo filho descartável. Isso permite exercitar uma queda com perda de lease e a retomada real pelo worker substituto, inclusive quando o processo trata `SIGTERM` como encerramento gracioso.

**Verificação remota concluída.** No commit [`b9f452d`](https://github.com/LucasNevesdv/hoje-no-clube/commit/b9f452ddfe2210d991e26685ca7ef487c41934ed), a [execução 48911980164](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/48911980164) passou com PostgreSQL 18.6. A integração HTTP das três leituras de idade e dos nomes de divisão passou dentro da suíte de 78 testes em 18 arquivos. Os 11 testes E2E em Chromium, lint, typecheck, verificação de arquitetura e build passaram. A leitura do Novorizontino em desenvolvimento está registrada acima; esta rodada remota usou os bancos do runner. TASK-016 segue `PRONTA_PARA_REVISAO`, com aceite em aberto. TASK-017 segue `NAO_INICIADA`.
