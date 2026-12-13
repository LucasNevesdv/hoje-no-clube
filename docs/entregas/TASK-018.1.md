# TASK-018.1 — rostos dos jogadores e OVR no elenco

**Aceite registrado em 13/12/2026:** APROVADA por Lucas tecnicamente, na revisão 98969237fd1bc3947fc3eb5bbaf4d6657a29e80c. [Decisão explícita](../decisoes/2026-12-13-aceites-task-017-task-018.1-e-task-019.md). Os estados de revisão abaixo registram o histórico da entrega; o aceite visual geral continua em aberto.


Execução em 13/12/2026, PC 2, branch `homologação`, a partir de `3d3fbb825f568d736114f4c09bb2fac079893b0a`. **PRONTA_PARA_REVISAO**, aceite de Lucas em aberto; o guia geral permanece **aguardando aceite visual**. TASK-019 não iniciada.

[Aceite técnico da TASK-018 e autorização desta execução](../decisoes/2026-12-13-aceite-task-018-e-retratos.md). Ficha intermediária incluída no plano e em `tasks.json`, sem renumerar as outras tasks. A pasta `.vscode/` preexistente foi preservada e fica fora da entrega.

## Resultado e identidade

O elenco mostra o retrato à esquerda, nome/posição/idade ao lado e um selo âmbar de alto contraste **OVR 75**, alinhado na mesma coluna. A ficha mostra o mesmo retrato maior e o mesmo overall técnico. O número continua vindo das consultas reais; ordenar por overall usa esse valor. A condição passou a dizer **Condição física 100%**. A linha “Função não informada” foi retirada; lesão, condição desconhecida, salário e vínculo foram preservados.

`PlayerPortrait`, em `frontend/src/features/player-portrait/`, é compartilhado por elenco e ficha e está disponível para as futuras telas. Usa `occurrenceId` das rotas existentes de elenco/perfil, sem alterar os contratos HTTP em `squad-api.ts`, consultar perfil por linha ou escrever no mundo. Imagem decorativa junto ao nome, dimensões reservadas (56 px no elenco desktop, 48 px no telefone; 144/96 px na ficha), linha inteira acionável, foco visível e texto acessível de overall. Busca, posição secundária, ordenação, retorno/foco e recarga mantêm o estado da URL.

Identidade v1: FNV-1a de 32 bits sobre as unidades UTF-16 do ID, índice módulo 25, sequência fixa `01`–`25`. Nome, clube, posição, save e ordem não entram no cálculo; transferir/renomear não muda o avatar. Testes fixam resultados conhecidos para proteger a compatibilidade. Homônimos conservam IDs próprios; compartilhamento de um dos 25 rostos é possível por colisão natural.

`portrait-identity.ts` contém o único registro `playerPhotos`, vazio em produção. Uma foto futura associada ao ID tem prioridade. Se falhar, `PlayerPortrait` volta ao avatar habitual e guarda a URL defeituosa apenas na memória da página, inclusive ao desmontar/remontar a ficha; sem repetição em loop nem armazenamento no save. A foto disponível/indisponível é exercitada exclusivamente por fixture, fora do bundle da aplicação.

## Acervo local

Foram criadas **25 ilustrações originais de jogadores fictícios** com a skill `imagegen` e a ferramenta integrada `image_gen`, uma chamada por retrato. Mesmo enquadramento frontal de cabeça/ombros, camisa neutra, luz e fundo; variações de formato de rosto, pele, cabelo e barba. São identidades ilustrativas, não fotos reais dos atletas.

Arquivos finais: `frontend/public/player-portraits/v1/01.webp` a `25.webp`, **320 × 320**, **259.036 bytes no total** (aproximadamente 253 KiB). Nenhum serviço externo no caminho normal. Os 25 foram decodificados em Chromium e têm hashes distintos. [Manifesto de bytes/hashes](evidencias/TASK-018.1/assets.json), [prompts finais e arquivos de origem](evidencias/TASK-018.1/generation.json), [prancha dos 25 em dois tamanhos](evidencias/TASK-018.1/portraits-contact-sheet.png). A prancha foi inspecionada visualmente; os originais da ferramenta foram preservados, e o jogo consome apenas os WebP versionados.

## Prova real no catálogo oficial

`npm run dev` → central do save pessoal → **Elenco e táticas** → buscar **Fabrício Daniel** → ordenar por overall/filtrar posição → ficha → voltar → recarregar. O script de leitura bloqueia requisições de escrita ao backend e compara fingerprints antes/depois de mundo, contratos, escalações, eventos/recibos e catálogo. A única escrita de apoio é uma sessão temporária de autenticação, removida no `finally`.

| Dado observado | Lista e ficha |
|---|---|
| Carreira | Novorizontino, gestor `teste`, vaga 1, ID `2b0feaad-341d-5d87-881d-fad9ed1046ad` |
| Estado preservado | Revisão 2, data mundial 01/01/2027; 22 profissionais |
| Atleta | Fabrício Daniel, `j_402b14d61be98471` |
| Retrato efetivamente carregado | `/player-portraits/v1/03.webp`, 320 × 320 |
| Overall real | **75**, antes/depois de ordenar, filtrar, abrir, voltar e recarregar |
| Requisições individuais de perfil ao abrir/filtrar lista | **0** |
| Imagens externas / escritas de jogo | **0 / 0** |
| Mundo e catálogo antes/depois | Iguais |

[Prova de leitura e fingerprints](evidencias/TASK-018.1/dev-readonly.json). Escudo do Novorizontino carregado e conferido; não houve alteração no acervo de escudos nem no catálogo. Nenhuma migration, backfill ou mudança de backend.

