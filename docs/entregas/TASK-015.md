# TASK-015 — Central da carreira e sistema visual

**Estado técnico:** BLOQUEADA — correção de inicialização publicada; dados oficiais de competições ainda ausentes.
**Aceite de Lucas:** em aberto.
**Data:** 11/12/2026.

## Complemento da revisão visual

**Estado do aceite visual:** aguardando aceite visual de Lucas. As capturas novas abaixo são evidências para esta revisão; não são exemplos aprovados. A diretriz permanente e a especificação visual versionada estão em [`../design/guia-visual.md`](../design/guia-visual.md), vinculadas também pelo `AGENTS.md` da raiz. A documentação de execução em [FUTEBAS_Tarefas.md](../futebas/FUTEBAS_Tarefas.md) exige conferência em desktop e telefone em paisagem, interação principal e capturas para cada task de interface; tasks só de backend ficam excluídas.

A central agora usa azul grafite como base, superfícies verdes e âmbar pontual; Barlow Condensed e IBM Plex Sans estão locais em WOFF2, com licenças SIL OFL incluídas, Latin/Latin Extended e `font-display: swap`. O E2E confirmou que o navegador carregou ambas as famílias. O nome do clube usa monograma derivado do nome, sem escudo oficial inventado. Os treze painéis ganharam ilustrações vetoriais reconhecíveis, sem dados decorativos apresentados como dados da carreira.

A tela de retrato bloqueia teclado e toque no conteúdo por baixo e pede para girar o telefone, sem tela cheia, trava de orientação, navegação ou perda de estado. O foco vai para a instrução e retorna ao campo anterior quando volta à paisagem. A rotação preserva o nome parcialmente digitado; a criação por toque acontece uma vez. Em paisagem, caixa e data continuam na faixa do clube, ações ficam acessíveis e a partida ocupa a primeira dobra nos tamanhos conferidos. O efeito do mouse muda somente o ponto de luz do cartão sob o ponteiro fino; o teste também conferiu movimento reduzido.

A execução E2E também expôs uma corrida em verificações de foco concorrentes: a sessão expirada removia a área protegida, mas podia perder o aviso. A camada de sessão agora preserva o estado autenticado até a resposta da verificação; autorização, cookie e endpoints permanecem iguais. O teste de expiração voltou a passar.

Capturas reais do Chromium, com dimensões em pixels CSS:

- [Desktop — 1440 × 900, primeira dobra](evidencias/TASK-015-revisao-desktop-1440-primeira-dobra.png)
- [Desktop — 1440 px, página inteira](evidencias/TASK-015-revisao-desktop-1440-pagina-inteira.png)
- [Meus jogos vazio — desktop 1440 × 900](evidencias/TASK-015-revisao-saves-vazios-1440x900.png) · [novo jogo — desktop 1440 × 900](evidencias/TASK-015-revisao-nova-carreira-1440x900.png)
- [Login — telefone 844 × 390](evidencias/TASK-015-revisao-login-telefone-844x390.png) · [Meus jogos — telefone 844 × 390](evidencias/TASK-015-revisao-saves-telefone-844x390.png) · [novo jogo — telefone 844 × 390](evidencias/TASK-015-revisao-nova-carreira-telefone-844x390.png)
- [Telefone — 390 × 844, orientação em retrato](evidencias/TASK-015-revisao-telefone-390x844-orientacao.png)
- [Telefone — 844 × 390, primeira dobra](evidencias/TASK-015-revisao-telefone-844x390-primeira-dobra.png)
- [Telefone — 667 × 375, primeira dobra](evidencias/TASK-015-revisao-telefone-667x375-primeira-dobra.png)
- [Telefone — 667 × 375, saldo negativo longo](evidencias/TASK-015-revisao-telefone-667x375-saldo-negativo.png)
- [Mesmo cartão — luz à esquerda](evidencias/TASK-015-revisao-desktop-hover-esquerda.png) · [luz à direita](evidencias/TASK-015-revisao-desktop-hover-direita.png)
- [Largura 390 px — página inteira](evidencias/TASK-015-revisao-mobile-390-pagina-inteira.png)

As capturas anteriores [390 px](evidencias/TASK-015-central-390.png) e [1440 px](evidencias/TASK-015-central-1440.png) permanecem preservadas como registro da direção anterior à revisão; não foram substituídas e não indicam aceite visual.

