# TASK-024 — parecer preliminar do revisor independente

**Momento:** primeiro draft compilável, antes de testes PostgreSQL; código ainda em edição. O agente `revisor` realizou inspeção somente leitura de rotas, worker, migration, finanças, comandos idempotentes e recuperação. O coordenador registrou aqui o parecer recebido. **Conclusão preliminar: BLOQUEIA este draft; não é parecer final.**

| ID | Severidade | Evidência no draft e impacto | Prova exigida após correção |
|---|---|---|---|
| REV-024-01 | S1 | `backend/src/modules/world-time/application/world-advance.ts:91` e `:127` no primeiro draft: `runStep` drenava finanças de `cursor_date`, e `advanceOneDay` confirmava `next` antes dos efeitos de `next`. Data e saldo poderiam divergir numa leitura concorrente. | Pausar worker depois de `advanceOneDay` num dia com vencimento; comparar GET save/finance/job e ledger. |
| REV-024-02 | S1 | `world-advance.ts:60`, `:100` e `:127` no primeiro draft: a partida era lida no pedido e no alvo, sem revalidar a primeira barreira antes de cada dia. Partida inserida após o pedido poderia ser ultrapassada. | Inserir compromisso `scheduled` do clube entre cursor e alvo após pedido; provar parada nessa data. |
| REV-024-03 | S1 | `backend/src/modules/save-context/infrastructure/postgres/postgres-save-recovery.ts:5`, `:15` e `:45`, além de `auth-routes.ts:150` no primeiro draft: `worldTables` omitia `save_contract_expiry_alerts` e não havia gate para cópia/leitura durante processamento parcial. | Pausar job entre lotes financeiros, copiar e consultar; exigir retrato coerente ou bloqueio. Testar alerta após cópia e legado. |
| REV-024-04 | S2 | `world-advance.ts:25` no primeiro draft: `state()` fazia três SELECTs sem snapshot transacional; podia devolver combinação temporal impossível. | Ler estado enquanto checkpoints confirmam e conferir par data/revisão/job no mesmo snapshot. |
| REV-024-05 | S2 | `world-advance.ts:116` e `:122` no primeiro draft: `release` não verificava `rowCount` do lease; qualquer erro virava `recoverable`. | Expirar lease, disputar dois workers e injetar `WORLD_DATE_DIVERGED`; exigir ownership detectado e diagnóstico finito. |

`requireSaveAccess` autentica e autoriza, mas por si só não impede leituras de finanças, elenco, táticas ou cópias durante `processing_date`. A correção da arquitetura com múltiplas transações financeiras exige um gate de visibilidade e escrita por save, ou retrato confirmado equivalente, incluindo caminhos fora da rota HTTP. O revisor voltará após código e QA finais. Nenhum banco, save ou código de produto foi alterado nesta revisão.

## Segundo checkpoint, ainda provisório

O revisor confirmou por inspeção o novo **REV-024-06 / T24-REV-003, S1**: o preHandler podia verificar ausência de processamento antes de `beginNextDay`, mas `requireReadyCareer` financeiro e `rename`/`delete` não rechecavam a flag **após adquirir o lock do save**. Com isso, um writer do jogador poderia alterar dinheiro, revisão ou estado do save entre lotes da data em processamento. Correção e corrida transacional estão em andamento; não há prova executada de que o defeito foi fechado.

O revisor levantou também **HIPÓTESE REV-024-07, S1 se confirmada**: `runStep` poderia iniciar `processing_date` da data seguinte antes de drenar recorrência/vencimentos da data confirmada inicial. Uma carreira criada em 01/01 sem worker financeiro prévio talvez materialize competência ou liquide obrigação de 01/01 só em 02/01. É necessária comparação de `created_game_date`, `effective_game_date`, datas de vencimento, cursor recorrente e livro antes/depois em QA identificado. Nenhuma causa ou correção é declarada apenas pelo traço estático.

Migrations 0028/0029 foram revisadas como aditivas (`CREATE TABLE`, `CREATE INDEX`, `GRANT`), sem DML destrutiva. O parecer condiciona sua aplicação nos originais 5432 a reconfirmar cluster ID `7719533422155266944`, owner/marcadores, 27 checksums, contagens, digest das duas cópias e ausência de teste concorrente, com pós-snapshot. O revisor não executou migrations.

Após o primeiro parecer, o desenvolvedor passou `verify:architecture`, lint, typecheck e build e o QA independente retestou QA-024-03/04 com sucesso; esses dois resultados tornam obsoletos os bloqueios correspondentes no parecer inicial. O bloqueio atual é o gate de escrita sob lock e qualquer defeito que o ensaio da data inicial comprove. O parecer final será emitido após novo patch e QA.