| Tela | Desktop 1440 × 900 | Telefone 844 × 390 | Telefone 667 × 375 |
|---|---|---|---|
| Elenco, Fabrício Daniel | [Captura](evidencias/TASK-018.1/oficial-elenco-desktop.png) | [Captura](evidencias/TASK-018.1/oficial-elenco-844.png) | [Captura](evidencias/TASK-018.1/oficial-elenco-667.png) |
| Ficha, mesmo atleta | [Captura](evidencias/TASK-018.1/oficial-ficha-desktop.png) | [Captura](evidencias/TASK-018.1/oficial-ficha-844.png) | [Captura](evidencias/TASK-018.1/oficial-ficha-667.png) |

As seis capturas foram inspecionadas: rosto e OVR legíveis, nome preservado e ausência de rolagem horizontal. São evidências para revisão, não exemplos visualmente aprovados.

## Prova em gestor_futebol_test

O cenário real de elenco da TASK-017 foi ampliado, usando API, worker e PostgreSQL de teste, com **50 profissionais**, sem corte. Nenhuma chamada individual de perfil ao abrir/ordenar/filtrar a lista; todos os retratos carregaram. OVRs ordenados numericamente, mesma coluna efetiva, navegação por Enter e toque, foco de retorno, filtros (inclusive posição secundária), recarga e isolamento entre carreiras.

Dois **Alex Example**: `fixture-player-homonym-a` permanece avatar `25` / OVR **60**; `squad-player-2`, avatar `01` / OVR **52**. O lesionado Morgan Keeper mantém avatar `16` / OVR **60**, **Lesionado · Condição física 64%**, salário e vínculo. `squad-player-3` mostra **Condição não informada**. Os cenários anteriores de carregamento, erro/retry, lista vazia, troca de carreira, atleta liberado e acesso de outra conta continuam executados.

[Prova do navegador](evidencias/TASK-018.1/fixture-browser.json), [lista do lesionado desktop](evidencias/TASK-018.1/fixture-elenco-desktop.png), [ficha desktop](evidencias/TASK-018.1/fixture-ficha-desktop.png), [lista 844 × 390](evidencias/TASK-018.1/fixture-elenco-844.png), [ficha 844 × 390](evidencias/TASK-018.1/fixture-ficha-844.png), [lista 667 × 375](evidencias/TASK-018.1/fixture-elenco-667.png), [ficha 667 × 375](evidencias/TASK-018.1/fixture-ficha-667.png).

O elenco sem filtros também foi capturado em [desktop](evidencias/TASK-018.1/fixture-elenco-completo-desktop.png) e [844 × 390](evidencias/TASK-018.1/fixture-elenco-completo-844.png), para conferir a coluna de OVR e as miniaturas em várias linhas.

## Verificações executadas

- `node frontend/scripts/prepare-portraits.mjs`: 25 WebP, 259.036 bytes; prancha produzida e inspecionada.
- `npm test -- frontend/tests/unit/portrait-identity.test.ts`: **2 testes passaram**, 1,00 s.
- `npm run test:e2e -- --grep 'TASK-018.1|TASK-017: elenco'`: **3 cenários passaram**, 45,0 s. Inclui decode/hash dos 25, foto prioritária e fallback após três remontagens (somente **1** requisição defeituosa), mais o fluxo real de 50 atletas.
- `npm run lint`, `npm run typecheck`, `npm run verify:architecture`: passaram.
- `node --env-file-if-exists=.env --import tsx frontend/tests/manual/portrait-dev-proof.ts`, com `npm run dev`: passou em desktop e dois telefones, somente leitura do Novorizontino.
- `npm test`: **93 testes / 23 arquivos passaram**, 195,02 s, sem pulados e sem build concorrente.
- `npm run build`: backend e frontend passaram; frontend em **13,29 s**. Os 25 arquivos publicados no build têm os mesmos hashes do manifesto; a fixture de foto não aparece no JavaScript de produção.
- `npm run test:e2e`: **16 cenários passaram**, 4,0 min, sem pulados. Inclui escudos oficiais nos dois modelos de save e confirmação de formação na prévia, sem regressões. A fixture prioritária final usa `24.webp`, diferente do avatar habitual `25.webp`, e a asserção verifica essa diferença.

Ambiente efetivamente usado: Node **24.16.0**, npm **11.13.0**, PostgreSQL real e Chromium do Playwright instalado no projeto. Não houve mudança de dependências ou lockfile nesta task.

## Caminho de conferência para Lucas

1. Executar `npm run dev`, entrar na conta e continuar a carreira do Novorizontino.
2. Abrir **Elenco e táticas**. Verificar rostos à esquerda e selos OVR na mesma coluna; salários e vínculos continuam na linha.
3. Buscar **Fabrício Daniel**: avatar com cabelo preso e bigode, **OVR 75**. Ordenar por overall e filtrar **Segundo atacante**.
4. Abrir a ficha: mesmo rosto maior e **75**. Voltar e recarregar: busca, posição, ordenação e identidade preservadas.
5. Repetir por toque em telefone deitado; conferir as capturas e a prancha acima. Não é necessário confirmar escalação nem alterar a carreira.

Todos os critérios técnicos foram verificados. Implementação publicada por push normal em `origin/homologação`: **`152180243f7c7f028cd3fd48bd325cfcd0f6fd59`**, conferida por `git ls-remote origin refs/heads/homologação`, com o mesmo hash do HEAD local. O complemento documental seguinte registra essa conferência. Lint e typecheck foram repetidos ao final e passaram; `npm run dev` foi reaberto para conferência local.

A TASK-018.1 permanece **PRONTA_PARA_REVISAO**, sem aceite em nome de Lucas; TASK-019 permanece **NAO_INICIADA**. As evidências antigas regeneradas pela suíte foram restauradas; somente a pasta de evidências desta task é nova.