Na validação da revisão visual anterior, lint, tipos, arquitetura, build e 9 testes E2E passaram. A correção bloqueante e seus resultados atuais estão documentados na seção final deste relatório.

## Resultado

A rota protegida `/career/:saveId` agora apresenta a central da carreira. O clube é o título principal; nome do gestor, data mundial e caixa aparecem no cabeçalho. “Meus jogos” e “Sair” continuam acessíveis nessa tela. A navegação permanece no catálogo vertical, sem sidebar.

O detalhe continua usando `GET /saves/:saveId`, depois da validação de sessão e propriedade do save. O DTO inclui `clubCashCents` como string decimal. `findForCareer` no módulo `save-context` lê `save_world_clubs.balance_cents` pelo `account_id`, `save_id` e `club_id` do próprio save, somente quando pronto. A lista não consulta o saldo. Nenhuma leitura usa o caixa inicial do catálogo e não foi necessária migration.

O projeto usa `BRL_JOGO`, apresentado em reais. A tela converte os centavos com `BigInt`, agrupa a parte inteira em `pt-BR` e mantém os dois centavos sem ponto flutuante. `null` apresenta “Saldo indisponível” e permite atualizar os dados; zero aparece como `R$ 0,00`. A data `worldDate` é interpretada à meia-noite UTC e formatada com fuso UTC, mantendo o dia civil gravado mesmo no fuso `America/Sao_Paulo`.

Cada troca de save aborta a consulta anterior e só permite renderizar um detalhe cujo ID corresponde à rota atual. Falha do serviço mantém uma ação explícita de nova tentativa. Save em preparação, falha de preparação e formato incompatível continuam fora da central pronta e mantêm suas mensagens próprias.

## Painéis e ações reais

Os 13 títulos abaixo vêm de uma única definição tipada e aparecem uma vez cada. Próxima partida recebe o maior destaque e Calendário fica junto dela. Os demais painéis formam a grade responsiva. Categorias de base é um painel; Treinamento e evolução reúne profissionais e juniores.

1. Próxima partida
2. Calendário
3. Elenco e táticas
4. Transferências
5. Funcionários
6. Treinamento e evolução
7. Redes sociais e notícias
8. Estádio
9. Categorias de base
10. Financeiro
11. Patrocínios
12. Competições
13. Estatísticas do clube

Nesta entrega, nenhum desses módulos tem uma tela funcional de destino. Por isso, os cartões são conteúdo, não controles de navegação; uma nota comum explica que serão liberados em etapas futuras, e a indisponibilidade individual permanece acessível a leitores de tela. Financeiro apresenta somente o saldo atual da carreira, com indicação de resumo somente leitura; não simula extratos ou outras informações. “Meus jogos” navega para `/saves`; “Sair” encerra a sessão. Não há indicação de adversário, placar, notícia, receita ou patrocinador sem consulta válida.

## Sistema visual e roteiro de revisão

O sistema visual compartilhado segue o guia acima. Login e saves reutilizam as novas cores, tipografia, foco e controles. A central combina grafite, superfícies gramadas e âmbar, usa tipografia esportiva local, preserva contraste e quebra títulos e valores longos sem rolagem horizontal.

Para abrir no computador local:

~~~powershell
git pull --ff-only origin homologação
npm run db:migrate:dev
npm run db:migrate:test
npm run dev
~~~

Abra `http://127.0.0.1:5173/`, entre na conta local, vá a “Meus jogos” e escolha “Continuar jogo” em uma carreira pronta compatível. A central abre em `/career/<saveId>`; essa URL pode ser atualizada ou aberta diretamente enquanto a sessão estiver ativa. As migrations rodam de forma idempotente e o `.env`, as contas e os saves locais devem ser preservados.

Nesta revisão no PC 2, `0014_manager_name.sql` foi aplicada ao banco de desenvolvimento; ela copia o texto legado para `manager_name` sem alterar IDs, vagas, revisões ou o conteúdo de `name`. Foram inicializadas 78.405 atribuições individuais de identidade para o catálogo ativo, sem executar varredura ou triagem em massa de homônimos. A prova real usou uma conta descartável, removida depois de verificar o save pronto; nenhum save pessoal foi excluído.

Capturas de página inteira produzidas pelo Chromium:

- [Central — largura 390 px](evidencias/TASK-015-central-390.png)
- [Central — largura 1440 px](evidencias/TASK-015-central-1440.png)

