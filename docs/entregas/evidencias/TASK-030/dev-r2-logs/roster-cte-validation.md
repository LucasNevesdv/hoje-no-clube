# TASK-030 — investigação de serialização e remoção do CTE redundante

Base publicada: `0e045dd4a6d09d958a949e40c62be5563903a5a5`. Nenhum commit/push pelo desenvolvedor.

## Investigação rejeitada

Cache local por operação dos layouts de propriedades ordenadas foi medido nos 500 payloads efetivamente persistidos pelo replay4: 11.000 efeitos de saúde, 3.029.598 bytes canônicos. Todos os 500 textos canônicos e hashes SHA256 foram iguais aos originais e aos hashes persistidos; sete casos de borda também passaram. Cinco pares alternados produziram mediana **30,979 ms atual → 33,399 ms candidato**. Cache rejeitado, sem edição de assinatura/hash ou serializer de produto. Artefato `serialization-investigation.json`.

O primeiro contexto privado antigo bloqueou a leitura porque seu manifesto não reconhecia 0092; o bloqueio foi respeitado. O coordenador indicou `ctx55478-92.ps1`, cujo `Confirm-Targets` passou. As leituras seguintes usaram `BEGIN READ ONLY`, sem exportar payloads, credenciais ou dados pessoais para a evidência pública.

## Patch autorizado

`postgres-world-state-reader.ts` remove somente `roster_candidates AS MATERIALIZED` e seu JOIN na consulta compartilhada das projeções esportiva/contratual de `catalog_base_v2`. O WHERE já impõe clube efetivo dentro dos clubes pedidos; portanto a condição implica a presença no antigo conjunto de candidatos. Mantidos os campos, parâmetros, joins de identidade/overrides/contratos, CASE de clube efetivo, ordenação, filtro por ocorrências, scope e resolução canônica. `chosenRows` integral e atribuição determinística dos contratos não mudaram. Snapshot não usa essa consulta.

Sem migration, índice, schema, tuning, pool, timeout, alteração de calendário, PRNG ou regras. O patch de produto tem um arquivo. Testes adicionais estão em `player-consequences.integration.test.ts`.

## Provas

ABBA PostgreSQL READ ONLY QA55478, com guard 92, reutilizou exatamente o SQL/params/corpus da prova anterior do engenheiro. Não é um C20 novo. Oito consultas comparadas ao hash já registrado:

| Carga | Linhas | Bytes | Média A anterior | Média B sem CTE |
| --- | ---: | ---: | ---: | ---: |
| 500 | 23.639 | 29.246.150 | 487,18 ms | 408,28 ms |
| 1.663 | 78.348 | 96.933.736 | 1.166,59 ms | 1.016,93 ms |

Todos os hashes, bytes, linhas e ordenação permaneceram idênticos, inclusive contra os artefatos anteriores do engenheiro. As amostras individuais foram preservadas em `roster-without-cte-abba.json`; não houve exclusão de amostras ou claim do limite C20.

Integração QA55476, checkout sem `.env`, `Confirm-Targets`: oráculo reconstrói a consulta anterior e compara getters reais nos dois formatos, com override igual à base, transferências para dentro/fora, released/clube null, flag ausente, estado parcial, clubes isolados/múltiplos/repetidos/vazios, subset contratual e isolamento de outra carreira. Mutações de fixture são limitadas às carreiras próprias do teste em uma transação encerrada em rollback.

Rodada final `roster-cte-focal-final.json`: **69 aprovados, zero falhas, zero pulados** (36 integrações e 33 unitários). Lint, typecheck, arquitetura e build backend aprovados.

Tentativas preservadas: a primeira nova prova tentou projetar esportivamente a carreira alheia que já continha saúde futura de uma regressão anterior; falhou com `health_retroactive_date`. O isolamento foi verificado pelo getter contratual nominal, mantendo a rejeição esportiva. A segunda tentou gravar club_id com override flag false, proibido pelo CHECK existente; o fixture foi corrigido para a representação válida (flag false/club_id null). Nenhuma validação ou assertion de equivalência foi removida. Logs `roster-cte-focal.json` e `roster-cte-focal-after.json` preservam essas tentativas.

Estado: PRONTA_PARA_REVISAO. Medição de clique completo e eventual hipótese de canonicalização apenas em pessoas duplicadas ficam separadas; nenhuma alteração do helper foi feita neste patch.
