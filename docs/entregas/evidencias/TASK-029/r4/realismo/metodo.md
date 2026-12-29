# TASK-029 R4 — método e primeiras medições no PC T

Lucas esclareceu que 93/4,5/2,5 era um exemplo. Nenhuma dessas proporções é um critério de aprovação, uma probabilidade aplicada pelo motor ou um limite imposto às sequências. A pergunta é se o clube fraco consegue vencer pelos lances e se as escolhas do treinador mudam suas oportunidades.

## Desenho

A linha de base usa a versão 2 no intervalo de índices 350000–359999. O desenvolvimento usa 610000–619999. A matriz pareada usa 750000–759999. O QA reservou 970000–979999 para a confirmação. O código da fixture gera uma semente independente de 128 bits para cada índice. Usar o mesmo índice em braços diferentes conserva o pareamento. A nova tentativa de jogo recebe sua semente do adaptador de produção e conserva entrada, versão e semente no recibo.

Antes da candidata, a engenharia identificou que o mesmo desnível de atributos entra na disputa de posse, progressão, criação, qualidade da chance, finalização no alvo e defesa. A V3 mantém os coeficientes dos lances e a contribuição absoluta da finalização à precisão, mas reduz o retorno marginal da diferença de habilidade aplicada sucessivamente. O parâmetro geral de atenuação mudou de 0,30 para 0,15 em novas tentativas. Entre os pilotos, 0,12 produziu 8.855 vitórias do favorito e 295 da zebra em 10.000. A candidata usa uma atenuação intermediária para preservar maior separação entre os níveis. O treino precedeu a confirmação. Replay e recebimento de uma tentativa existente continuam usando a versão registrada.

| Comparação pareada em 90 minutos, campo neutro | Vitórias do clube inferior | Empates | Vitórias do favorito | Finalizações do inferior por jogo |
| --- | ---: | ---: | ---: | ---: |
| Força 35 contra 85, ambos equilibrados | 166 | 625 | 9.209 | 5,42 |
| Mesmo clube de força 35 com contra-ataque | 280 | 822 | 8.898 | 5,52 |
| Força 55 contra 85 | 361 | 872 | 8.767 | 5,84 |
| Força 70 contra 85 | 828 | 1.421 | 7.751 | 6,53 |
| Mirassol contra Bayern, perfis oficiais | 1.796 | 1.830 | 6.374 | 8,09 |

Cada linha contém 10.000 jogos. Os três níveis de força são intervenções controladas no elenco sintético. O crescimento de um clube durante várias temporadas tem outras causas e depende de testes de carreira posteriores. O resultado do contra-ataque vale para os elencos e o oponente testados.

Na família reservada de 10.000 jogos 85 × 35, o clube inferior venceu 184 (1,84%), empatou 578 (5,78%) e perdeu 9.238 (92,38%). Na matriz principal 85 × 35, houve 537 resultados de 6 × 0 a favor do favorito e 20 margens de dez ou mais. Na reprodução da referência externa com V2 foram 1.367 e 290, respectivamente. A diferença é coerente com uma atenuação que age em várias etapas do mesmo lance. Os JSON preservam placares, gols por autor, índices dos extremos, estatísticas por período e cronologia das principais chances em dez jogos consecutivos.

## Mapa das influências

| Entrada | Transformação verificável | Observação |
| --- | --- | --- |
| Atributos e posição | `activePlayer` em `profiles.ts` aplica os atributos da ocorrência, adaptação à posição e fallback explícito de overall | Passe e controle sustentam a construção, marcação contesta progressão, movimento facilita chances, finalização e goleiro influenciam o destino do chute. |
| XI, funções e formação | `teamProfile` agrega controle e cobertura por setor. `laneFit` pesa posição e faixa na escolha do participante. | Compare autores e regiões além do placar. Com onze atletas uniformes, duas formações podem produzir placares idênticos mesmo com receptores diferentes. |
| Treinador e estratégia | `compatibility` interpreta o estilo do catálogo; `coachExecution` entra na progressão. Estilo afeta retenção, transmissão, transição, abertura e exposição. | Trocar apenas o estilo do inferior alterou suas chances. Em outros recortes o efeito líquido pode mudar de direção. |
| Mando, ritmo, postura, minuto e placar | `playPossession` aplica o mando à posse e à progressão. O ritmo altera a divisão do minuto; `effectiveAttack` usa placar do jogo ou agregado e urgência temporal. | Separar classificação, 90 minutos e pênaltis. Atacar mais também oferece espaço ao oponente. |
| Elegibilidade, mudanças e goleiro | A leitura do elenco exclui indisponíveis antes do cache. Uma retirada injetada muda os jogadores ativos e exige recompor o goleiro quando necessário. | A geração natural de disciplina, fadiga e lesões aguarda a TASK-030. Substituição automática é da TASK-031. |
| Moral, rivalidade, importância, viagens, crise, redes sociais e sequência | Não há esses campos em `MatchInput` da 029. | Medir quando o módulo responsável entregar estado ao núcleo. Um resultado anterior isolado não entra como compensação no lance seguinte. |

## Reprodução

Use Node e npm fixados e o worktree do SHA que consta no manifesto. O export de perfis é local, em modo somente leitura, a partir do catálogo oficial. No PowerShell, para gerar UTF-8 sem BOM, escreva a saída de `node --import tsx backend/tests/manual/task029-official-corpus.ts <porta-QA> <id-cluster> <id-save-QA>` com `[IO.File]::WriteAllText`. O script verifica porta, sistema, papel e catálogo.

```powershell
npm run qa:match:realism -- --profile reference --version 2 --corpus C:/w/t029-runs/perfis-oficiais.local.json --out test-results/realismo/referencia
npm run qa:match:realism -- --profile full --corpus C:/w/t029-runs/perfis-oficiais.local.json --out test-results/realismo/matriz
npm run qa:match:realism -- --profile confirmation --out test-results/realismo/confirmacao
npm run qa:match:realism -- --profile confirmation --version 3 --start 1010000 --n 100000 --out test-results/realismo/cauda-100mil
node scripts/realism/historical.mjs C:/w/t029r4-football
```

O último comando exige a revisão OpenFootball `d2e7f3a19cc33c927bc094a6206e6251475cfa20`. Verificamos 24 edições completas e excluímos a edição italiana incompleta. Os 8.602 resultados das ligas contêm 29 placares de 6 × 0 em qualquer sentido e zero margens de dez. O arquivo histórico estratifica por estimativa de força anterior à partida. Essa mistura de equipes mede outro universo que o duelo sintético de XI uniformes. [Referência fixada](https://github.com/openfootball/football.json/tree/d2e7f3a19cc33c927bc094a6206e6251475cfa20)