As imagens usam conta temporária e `catalog-small-v1` no banco exclusivo `gestor_futebol_test`. O clube é Northvale FC, a data é `2027-01-01` e o saldo grande foi preparado na fixture como `123456789012345678` centavos para conferir precisão e quebra visual. O segundo save do mesmo clube usou saldo zero para validar a apresentação distinta. Esses dados não foram gravados no banco de desenvolvimento.

## Verificações executadas

| Comando ou cenário | Resultado |
|---|---|
| `npm run lint` | Aprovado |
| `npm run typecheck` | Aprovado |
| `npm run verify:architecture` | Aprovado; apresentação não acessa SQL e a aplicação usa as portas do módulo |
| `npm test -- backend/tests/unit/world-initialization.test.ts backend/tests/unit/catalog-display-names.test.ts backend/tests/integration/save-lifecycle.integration.test.ts backend/tests/integration/world-initialization.integration.test.ts backend/tests/integration/pre-entry-alignment.integration.test.ts` | 18 testes aprovados em 5 arquivos; PostgreSQL de teste real |
| `npm run test:e2e -- --workers=1` | 11 testes Chromium aprovados com frontend, API, worker e `gestor_futebol_test` |
| `npm run build` | Builds TypeScript do backend e Vite aprovados |
| `npm run db:migrate:dev` | Aplicou `0014_manager_name` no banco local |
| `npm run dev` | `/healthz` e `/` responderam HTTP 200; API, frontend e worker iniciados pelo supervisor |
| Catálogo oficial, prévia por clube | 3.326/3.326 respostas HTTP 200; nenhuma falha e nenhum POST de criação |
| Caminho oficial Novorizontino | Prévia 200 anual/`2027-01-01`; POST 201 único no slot 4; worker `completed`, save `ready`; painel e recarga confirmados |
| Prévia oficial cruzada | Bundesliga / FC Augsburg, HTTP 200, `crossed`, `2027-07-01`; nenhum POST |
| Países e divisões | 96 países, 200 divisões/grupos, 96 bandeiras locais; nenhum rótulo técnico remanescente |
| `git diff --check` | Aprovado na checagem final |

O E2E cobriu autenticação, foco e revalidação, criação e continuidade de jogo, limite de cinco slots, falha recuperável, exclusão confirmada, formato incompatível, proteção de conta, interação de teclado, competição cruzada, ocupação concorrente de slot, troca real de páginas, prevenção de POST duplicado, rotação em telefone e criação por toque. A central percorreu os 13 painéis, fundos e estados financeiros, foco, fontes, tamanhos responsivos e ausência de rolagem horizontal.

No teste de colisão, uma segunda aba ocupou o slot 4 enquanto a primeira mantinha o formulário. A primeira criação recebeu `409`, manteve o slot pedido sem mudança silenciosa e permitiu escolher o slot 3; o save final ficou no slot escolhido. O teste de aba abriu uma segunda página Chromium, voltou à página original e verificou nome, país e divisão; o foco foi revalidado sem POST antes da confirmação. O teste de telefone alternou retrato e paisagem e criou uma vez por toque.

## Arquivos

- Central visual, portão de orientação, fontes, tokens e aviso de sessão: `frontend/src/features/home/`, `frontend/src/features/orientation/`, `frontend/src/features/saves/saves-screen.tsx`, `frontend/src/features/auth/use-auth-session.ts`, `frontend/src/styles.css`, `frontend/src/assets/fonts/`.
- DTO e leitura pelo módulo/adaptador: `frontend/src/api/saves-api.ts`, `backend/src/modules/save-context/`.
- Cobertura de navegador: `frontend/tests/e2e/saves.spec.ts`, `playwright.config.ts`.
- Diretriz compartilhada, critério e status: `AGENTS.md`, `docs/design/guia-visual.md`, `docs/futebas/FUTEBAS_Tarefas.md`, `docs/futebas/controle/tasks.json`, `docs/futebas/controle/STATUS.md`.
- Aceite da TASK-014: `docs/decisoes/2026-12-11-aceite-task-014.md`.
- Capturas: lista completa e status de aceite no complemento desta entrega; as capturas `TASK-015-central-*` são históricas.

## Correção bloqueante — entrada, slots e catálogo oficial

### Reprodução e causa

