# TASK-015 — Central da carreira e sistema visual

**Estado técnico:** PRONTA_PARA_REVISAO.
**Aceite de Lucas:** em aberto.
**Data:** 11/12/2026.

## Resultado

A rota protegida `/career/:saveId` agora apresenta a central da carreira. O clube é o título principal; nome da carreira, data mundial e caixa aparecem no cabeçalho. “Meus saves” e “Sair” continuam acessíveis nessa tela. A navegação permanece no catálogo vertical, sem sidebar.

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

Nesta entrega, nenhum desses módulos tem uma tela funcional de destino. Por isso, os cartões não são controles de teclado e mostram “Indisponível nesta versão”. Financeiro apresenta somente o saldo atual da carreira, com indicação de resumo somente leitura; não simula extratos ou outras informações. “Meus saves” navega para `/saves`; “Sair” encerra a sessão. Não há indicação de ausência de partida, adversário, placar, notícia, receita ou patrocinador sem consulta válida.

## Sistema visual e roteiro de revisão

Foram definidos tokens CSS de superfícies, bordas, texto, verde, foco, erro, aviso, espaçamento, tipografia e tabelas. Login e saves conservam a composição existente e reutilizam os tokens e controles compartilhados. A central tem fundo escuro, superfícies verdes, contraste alto, títulos que quebram sem corte e dinheiro em algarismos tabulares.

Para abrir no computador local:

~~~powershell
git pull --ff-only origin homologação
npm run db:migrate:dev
npm run db:migrate:test
npm run dev
~~~

Abra `http://127.0.0.1:5173/`, entre na conta local, vá a “Meus saves” e escolha “Carregar” em uma carreira pronta compatível. A central abre em `/career/<saveId>`; essa URL pode ser atualizada ou aberta diretamente enquanto a sessão estiver ativa. As migrations rodam de forma idempotente e o `.env`, as contas e os saves locais devem ser preservados. TASK-015 não acrescenta migration.

Esta execução está no PC 2 e não acessa a instalação nem os bancos locais do PC 1. Neste workspace, rodei apenas `npm run db:verify:dev`, sem alterar dados. No PC 1, os comandos acima podem aplicar migrations pendentes depois do pull; esta entrega não adiciona migration.

Capturas de página inteira produzidas pelo Chromium:

- [Central — largura 390 px](evidencias/TASK-015-central-390.png)
- [Central — largura 1440 px](evidencias/TASK-015-central-1440.png)

As imagens usam conta temporária e `catalog-small-v1` no banco exclusivo `gestor_futebol_test`. O clube é Northvale FC, a data é `2027-01-01` e o saldo grande foi preparado na fixture como `123456789012345678` centavos para conferir precisão e quebra visual. O segundo save do mesmo clube usou saldo zero para validar a apresentação distinta. Esses dados não foram gravados no banco de desenvolvimento.

## Verificações executadas

| Comando ou cenário | Resultado |
|---|---|
| `npm run lint` | Aprovado |
| `npm run typecheck` | Aprovado |
| `npm run verify:architecture` | Aprovado; apresentação não acessa SQL e a aplicação usa o port do módulo |
| `npm test` | 63 testes aprovados em 14 arquivos, com PostgreSQL de teste real |
| `npm run test:e2e` | 8 testes Chromium aprovados com frontend, API Fastify, worker real e `gestor_futebol_test` |
| `npm run build` | Build TypeScript do backend e build Vite aprovados |
| `npm run db:verify:dev` | Conexão de runtime ao banco local verificada, sem alteração de dados |
| `npm run dev` | Supervisor iniciou backend, frontend e worker; `/healthz` e `/` responderam HTTP 200; Ctrl+C encerrou os três processos |
| `git diff --check` | Aprovado |

O E2E da central fez login, criou uma carreira pela interface, criou a segunda pelo endpoint real, aguardou o worker e preparou no banco os dois saldos do mesmo clube. Abriu cada carreira, conferiu os saldos separados e atualizou ambas as páginas. Também conferiu os estados de carregamento, uma resposta sem saldo e o retry após erro temporário do detalhe; a nova tentativa leu o saldo real do endpoint e do banco. Conferiu os 13 títulos, a ordem de Próxima partida e Calendário, o último cartão pela rolagem normal, retorno a Meus saves, Voltar do navegador, atualização direta, foco e tabulação.

A suíte usou `America/Sao_Paulo` e verificou `1 de janeiro de 2027`. Conferiu a ausência de rolagem horizontal em 320 px (regressão), 390 px, 768 px e 1440 px; o valor monetário ficou completo nas larguras e os controles mantiveram nomes acessíveis e foco visível. O E2E anterior também confirmou preparação, incompatibilidade de formato e proteção contra outra conta.

## Arquivos

- Central visual e tokens: `frontend/src/features/home/`, `frontend/src/features/saves/saves-screen.tsx`, `frontend/src/styles.css`.
- DTO e leitura pelo módulo/adaptador: `frontend/src/api/saves-api.ts`, `backend/src/modules/save-context/`.
- Cobertura de navegador: `frontend/tests/e2e/saves.spec.ts`, `playwright.config.ts`.
- Aceite da TASK-014: `docs/decisoes/2026-12-11-aceite-task-014.md`.
- Capturas: `docs/entregas/evidencias/TASK-015-central-390.png` e `docs/entregas/evidencias/TASK-015-central-1440.png`.

TASK-016 não foi iniciada.
