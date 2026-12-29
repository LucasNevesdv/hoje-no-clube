# TASK-029 · Núcleo probabilístico da partida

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
