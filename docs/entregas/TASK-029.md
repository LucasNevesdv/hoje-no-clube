# TASK-029 · Núcleo probabilístico da partida

**Aceite pessoal de Lucas em 30/12/2026.** Produto `3ed9200` e fechamento `07dd706` aprovados expressamente na autorização de início da TASK-030. [Decisão de aceite](../decisoes/2026-12-30-aceite-task-029-r4.md)

## R4 no PC T

**Pronta para revisão de Lucas.** Em 30/12/2026, GPT-6.3 Astra concluiu a auditoria independente de `3ed9200adbc0c3209fab4365c010afdfee93d9f6` sem bloqueio técnico. O Vitest passou nos 696 testes e o Chromium em 53 nas duas bases, nova e reutilizada. O clube de força 35 venceu 1.791 dos 100.000 encontros reservados contra o de força 85. A simulação decide cada jogada com os participantes, atributos, táticas e semente da partida. A série de 3.480 placares comparados no SHA de produto conservou a distribuição e o replay medidos. A integração definitiva dos resultados mundiais ao save pertence à etapa posterior de integração. [Parecer independente](evidencias/TASK-029/r4/revisoes.md) · [Suítes](evidencias/TASK-029/r4/validacao-ordinaria.md) · [Experiência de quem escolhe o time menor](evidencias/TASK-029/r4/realismo/experiencia.md)

**Medição de 3ed9200.** Dos 69 avanços medidos no Chromium, o dia que chegou mais perto do teto de 1.500 ms processou 1.663 partidas a frio em 1.380,5 ms. A margem foi de 119,5 ms. No fechamento de julho com dez jogos, a mediana passou de 1.010,5 para 1.163,2 ms em séries de cinco e o máximo caiu de 1.548,3 para 1.275,3 ms. Na série nova, dois processos começaram a frio. Com 500 partidas, o fechamento levou até 1.298,5 ms. Em agosto, após a liquidação de julho, o fechamento financeiro isolado levou 1.523,3 ms frente ao limite de 5.000 ms. Os oráculos conferiram todos os centavos, aberturas, eventos e recibos. [Amostras, configuração e alcance da projeção esportiva](evidencias/TASK-029/r4/finance/3ed-qa/README.md) · [Alterações na escrita e alternativas medidas](evidencias/TASK-029/r4/finance/rodada-3ed/escrita.md)

**Rodada pós-reconstrução da folha em 30/12/2026.** A candidata `b786833` passou nas suítes ordinárias e no primeiro preparo do catálogo. Com as estatísticas atualizadas no mesmo banco do relógio, um dos cinco fechamentos com dez jogos excedeu o teto de 1.500 ms em 48,3 ms. A revisão independente reabriu o desempenho da escrita. Os cinco pares reconciliaram as finanças dos 3.326 clubes. [Cronômetros, ordem das carreiras e oráculos](evidencias/TASK-029/r4/finance/0088-qa/README.md)

O commit `b786833` corrigiu o primeiro preparo da folha oficial. Com estatísticas de uma base pequena, o PostgreSQL estimava um único atleta antes de unir duas tabelas de 78.405 linhas. A correção atualiza as estatísticas quando a projeção precisa ser reconstruída e antes do preenchimento inicial ao atualizar uma base antiga. O primeiro preparo completo levou 6.053 ms no PC T e 4.903 ms na CI. O mesmo comando de preparo levou 137 ms ao reutilizar a base no PC T. O upgrade a partir da 0084 reconciliou a folha de 3.326 clubes até o centavo. [Planos, valores e reprodutores](evidencias/TASK-029/r4/finance/0088-qa/README.md) · [CI do código](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52748913392)

**Revisão anterior de `f1452de6`.** GPT-6.3 Astra emitiu parecer sem bloqueio técnico sobre o produto `f1452de6e777e53682280dba6c00bc701da1cd9a` com as evidências então disponíveis. Nas bases isoladas nova e reutilizada, passaram 695 testes do Vitest e 53 do Chromium em cada uma. O navegador também criou e reabriu seis carreiras oficiais. Na R4, as medianas até a central ficar utilizável foram 1.582,0 ms na criação e 129,8 ms na reabertura. [Parecer independente](evidencias/TASK-029/r4/revisoes.md) · [Criação e reabertura](evidencias/TASK-029/r4/finance/ciclo-carreira-reproducao/README.md) · [Verificações e capturas](evidencias/TASK-029/r4/validacao-ordinaria.md)

Em `f1452de6`, o pior clique combinado levou **1.314,0 ms** no PC T. Nesse primeiro clique o Chromium acionou 1.663 partidas de IA, a central ficou disponível em 380,2 ms e a projeção esportiva terminou de gravar, reler e conferir os 4.960 gols. O relógio acompanhou as operações simultâneas. A carga esportiva usou uma projeção de QA, e o calendário e o caixa usaram o save da carreira. [Relatório dos 131 cliques, configuração e amostras](evidencias/TASK-029/r4/finance/medicoes-finais-f145.md)

