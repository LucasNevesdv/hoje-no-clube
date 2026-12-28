# TASK-024 — desenho condicional da 0032 com ledger append-only

**Estado:** proposta técnica em leitura; não há migration 0032 no workspace ou aplicada no QA. O protótipo anterior foi revertido porque DELETE de uma partida seguido de INSERT diferente no mesmo slot passa sem o trigger de entrada. Nenhum ganho causal de tempo total foi demonstrado. A migration S1 0031 é separada.

## Contrato que precisa fechar antes de remover o trigger de entrada

O `save_finance_transaction_header_balanced` de 0020 é diferido e valida o estado final **no INSERT do cabeçalho**. Sem outros guardas, não valida mudanças futuras. A candidata corrigida requer, na mesma transação de migration e **antes** de `DROP TRIGGER save_finance_entries_balanced`:

1. `CREATE FUNCTION protect_save_finance_ledger() RETURNS trigger LANGUAGE plpgsql SET search_path = public, pg_temp AS $$ ... $$`: em UPDATE, sempre rejeitar com SQLSTATE `55000`. Em DELETE, rejeitar `55000` enquanto `EXISTS (SELECT 1 FROM saves WHERE account_id=OLD.account_id AND id=OLD.save_id)`; somente permitir a cascata quando o save já não existir. Nenhum caminho de produto pesquisado atualiza ou apaga transaction/entry diretamente.
2. `BEFORE UPDATE OR DELETE FOR EACH ROW` em **ambas** `save_finance_transactions` e `save_finance_entries`. Testar cascatas em `events`, `command_receipts`, reversão/original e exclusão legítima de save; a ordem de visibilidade no DELETE do save não é presumida.
3. `ALTER TABLE save_finance_entries ADD CONSTRAINT ... CHECK (entry_number IN (1,2)) NOT VALID; VALIDATE CONSTRAINT ...`, mantendo também o CHECK histórico `BETWEEN 1 AND 20`. A PK `(account,save,transaction,entry_number)` impede duplicar os dois slots. Uma transaction confirmada tem os dois slots e a guarda torna cabeçalho e partidas imutáveis; inserção posterior não encontra slot legal. Se a validação do CHECK falhar em legado, a migration inteira recua e o trigger antigo continua ativo.
4. Definir `SET LOCAL lock_timeout` dentro da migration/runner transacional antes de DDL; verificar aplicação atômica do runner, privilégios e acesso em `pg_catalog`. Não aplicar a QA dev nem originais até medir tempo de `VALIDATE`/bloqueio e revisar compatibilidade.

**Limites:** papel dono/superuser pode desativar triggers ou alterar `session_replication_role`; TRUNCATE não invoca triggers de linha. O runtime deve permanecer sem UPDATE/DELETE/TRUNCATE/DDL sobre ledger. A proposta não promete segurança contra operação administrativa privilegiada maliciosa. Necessário auditar atributos reais de `futebas_app` no QA e qualquer restore externo; o recovery versionado apenas lê/exporta snapshots, não usa `pg_restore --disable-triggers`.

## ADR curta: restringir número de pernas

O CHECK publicado 0020 e o validador de snapshot aceitam `entry_number` de 1 a 20. Writers atuais em `finance-application.ts:195–196,403–404`, `postgres-finance-store.ts:783–798` emitem exatamente slots 1/2. Reversão copia slots do original (`finance-application.ts:295–309`); por indução, os originais escritos pelo produto atual têm dois. No QA dev protegido, 88.326 transações/176.652 partidas usam apenas 1/2, sem desbalanço; não há transferências, infraestrutura ou reversões nessa carreira. O teto 20 é capacidade física legada, possivelmente planejada para transações futuras, e reduzi-lo a 2 fecha esse contrato. A decisão só é aceitável para a TASK-024 após inventário por modelo/legado, regressões de todas as classes de transação, recuperação e confirmação de que nenhuma regra aprovada exige mais de duas pernas. Se houver uso legítimo >2, esta alternativa está bloqueada; manter trigger de entradas e desenhar validador set-based equivalente.

## Matriz de falsificação antes de benchmark

Em fixtures próprias no QA5433, comparar **controle 31 migrations** vs candidata corrigida, com estado PostgreSQL após COMMIT/ROLLBACK. O controle contém lacunas pré-existentes; a tabela abaixo é um plano de medição, não resultados executados:

| Cenário | Controle 31: hipótese a verificar | Candidata: contrato exigido |
| --- | --- | --- |
| Cabeçalho sem segunda perna; quantia/sinal/conta/clube/contraparte errada; account/save cruzado | Trigger(s) devem recusar no COMMIT, salvo lacuna existente medida | Rejeitado; 0 tx/entries/eventos novos |
| Transação válida, INSERT tardio de slot 3 ou duplicado 1/2 | Terceiro tende a falhar no validador; duplicado deve falhar pela PK `23505` | Slot 3 rejeitado pelo CHECK `23514`; duplicado pela PK `23505`; duas pernas originais preservadas |
| DELETE da perna 2 + INSERT diferente no mesmo slot | Novo INSERT aciona trigger; testar se recusa no COMMIT | DELETE rejeitado `55000`; estado original preservado |
| UPDATE valor/sinal/account_code/club_id/counterparty em partida; UPDATE amount/type/event/source no cabeçalho | **Lacuna pré-existente:** pode ser aceito pelo migrador sem novo disparo; medir cada FK/CHECK | Rejeitado `55000`; sem efeito após rollback |
| DELETE isolado de perna/cabeçalho; DELETE de event, command_receipt ou original de reversão | **Lacuna pré-existente possível:** testar efeitos reais de FKs/cascatas | Rejeitado enquanto save existe; cascata não remove ledger |
| `SET CONSTRAINTS ALL IMMEDIATE` antes/depois de completar pernas; SAVEPOINT + ROLLBACK TO | Medir instante de recusa e estado pós-rollback | Mesmo resultado funcional com guardas de mutação tardia |
| Exclusão autorizada da conta/save próprio; cópia/recovery `snapshot_v1`/`catalog_base_v2` | Medir ordem e resultado da cascata | Cascata funciona; cópia íntegra/diagnóstico igual ao controle |
| Runtime tenta UPDATE/DELETE/TRUNCATE/DDL e alterar triggers | Verificar privilégios reais; não inferir só de GRANT versionado | Sem privilégio; papel não owner/superuser |

Somente após essa matriz e ensaio A/B com fixture física controlada comparar custo. O ensaio anterior A/B/A2/B2 foi inválido para causalidade: a recorrência, que não usa o trigger de entradas, variou 4,220–15,416 s, e o COMMIT candidato variou 3,491–40,242 s. A guarda de linha proposta não cobre `TRUNCATE` do migrador; essa é fronteira operacional privilegiada, logo o ledger não deve ser descrito como append-only absoluto. Tampouco `events.payload`, `command_receipts.result`, saldos de abertura ou outbox são integralmente imutáveis para o dono das tabelas; nenhuma otimização posterior da obrigação pode supor a imutabilidade do grafo sem outra prova. A próxima prova de desempenho deve priorizar plano econômico vs persistência durável em lote (experimento C), pois o alvo vigente é **<10 s para carreira utilizável** em cenários completos anual e cruzado.