Antes da correção, a primeira chamada que falhava era a prévia `GET /catalog/selection/clubs/c_958561530db5b3b2/preview`: HTTP 500, corpo `{"statusCode":500,"error":"Internal Server Error","message":"reference.competitionSeason.trim is not a function"}`. A exceção ocorria antes do POST de criação; portanto, não existiam save nem job nessa reprodução. O registro oficial do Novorizontino aponta para `serie_a` e conserva `competition_season` como número JSON `2027`. Como Lucas observou, o problema não se limita a esse clube: a falha estava na rota compartilhada de prévia, e o mesmo dado numérico ocorre em 58 das 200 divisões do catálogo, cobrindo 1.012 clubes. Após a correção, a prévia foi verificada nos 3.326 clubes oficiais: todos responderam HTTP 200, sem falhas nem POST de criação.

A revalidação de sessão no foco podia trocar a tela para `checking` e desmontar o formulário. Agora uma sessão aberta mantém a árvore e o rascunho enquanto é revalidada; expiração confirmada encerra a sessão, e a chave por `accountId` limpa estado privado quando muda a conta. A alternância entre duas páginas Chromium foi testada. O Chromium headless ativa as páginas, mas não produz um evento de foco do sistema operacional; o teste dispara esse evento após voltar à página para verificar também o caminho de revalidação.

### Correções entregues

- A fronteira PostgreSQL normaliza temporadas numéricas e textuais, sem reescrever o JSON fonte. Prévia e worker usam as mesmas regras para calendário anual, cruzado, mês ausente e valores inválidos; dados inválidos causam falha definitiva e legível, sem repetição infinita do job.
- O painel mostra cinco vagas estáveis. Cada “Novo jogo” abre o slot correspondente e envia o `slotNumber`; a transação valida a vaga explícita. O slot faz parte do hash idempotente. Clientes antigos que omitem o slot continuam recebendo a primeira vaga livre. Em conflito com outra aba, a lista atualiza, mantém a vaga solicitada sem deslocamento e permite selecionar outra.
- `managerName` agora é explícito no domínio, API, DTO, recibo, persistência, leitura e recuperação. A migration copia o `saves.name` existente para `manager_name`, preservando IDs, vagas, revisões e saves. O campo legado `name` continua como alias compatível e não deriva o nome do login.
- A interface pede “Nome do gestor”, apresenta o clube como título e oferece “Iniciar jogo”. O formulário limpa apenas os campos dependentes da mudança de país/divisão, mantém o rascunho ao trocar de aba e girar o telefone e não cria saves antes da confirmação.
- Seletores de país e divisão são pesquisáveis por teclado e toque; bandeiras vêm de arquivos locais. A apresentação foi conferida em 96 países e 200 divisões/grupos: 96/96 associações têm bandeira local, incluindo Inglaterra, Escócia, País de Gales e Irlanda do Norte separadamente; os rótulos codificados foram normalizados, com acentos, siglas, ordinais e grupos preservados.

### Evidência desta revisão

As capturas abaixo vêm do navegador Chromium e do catálogo oficial ativo `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`. Foram produzidas com conta descartável; são material para revisão e **não** são exemplos aprovados no guia visual.

- Países com bandeiras e divisões brasileiras: [lista de países](evidencias/TASK-015-real-oficial-paises-abertos-bandeiras-desktop-1440x900.png) · [Série A–D](evidencias/TASK-015-real-oficial-divisoes-brasil-desktop-1440x900.png).
- Criação real e retorno ao slot 4: [prévia do Novorizontino](evidencias/TASK-015-real-oficial-novorizontino-previa-desktop-1440x900.png) · [central](evidencias/TASK-015-real-oficial-novorizontino-central-desktop-1440x900.png) · [slot pronto](evidencias/TASK-015-real-oficial-novorizontino-slot4-desktop-1440x900.png).
- Calendário cruzado: [prévia oficial da Bundesliga](evidencias/TASK-015-real-oficial-previa-temporada-cruzada-desktop-1440x900.png).
- [Reprodução pré-correção da falha HTTP 500](evidencias/TASK-015-reproducao-pre-correcao-preview.png) registra o erro antes do POST.

Os testes automatizados usam o PostgreSQL `gestor_futebol_test`; o caminho real acima usou `gestor_futebol_dev` e o catálogo oficial. A conta descartável e o save foram removidos após a captura e a conferência de `ready`; a conta local de Lucas e os saves pessoais não foram excluídos. A remoção de `%TEMP%\futebas-task015-disposable.json` foi bloqueada pela revisão automática de arquivos; o login que ela continha está inválido porque a conta foi apagada.

