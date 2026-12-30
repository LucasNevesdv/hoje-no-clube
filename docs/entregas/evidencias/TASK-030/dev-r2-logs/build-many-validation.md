# TASK-030 — fold em lote com índice disciplinar local

Base: `566d51a154b85fa8db2ab0117dcf7844be0de15a`. Sem commit/push pelo desenvolvedor. Arquivos: `player-health/application/player-consequences.ts`, `backend/tests/unit/player-consequences.test.ts`, `backend/tests/qa/task030-c20-adapter.ts`.

## API e invariantes

`buildManyPlayerConsequences(snapshot, requests)` retorna apenas o array de alterações por partida. Não expõe Maps, builder reutilizável, estado intermediário ou `buildNext`. Health e memberships mantêm seu universo global. O índice disciplinar é construído uma vez por chamada, agrupado por clube/competição/edição, e atualizado somente depois de o **mesmo** `buildPlayerConsequences` concluir toda a partida.

Entradas duplicadas mantêm o último valor e o ordinal da primeira inserção, como o Map global anterior. Cada bucket conserva a ordem global; dois iteradores são intercalados linearmente por ordinal, sem ordenar/escanear o mundo por fixture. Estados zero, histórico, contratos expirados/desconhecidos, vigência futura e atletas lesionados/não relacionados continuam sendo decididos pelo builder existente. O índice não filtra cartões: desconhecidos ou incompatíveis ainda chegam às mesmas validações.

Falha em qualquer request descarta todos os Maps locais e não devolve mudanças parciais. O snapshot recebido permanece igual; nova chamada válida parte desse snapshot intacto. Não foram introduzidas regras de ordenação de datas, fisioterapia, SQL, migrations, pool, calendário, seeds ou IDs.

O adaptador QA consome a API de produto, reconstrói o estado esperado final **uma vez** por alterações retornadas (linear) e mantém os mesmos checks de revisão, hashes, origens, estados, eventos/outbox e recibos. A reconstrução continua dentro do clock de build; auditoria e reconciliação não foram deslocadas para melhorar medidas.

## Provas

- `build-many-seven-oracles.json`: sete oráculos do engenheiro, assertions preservadas e chamada candidata trocada pela API de produto. Lesionado fora da relação cumpre; saldo zero mantém revisão; contrato expirado não cumpre; cartão expirado falha; cartão desconhecido falha; histórico e effectiveFrom futuro não consomem. Sete aprovados.
- `build-many-two-oracles.json`: duas provas adicionais contra o produto. Três jogos do mesmo clube em datas/competições diferentes; erro no segundo request não altera o snapshot e nova chamada válida recupera. Duplicatas last-value/first-ordinal também equivalentes. Duas aprovadas.
- `build-many-same-facts.json`: mesmas fixtures/fatos privados previamente gerados pelo engenheiro, sem nova simulação/semente. Em 500 partidas, hash antigo/novo `45f9ea622ce1c649abd98256dd5baf75edc533f2f24b714e42f0859b24df2391`; em 1.663, `97c7270eac042edaeee006e4e5b0c7a1303819e15f5287f49de56a63410957b9`. Comparação deep de todos os efeitos e estados finais, snapshot original intacto, zero diferença. O script não registra tempo nem executa banco/C20.
- Testes permanentes comparam o fold global anterior e o novo em ordem intercalada entre clubes, revisões zero, duplicatas, datas/edições, contratos, falha e retomada, vazio e jogo não realizado.
- `build-many-focal.json`: **86 aprovados, zero falhas, zero pulados** (38 integrações PostgreSQL e 48 unitários), QA55476 identificado e checkout sem `.env`.
- Lint, typecheck, arquitetura, build backend, compilação QA clock e diff check aprovados.

Scripts adaptados preservados como `.mts.txt`; os oráculos e artefatos originais do engenheiro não foram alterados. Não houve nova medição C20 nem benchmark de desempenho desta implementação. O ganho isolado anterior pertence à evidência do engenheiro; a próxima rodada coordenada validará o SHA publicado com as duas cargas.

Estado: PRONTA_PARA_REVISAO, sem aceite atribuído ao usuário. Nenhuma otimização de identity/contratos ou outra mudança foi implementada neste patch.
