# Realismo e variabilidade do motor

Vigente para PC T e PC CASA. Ao alterar o motor, IA, escalação, tática, condição física, calendário, resultado, lote, contexto, progressão ou consequências, o responsável pela entrega executa as provas afetadas. Em outros motores, adapte a unidade observada ao contrato. Uma regra determinística deve continuar determinística e preservar os sorteios das partidas independentes.

## Perguntas do jogador

Com dois times iguais em campo neutro, trocar de lado deve preservar as chances. Um time melhor pode perder. Um mesmo atacante pode decidir dois jogos seguidos e dois placares de 2 × 1 consecutivos são válidos. Atribua os resultados a chances, chutes e defesas. É proibido sortear primeiro o placar, limitar goleadas ou corrigir sequências fazendo novo sorteio. Para XI uniformes 85 × 35 em campo neutro, os percentuais mencionados por Lucas foram ilustrativos. A aprovação considera a vantagem do favorito, as oportunidades reais de vitória do clube inferior e a resposta a melhorias de elenco e escolhas do treinador. Publique as frequências que o motor produziu com incerteza.

## Antes de ajustar parâmetros

1. Fixe SHA, versões do motor e parâmetros, catálogo, regras, escalações, táticas, mando e contexto. Declare hipóteses causais por estágio, dimensão mínima relevante, faixas confirmatórias e comparações múltiplas antes de ver a candidata. Guarde uma família independente para confirmação. Ajustar após a confirmação exige nova família.
2. Distinga uma tentativa congelada, uma tentativa independente de laboratório e outro encontro oficial. Verifique no caminho do produto que uma nova identidade ganha semente própria e que retry, reload, queda e retomada preservam a anterior. Congele também dados e versões. Compare fatos comuns entre cronologia, agregado e lote em ordens diferentes, concorrentes e após reinício.
3. Altere apenas uma exposição por comparação pareada. Inclua marcação, passe, criação, finalização, goleiro, posição, formação, treinador, estilo, postura, ritmo, mando, minuto e placar parcial. Cruze ataque e goleiro, exposição e postura, favorito e mando. Classifique fatores como diretos, mediados ou aguardando integração. Fadiga, moral, crise interna, viagens e rivalidade exigem caminho demonstrável do estado até a oportunidade ou consequência. Preserve histórico legítimo quando ele altera um desses estados.
4. Valide que o histórico de resultados, por si só, não altera a próxima tentativa congelada. Injete antes dela vitórias do favorito, zebras, empates e 2 × 1 repetidos. Compare a mesma entrada e semente nas ordens direta, invertida e concorrente.

## Rodada de fechamento

O comando `npm run qa:match:realism -- --profile full --corpus <arquivo-de-perfis-oficiais> --out <diretório>` requer Node e dependências fixadas. O corpus é o export de perfis do catálogo usado em QA da TASK-029, identificado por hash. Confira sua origem e data no manifesto. Para desenvolvimento use `--profile quick`. A prova confirmatória do 85 × 35 usa `--profile confirmation` e dispensa o arquivo de catálogo. Cada execução escreve JSON por cenário e um manifesto. Separe as janelas de CPU de medições do clique. Resultados do motor isolado têm seu próprio relógio.

Execute 4 blocos de pelo menos 2.500 jogos por configuração central. Inclua 70 × 70 neutro, ambos os mandos, 75 × 70, 80 × 65 invertido, 85 × 35 neutro, Bayern × Mirassol com os três mandos, dois pares oficiais próximos e dois desiguais de países distintos com escolha prévia. Estratifique liga, mata-mata, ida, volta em desvantagem, prorrogação e disputa de pênaltis. Amplie a amostra para 100 mil ou mais quando necessário para medir uma cauda. Identifique eventos raros por semente e conserve a narrativa dos primeiros dez jogos predefinidos, equilibrados e desiguais, inclusive repetições.

