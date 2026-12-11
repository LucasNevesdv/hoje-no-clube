# TASK-015 — Central da carreira e sistema visual

**Estado técnico:** PRONTA_PARA_REVISAO.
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
