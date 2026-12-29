# TASK-029 | Medição serial com perfis oficiais

No lote extremo de 1.663 partidas, a saída completa levou **1.464,05 ms na mediana, 1.564,60 ms no p95 e 1.568,42 ms na pior execução**. O p95 excedeu isoladamente os 1.500 ms de um dia comum em 64,60 ms. A mesma passagem de p95 deixou 6.435,40 ms na referência de oito segundos, antes das etapas da futura jornada integrada. O modo completo preservou 528.046 eventos por lote.

## Ambiente, amostra e método

- PC T, Windows, AMD Ryzen 5 5600GT, Node v26.14.0, código de produto `5688e80`. Período local de 09:38:59,369 a 09:42:55,933. O processo foi reservado para a prova. O recorte PostgreSQL independente de Sol às 09:41:27 sobrepôs 3,82 s. A amostra tem horários do processo e não permite atribuir essa interferência a um lote específico. O p95 e o pior do lote máximo completo ficaram a 3,82 ms um do outro, em observações distintas.
- 26 clubes reais em 13 confrontos representativos, com diferenças de força e formações, provenientes da versão oficial `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`, referência em `2027-08-01`. O recorte replica perfis e alterna confrontos e mando sob 3.326 identidades sintéticas. É uma carga de CPU para 1.663 jogos independentes, sem adiantar partidas do calendário real.
- Corpus e tentativas pré-carregados em 35,98 ms. RSS de 70,26 para 95,77 MiB nessa etapa. Primeira partida a frio com 308 eventos, entregue em 7,17 ms. Aquecimento separado de 100 partidas por modo. Vinte passagens por tamanho e modo, total de 480 lotes medidos e 214.440 jogos válidos, além do aquecimento e das provas de fases e serialização.
- RSS e heap são amostrados no loop a cada 32 resultados, no início e no fim. CPU é do processo incluindo trabalho auxiliar do Node. O percentual divide o tempo de CPU pela duração de parede e pode exceder 100% de um núcleo. As primeiras medições ficam limitadas pela granularidade do contador do Windows.

## Saída completa em série

| Jogos | Mediana / p95 / pior (ms) | Média por jogo (ms) | CPU média por lote (ms) | Jogos/s na mediana | Pico RSS (MiB) |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1,24 / 1,37 / 2,15 | 1,257 | 2,35 | 809 | 179,4 |
| 10 | 10,98 / 11,83 / 12,16 | 1,068 | 12,50 | 910 | 179,0 |
| 50 | 53,90 / 57,42 / 61,33 | 1,055 | 64,85 | 928 | 180,6 |
| 100 | 74,15 / 110,68 / 137,72 | 0,807 | 98,45 | 1.349 | 183,1 |
| 250 | 157,25 / 170,26 / 170,61 | 0,636 | 199,20 | 1.590 | 191,0 |
| 500 | 323,25 / 399,91 / 402,29 | 0,680 | 426,50 | 1.547 | 196,0 |
| 1.000 | 661,78 / 772,09 / 809,32 | 0,679 | 861,75 | 1.511 | 203,1 |
| 1.663 | 1.464,05 / 1.564,60 / 1.568,42 | 0,829 | 1.675,05 | 1.136 | 206,1 |

Em 1.663 partidas completas, o p95 de primeira entrega foi de 1,15 ms, CPU mediana de 121,1% de um núcleo e pico de heap de 104,5 MiB. O RSS cresceu 9,5 MiB entre o começo da primeira e o fim da vigésima passagem do grupo. Em todos os modos, resultados foram consumidos um a um, com RSS de pico de até 209,5 MiB. São observações de 20 lotes consecutivos, sem garantia de memória de um processo durável.

## Formatos, geração e consolidação

| 1.663 jogos | Mediana / p95 / pior (ms) | Jogos/s na mediana | Pico RSS (MiB) | JSON (bytes) | Serialização mediana (ms) |
| --- | ---: | ---: | ---: | ---: | ---: |
| Cronologia completa | 1.464,05 / 1.564,60 / 1.568,42 | 1.136 | 206,1 | 90.868.327 | 180,61 |
| Compacto reversível | 1.516,18 / 1.950,00 / 2.238,80 | 1.097 | 209,5 | 16.942.790 | 95,24 |
| Resumo de consulta | 1.083,70 / 1.292,52 / 1.308,32 | 1.535 | 207,3 | 1.047.844 | 5,55 |

A geração de eventos no lote máximo teve mediana de 1.028,55 ms em cinco passagens separadas. A consolidação teve mediana de 33,19 ms, a codificação reversível 339,03 ms e a decodificação 327,57 ms. As medianas de fases e a mediana fim a fim de cálculo vieram de amostras distintas. O compacto reduziu o tamanho JSON em 81,35% comparado à cronologia completa, com custo de CPU para converter os fatos. O resumo de consulta é mais curto porque omite a cronologia.

No corpus oficial, 100 partidas tiveram igualdade estrutural entre a execução individual, a execução em lote e a ordem inversa por identidade. As 100 também reconstruíram a cronologia exata a partir do compacto e conservaram placar e estatísticas no resumo. Em fixtures controladas, a ida e a volta do formato JSON mantiveram troca, retirada, goleiro ausente, dois períodos adicionais, pênaltis e decisão da copa. A retenção para minutos de participação depende do vínculo com a escalação inicial congelada.

## Margens e fronteira de integração

- No p95 do lote máximo completo, a margem de cálculo isolado foi −64,60 ms frente a 1.500 ms, +3.435,40 ms frente a 5.000 ms e +6.435,40 ms frente a oito segundos. Uma soma hipotética com 711,3 ms de dia comum e 4.607,6 ms de fechamento observados na R3 daria −775,90 ms e −1.172,20 ms de margem, respectivamente. São medições separadas.
- As provas com quatro workers preaqucidos e transferência real devolveram o mesmo digest esportivo. A saída completa com transferência medida no processo pai ficou em cerca de 808 ms de mediana e 848 ms na maior observação, com custo adicional de memória. Essa é a alternativa de CPU medida para o lote extremo. [Transporte de resultados](lote-transporte.md)
- A janela de oito segundos comporta o cálculo isolado nas amostras medidas. Elegibilidade de calendário, autorização do save, confirmação transacional em lote, publicação de tabelas, entrega ao navegador e a meta de 200 ms após a apresentação ainda precisam da jornada integrada das TASK-032 e TASK-033. Nenhum resultado desses módulos foi incluído na medição.

## Reprodução

Capture os perfis do catálogo oficial preparado com o leitor versionado `backend/tests/manual/task029-official-corpus.ts`, em conexão de teste e transação somente leitura. Forneça o JSON UTF-8 sem BOM ao benchmark.

```powershell
node --expose-gc --import tsx backend/tests/qa/match-simulation-qa-world-benchmark.ts "<arquivo-de-perfis-oficiais.json>"
```

[Amostras e medições de todos os tamanhos](QA-lote-oficial-serial.json) · [Protocolo do lote](QA-lote-protocolo.md)