# S2 — recuperação V1 após troca de clube

**Resultado: PASS**, executado no PostgreSQL QA isolado da porta 5434, cluster `7722108184948354668`, banco `gestor_futebol_test`. Antes/depois: 53 migrations até `0053_recovery_chunk_limit`, catálogo oficial com 96 países, 200 divisões, 3.326 clubes, 78.405 atletas e 8.232 partidas. Pós-teste: zero contas, saves, cópias, jobs e clientes.

O teste focalizado durou 29,49 s (1 teste passou; 11 foram omitidos pelo filtro focal). Criou o estado `snapshot_v1` com catálogo oficial, efetuou transição do clube controlado, conferiu o pagamento legado agregado sem detalhe retroativo, criou e verificou a geração de uma nova obrigação individual de salário e reconciliou saldo/ledger. Então chamou `PostgresSaveRecovery.copy` e `loadCopy` reais e verificou clube controlado, histórico/época, contratos, folha, revisão, saldo e isolamento.

Durante a depuração do teste, três expectativas foram corrigidas sem mudança de produto: `storage_model=snapshot_v1` é independente de `save_schema_version` (o envelope é v2); revisão e valores monetários serializados em snapshot são strings. A execução final passou após essas correções.

Comando e resumo estruturado: [s2-snapshot-v1-official-result.json](s2-snapshot-v1-official-result.json). O wrapper [controlled-club-qa-preflight.ps1](../controlled-club-qa-preflight.ps1) validou identidade e estado antes/depois, sem alterar catálogo ou migrations.