Nos 15 pares alternados, o pior fechamento com dez jogos levou 1.253,6 ms, contra 3.377,2 ms na R3. A segunda série de cinco carreiras chegou a 1.277,2 ms. Com 500 jogos, o máximo foi 1.300,2 ms. Os fechamentos financeiros isolados levaram até 1.071,5 ms no anual e 1.167,2 ms no cruzado. A releitura confirmou caixa, obrigações e lançamentos dos 3.326 clubes em cada carreira. [Série cruzada com dez jogos](evidencias/TASK-029/r4/finance/f145-pares-cruzado-carga.json) · [Segunda série e reconciliação](evidencias/TASK-029/r4/finance/f145-julho-oraculo.json)

Os testes de realismo mediram 1.791 vitórias do clube de força 35 frente ao de força 85 em 100.000 partidas neutras. Os 3.480 placares de regressão executados no SHA da candidata, cobrindo 29 cenários, coincidiram jogo a jogo com a matriz V3. [Experiência de quem escolhe o time menor](evidencias/TASK-029/r4/realismo/experiencia.md) · [Regressão no SHA da candidata](evidencias/TASK-029/r4/realismo/regressao-f145.json)

### Medições intermediárias

No primeiro clique sob a carga de dez partidas, o fechamento de julho em `45cd915` levou 1.040,5 ms. A reconciliação encontrou os mesmos valores dos 3.326 clubes, a mesma sequência dos 637 recibos e as mesmas 3.326 aberturas da R3. O primeiro clique com 1.663 partidas em `8d36f59` levou 1.895,4 ms, dos quais 348,5 ms até a central ficar utilizável. A confirmação e a releitura esportiva determinaram o tempo total. [Resultados do Chromium](evidencias/TASK-029/r4/finance/benchmarks-c5-c8.md)

O fechamento de julho da C6, com dez partidas simultâneas, teve mediana de 1.268,8 ms e máximo de 1.522,1 ms usando o executor compilado. O limite é 1.500 ms em cada clique. O estresse de 1.663 partidas também excedeu o limite na C6. [Tabela e dados por clique](evidencias/TASK-029/r4/finance/medicoes-c6.md)

A bateria contém 440.000 partidas contando a reprodução V2, a matriz V3 e as duas confirmações. Os replays de versões anteriores continuam reproduzíveis. Cartões e lesões naturais aguardam a TASK-030. [Experiência do jogador](evidencias/TASK-029/r4/realismo/experiencia.md) · [Revisões independentes](evidencias/TASK-029/r4/revisoes.md)

Com dez partidas sobrepostas, o pior clique de fechamento de julho passou de 3.638,5 ms na R3 para 2.064,0 ms na C4. No dia comum de estresse da C4, os piores cliques de 500 e 1.663 jogos foram 1.456,1 e 2.019,0 ms. O critério de 1.500 ms inclui a central usável e a confirmação e releitura da projeção de QA. [Datas, decomposição e amostras](evidencias/TASK-029/r4/finance/medicoes-c4.md)

**Revisão corretiva R3 em andamento.** A rodada cobre goleiro emergencial, integridade da cronologia, sensibilidade do motor, independência das partidas e preparo agrupado com prioridade ao gestor. Na candidata agregada, o estresse de 1.663 partidas chegou ao commit e à releitura em até 1.461,1 ms na projeção de QA. O fechamento financeiro combinado com jogos permanece acima de 1.500 ms na prova pelo navegador. [Resultado consolidado no PC T](evidencias/TASK-029/r3/relatorio-pc-t.md) · [Medição do avanço e carga simultânea](evidencias/TASK-029/r3/aditivo/agregacao-ia.md) · [Limites da integração](../decisoes/2026-12-29-task029-mundo-durante-a-partida.md)

O executor entrega cronologia integral na partida do gestor e resultado agregado nas partidas da IA. O formato agregado mantém placar, decisão e autoria de gols e recebe os fatos de cartões e lesões quando a regra esportiva correspondente os produzir. Os dois caminhos usam o mesmo núcleo e a mesma sequência de sorteios. [Contrato e dados da agregação](evidencias/TASK-029/r3/aditivo/agregacao-ia.md)

Para executar uma demonstração técnica no checkout da entrega, use:

```powershell
node --import tsx backend/tests/fixtures/match-simulation-qa-process.ts domain 307c146473afe4453bf0a3c89e0ce997
```

O comando imprime cronologia, placar e estatísticas em JSON. Repita o comando com a mesma semente para obter os mesmos autores, tempos e acontecimentos da fixture. O roteiro de QA mostra também a repetição de uma tentativa carregada de PostgreSQL por um processo novo. A apresentação de partidas na interface pertence à TASK-033.

