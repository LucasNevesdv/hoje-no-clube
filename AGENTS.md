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
- Ao concluir uma tarefa, incluir todas as alterações pertinentes do projeto no commit, respeitar o `.gitignore`, fazer push normal para `origin/homologação` e conferir o SHA remoto. PR e deploy exigem solicitação correspondente. Preserve o trabalho anterior.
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

Alterações no calendário ou em dependências do avanço precisam preservar o desempenho de referência já aceito. Compare o avanço comum, o fechamento financeiro e a virada civil antes e depois, com a mesma carga e no mesmo ambiente. Separe o custo de cálculo, gravação e commit quando investigar uma regressão. Corrija toda regressão confirmada antes de concluir ou publicar a entrega.

Os limites permanentes até a central utilizável são 1.500 ms para o dia comum e 5.000 ms para o fechamento financeiro. A apresentação de aproximadamente dez segundos reais é exclusiva das partidas do clube controlado. Os demais clubes usam o mesmo núcleo probabilístico e as mesmas regras, com processamento em segundo plano sem espera artificial. Acompanhe cálculo, leitura, gravação e commit separadamente nos testes de volume. [Decisão da TASK-029](docs/decisoes/2026-12-29-task029-simulacao-mundial-e-desempenho.md)

Durante a apresentação da partida do gestor, processe os demais compromissos elegíveis da data em paralelo. O objetivo é concluir o mundo até o oitavo segundo, publicar a rodada e a classificação completas e abrir os resultados até 200 ms após o fim visual. Preserve o ritmo visual apenas no cliente e aplique o limite de revelação também nas consultas do servidor. Registre falhas excepcionais e preserve a versão anterior íntegra. [Decisão de processamento simultâneo](docs/decisoes/2026-12-29-task029-mundo-durante-a-partida.md)

## Testes e relatório

Rodar testes apropriados e dizer quais rodaram. Mudança persistente exige integração com PostgreSQL real. UI exige uso real no navegador, estados de erro e tamanhos pertinentes. Aleatoriedade exige testes de distribuição e invariantes, não placares escolhidos a dedo.

Registrar resultado, arquivos, decisões, comandos/testes, evidências, limitações, demonstração e hash de commit se houver. Quando houver bloqueio, registrar causa e dependências afetadas. Não chamar teste não executado de aprovado.

Nenhuma instrução deste arquivo autoriza tarefa além da solicitada.

## Agentes especializados do Codex

ChatGPT determina quais agentes executar por meio da seção `DELEGAÇÃO DESTA EXECUÇÃO` do prompt enviado por Lucas. Se nenhum agente for designado, o Codex principal trabalha sozinho; se apenas um for nomeado, só esse será convocado. Esta configuração não convoca agentes por si. Não chamar os quatro por padrão nem ampliar o time silenciosamente. O limite em `.codex/config.toml` é teto, não meta. Papéis: `engenheiro_software`, `desenvolvedor`, `revisor` e `qa_tester`, definidos em `.codex/agents/`.

Cada delegação recebe objetivo, escopo permitido/proibido, baseline, caminhos relevantes, premissas, critérios de sucesso, artefato, orçamento relativo e condição de parada. O retorno distingue CONFIRMADO/REPRODUZIDO, HIPÓTESE, NÃO TESTADO e BLOQUEADO, com arquivos/linhas, evidência, risco e decisão recomendada; achados trazem ID, severidade, impacto e reprodução. Sem informação essencial, o agente relata bloqueio, sem inventar regra. Enviar contexto curto e devolver síntese curta; logs ficam em evidências.

Os agentes seguem o [protocolo permanente de QA](docs/decisoes/2026-12-13-protocolo-qa-por-task-e-60-temporadas.md), protegem conta/save, data mundial, centavos exatos, idempotência, migrations e saves legados. Nunca leem nem publicam `.env`, cookies, tokens ou dumps pessoais. Nenhuma escrita ou reset em banco preservado; `gestor_futebol_test` pode conter dados restaurados e exige verificação de nome, owner, marcador, estado e autorização antes de qualquer operação destrutiva. Um editor de produto e um teste pesado por banco de cada vez. Instruções de papel não criam sandbox separado; o coordenador controla permissões e confere os resultados. Ninguém registra aceite por Lucas ou avança task sem pedido. O fluxo detalhado está em `docs/agentes-codex.md`.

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

## Realismo dos motores

Toda task que altere ou integre um motor executa e anexa a [bateria de realismo e variabilidade](docs/qa/realismo-e-variabilidade-do-motor.md). Exija replay, novas sementes, influências isoladas, extremos, sequências, coerência de fatos e consequências, equivalência individual/lote, referência comparável, incerteza e revisão adversarial da experiência do jogador. Investigue desvios materiais antes de liberar. Preserve a diversidade natural e registre tarefa e gatilho de toda prova que ainda depende de implementação.