O relatório e o guia mantêm o aceite visual como **aguardando Lucas**. As capturas desta revisão permanecem evidência para avaliação; nenhuma foi vinculada como exemplo aprovado.

TASK-016 não foi iniciada.

## Correção bloqueante — inicialização antecipada do mundo

**Estado desta correção:** publicada na branch `homologação`; TASK-015 permanece aberta até existir cobertura oficial de edições, participantes e partidas. O aceite visual continua **aguardando Lucas**. Não houve alteração de interface nesta correção.

**Commit da correção:** `09d4b33`.

### Diagnóstico da vaga 1 e do fluxo antigo

Medi o caminho real no PC 2 com `npm run dev`, Chromium, PostgreSQL `gestor_futebol_dev` e o catálogo ativo `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`.

- A primeira etapa apareceu 691 ms após o clique. A carreira ficou pronta em 534.444 ms e a central em 534.732 ms; “Continuar jogo” levou 498 ms.
- O job terminou com 530 tentativas, estágio `done` e cursor final nulo. No commit `2a81bb9`, o worker esperava um segundo depois de cada passo bem-sucedido e `copyPlayers` copiava 500 ocorrências. Os 78.405 jogadores exigiam 157 lotes de dados mais a consulta final vazia. Os 3.326 clubes exigiam 7 lotes mais a consulta vazia. Os 78.326 contratos de outros clubes exigiam 157 lotes mais a consulta vazia. O calendário visitava 200 divisões mais a consulta final vazia. Somados `world`, `chosen_contracts`, `simulate_past`, `verify` e `publish`, esses passos explicam as 530 tentativas.
- A cadência conhecida acrescentava 529 esperas de um segundo entre tentativas, aproximadamente 529 s. O intervalo restante até `ready` foi 5,444 s, incluindo execução do worker, consultas e comunicação da aplicação. O worker antigo não registrava duração SQL por etapa nem histórico dos cursores intermediários; portanto, não há medição retrospectiva de SQL puro ou dos valores intermediários do cursor. Não trato esse intervalo agregado como tempo SQL.
- A vaga 1 já estava **pronta**, não em andamento: ID `2b0feaad-341d-5d87-881f-ad9ed1046ad`, slot 1, gestor `teste`, Novorizontino (`c_958561530db5b3b2`), data `2027-01-01`, seed de 32 bytes, catálogo acima, 78.405 snapshots de jogadores, 78.348 contratos e zero partidas. Era o único save ativo na conta local. A migração não trocou seu ID, slot, gestor, clube, data, seed, estágio, tentativas ou conteúdo. A leitura antiga continuou retornando os 22 jogadores do Novorizontino pelo caminho compatível `snapshot_v1`; nenhum save foi reinicializado ou removido.

### Preparação e modelo persistente

- `catalog:import` agora atribui identidades e prepara a projeção depois de importar o catálogo. `world:prepare` é idempotente, usa lock transacional e publica uma versão somente depois de validar jogadores, clubes e calendários. Mudanças nas atribuições de identidade ou alinhamentos invalidam a versão corrente. `npm run dev`, login e “Meus jogos” não fazem essa preparação.
- A preparação única da base oficial levou **19.606 ms**. As tabelas e índices preparados passaram de 114.688 para 41.607.168 bytes: **41.492.480 bytes adicionais** (39,57 MiB físicos); as linhas da projeção somaram 12.387.804 bytes. Foram publicados 78.405 jogadores, 3.326 clubes, 200 divisões e 2.400 âncoras de calendário (12 datas por divisão).
- A preparação foi repetida antes e depois de reiniciar os serviços: **162 ms** e **288 ms**, ambas com `reused=true` e zero bytes novos. Depois da reinicialização, o primeiro save consultou a versão 1 existente; o startup normal dos serviços não refez a preparação.
- Uma carreira nova grava referência de catálogo, versão 1 da projeção, regras versão 2, data e seed de 32 bytes. O worker percorre `world → simulate_past → verify → publish → done` em quatro tentativas e não usa cursor. Ele executa imediatamente enquanto há trabalho, aguarda um segundo apenas quando ocioso e aceita pedido IPC do supervisor para encerrar após o passo ativo, sem deixar transação parcial. O `npm run dev` real foi parado por Ctrl+C; o log confirmou `Worker encerrado (supervisor)` antes de “Backend, frontend e worker encerrados”.
- A leitura é resolvida pela base versionada e por diferenças esparsas do save. Não são copiadas linhas de jogadores, contratos ou clubes. A integração também verificou transferência com salário zero, liberação explícita ao mercado, saldo explícito zero, dois saves do mesmo clube isolados e recuperação pela base referenciada.
- Para o Novorizontino oficial, o elenco retornou 22 atletas: 11 contratos de um ano e 11 de dois anos. Testes PostgreSQL cobrem elenco ímpar, sorteio determinístico para outros clubes entre dois, três e quatro anos, jogadores livres sem contrato, ordem de consulta, retomada e cópia de recuperação.