## Fluxo esportivo

O motor recebe o fixture, os titulares e banco efetivos, as funções, os atributos, a tática e o contexto disponível. O sorteio acompanha a evolução da posse, do passe sob pressão à finalização e sua consequência. Os autores participam de lances em campo. O placar e os totais são derivados da cronologia. A postura efetiva reage ao placar e ao tempo restante. Uma ocorrência controlada pode retirar um atleta ou promover um reserva a partir do minuto informado. Estes eventos de teste exercitam a extensão que receberá as regras disciplinares e as decisões de substituição nas próximas etapas.

A versão 1 usa os atributos do mecanismo específico, posição, adaptação e interação tática. A estimativa posicional preenche uma avaliação ausente e um valor observado de zero mantém seu significado. Mando, ritmo, estilo, postura e compatibilidade com o treinador atuam em etapas identificáveis. Campo neutro deixa o fator de mando em zero. Os dados de vida social e condição que ainda dependem dos módulos futuros permanecem fora do cálculo. A decisão usa os motores de copa existentes para separar o tempo regulamentar, a prorrogação e as cobranças. A ordem técnica de cobrança usa atletas em campo e finalização, com políticas específicas de lista de cobradores ainda a integrar.

O adaptador reaproveita a tática efetiva. O QA encontrou que um reserva confirmado e impedido depois podia invalidar a tentativa embora a tática recompusesse o banco. O reprodutor falhou nos dois formatos de save e passou após o adaptador compartilhar o resolvedor existente. A vaga de titular impedido continua a rejeitar o início. A tática armazenada conserva a escolha original.

## Tentativa e execução em lote

A preparação interna usa recibos de comando em chave própria, com conta, save, revisão esperada e identidade do confronto. O recibo guarda a entrada congelada, a versão do motor e dos parâmetros e a semente de 128 bits. A versão 1 vincula o algoritmo xoshiro128** à codificação hexadecimal da semente. Retry lê a tentativa gravada. A simulação acontece fora da transação. Uma tentativa nova recebe aleatoriedade própria e uma mesma chave com solicitação incompatível gera conflito.

O lote puxa uma partida por vez e usa a mesma função da retomada individual. A saída padrão contém a cronologia esportiva completa. A saída esportiva compacta usa um dicionário de atletas e eventos em tuplas, com versão própria. A decodificação reconstrói os fatos da saída completa. A projeção resumida que descarta acontecimentos atende somente consultas e medição. A preparação e a confirmação oficiais, a carga agrupada de escalações, a gravação idempotente em blocos e o consumo em segundo plano pelo mundo ficam descritos nas fichas futuras. O avanço mundial atual, o financeiro e as migrations existentes ficam fora do caminho de execução do novo núcleo. [Contratos e plano de integração](evidencias/TASK-029/contratos.md) · [Adendo de desempenho](../decisoes/2026-12-29-task029-simulacao-mundial-e-desempenho.md)

## Bayern e Mirassol no catálogo oficial

O diagnóstico usou uma carreira QA `catalog_base_v2` em 01/08/2027 e o catálogo preparado `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`. A leitura PostgreSQL ocorreu em uma transação somente leitura. O confronto foi montado para o ensaio em campo neutro, com os elencos do catálogo, elegibilidade e as recomendações reais do treinador. O Bayern tinha 26 atletas elegíveis, OVR médio dos titulares 85,18 e formação 4-2-3-1. O Mirassol tinha 35 elegíveis, OVR médio 72,45 e formação 3-6-1.

Em 512 partidas, o Bayern teve **450 vitórias, 41 empates e 21 derrotas**. As médias foram 4,09 a 0,94 gol e 21,88 a 10,04 chances. Contra uma equipe de referência equivalente ao Bayern, foram 234 vitórias, 92 empates e 186 derrotas. O contraste pareado entre os saldos de gols foi **+2,93 gols por partida**, intervalo de 95% de +2,66 a +3,19. O resultado é uma observação deste recorte, que reúne diferenças de formação, atributos e estilo. A calibração de realismo é trabalho da TASK-035.

A semente `0000` produziu Bayern **3 × 1** Mirassol e repetiu os 308 eventos em uma segunda execução:

| Minuto | Clube | Autor | Assistência | Chance → chute |
|---:|---|---|---|---|
| 65 | Bayern | Joshua Kimmich | Sem assistência | 218 → 219 |
| 73 | Bayern | Jamal Musiala | Harry Kane | 246 → 247 |
| 80 | Mirassol | Gustavo Cazonatti | José Aldo | 276 → 277 |
| 90 | Bayern | Kingsley Coman | Joshua Kimmich | 306 → 307 |

