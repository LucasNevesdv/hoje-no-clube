# Guia visual e de experiência — Gestor de Futebol

**Versão:** 1.1.0
**Estado:** aguardando aceite visual da revisão da TASK-015.
**Referência de implementação:** `frontend/src/styles.css` e `frontend/src/features/home/career-home.css`.

Este guia define a identidade visual compartilhada do jogo. Cada tela adapta sua composição ao trabalho do gestor, mantendo a mesma linguagem de cor, tipo, contraste, espaçamento, interação e acessibilidade. A cobertura inclui partidas, calendário, elenco, táticas, transferências, negociações, financeiro, estádio, base, notícias, competições e estatísticas; inclui também tabelas, filtros, gráficos, formulários, modais e estados de carregamento, vazio e erro.

## Paleta 60–30–10

- **60% — azul grafite:** base ampla de leitura e descanso visual. Fundo principal `#111920`, superfícies profundas `#172129` e `#202C35`.
- **30% — verde gramado:** áreas de jogo e superfícies secundárias. Verde `#176349` e verde escuro `#103D32`, com tons intermediários para campos, painéis e seleções.
- **10% — âmbar de transmissão:** `#FFC15A`, reservado para foco, ação principal, seleção importante e informação que merece atenção. Evitar bordas, brilhos e gradientes âmbar em toda a tela.
- Texto principal em marfim `#F4F0E6`; apoio em cinza frio `#AAB5BB`. Vermelho fica reservado a erro, dívida, risco financeiro e ação destrutiva.
- A proporção é uma orientação de composição da tela, não uma regra de preencher cada componente com três blocos sólidos. Contraste e legibilidade têm prioridade.

## Tipografia e conteúdo

- **Barlow Condensed 700/800:** nome do clube, títulos esportivos e números grandes. Os arquivos WOFF2 ficam no repositório em `frontend/src/assets/fonts/`, com os arquivos SIL Open Font License junto deles.
- **IBM Plex Sans 400–700:** navegação, rótulos, datas, descrições, formulários e valores. Manter algarismos tabulares em saldos, placares, tabelas e estatísticas.
- Carregar somente arquivos locais com `font-display: swap`, cobertura Latin e Latin Extended, e fallbacks locais compatíveis. O uso normal do jogo não depende de uma fonte remota.
- Título identifica a tarefa principal da tela; rótulo identifica o dado; descrição explica a próxima ação ou o estado. Remover subtítulos que apenas repetem o título ou a quantidade de painéis.
- Valores, datas, vencimentos e impactos financeiros aparecem com unidade, sinal e precisão adequados. Dado indisponível continua distinto de zero.

## Hierarquia e composição

- A prioridade é: clube/carreira, contexto temporal, tarefa da tela, dado decisivo e ações secundárias.
- Manter cabeçalhos compactos. Escudo real só pode ser usado quando houver ativo válido do clube; na falta dele, usar monograma discreto derivado do nome, sem fabricar escudo oficial.
- Composição muda de acordo com a tarefa: campo e posições dominam em táticas; valores, vencimentos e comparação de receitas/despesas dominam em financeiro; proposta, contraproposta e impacto no caixa ficam claros antes de confirmar negociação.
- Calendário destaca datas confirmadas pela carreira. Gráficos, resultados, manchetes, patrocinadores e tendências só aparecem quando houver dados correspondentes.
- Uma explicação curta pode apresentar módulos ainda indisponíveis. Evitar repetir selos de indisponibilidade em todos os cartões.

## Prévia compacta da central

