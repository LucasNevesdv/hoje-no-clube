# TASK-030 — origem JSON textual e captura certificada

Base publicada: `1871dc16a1d27f05793ca915de245f847691d427`. Desenvolvedor não realizou commit/push.

Escopo: helper novo `backend/src/shared/owned-json.ts`; world reader somente na preparação esportiva; guard de reutilização em `match-simulation-r3-qa-publication-store.ts`; testes unitários/integrados pertinentes. Sem migration, recorte de atributos, parser global do pg, cache de dados ou mudança de protocolo esportivo.

## Contrato

A fábrica recebe `string|null` do SQL. Rejeita outros tipos antes de `JSON.parse`, sem coercão/toString. JSON textual é parseado **uma vez**, diretamente da coluna SQL, e todos os objetos/arrays descendentes são congelados e registrados em WeakSet privado. Não existe função de marcação pública. A consulta externa ao registro confere somente ownership, nunca autoridade de save/partida/revisão.

`record/array` compõem novos valores copiando os campos e reutilizando filhos já certificados. Externos passam pelo clone estrito: descriptors, prototypes, proxies, symbols, getters e não enumeráveis são verificados. O WeakMap existe somente durante cada clone; aliases/ciclos internos são mantidos. Nenhum alvo parcial é certificado antes do sucesso da árvore inteira; falhas descartam a cópia e repetidas tentativas continuam rejeitando. O erro de clone externo permanece `qa_capture_data_type`.

Na preparação `catalog_base_v2`, os JSONs esportivos recebem aliases `*_json` e casts textuais; arrays de posições usam `to_json(...)::text`. Snapshot v1 transporta o perfil como `profile_json`. As projeções e decoders **nominais de contrato** continuam sem esses casts. Não há stringify→parse intermediário de produto.

Após o overlay físico, jogadores, arrays e clubes são compostos/certificados apenas quando estão completos. O QA reutiliza esses nós por `isOwnedJson`; seu clone externo anterior, tratamento de material sintético, views readonly de mapas e autoridade do binding não mudam.

Limite explícito: `WorldMatchPreparationData` inteiro NÃO é declarado imutável. Maps e `consequenceSourceMap` com saúde/disciplina cruas ficam fora da certificação do binding/IPC. Um teste muda a saúde crua da proveniência e comprova que o grafo dos clubes certificados não muda por alias. Getters públicos getRoster/search/profile não entram no novo caminho.

## Provas

- `json-owned-focal-final.json`: **79 aprovados, zero falhas, zero pulados** — 38 integrações PostgreSQL e 41 unitários. Ambiente QA55476 identificado, checkout sem `.env`; nenhuma execução em 5432.
- `json-owned-production-oracles.json`: os 17 oráculos adversariais do engenheiro reaplicados à fábrica real, preservando as assertions; zero getters executados e zero traps de proxy. A evidência original do engenheiro não foi alterada.
- Testes permanentes adicionais: guard de tipo antes de parse/coerção, descendants congelados e certificados, ausência de public marker, `__proto__`, null prototype, aliases/ciclos, undefined/holes/NaN/-0, isolamento de mutação externa, compartilhamento por referência dos filhos certificados, falha duas vezes após filho válido e entrada inválida. O binding real reutiliza os clubes certificados e conserva digest.
- `json-owned-literal0e.json`: leitor extraído literalmente de `0e045dd` (somente imports relocados para execução) comparado com o novo leitor em carreiras QA próprias nos dois formatos. 72 jogadores por formato, preparação completa igual, `buildMatchTeams` igual, digests esportivos iguais e contratos nominais iguais. As carreiras de prova foram removidas pelo cleanup escopado; catálogo não foi resetado.
- Lint, typecheck, arquitetura e build backend aprovados. Uma tentativa inicial de typecheck apontou três acessos `unknown` no teste novo de ciclos; o tipo do fixture foi corrigido. A primeira rodada de testes já tinha passado; os logs foram preservados.

Nenhum benchmark ou C20 foi executado pelo desenvolvedor nesta mudança. O custo de SQL-text/parse/freeze no fluxo completo precisa ser medido no SHA publicado. Não se atribui ganho de clique ao experimento isolado anterior.

Estado: PRONTA_PARA_REVISAO, sem atribuição de aceite ao usuário. Nenhum índice disciplinar ou outra otimização foi implementado junto com a fábrica.