- **Placar e sequência.** Registre denominador, V/E/D, gols por lado, criações, finalizações, conversões, defesas, distribuição por período, placares distintos, dez mais frequentes, moda, entropia e número efetivo. Compare repetição observada com a previsão de independência, proporção de trocas, matriz de transição, tamanhos de série e autocorrelação em 1, 2, 3, 5 e 10 jogos. Informe a chance de dez vitórias do favorito, dez zebras, dez placares idênticos e dez goleadas. Para uma janela fixa e probabilidade constante, use p elevado a dez. Para ao menos uma série entre N, use recorrência ou simule sequências inteiras. Diferencie estimativa e observação.
- **Goleadas.** Separe placar exato, qualquer lado, margem e total. Exiba 0 × 0, 1 × 0, 2 × 1, 4 × 0, 5 × 0, 6 × 0, 7 × 0, 8 × 0, 10 × 0 e 20 × 0. Registre margens de 4, 6, 8, 10, 15 e 20, maior margem e maior total. Releia cronologias dos extremos e de controles. Examine tempo entre lances, progressão, chance, alvo, defesa, goleiro, saturação e realimentação do placar.
- **Atletas.** Reconcile cada gol com o chute e a ocorrência ativa. Separe cobranças de desempate. Calcule exposição em minutos, gols por 90, participação, finalizações e conversão, diversidade por função e por posição, dois/três gols, concentração dos três maiores, índice de Herfindahl e seu inverso. Teste homônimos, troca de IDs e ordem dos arrays, posições espelhadas e finalização isolada mantendo a criação. Marque razões sem denominador como inaplicáveis.
- **Incerteza.** Relate contagens e Wilson 95% para proporções. Quando não houver observação em N tentativas homogêneas, limite unilateral de 95% igual a 1 − 0,05^(1/N). Para braços pareados, reamostre pares de jogos inteiros. Para ligas, considere a dependência por clube e temporada. Mostre efeitos em pontos percentuais ou por partida e uma medida de incerteza. Toda mudança de limite após observação fica documentada e exige confirmação reservada.
- **Referência externa.** Fixe origem, edição e exclusões. Compare ligas e confrontos por equilíbrio estimado com informação anterior ao jogo, mando e período. Separe uma mistura histórica da probabilidade de um duelo sintético. Informe o limite quando faltar uma fonte comparável.

## Prova de que os testes detectam defeitos

Use adaptadores isolados de teste para repetir a semente, alternar vencedores rigidamente, impedir a repetição de 2 × 1, ignorar/duplicar força ou mando, concentrar todos os gols no primeiro atacante, atribuir chute a jogador ausente, adulterar o agregado, somar disputa final ao placar e truncar/amplificar goleadas. Registre o motivo detectado, a magnitude dos desvios, a sensibilidade e falsos positivos em séries legítimas. O produto jamais recebe condicionais para reconhecer o cenário de teste.

## Gatilhos de disciplina e saúde

Na TASK-029, uma saída injetada verifica coerência de campo. Amarelos, vermelhos e contusões naturais **aguardam geração da TASK-030**. Na primeira candidata que os gerar, ative todos os testes correspondentes. Registre separadamente fato natural observado, natural ausente na amostra, apenas injetado e recurso ausente.

- Amarelos por atleta, equipe, jogo, posição, minuto e 90 minutos de exposição. Reconciliar origem e idempotência. Diferenciar expulsão direta e segundo amarelo, sem duplicar o afastamento. Testar três amarelos ou um vermelho pela mesma competição, combinações D01, cumprimento na liga/copa correta, última rodada e virada de temporada.
- Lesões por mil horas-jogador, tempo ao evento, retirada, atendimento sem saída, gravidade, indisponibilidade, fisioterapia e reincidência conforme suporte real. Parear descanso e sobrecarga, calendário espaçado e congestionado. Separar risco e duração, verificar substituição e goleiro reassumido.
- Conferir consequências na escalação real da competição seguinte, cache, recuperação, modo gestor, IA e retry. Incluir controles negativos de cartão duplicado, lesionado sem exposição, expulso marcando, punição em competição errada e risco indiferente à carga. A TASK-035 aplica a bateria completa por temporadas com dados comparáveis.

## Publicação e revisão

O relatório inclui SHA executado, manifesto, denominadores, extremos, controles, limitações e exemplos consecutivos. O revisor usa outro checkout do SHA publicado, outro confronto e sementes próprias, refaz pelo menos três indicadores a partir dos fatos e procura padrões estruturais. Investigue desvios materiais inexplicados antes de liberar. Documente a tarefa proprietária e o gatilho de toda prova que depender de funcionalidade futura.