O Bayern teve 18 chances, 15 finalizações e seis chutes no alvo. O Mirassol teve dez, oito e quatro. Cada goleiro fez três defesas. A posse contabilizada somou 3.078 e 2.322 segundos, respectivamente. [Dados do ensaio oficial](evidencias/TASK-029/catalogo-oficial.json)

Para repetir o diagnóstico com a base preparada no seu QA isolado, passe a porta, o identificador do cluster e o UUID de uma carreira descartável da mesma versão do catálogo a `node --import tsx backend/tests/manual/task029-official-match.ts <porta> <cluster> <saveId>`. O script confere o destino, o marcador e os papéis antes de consultar.


## Janela de processamento simultâneo

A partida do gestor pode ser calculada rapidamente e apresentada pelo cliente durante cerca de dez segundos. A arquitetura reserva essa janela para que o orquestrador futuro calcule os demais compromissos elegíveis e confirme os efeitos em paralelo. O processamento mundial deve terminar preferencialmente até o oitavo segundo. A rodada e a classificação devem usar a mesma visão durável, com objetivo de até 200 ms para abrir os resultados após o fim visual. O servidor é responsável pelo limite de revelação, inclusive nas consultas que poderiam antecipar o desfecho. [Arquitetura de produto e casos excepcionais](../decisoes/2026-12-29-task029-mundo-durante-a-partida.md)

A medição desta tarefa abrange somente o núcleo e as experiências locais de transporte. A confirmação mundial e a jornada real do navegador serão implementadas e medidas nas tarefas de integração. As fichas 032, 033, 065, 069, 071 e 075 foram atualizadas com os novos critérios.


## Desempenho do núcleo no PC T

O QA mediu 20 passagens por tamanho e modo, com preparação e aquecimento separados. Usou 26 escalações efetivas do catálogo oficial, ligadas a 15 países, e criou 1.663 tentativas independentes para carga extrema. A identidade de cada clube na carga é própria. A carga de 3.326 participantes é um cenário de estresse, sem afirmar que todos esses clubes jogam num mesmo dia.

| Partidas | Mediana serial completa | P95 | Pior |
|---:|---:|---:|---:|
| 1 | 1,24 ms | 1,37 ms | 2,15 ms |
| 10 | 10,98 ms | 11,83 ms | 12,16 ms |
| 50 | 53,90 ms | 57,42 ms | 61,33 ms |
| 100 | 74,15 ms | 110,68 ms | 137,72 ms |
| 250 | 157,25 ms | 170,26 ms | 170,61 ms |
| 500 | 323,25 ms | 399,91 ms | 402,29 ms |
| 1.000 | 661,78 ms | 772,09 ms | 809,32 ms |
| 1.663 | 1.464,05 ms | 1.564,60 ms | 1.568,42 ms |

No lote máximo, a vazão mediana foi de 1.136 partidas por segundo e o pico de RSS amostrado foi de 206,1 MiB. A decomposição em outra amostra registrou medianas de 1.028,55 ms para gerar eventos, 33,19 ms para consolidar estatísticas, 339,03 ms para codificar os fatos compactos e 327,57 ms para decodificar. Cada fase foi cronometrada separadamente. A soma dessas medianas corresponde a um ensaio distinto da tabela.

O p95 serial de 1.564,60 ms excede em 64,60 ms o orçamento isolado de 1.500 ms. Sobram aproximadamente 6.435 ms dentro do objetivo de oito segundos e 3.435 ms dentro do teto de fechamento se o restante do orçamento estiver livre. Em outra prova, quatro workers aquecidos com transporte completo ficaram em 808 ms de mediana e 848 ms na pior de cinco amostras. O transporte completo e o compacto reconstituíram os mesmos fatos. O modo compacto reduziu o tráfego de 86,66 para 16,16 MiB e tomou mais tempo quando todas as cronologias foram imediatamente reconstruídas. O modo integral mais rápido observou RSS de até 823 MiB.

Essas provas separam a alternativa de paralelizar CPU do custo futuro de preparação, gravação e publicação. A tentativa técnica e o relógio atual continuam em caminhos separados. O conjunto computável na janela está demonstrado em memória. A capacidade real deve ser aferida com a preparação dos 96 países, o PostgreSQL e o fluxo de rodada completo. [Matriz do QA](evidencias/TASK-029/QA-resultados.md) · [Transporte e pressão sobre o orçamento](evidencias/TASK-029/lote-transporte.md)

## Estado da primeira entrega, anterior às revisões R3 e R4

A TASK-029 está `PRONTA_PARA_REVISAO`, com aceite pessoal em aberto. A candidata `bc9ed1165a81fe101c32dee516784e538f254607` passou na CI #144 e recebeu parecer técnico sem bloqueio. A matriz registra o que foi reproduzido, corrigido e medido. A TASK-030 permanece `NAO_INICIADA`. [Validação e publicação](evidencias/TASK-029/validacao.md)
