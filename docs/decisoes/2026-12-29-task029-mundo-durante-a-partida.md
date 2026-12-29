# Processamento mundial durante a apresentação da partida

Em 29/12/2026, Lucas determinou que as partidas e os acontecimentos mundiais elegíveis da data sejam processados em paralelo à apresentação da partida do clube controlado. A arquitetura deve usar a janela visual de cerca de dez segundos. Em condições normais, a rodada e a classificação aparecem imediatamente quando a apresentação termina e as demais competições já processadas ficam disponíveis na central.

| Camada | Responsabilidade |
|---|---|
| Cálculo esportivo | Núcleo probabilístico único, entradas congeladas, semente individual e geração de acontecimentos esportivos. Placar e estatísticas são derivados desses acontecimentos. |
| Processamento mundial | Orquestrador isolado da API por conta, save e data civil. O lote do mundo começa junto do cálculo da partida do gestor e progride por ondas de dependências satisfeitas. Trabalho de CPU é limitado e não depende de a aba continuar aberta. |
| Persistência | Tentativas e manifesto duráveis antes do cálculo. Resultados e efeitos idempotentes são gravados em conjuntos curtos. Um marcador confirma a versão completa de resultados e projeções. |
| Apresentação | O servidor expõe só o prefixo de eventos devido à sessão e seu cursor. O cliente controla a cadência visual e retoma pelo estado registrado ao recarregar. |
| Consultas | Resultados, tabela, classificação e chaveamento usam a mesma versão publicada. Apenas competições e clubes afetados são atualizados. |

## Cronograma e visibilidade

Em T0, o servidor autoriza a simulação, deduplica o clique, verifica a publicação canônica do calendário e registra o manifesto com os confrontos esperados, versões e tentativas. Entre T0 e T1, calcula ou começa a gerar o registro do clube controlado e despacha os demais jogos elegíveis. Durante a apresentação, processa lotes independentes, confirma efeitos e atualiza as projeções. A meta é concluir o processamento mundial preferencialmente até o oitavo segundo, deixando margem para finalização e consultas. Ao fim visual, a transição à rodada tem objetivo de até 200 ms.

O conjunto elegível usa a data efetiva do compromisso e as dependências registradas, inclusive participantes conhecidos, descanso e fases anteriores confirmadas. Datas futuras, compromissos adiados e fases pendentes ficam fora do lote elegível. A unidade contábil da publicação distingue jogo confirmado de rodada completa. Antes de declarar uma rodada concluída, o marcador exige todos os resultados esperados e suas projeções na mesma versão.

O limite de revelação é aplicado no servidor a eventos, contagens, tabelas, resultados e consultas que poderiam revelar o desfecho da partida observada. O cliente recebe apenas o prefixo autorizado e o estado necessário à recuperação visual. Nem a transmissão progressiva nem a cadência do navegador atrasam a confirmação durável dos fatos. O estado pode estar confirmado internamente antes da sua revelação na interface.

Se a aba fechar, o processamento autorizado continua ou retoma o mesmo manifesto e as mesmas sementes. A comparação de revisão, a propriedade da execução e as chaves idempotentes impedem duplicidade de partidas, eventos e efeitos. Caso excepcional de falha ou excesso do orçamento deve manter a última visão íntegra, exibir o estado real e registrar a violação de desempenho. A apresentação normal não tem uma segunda espera intencional.

## Prova e limites

O aditivo da TASK-029 usa um orçamento por ação, contado desde o clique até o estado utilizável. A apresentação e o processamento mundial compartilham o mesmo relógio.

| Medida | Limite |
| --- | ---: |
| Clique em Jogar até o confronto do gestor começar com a cronologia real | 1.000 ms |
| Do mesmo clique até o processamento mundial elegível com rodada e classificação prontas | 8.000 ms de objetivo interno |
| Do mesmo clique até fim da partida e mundo confirmado, disponível para sair | 10.000 ms |
| Do apito final ou saída imediata até resultados e classificação interativos na revisão confirmada | 200 ms |
| Clique em Avançar um dia sem jogo do gestor até data, caixa e jogos confirmados e central utilizável | 1.500 ms totais |
| Fechamento financeiro | 5.000 ms históricos, além da verificação de 1.500 ms para a ação combinada com jogos de IA e sem partida do gestor |

O caminho automático reserva os últimos 200 ms dos 10 s para a rodada. Se o jogador quiser permanecer na partida, o tempo voluntário fica fora da medição. Pausa, intervenção e saída antecipada são casos de aceite separados. A confirmação pode avançar durante essas ações quando o trabalho for independente. As partidas da IA são executadas na velocidade do motor.

A TASK-029 mede o preparo e o cálculo agrupados, a equivalência dos fatos, a persistência representativa em QA e a referência do avanço existente. As TASK-032 e TASK-033 verificam a publicação oficial e a experiência integrada pelo clique em Chromium com PostgreSQL, worker e API reais. As TASK-065, TASK-069, TASK-071 e TASK-075 exercitam decisões da IA, cobertura dos países, desempenho e continuidade em temporadas completas.

O caminho integrado deve medir preparação de entradas, CPU, transporte, escrita, commit, publicação e consulta separadamente. Formações recomendadas custam CPU mesmo com o elenco pré-carregado. Preparação agrupada pode reutilizar dados por clube, identidade de revisão, escalação efetiva e contexto da competição, com invalidação quando qualquer base mudar. Workers limitados só devem ser adotados após comparar vazão, latência e memória com transporte efetivo. A confirmação não mantém uma conexão por partida ou uma transação aberta durante a apresentação. [Decisão do primeiro adendo](2026-12-29-task029-simulacao-mundial-e-desempenho.md)

O recibo técnico da TASK-029 mantém a entrada congelada para reexecução pontual. A integração mundial deve medir o volume de recibos e WAL e considerar referências imutáveis por versão, mantendo os dados necessários ao replay e à retomada. Persistir cópias completas de cada elenco a cada confronto ou serializar a preparação no lock do save pode consumir a janela visual.
