# Entrega — TASK-007: Contrato do catálogo esportivo e histórico

## Resultado

Implementado contrato TypeScript versionado e validação executável para competições, edições, calendários, participantes, fases, grupos, transições, vagas, promoções/rebaixamentos, premiações, disciplina, substituições e histórico. As regras são dados declarativos; esta entrega não gera calendários, simula partidas, paga premiações ou persiste estado de save.

O inventário foi construído por leitura do catálogo ativo real de `gestor_futebol_dev`. Não foram criadas tabelas/migrations, preenchidos regulamentos de países, alterados o JSON original, clubes, jogadores ou a versão publicada do catálogo.

O aceite da TASK-006 e a decisão de não revisar em massa os candidatos estão registrados em [2026-12-09-aceite-task-006-e-diretriz-identidades.md](../decisoes/2026-12-09-aceite-task-006-e-diretriz-identidades.md). Os estados dos candidatos foram preservados.

## Arquivos criados ou alterados

- `backend/src/modules/competition-catalog/domain/model.ts`, `validate.ts` e `index.ts`: tipos do contrato e validação pura.
- `backend/src/modules/competition-catalog/application/`: geração do inventário e portas para ler a versão/catálogo ativo.
- `backend/src/modules/competition-catalog/infrastructure/postgres/postgres-catalog-coverage-reader.ts`: leitura PostgreSQL de país, nível, divisões/grupos, clubes, ocorrências e `person_id`.
- `backend/scripts/sports-catalog-cli.ts`: comandos de inventário e validação versionada de documentos DAT/CON.
- `data/catalog/schema/coverage-inventory-v1.json`: inventário versionado da cobertura importada.
- `backend/tests/unit/competition-catalog.test.ts`: nove exemplos sintéticos; `backend/tests/integration/catalog.integration.test.ts`: valida referências contra linhas importadas no PostgreSQL de teste.
- `docs/dados/contrato-catalogo-esportivo.md`, `docs/decisoes/2026-12-09-aceite-task-006-e-diretriz-identidades.md`, `docs/dados/reconciliacao-identidades.md`, `README.md`, planejamento e controles.

O módulo segue as fronteiras Clean Architecture: o domínio não importa banco, servidor ou ambiente; o adaptador consulta o catálogo através da porta consumida pelo gerador. Nenhuma dependência nova nem migration foi necessária.

## Inventário e integração com o catálogo

Comando executado em leitura no banco de desenvolvimento:

~~~powershell
npm run sports-catalog:inventory
~~~

| Campo | Resultado da versão ativa |
|---|---:|
| Banco e SHA-256 | `gestor_futebol_dev` — `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987` |
| Países | 96 |
| Registros de divisão/grupo preservados | 200 |
| Níveis distintos de pirâmide (`nivel_piramide`) | 194 |
| Níveis com mais de um registro de origem | 5, contendo 11 registros no total |
| Clubes referenciados | 3.326 |

Cada registro mantém `catalogDivisionId`, nome, temporada, ordem e IDs dos clubes. Registros no mesmo `pyramidLevel` permanecem IDs distintos agrupados no mesmo nível; o inventário marca a topologia para confirmação da DAT em vez de inventar outro nível ou presumir que sejam uma única competição.

O banco importado fornece IDs e nomes de países, divisões, clubes e associação clube/divisão; temporada, nível, ordem e tabelas financeiras de referência. O catálogo não contém associação esportiva nem confederação. Parâmetros financeiros de referência não confirmam regras ou elegibilidade. O documento de regulamentos contém pontos marcados `CONFIRMADO`, outros `REFERÊNCIA` e pendências; não está integralmente validado. O inventário mostra esses campos como parcial/pendente e reserva o preenchimento nacional às DAT e o continental às CON, sem executar essas tarefas.

O contrato exige hash da versão ativa ao validar documento pelo comando `sports-catalog:validate`. Ele consulta IDs existentes no PostgreSQL local (`gestor_futebol_dev`) e rejeita referências inexistentes ou uma versão diferente. O caminho de uso e os comandos estão em [contrato-catalogo-esportivo.md](../dados/contrato-catalogo-esportivo.md). Não havia documento DAT/CON de competição pronto para validação nesta task; por isso o CLI foi disponibilizado e sua leitura de referências/validação foi verificada por integração PostgreSQL com o fixture de catálogo de `gestor_futebol_test`.