### Calendários: projeção correta, cobertura esportiva incompleta

A base contém 12 âncoras para cada uma das 200 divisões. As 58 anuais usam janeiro de 2027; as 142 cruzadas usam julho de 2027 por convenção no catálogo atual. O teste de integração cobre mês informado diferente de julho e início cruzado em `2027-09-01`. A versão oficial ativa não tem meses informados (`start_month_origin='informed'` aparece zero vezes); seu arquivo de cobertura registra apenas convenções de janeiro e julho.

Há um bloqueio funcional separado da criação rápida: `data/catalog/schema/world-calendar-coverage-v1.json` registra **zero edições oficiais alinhadas** e aponta, nas **200 divisões**, a falta de regulamento, confirmação de participantes e partidas/períodos datados. Na Série A do Novorizontino, a primeira consulta de classificação respondeu HTTP 200 em 15–22 ms, mas corretamente com `available=false`, `reason="alignment_data_missing"` e nenhuma tabela. Não existem resultados anteriores à entrada do gestor para simular na base oficial: o estágio `simulate_past` encontrou zero partidas e não executou resultados. Não inventei partidas nem classificações para completar a tela. As tarefas DAT responsáveis por esses dados continuam fora do escopo iniciado aqui; enquanto isso não for suprido, TASK-015 fica **BLOQUEADA** para aceite completo.

### Medição real no navegador após a correção

Usei duas séries com conta descartável, slots 1–3 e o mesmo clube oficial; as contas e carreiras foram removidas ao final. A primeira série começou após reiniciar os serviços.

| Medida | Série 1 | Série 2 | Resultado |
|---|---:|---:|---|
| “Iniciar jogo” → central utilizável | 1.509 / 1.620 / 1.646 ms | 1.716 / 1.612 / 1.497 ms | pior: **1.716 ms** |
| “Continuar jogo” → central | 136 ms | 127 ms | pior: **136 ms** |
| Primeira consulta de elenco | 727 / 345 / 264 ms | 700 / 282 / 352 ms | pior: **727 ms**, 22 atletas |
| Primeira consulta de classificação | 21 / 22 / 16 ms | 21 / 15 / 15 ms | pior: **22 ms**, mas sem edição disponível |

Cada carreira ocupou 210 linhas relacionadas (202 de mundo: job, mundo e 200 estados de divisão; mais save, slot, dois recibos, dois eventos e dois registros de outbox). A soma `pg_column_size` foi **58.952 bytes por carreira**; nenhuma linha de atleta, contrato, clube, edição, partida ou classificação foi copiada. O crescimento físico das relações `save_world_*`, que varia conforme páginas de índice/dados já alocadas, foi 73.728 / 81.920 / 81.920 bytes na primeira série e 57.344 / 81.920 / 81.920 bytes na segunda.

As três carreiras de cada série ficaram prontas com o mesmo clube, seeds distintas, data e versões corretas. As linhas de seed, revisão, estado, data, tentativas e partidas permaneceram idênticas antes/depois de continuar e recarregar. Ao liberar um atleta no primeiro save, ele saiu daquele elenco e entrou no mercado sem contrato; o segundo save ainda o manteve no Novorizontino. Nenhuma conta de teste ou save temporário permaneceu no banco.

### Validação e arquivos

