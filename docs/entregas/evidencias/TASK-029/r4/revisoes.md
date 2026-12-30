# TASK-029 R4 — engenharia, desenvolvimento, QA e Astra

## Engenharia

No baseline R3 a soma das etapas de folha e de criação dos candidatos não explica sozinha todo o excesso. A engenharia verificou o caminho desde o clique e a fila durável até a transação e a releitura da central. Identificou a duração mínima dos contratos originais dos clubes da IA, a diferença entre a data do vencimento e a data de posse e os casos em que arredondar uma soma mensal mudaria o total. Propôs preservar a prorrata individual e excluir integralmente os casos sem equivalência demonstrada. Recontou a referência OpenFootball, inclusive o descarte da temporada italiana incompleta.

## Desenvolvimento e coordenação

A candidatura C1 agrega a folha elegível durante a recorrência. C2 limita a projeção dos contratos ao horizonte em que as datas comprovam equivalência. C3 evita construir fatos intermediários que seriam removidos na compactação e termina a seleção de pagadores assim que o lote está completo. O trabalhador passou a receber sinal do PostgreSQL confirmado no commit, mantendo a leitura da fila durável em caso de perda da notificação. O teste em dois clientes confirmou que o rollback não entrega o sinal.

A tentativa de enviar a folha consolidada por COPY foi retirada em `8a701d7`. No único piloto frio o clique levou 2.448,6 ms. A escrita dos lançamentos da IA levou 322,1 ms, contra 315,9 ms na primeira passagem da C3. Um par não identifica o efeito causal e não justificava manter a mudança.

## QA

A referência foi registrada antes do patch. Cinco carreiras por braço, 3.326 clubes cada, começaram com digest idêntico. O oráculo SQL reconstruiu saldos e movimentos do gestor, débitos, créditos e obrigações da IA e conferiu as origens e o outbox. R3, C1 e C3 coincidiram em cada carreira de julho. A suíte negativa esportiva acusou 11 controles adulterados e aceitou 5 legítimos. Os controles incluem placar repetido, autoria de gol e cobranças de desempate.

## Pareceres intermediários do GPT-6.3 Astra

No checkout independente e limpo de `2670bd6e49d4b20f0c0543700abc36df596da946`, Astra comparou 3.480 escolhas nas fronteiras do sorteio, três faixas de campo, conjuntos com seis a dez jogadores de linha e exclusão de cada possível passador. Todas mantiveram a escolha e consumiram um sorteio. Subtrair o peso do passador do total mudaria a soma em 39 exclusões, razão para manter a ordem original de adição. O replay completo de 768 partidas contra `ee1106c` coincidiu em 237.686 eventos, inclusive 19 prorrogações e oito disputas de pênaltis. O digest SHA-256 foi `a2c9e717b1c823bf384b0e14010ab09d0fa1912c34c583f260daea71b5e1816c`. [Experimento e tempos isolados](realismo/escolha-por-faixa.json)

O revisor utilizou checkout próprio e registrou, antes das execuções, o compromisso da raiz independente de sementes `0ed2a32abb74ec81c57f43e696fefe921589e3a03b92bef814bcead7e3d2d533`.

- No SHA `49c5f53`, executou 7.500 jogos em seis braços de 1.250. No 68 × 68 neutro obteve 483 vitórias de A, 327 empates e 440 vitórias de B. No 83 × 39 em campo neutro foram 1.125, 95 e 30. Baixar apenas a finalização do favorito de 83 a 30 alterou a contagem para 805, 315 e 130. Recalculou repetições adjacentes, margens de seis gols ou mais e concentração dos autores a partir dos fatos. O maior 10 × 0 inspecionado teve 16 contra 5 chutes, com goleiros presentes.
- Para C1, verificou 13.304 termos em fevereiro bissexto, prorrata diária, homônimos, mudança de posse e origem histórica. Os 6.653 inputs e a soma independente dos 3.326 clubes por categoria coincidiram com a R3.
- No SHA `bf14e1d`, verificou C2 em 120 cenários com adaptador de linhas. Comparou quedas após validação e antes do SQL, troca da revisão e lesão antes da entrega em um ensaio com 64 jogos. O bloco obsoleto foi recusado e a recomputação bateu com o cache válido. Em C3 os 96 cenários de 15 a 103 pagadores, incluindo recebimentos interclubes, mantiveram a ordem e os saldos. São provas complementares à comparação no PostgreSQL e no navegador.
- O revisor identificou a orientação incorreta da comparação do mando invertido, a falta de correção simultânea e de controles negativos, uma verificação que recusava exatamente 10.000 jogos e um minuto de exposição atribuído ao reserva no lado errado da substituição. As correções estão em `8e7ca52`, `0adf4b5`, `e5eb211` e `fcdeb32`. A CI também detectou um teste histórico que aplicava à V3 sementes escolhidas para a V2. O commit `76f1df9` preserva o controle histórico e acrescenta uma série dirigida para a V3; esse teste demonstra possibilidade, não frequência.
- O revisor confirmou o estouro nas cinco passagens de C3. Nenhum desses pareceres concede aprovação técnica do conjunto.

Em `8d36f59c69537dbd9992201b7d36cb1ea361fe32`, Astra executou nove sondas em checkout independente. Seis recusaram a publica??o antes da escrita, incluindo altera??o de um descendente de um pai congelado, troca de mapa, pedido ou semente, elenco diferente na mesma tentativa e troca de -0 por 0. Tr?s casos leg?timos passaram pela refer?ncia capturada, pelo digest de conte?do ou pelo replay. O QA tamb?m executou as tr?s provas na proje??o isolada PostgreSQL. [Autoriza??o](finance/8d-authority-faults.json) ? [Vers?es](finance/8d-version-faults.json) ? [Resultados do worker](finance/8d-witness-faults.json)

Em `f0d82480a9d466da86ea8d9f4770079188e2b2b5`, o Astra comparou 288 cenários nas 24 formações com a implementação anterior, cálculo direto e cache aquecido. Titulares, banco, ordem e tática coincidiram nas 288 comparações. A amostra incluiu identificadores empatados na ordenação linguística, posições repetidas, ratings distintos, alteração de condição, atletas indisponíveis, elenco curto e goleiro ausente. Houve 285 invalidações e 102.474 reutilizações posicionais. [Quatro pares de 1.663 partidas medidos pela coordenação](realismo/escalacao-reservas-equivalencias.json)
