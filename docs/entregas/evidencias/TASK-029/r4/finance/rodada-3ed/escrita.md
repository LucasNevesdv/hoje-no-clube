# TASK-029 R4 — escrita de recibos e lançamentos da IA

## Ponto medido

A primeira virada de julho com dez partidas, após reconstrução da projeção em `b786833`, levou 1.548,3 ms até a central. A transação consumiu 1.400,7 ms, dos quais 831,8 ms foram de escrita. O lote de 3.325 lançamentos da IA levou 439,6 ms, com 437,6 ms na chamada ao PostgreSQL e 1,9 ms de serialização. Os 637 recibos custaram 99,1 ms, com 86,8 ms na chamada ao banco e 11,9 ms em serialização. O checkpoint observado abrangeu também os outros quatro cliques, cujas chamadas de lançamentos ficaram entre 163,5 e 218,1 ms. A observação por si só não estabelece a causa do pico.

## Lançamentos da IA

O ensaio usou PostgreSQL 18.7, Node 26.14.0 e o catálogo oficial no QA 55470. Uma carreira descartável executou os braços alternados com o mesmo conjunto de 3.325 fatos reais de julho. Cada variante rodou em transação revertida. Em cada corrida o digest inclui todas as colunas armazenadas e geradas, exceto o instante de gravação. A conta do experimento foi removida, com inventário preexistente de duas contas, seis saves e dois catálogos antes e depois.

Na primeira série, a chamada inicial JSONB levou 301,9 ms em parede e 276,8 ms no PostgreSQL. A FK de catálogo e clube consumiu 101,6 ms, as FKs de evento e save mais 55,9 ms, e o guard de negócio 11,8 ms. Cada FK validou 3.325 linhas. Em amostras quentes a FK catálogo e clube também foi observada em cerca de 22 ms. O UNNEST tipado sem preferência por acesso indexado levou 208,2–242,2 ms em parede. O digest dessa série de 12 execuções foi `b27f50c464936a23748ae9f25135e408`.

A segunda série reiniciou a conexão de runtime entre os braços. Os números são milissegundos de parede, com `EXPLAIN (ANALYZE, BUFFERS, WAL)`. Todos os braços produziram o digest `e1fcee759903a6cf392ff0c8aa534bd4`. Cada FK continuou validando 3.325 linhas.

| Grupo | JSONB vigente | JSON adotado | JSONB com preferência por índices | JSON com preferência por índices |
| --- | ---: | ---: | ---: | ---: |
| 1 | 188,5 | 173,2 | 270,5 | 164,8 |
| 2 | 175,9 | 163,5 | 176,8 | 180,5 |
| 3 | 225,2 | 176,7 | 186,5 | 283,3 |
| 4 | 177,5 | 162,9 | 180,2 | 182,1 |

A troca para `json_to_recordset` ganhou 12,4–48,5 ms por grupo, com mediana de 15,0 ms no recorte. O envelope do lote, os casts para centavos, as chaves e as colunas do INSERT continuam iguais. A preferência por índices foi descartada pela dispersão e pelos piores resultados observados.

## Recibos

O ensaio reapresentou os mesmos 637 recibos de julho em transações revertidas. O oráculo comparou comando, chave, tipo, schema, revisão esperada, hash, resultado JSONB e uso do valor padrão de data. Na primeira série, o JSONB apresentou mediana de 68,1 ms, o JSON 74,5 ms e o COPY CSV convencional 81,7 ms. As variantes dessa série produziram o digest `01a56b90ddf52c42833d1ae670330a75f8678b1f36fadb1f6fb307e49470b591`. O COPY convencional foi descartado.

A segunda série usou o COPY com separador de campo US e aspas RS, ambos caracteres de controle ASCII que `JSON.stringify` escapa dentro do conteúdo JSON. Dessa forma a representação de um resultado não precisa duplicar as aspas JSON usuais. Cada par teve o digest `7a38714d19bd05bef61eac75d0e3777927faec1544e250a475d803c691b9f93a`.

| Par | JSONB em ms | COPY adotado em ms | Ganho em ms |
| --- | ---: | ---: | ---: |
| 1 | 76,86 | 71,27 | 5,59 |
| 2 | 67,00 | 66,30 | 0,70 |
| 3 | 78,92 | 66,31 | 12,61 |
| 4 | 85,63 | 65,47 | 20,16 |
| 5 | 68,11 | 66,58 | 1,52 |
| 6 | 94,73 | 66,09 | 28,64 |

O ganho mediano foi de 9,1 ms. O envelope passou de 1.901.334 para 1.894.963 bytes. Os digests entre séries são diferentes porque cada ensaio usa IDs próprios. Dentro de cada série, a identidade canônica permaneceu igual em todos os braços.

O teste focal em PostgreSQL real do QA 55465 passou. Escreveu pelo writer de produção e leu de volta um registro com aspas, tab, CR, LF, os dois separadores e Unicode suplementar. Provou também a rejeição de surrogate isolado, o SQL NULL rejeitado com `23502` e a chave duplicada rejeitada com `23505`, usando savepoints para verificar ausência de efeitos residuais. O recorte executou um teste e filtrou oito outros casos do arquivo. O lint focal passou. [Teste de integração](../../../../../../../backend/tests/integration/finance-ledger.integration.test.ts)

## Reprodução e alcance