- `npm test -- --run`: **17 arquivos e 73 testes passaram** no PostgreSQL `gestor_futebol_test`. Inclui publicação atômica/idempotente, falha de preparação sem linhas parciais, retomada, datas anual/cruzada, resultados por carreira, contratos, alterações esparsas, independência e recuperação.
- Chromium real no caminho `npm run dev → login → Meus jogos → Novo jogo → Iniciar jogo → central`, em seis carreiras oficiais; também medi “Continuar jogo”, primeiro elenco e primeira classificação. Sem erros de navegador.
- `npm run db:migrate:dev` aplicou migrations `0015_prepared_world_base` e `0016_prepared_world_current_version`; `npm run db:verify:dev` passou. O snapshot da vaga 1 antes e depois da migration permaneceu igual.
- O encerramento por Ctrl+C foi exercitado com `npm run dev`; o supervisor pediu parada IPC ao worker, que fechou depois do passo ativo.
- Alterações incluem as migrations 0015/0016, preparação e leitura da base versionada, overrides esparsos, compatibilidade de saves antigos, rotas de estado, worker/supervisor, CLI do catálogo e testes PostgreSQL. Não houve alteração de frontend nem de capturas aprovadas. O guia visual continua **aguardando aceite visual**.

TASK-015 permanece aberta até que a cobertura oficial de competições permita produzir e consultar classificações e resultados anteriores corretamente. TASK-016 não foi iniciada.

## Complemento — rótulos de vagas, prévias e prova de competições

**Estado:** TASK-015 continua **BLOQUEADA** para aceite integral. O seletor de vagas foi corrigido e conferido no navegador real. O aceite visual continua **aguardando Lucas**. TASK-016 não foi iniciada.

### Seletor “Vaga do jogo”

O formulário usa a lista de saves já consultada pelo painel. Para cada `slotNumber`, deriva o nome do clube atual e o ano da `worldDate` persistida. Uma carreira em preparação sem data mostra “Preparando”; uma vaga livre aparece como “Livre”. As cinco opções ficam na ordem de 1 a 5. Saves ocupados e estados em que a lista ainda não pode ser confirmada ficam visíveis e desabilitados para criação. Alterar o país, a divisão ou o clube do formulário não altera o rótulo do save que ocupa a vaga.

Conferi com o catálogo oficial ativo, usando uma conta descartável e o percurso real do navegador. Criei uma carreira pronta do Novorizontino na vaga 1, abri “Novo jogo”, escolhi Alemanha → Bundesliga e conferi a lista aberta. A vaga 1 manteve “Vaga 1 · Novorizontino - ANO 2027” e estava desabilitada; as vagas 2–5 estavam livres e habilitadas. Após selecionar outra vaga, o rótulo da vaga 1 permaneceu igual. Repeti a interação em telefone em paisagem por toque. A conta e a carreira descartáveis foram removidas. Uma consulta de integridade confirmou zero contas `task015_slot_*` e uma carreira pronta do gestor `teste`, Novorizontino, na vaga 1; nenhum dado pessoal foi alterado.

Capturas reais da interação:

- [Seletor aberto — desktop 1440 × 900](evidencias/TASK-015-seletor-vagas-alemanha-1440x900.png)
- [País e divisão selecionados — desktop 1440 × 900](evidencias/TASK-015-seletor-vagas-alemanha-1440x900-contexto.png)
- [Seletor aberto por toque — telefone em paisagem 844 × 390](evidencias/TASK-015-seletor-vagas-alemanha-844x390.png)
- [País e divisão selecionados — telefone em paisagem 844 × 390](evidencias/TASK-015-seletor-vagas-alemanha-844x390-contexto.png)

O E2E de saves também verifica com a API e o PostgreSQL reais que a vaga ocupada continua identificada corretamente depois de selecionar país e divisão, enquanto somente as vagas livres podem ser escolhidas.

### Decisão de produto da central