Os 13 cartões mostram dados reais do save antes do clique e abrem o detalhe da mesma carreira. Ao retornar, exibem as mudanças confirmadas pelo gestor. O cartão não tem rolagem interna; a página mantém rolagem vertical e deve funcionar por toque no telefone em paisagem. Use a matriz do [Escopo Oficial, seção 4.1](../futebas/referencias/Jogo_Futebol_Escopo_Oficial.md#41-pr%C3%A9via-compacta-na-central) como contrato de conteúdo e task responsável.

Finanças priorizam caixa, movimento líquido mensal e a próxima obrigação ou atraso. Treinamento mostra nível e a evolução mais recente de um atleta. Competições mostram classificação com o clube do gestor destacado, ou a chave da fase. Próxima partida apresenta escudos válidos, mando, adversário, posições e forças de defesa, meio-campo e ataque. Os demais cartões antecipam calendário; tamanho e disponibilidade do elenco; formação; janela e negociações; cargos e vencimentos da comissão; notícia e estado da torcida; capacidade, público e obras do estádio; relatórios e candidatos da base; contratos e parcelas de patrocínio; e campanha, gols, recordes e títulos.

Valores, partidas, posições, evolução e notícias vêm do save. Ausência de informação deve ser rotulada como indisponível; não apresentar zero, escudo, placar, manchete ou tendência inventados. A prévia e o módulo completo usam o mesmo contexto de carreira.

## Fluxo esportivo

O pré-jogo permite comparar os 11 titulares de cada lado antes da confirmação **Simular partida**. Depois da confirmação, a simulação minuto a minuto leva aos resultados da rodada, à classificação ou chave atualizada e ao retorno à central. Mostrar cada etapa e o estado salvo; não substituir a ação do gestor por um resultado silencioso.

## Ilustrações e ícones

- Ilustrações esportivas ajudam a reconhecer a função e dão personalidade às áreas: campo, quadro tático, camisa, banco, cones, microfone, arquibancada, livro-caixa e taça.
- Desenhos decorativos são vetoriais, leves, com contraste controlado e descrição acessível quando carregam informação. Um desenho puramente decorativo fica fora da árvore acessível.
- Não apresentar adereços como dados reais: sem escudo inventado, placar, adversário, partida, tendência, notícia, patrocinador, estatística ou conquista sem fonte válida da carreira.
- Emojis podem ser usados pontualmente quando a forma tiver reconhecimento claro e continuar legível. Não substituir rótulos, estado, foco ou informação crítica por emoji.

## Espaçamento e componentes

- Usar uma escala base de 4 px: 4, 8, 12, 16, 24, 32 e 48 px. Grupos relacionados ficam próximos; áreas de tarefa diferentes têm separação maior.
- Botões e campos têm área de toque de pelo menos 44 × 44 px em telefone. Não usar alvos apenas decorativos como ação implícita.
- Cartões podem variar em proporção, recorte e peso visual; estados, raio, borda e foco continuam coerentes. Ações disponíveis parecem acionáveis; conteúdo indisponível não recebe cursor, elevação ou seta de navegação.
- Tabelas preservam rótulos e unidades em telas estreitas. Filtros, ordenação e paginação mantêm foco, estado selecionado e retorno após atualização.
- Formulários associam cada campo ao seu rótulo e conservam dados válidos quando a tela muda de orientação ou apresenta erro recuperável.
- Confirmações explicam o resultado de forma concreta, oferecem cancelamento evidente e colocam o impacto financeiro antes da ação irreversível.
- Carregamento informa o que está sendo consultado; vazio explica por que não há itens e como começar; erro informa o que falhou e oferece recuperação quando possível.

## Movimento e resposta do ponteiro

- Movimento confirma uma ação ou ajuda a localizar informação; não deve competir com leitura nem criar impressão de dado em atualização.
- Brilho localizado e deslocamento de ilustração só podem responder a `(hover: hover) and (pointer: fine)`. O efeito pertence ao cartão apontado, usa CSS vars locais, mantém texto nítido e não depende de estado React em cada movimento do ponteiro.
- Toque não depende de hover. Elementos indisponíveis não recebem resposta que prometa uma ação.
- Respeitar `prefers-reduced-motion`: remover inclinação, deslocamento e entradas animadas; preservar feedback imediato de foco e ação.

## Teclado, foco e leitura assistiva

- Toda ação disponível pode ser alcançada e concluída por teclado. A ordem de tabulação acompanha a ordem visual e não foca decoração ou conteúdo encoberto.
- O foco aparece com contorno de contraste alto e não depende do brilho de mouse. Modais prendem a interação no contexto da confirmação e devolvem foco ao controle que os abriu.
- Ao mostrar a orientação de retrato, mover o foco para a instrução; ao voltar para paisagem, restaurar o controle anteriormente focado se ainda existir.
- Usar títulos e regiões semânticos, estados anunciados com `role="status"` ou `role="alert"`, nomes de botões claros, rótulos associados e descrições concisas para ilustrações informativas.
- Cor nunca é o único meio de indicar erro, saldo negativo, seleção ou disponibilidade.

## Toque e telefone em paisagem

- Em telefone em retrato, exibir a orientação de jogo com a instrução “Gire o celular para jogar”. Não pedir tela cheia, não travar a orientação e não navegar para outra rota.
- No telefone em paisagem, todas as ações devem funcionar por toque. Manter conteúdo principal e primeira ação dentro da primeira dobra quando possível; compactar a faixa do clube sem esconder caixa ou data.
- Considerar áreas seguras, rolagem vertical, botões com alvos confortáveis e texto legível. Não depender de ponteiro, hover, precisão de mouse ou gesto não explicado.
- Girar o dispositivo deve preservar rota, formulário parcialmente preenchido, seleção, sessão e operação em andamento. A mudança de orientação não pode duplicar envio.
- Conferir ao menos 844 × 390 px e 667 × 375 px, além do desktop. Uma janela de desktop estreita não é tratada automaticamente como telefone.

## Critério de revisão das interfaces

Toda task que alterar interface apresenta capturas reais da tela renderizada em desktop e telefone em paisagem, demonstra a interação principal e registra o resultado. A revisão também verifica teclado/foco, toque e redução de movimento pertinentes à tela. Tasks exclusivamente de backend não têm este requisito.

**Aceite desta revisão:** aguardando aceite visual. As capturas da TASK-015 que forem aprovadas por Lucas serão vinculadas nesta seção após a aprovação; capturas de desenvolvimento não são exemplos aprovados.

## Revisão com Lucas após o MVP

A apresentação atual do elenco continua pendente de revisão estética. Concluir as funcionalidades do plano até a última entrega do MVP. Depois, Lucas enviará capturas por tela para orientar a revisão visual do sistema. Até lá, as tasks seguem testando funcionamento real, legibilidade, acessibilidade, uso por toque em paisagem e regressões que prejudiquem o jogo. A ficha de atleta também deve servir às telas de compra e venda, preservando o ponto de retorno do gestor. A identidade dos clubes tem prioridade imediata na TASK-017.1. [Decisão de produto](../decisoes/TASK-017.1-escudos-e-revisao-visual.md)