## Regras representadas e limites

- Associação e confederação são campos com estado de evidência; a confederação é vinculada por associação esportiva, não deduzida geograficamente.
- A temporada é anual ou cruzada, com anos inicial/final e alegações explícitas para datas e janelas ainda pendentes. Formatos suportam pontos corridos, mata-mata e mistura de fases; desempates são ordenados e fases precisam ter transições compatíveis.
- Vagas podem vir de campeão de copa, posição em liga ou resultado de fase. Copa nacional usa rota aprovada de todos os clubes do país; competições continentais exigem elegibilidade própria e existência real. Supercopa/copa não é criada por default.
- D03 representa quatro promovidos e quatro rebaixados somente como adaptação aprovada de interface fechada. Regras reais permanecem por edição em ligas abertas.
- D01 detalha terceiro amarelo ou vermelho em uma partida da mesma competição, expulsão por dois amarelos sem somá-los ao saldo (preservando o anterior), reset ao completar três, reset de edição e preservação após vermelho direto. Premiação de liga no encerramento, prêmio de copa por vitória/avanço e dinheiro em unidades menores inteiras também são verificados.
- Histórico diferencia fato conhecido com fontes, lacuna desconhecida sem valor e resultado simulado vinculado a `saveId`. Zero não substitui informação desconhecida; o vínculo pré-save usa `occurrenceId` e pode referenciar `personId` reconciliado.

Os dez casos de contrato são exemplos sintéticos de teste. Fontes com domínio `example.invalid` não correspondem a regulamentos; nenhum exemplo foi adicionado como competição real confirmada. Não foram criados registros nacionais/continentais nem preenchidos os 96 regulamentos.

## Verificações executadas

Node.js 26.14.0 e npm 11.21.3, com instalação local existente e lockfile preservado:

| Comando | Resultado |
|---|---|
| `npm run sports-catalog:inventory` | Aprovado; leitura em `gestor_futebol_dev`, contagens e arquivo de inventário gerados |
| `npm run catalog:verify` | Aprovado; hash do catálogo e 96 países, 200 divisões/grupos, 3.326 clubes, 78.405 ocorrências e demais contagens confirmados |
| `npm run test:competition-contract` | Aprovado; 10 testes unitários dos contratos |
| `npm test` | Aprovado; 6 arquivos, 32 testes; integração PostgreSQL usa exclusivamente `gestor_futebol_test` |
| `npm run lint` | Aprovado |
| `npm run typecheck` | Aprovado |
| `npm run verify:architecture` | Aprovado; fronteiras Clean Architecture verificadas |
| `npm run build` | Aprovado; compilação TypeScript do backend e build Vite do frontend |
| `git diff --check` | Aprovado; sem erros de whitespace |

Os testes cobrem liga anual, grupos e mata-mata, registros paralelos no mesmo nível, Apertura/Clausura, edição cruzada 2026/27, classificação continental por vencedor, elegibilidade continental distinta da copa nacional, adaptação fechada 4/4, D01 e histórico desconhecido versus zero/simulado. Um teste de integração consulta e valida referências vindas de linhas importadas no PostgreSQL de teste.

## Conferência e próximos preenchimentos

1. Conferir contagens e IDs por país em `data/catalog/schema/coverage-inventory-v1.json`.
2. Revisar os cinco níveis com vários registros, que permanecem sob o mesmo nível e com relação esportiva a confirmar.
3. Abrir `backend/src/modules/competition-catalog/domain/model.ts` e conferir os tipos de evidência e vagas; executar `npm run test:competition-contract`.
4. Para um documento real preparado por DAT/CON, definir `$contractFile` com o caminho do JSON e executar `npm run sports-catalog:validate -- --file $contractFile` na raiz. A validação exige a versão ativa no banco de desenvolvimento.
5. Nas DAT/CON, reconciliar por competição as citações, formato, datas, fases, elegibilidade, calendário e premiações. A referência de regulamentos continua parcial; não se deve copiar um status `REFERÊNCIA` como confirmação integral.

**Estado técnico: PRONTA_PARA_REVISAO.** Aceite da TASK-007 não registrado. TASK-008 e tarefas DAT/CON não foram iniciadas.