No PC T, os scripts `finance-posting-transport-pilot.mts`, `finance-posting-index-pilot.mts`, `finance-receipts-55470-pilot.mts` e `finance-receipts-55470-narrow-pilot.mts` ficam em `C:/w/t029r4-runs`. O contexto QA privado valida porta, papel, marcador e identidade física antes da execução. Os scripts de lançamentos exigem a projeção oficial já preparada. O ensaio de recibos apenas acrescenta e remove a carreira descartável que criou. As saídas brutas sanitizadas estão nos arquivos `finance-posting-transport-55470.jsonl`, `finance-posting-index-55470.jsonl`, `finance-receipts-55470.json` e `finance-receipts-55470-narrow.json`, na mesma pasta.

As diferenças são de sondas isoladas. Sua soma mediana de cerca de 24 ms não explica integralmente a variação de 223,2 ms observada no lote após o rebuild, nem substitui a medição da central em Chromium no commit `3ed9200`.

### Execução em outro checkout QA

Use Node 26.14.0, dependências do lockfile e PostgreSQL 18 com a base oficial preparada. Configure `TEST_DATABASE_URL` e `TEST_MIGRATOR_DATABASE_URL` no processo, a porta física do QA em `QA_POSTINGS_PORT` e o identificador de `pg_control_system()` em `QA_POSTINGS_CLUSTER_ID`. Use um QA isolado autorizado. O reprodutor exige loopback, conferência dos papéis, marcador, owner e identificador físico. Cada braço usa um save temporário criado para a sonda e descarta a transação.

Separe, de uma carreira própria de QA já avançada, uma data de postagem e o intervalo de revisões do comando financeiro daquele clique. Exporte os dois resultados abaixo para arquivos JSON locais. Em `psql`, use modo `-qAt` e parâmetros `account`, `save`, `posting_date`, `first_revision` e `last_revision`. Estes arquivos contêm dados da carreira de teste. Mantenha-os fora do Git.

```sql
SELECT json_agg(json_build_object(
  'clubId',club_id,'competence',competence::text,'dueDate',due_date::text,
  'postedGameDate',posted_game_date::text,'eventId',event_id,
  'tvCents',tv_cents::text,'sponsorCents',sponsor_cents::text,
  'playerSalaryCents',player_salary_cents::text,'staffSalaryCents',staff_salary_cents::text,
  'playerPaidOverrideCents',player_paid_override_cents::text,
  'staffPaidOverrideCents',staff_paid_override_cents::text,
  'tvCount',tv_count,'sponsorCount',sponsor_count,
  'playerSalaryCount',player_salary_count,'staffSalaryCount',staff_salary_count)
  ORDER BY club_id,competence,due_date)
FROM save_finance_ai_daily_postings
WHERE account_id=:'account'::uuid AND save_id=:'save'::uuid AND posted_game_date=:'posting_date'::date;

SELECT json_agg(json_build_object(
  'commandId',command_id,'key',idempotency_key,'commandType',command_type,
  'expectedRevision',expected_revision::text,'payloadHash',payload_hash,'result',result)
  ORDER BY expected_revision,idempotency_key)
FROM command_receipts
WHERE account_id=:'account'::uuid AND save_id=:'save'::uuid
  AND expected_revision BETWEEN :'first_revision'::bigint AND :'last_revision'::bigint
  AND command_type IN ('finance.recurring-batch','finance.obligations-process-due-step');
```

Execute da raiz do repositório, fornecendo os dois arquivos exportados e o número de pares.

```powershell
node --import tsx docs/entregas/evidencias/TASK-029/r4/finance/rodada-3ed/reproduzir-escrita.mts postings.json receipts.json 4
```

Os IDs da fixture são regenerados por execução, e o oráculo exige igualdade de digest dentro da série. O reprodutor emparelha o caminho vigente em `b786833` e o candidato em `3ed9200`. As saídas brutas das variantes experimentais também foram anexadas, incluindo as opções descartadas. [Reprodutor](reproduzir-escrita.mts) · [Amostras sanitizadas](sondas-escrita.json)

O reprodutor versionado foi conferido em uma rodada funcional no 55470. Verificou as 637 linhas de recibos nos dois caminhos com digest `052634324c476d6fb0c7fe4b05bc295e57ef3c1924f8e719f08f2dce8eb3a085` e 3.325 lançamentos com digest `7f7826b2f286d1528ee9ee8693006f5b230456889234611b7780dce9ca10d94e`. A carga dos recibos nesta conferência continha os aliases dos fatos exportados. As suítes ordinárias rodavam em paralelo. Essa passagem verificou funcionamento e igualdade dos dados.

### Protótipo em bancada

Um ensaio em checkout isolado manteve no plano apenas o primeiro evento temporário que ancora a publicação agregada. Preservou todas as chamadas do gerador de IDs, inclusive dos IDs citados nos recibos. A preparação foi lida uma vez de uma carreira de QA na base oficial, em transação somente leitura. O cálculo aconteceu em memória, em paralelo com as suítes ordinárias.

| Entrada | Plano de referência em ms | Protótipo em ms | Chamadas do gerador por braço |
| --- | ---: | ---: | ---: |
| Oficial, par 1 | 161,5 | 161,8 | 27.753 |
| Oficial, par 2 | 143,0 | 151,6 | 27.753 |
| Oficial, par 3 | 149,5 | 129,1 | 27.753 |
| Caixa zerado, 464 clubes com saldo insuficiente | 160,8 | 135,8 | 27.753 |
| Recorte simulado de retomada parcial | 67,1 | 79,5 | 14.012 |

Cada par teve o mesmo digest do plano completo, incluindo recibos, ordem, índices, revisões, saldos e lançamentos. Oito testes unitários do checkout isolado passaram, incluindo folha detalhada do gestor, clube legado parcialmente materializado e troca de controle. Os três pares da carga oficial oscilaram em direções diferentes. O protótipo ficou na bancada.
