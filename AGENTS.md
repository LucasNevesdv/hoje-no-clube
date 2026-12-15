# FUTEBAS — instruções do projeto novo

Instalar estas instruções no AGENTS.md do projeto durante TASK-001. Se houver instruções existentes, ler e integrar sem apagá-las. A decisão explícita de Lucas prevalece.

## Fonte de verdade

- docs/futebas/FUTEBAS_Tarefas.md contém protocolo e escopo completo.
- docs/futebas/referencias/Jogo_Futebol_Escopo_Oficial.md contém o escopo funcional.
- Todas as fichas TASK, DAT e CON estão integralmente em docs/futebas/FUTEBAS_Tarefas.md.
- docs/decisoes/ guarda decisões posteriores de Lucas.
- docs/entregas/ guarda evidências; docs/futebas/controle/STATUS.md registra progresso.

Não presumir acesso ao chat anterior. Ler o contexto necessário antes da implementação. Em conflito, prevalece decisão explícita posterior do usuário; registrar a correção do documento pertinente sem inventar aprovação.

## Uma task por execução

- Executar apenas o ID expressamente pedido.
- Não interpretar “continue” como autorização para executar todas as próximas.
- Não iniciar dependências faltantes automaticamente. Informar quais impedem a task e deixar a escolha para Lucas; continuar apenas trabalho independente pertencente à task atual.
- A ordem numérica sugere sequência, mas não substitui dependências.
- Implementar somente os módulos/caminhos autorizados pela ficha. Alteração transversal necessária deve ser pequena, explicada e testada.
- Se a task estiver grande demais para uma execução, registrar checkpoint e continuar nela; não omitir critérios para marcá-la concluída.
- Não fazer push, PR ou deploy sem solicitação correspondente; não apagar trabalho antigo.
- Ao entregar, parar. Não iniciar outra task até novo pedido.
- Nunca marcar aprovação de Lucas por conta própria. Distinguir pronta para revisão de aprovada.

## Padrão visual e experiência do Gestor de Futebol

- Toda interface nova ou alterada deve seguir o guia versionado [`docs/design/guia-visual.md`](docs/design/guia-visual.md). Esse padrão vale para a experiência inteira do jogo, incluindo partidas, calendário, elenco, táticas, transferências, negociações, financeiro, estádio, base, notícias, competições, estatísticas, tabelas, filtros, gráficos, formulários, modais e estados de carregamento, vazio e erro.
- Preserve uma identidade visual comum e adapte a composição à tarefa da tela. Em táticas, campo e posições dos atletas têm prioridade; no financeiro, valores, vencimentos e comparação de receitas e despesas; em negociações, proposta, contraproposta e impacto no caixa antes da confirmação.
- Use emojis, ilustrações, gráficos e efeitos de mouse quando ajudarem a reconhecer uma função ou entender dados reais. Não invente resultados, tendências, manchetes, partidas ou marcas em ilustrações.
- Para cada task que alterar interface, conferir a tela renderizada em desktop e telefone em paisagem, testar a interação principal e entregar capturas reais para revisão. O critério não se aplica a tasks exclusivamente de backend. Até Lucas aprovar explicitamente a revisão visual da TASK-015, o guia deve manter o estado **“aguardando aceite visual”** e não pode citar capturas como exemplos aprovados.

## Qualidade e integridade

Não entregar mocks como funcionalidade. Não usar localStorage como persistência do mundo. Não colocar regras econômicas/esportivas autoritativas no frontend. Não gerar histórico real fictício. Não cortar elenco pela posição do jogador na lista.

Regras financeiras exigem centavos exatos, conciliação e idempotência. Toda alteração de save exige autorização e revisão. Queda, retry e duas abas não podem duplicar resultado, contrato, parcela ou prêmio. Semente reproduzível de teste não congela todas as partidas novas.

Toda cobertura de país/competição precisa funcionar, não apenas aparecer numa tela. Não simplificar o mundo removendo países, secundárias, calendário cruzado ou gestão dos clubes IA. Juniors não disputam campeonatos neste escopo.

## Testes e relatório

Rodar testes apropriados e dizer quais rodaram. Mudança persistente exige integração com PostgreSQL real. UI exige uso real no navegador, estados de erro e tamanhos pertinentes. Aleatoriedade exige testes de distribuição e invariantes, não placares escolhidos a dedo.

Registrar resultado, arquivos, decisões, comandos/testes, evidências, limitações, demonstração e hash de commit se houver. Quando houver bloqueio, registrar causa e dependências afetadas. Não chamar teste não executado de aprovado.

Nenhuma instrução deste arquivo autoriza tarefa além da solicitada.

## Agentes especializados do Codex

Os papéis em `.codex/agents/` são `engenheiro_software`, `desenvolvedor`, `revisor` e `qa_tester`. O Codex principal coordena e delega apenas o trabalho necessário à task expressamente autorizada. O desenvolvedor concentra as edições de código de produto; engenheiro e revisor trabalham preferencialmente em leitura; QA pode criar evidências e testes autorizados, sempre no banco de teste para qualquer escrita. Não execute testes pesados concorrentes no mesmo PostgreSQL. Todos seguem o [protocolo permanente de QA](docs/decisoes/2026-12-13-protocolo-qa-por-task-e-60-temporadas.md), preservam a regra de uma task por execução e nunca registram aceite em nome de Lucas. O fluxo de uso está em `docs/agentes-codex.md`.

## QA exploratório permanente

- Aplique em toda TASK, DAT e CON o protocolo versionado [docs/decisoes/2026-12-13-protocolo-qa-por-task-e-60-temporadas.md](docs/decisoes/2026-12-13-protocolo-qa-por-task-e-60-temporadas.md). Registre defeitos e cobertura em [docs/futebas/controle/QA-757b3dc.md](docs/futebas/controle/QA-757b3dc.md), mantendo separados o que foi reproduzido nesta instalação, evidência externa e o que aguarda execução.
- Antes de testar, inventarie rotas, ações, estados, alternativas por teclado e toque. Reproduza no navegador pelo caminho do menu, valide estado de domínio/API/PostgreSQL e cubra fronteiras, concorrência, retry, reload e retomada aplicáveis.
- Tasks que alteram produto devem rodar verificações em gestor_futebol_test recém-provisionado e com a base de catálogo já preparada, sem depender de execução manual anterior. Também rode lint, typecheck, arquitetura, suíte, build e E2E apropriados; registre bloqueios e testes pulados.
- Para tarefas com interface, confira desktop e telefone em paisagem e apresente capturas reais. Tasks exclusivamente de backend não precisam da conferência visual.
- Em docs/futebas/FUTEBAS_Tarefas.md, o aceite da TASK-075 exige pelo menos 15 carreiras independentes em 15 países: cada clube completa quatro temporadas e abre a quinta, com reconciliação de resultados esportivos, datas, caixa, lançamentos e títulos.
## Regras explícitas para cada execução

- Executar exclusivamente a task expressamente solicitada pelo usuário.
- Ler o contexto aplicável e verificar as dependências da task atual antes de agir.
- Não iniciar dependências faltantes nem avançar automaticamente para a próxima task.
- Não apresentar mocks como funcionalidades implementadas.
- Não marcar aprovação em nome do usuário; `PRONTA_PARA_REVISAO` é um estado técnico, não aprovação.
- Entregar evidências da task e parar; aguardar novo pedido antes de iniciar outra.
