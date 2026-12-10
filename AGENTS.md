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

## Qualidade e integridade

Não entregar mocks como funcionalidade. Não usar localStorage como persistência do mundo. Não colocar regras econômicas/esportivas autoritativas no frontend. Não gerar histórico real fictício. Não cortar elenco pela posição do jogador na lista.

Regras financeiras exigem centavos exatos, conciliação e idempotência. Toda alteração de save exige autorização e revisão. Queda, retry e duas abas não podem duplicar resultado, contrato, parcela ou prêmio. Semente reproduzível de teste não congela todas as partidas novas.

Toda cobertura de país/competição precisa funcionar, não apenas aparecer numa tela. Não simplificar o mundo removendo países, secundárias, calendário cruzado ou gestão dos clubes IA. Juniors não disputam campeonatos neste escopo.

## Testes e relatório

Rodar testes apropriados e dizer quais rodaram. Mudança persistente exige integração com PostgreSQL real. UI exige uso real no navegador, estados de erro e tamanhos pertinentes. Aleatoriedade exige testes de distribuição e invariantes, não placares escolhidos a dedo.

Registrar resultado, arquivos, decisões, comandos/testes, evidências, limitações, demonstração e hash de commit se houver. Quando houver bloqueio, registrar causa e dependências afetadas. Não chamar teste não executado de aprovado.

Nenhuma instrução deste arquivo autoriza tarefa além da solicitada.
## Regras explícitas para cada execução

- Executar exclusivamente a task expressamente solicitada pelo usuário.
- Ler o contexto aplicável e verificar as dependências da task atual antes de agir.
- Não iniciar dependências faltantes nem avançar automaticamente para a próxima task.
- Não apresentar mocks como funcionalidades implementadas.
- Não marcar aprovação em nome do usuário; `PRONTA_PARA_REVISAO` é um estado técnico, não aprovação.
- Entregar evidências da task e parar; aguardar novo pedido antes de iniciar outra.