A matriz das 13 prévias compactas e suas tasks responsáveis foi registrada no [Escopo Oficial, seção 4.1](../futebas/referencias/Jogo_Futebol_Escopo_Oficial.md#41-pr%C3%A9via-compacta-na-central), no [guia visual v1.1.0](../design/guia-visual.md) e no escopo operativo. A regra determina dados reais do mesmo save, retorno que reflete alterações confirmadas, cartões sem rolagem interna, central com rolagem vertical e suporte a toque em paisagem. Os critérios foram vinculados às tasks dos respectivos módulos. O fluxo de partida aprovado — comparar os 11 titulares, confirmar “Simular partida”, assistir à simulação minuto a minuto, conferir resultados, classificação/chave e voltar à central — também está documentado. Isso registra o contrato de produto; não declara os módulos futuros implementados.

O guia continua marcado **aguardando aceite visual**. As novas capturas são evidência da revisão e não foram vinculadas como exemplos aprovados.

### Prova esportiva e bloqueios restantes

O preparador já tem o caminho de leitura em `catalog_alignment_editions`: `pre-entry-alignment-store.ts` procura uma edição pela versão do catálogo, divisão e temporada ativa; `PostgresWorldBasePreparation` publica calendários e modelos preparados. Não encontrei um arquivo versionado de entrada no repositório que publique esses alinhamentos. Sem dados validados, a inicialização registra `alignment_data_missing` e não simula partidas. Não criei inserções locais nem um calendário sintético para mascarar a lacuna.

Os materiais oficiais encontrados não bastam, junto das regras implementadas e aprovadas, para uma tabela correta nos dois cenários:

- A DFL publicou o calendário de confrontos da Bundesliga 2026/27 e informa que a lista inicial está sujeita a mudanças; as janelas de rodada não definem todas as datas individuais, que são escalonadas depois ([lista oficial DFL](https://media.dfl.de/sites/3/2026/07/EN_eFyJmg6k_Bundesliga_Fixture-List_2026_27.pdf), [nota sobre publicação e datas exatas](https://www.bundesliga.com/en/bundesliga/news/2026-27-fixture-lists-now-available-38068)). A regra oficial de desempate inclui critérios de confronto direto, gols fora de casa e decisão adicional ([tabela oficial Bundesliga](https://www.bundesliga.com/de/bundesliga/tabellenrechner)); o motor atual de classificação só implementa vitórias, saldo e gols marcados. Portanto, carregar as partidas sem ampliar e validar essa regra poderia produzir uma classificação incorreta.
- A CBF confirmou para a Série A 2027 o início em 27 de janeiro, término em 1.º de dezembro, turnos em semestres diferentes, pausa de 41 dias e ausência de rodadas em Datas FIFA ([calendário oficial](https://www.cbf.com.br/futebol-brasileiro/noticias/campeonato-brasileiro/a/cbf-oficializa-calendario-do-futebol-profissional-masculino-de-2027)). A lista oficial apresenta 20 clubes, mas está sujeita à assinatura de confirmação e requisitos ([documento CBF de classificados](https://stcbfsiteprdimgbrs.blob.core.windows.net/img-site/cdn/Copa_do_Brasil_2027_Classificados_por_Federacao_565d6d2abc.pdf)). Até esta conferência, não há tabela detalhada de rodadas da Série A 2027 nem REC de 2027 que confirme os regulamentos e desempates necessários; as datas de início e fim não autorizam inventar os confrontos ou os dias das rodadas.
- Para 2027/28, a DFL publicou somente as datas estruturais (estreia em 20 de agosto de 2027, retorno em 7 de janeiro de 2028 e rodada final em 13 de maio de 2028); participantes e confrontos da edição não estão publicados ([calendário estrutural 2027/28](https://www.bundesliga.com/en/bundesliga/news/calendar-schedule-2027-28-season-39776)).

Assim, **não foi possível demonstrar** partida passada, partida futura e classificação calculada para os dois cenários. As medições anteriores de abertura (pior 1.716 ms) pertencem ao caminho sem edições esportivas alinhadas e não provam desempenho com competições em andamento. Não medi agora `simulate_past`, primeira classificação com linhas reais, “Continuar jogo” dentro dessas edições ou o segundo cenário; não havia um mundo esportivo válido para consultar. A preparação única e os custos por edição também não foram medidos nesta etapa.

### Verificações desta execução

- `npm run typecheck`: passou.
- `npm run lint`: passou.
- `npm run test:world-initialization`: **4 arquivos e 14 testes passaram**, incluindo as integrações PostgreSQL de calendário, resultados e retomada.
- `npm run test:e2e -- frontend/tests/e2e/saves.spec.ts`: **2 testes passaram**; o terceiro, “mostra falha recuperável...”, falhou porque o `POST /saves` recebeu HTTP 500 antes de criar a carreira esperada. Os quatro testes seguintes foram pulados pelo modo serial. O primeiro teste, que contém os asserts dos rótulos de vaga, passou.
- Navegador Chromium real em `npm run dev`, catálogo oficial e conta descartável: seletor em desktop e em telefone em paisagem passou; sem conta descartável remanescente e com a vaga pessoal 1 preservada.

O bloqueio restante é específico: falta uma fonte versionada e validada para as edições Brasil 2027 e Alemanha 2026/27, suporte às regras de desempate alemãs no motor e participantes/calendário/regulamento confirmado para Alemanha 2027/28. TASK-015 continua aberta; não avanço a TASK-016 nem marco DAT-002/DAT-010 como concluídas.
