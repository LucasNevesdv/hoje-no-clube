# TASK-029 R4 — preparação da folha do catálogo

## Regressão observada

Na execução `52743601737` da CI, o cenário Chromium da TASK-017.1 terminou por timeout aos 1.200,1 s. A etapa `crest-catalog:analyze-world-base-join-statistics` havia concluído em 1.239 ms, analisando `catalog_players` e `identity_occurrence_assignments`. O PostgreSQL foi encerrado ainda dentro da primeira instrução de `refresh_catalog_monthly_payroll`. Essa função usa três outras relações, entre elas a base de jogadores recém-inserida na transação de preparo. [Workflow](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52743601737/job/163242687443)

## Reprodução controlada no PC T

A sonda usou PostgreSQL 18.7 no cluster QA autorizado da porta 55465, banco identificado como `gestor_futebol_test` e papel `futebas_migrator`. Criou tabelas temporárias com as chaves e índices das relações de produção e rodou o SQL da 0087 com nomes qualificados em `pg_temp`. A amostra continha 3.326 clubes, 78.405 atletas, 78.348 com clube, e salários positivos, zero e nulos. Na variante com estatísticas antigas, a sonda analisou primeiro um catálogo de 16 clubes e 256 atletas, depois inseriu o catálogo maior na mesma transação. Cada execução usou um savepoint e o experimento terminou com `ROLLBACK`.

| Dados e caminho | Tempo PostgreSQL | Contagem e verificação |
| --- | ---: | --- |
| 0087, tabelas recém-populadas sem estatísticas | 1.319,146 ms | 3.326 clubes, 2.519 com valor conhecido |
| 0087, estatísticas do catálogo pequeno, SQL direto | Acima de 4.000 ms | Cancelamento diagnóstico `57014` |
| 0087, estatísticas do catálogo pequeno, chamada da função SQL | Acima de 4.000 ms | Cancelamento diagnóstico `57014` |
| 0087, estatísticas atualizadas nas três fontes, chamada da função SQL | 173,308 ms | 3.326 clubes, mesmo digest |
| 0088, primeiro preparo com estatísticas antigas | 371,938 ms | 3.326 clubes, epoch 2, mesmo digest |
| 0088, reuso com cobertura completa | 4,600 ms | 3.326 clubes, epoch 2, mesmo digest |
| 0088, reuso após mudar salário e elevar o epoch | 342,493 ms | 3.326 clubes, epoch 3, digest atualizado |

As execuções equivalentes produziram o digest `2465332735bc57ab713a4937e3e3f9ae` sobre todas as linhas projetadas. Depois de alterar um salário e incrementar o epoch, o digest passou a `eb9c955207b4ca9a4b2c6aec77b0e041`. O limite de 4 s foi aplicado apenas pela sonda para capturar o plano problemático sem manter a consulta em execução.

Trechos do plano da 0087 antes e depois de atualizar as estatísticas. Na amostra sem estatísticas, o index scan dos jogadores executou com 78.348 linhas contra 2 estimadas e provocou 78.348 buscas em salários. Na amostra com estatísticas do catálogo pequeno, scans e nested loops foram estimados em uma linha.

```text
Estatísticas do catálogo pequeno
  Nested Loop             plan rows=1  filter=(b.original_club_id = c.id)
    Index Only Scan        plan rows=1  catalog_clubs
    Aggregate              plan rows=1
      Nested Loop          plan rows=1  filter=(p.occurrence_id = b.occurrence_id)
        Index Only Scan    plan rows=1  catalog_world_player_base
        Index Scan         plan rows=1  catalog_initial_player_salary

Estatísticas atualizadas nas três fontes
  Hash Join                plan rows=3326
    Aggregate              plan rows=3326
      Hash Join            plan rows=78310
        Seq Scan           plan rows=78310  catalog_world_player_base
        Hash               plan rows=78394
          Seq Scan         plan rows=78394  catalog_initial_player_salary
    Hash                   plan rows=3326
      Seq Scan             plan rows=3326  catalog_clubs
```

A sonda e suas saídas brutas estão no PC T, em `C:/w/t029r4-runs/qa-payroll-fresh-plan.mjs`, `qa-payroll-fresh-plan.jsonl`, `qa-payroll-stale-plan.jsonl` e `qa-payroll-0088-function.jsonl`. As linhas reproduzidas nesta página registram apenas cardinalidades, flags de execução, medidas e digests da amostra sintética.

## Correção e contraprova

O commit `b786833` atualiza as estatísticas das colunas usadas na junção antes de reconstruir uma projeção nova ou invalidada. Com cobertura completa, a função retorna antes do ANALYZE. O runner também analisa essas colunas antes de aplicar a migration 0087 pendente. Isso protege o backfill executado na mesma transação da 0085, antes que uma sessão externa possa analisar os salários populados nessa migration. O blob Git da 0087 continuou `69053e107a2a73f8b7a53b54d9239fc5c3870ea5`. O SHA-256 dos bytes LF da 0088 é `23dc92c63e64d29b6e9b21999b392a57519b508173c6bd2b4f616b2fbc2a86b0`. [Migration 0088](../../../../../../backend/migrations/0088_payroll_projection_planner_statistics.sql)

No 55465, a aplicação incremental registrou somente a 0088. O Vitest de integração passou em PostgreSQL real. Uma sessão manteve `SHARE UPDATE EXCLUSIVE` em salários, enquanto outra tentou recompor com `lock_timeout` diagnóstico de 250 ms. Com cobertura completa a função retornou. Após invalidar o epoch, a função encontrou `55P03` e nenhum resultado obsoleto se tornou corrente. Após liberar o lock, o reuso recompôs o epoch e reconciliou os centavos com a soma das ocorrências que compõem o clube. O teste também verificou que uma leitura antiga em `REPEATABLE READ` continua incapaz de publicar um epoch corrente e que o papel `futebas_app` segue sem `EXECUTE` ou acesso de escrita à projeção. [Teste focal](../../../../../../backend/tests/integration/catalog-payroll-projection.integration.test.ts)

O lint focal, o typecheck e a verificação das fronteiras da arquitetura passaram. O typecheck completo foi executado em um checkout isolado do commit publicado, com Node.js 26.14.0 e as dependências do lockfile.
