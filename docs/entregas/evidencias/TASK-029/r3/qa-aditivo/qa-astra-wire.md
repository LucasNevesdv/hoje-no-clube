# QA · correção ASTRA-07 e ASTRA-08

A reprodução e a contraprova ocorreram no PostgreSQL 18.7 descartável da porta 55450, com marcador `futebas:task-004:test`, administrador de migração `futebas_migrator`, sem contas ou saves da aplicação. O resultado esportivo é gravado exclusivamente na projeção técnica `qa_task029_day`.

Nos dois casos, a ação cobriu o caminho do executor até a transação de publicação. A entrada adulterada elevou para 99 os gols do mandante somente no compacto, mantendo o resumo original.

| Oráculo | Reprodução no código de 022f210 | Contraprova |
| --- | --- | --- |
| Revisão, data e caixa | Revisão 2, 29/07/2027, saldo 1.000.063 centavos | Revisão 1, 28/07/2027, saldo 1.000.000 centavos |
| Área de preparação e leitor | 2 linhas preparadas, 2 resultados publicados e 4 linhas de classificação quando a releitura encontrou o erro | Zero linhas preparadas, publicadas ou de classificação |
| Partida do gestor como visitante | O consumidor só procurava o clube entre os mandantes e interrompia a prova | A cronologia do confronto visitante foi validada e os dois resultados foram confirmados |
| Prorrogação, pênaltis e decisão | Cobertura adicional da candidata | Copa válida com prorrogação 1×1, pênaltis 1×3, 396 eventos. Foram rejeitados o resumo de prorrogação, o de pênaltis e a estatística adulterados, além de vencedor alheio à fixture mesmo com resumo e cronologia concordando entre si. O pacote original foi confirmado. |

A fronteira de staging verifica o bloco inteiro antes do primeiro comando de escrita. Ela decodifica e descarta uma cronologia por vez, preserva os bytes recebidos e compara placares regulamentar e extra, pênaltis, decisão, contagem e estatísticas com o resumo responsável pelos efeitos. O relógio do gestor só registra disponibilidade depois dessa validação. Na leitura, a conferência byte a byte e a reconstrução permanecem como oráculos independentes.

Na saída dos workers, o consumidor tem a identidade, data e regulamento confirmados da fixture. Não recebe o elenco congelado que o worker usou. Nesse caminho aplica o decoder, a recontagem e a decisão do regulamento da fixture, sem refazer uma escalação só para reconstruir o contexto. No ensaio serial, que já possui a entrada congelada, o decoder recebe o `MatchInput` completo. A sonda não representa confirmação oficial da carreira.

Para reproduzir os dois achados e as contraprovas adicionais use o comando com as variáveis de conexão da projeção de QA configuradas.

~~~powershell
node --import tsx backend/tests/qa/match-simulation-r3-qa-publication.ts 55450 futebas_t029r3qa55450 wire-faults 0 0 C:/w/t029r3-runs/qa-astra-wire-green.json
~~~

## Custo da validação antes da escrita

Foram cinco pares alternados de `VALUES` e `UNNEST` em cada volume. O executor de quatro threads preparou e simulou os confrontos sintéticos. A validação ocorreu no consumidor QA antes do staging durável, com um gravador, LZ4 na coluna de payload e releitura auditada. Os mesmos bytes e fatos foram obtidos em ambos os métodos para cada semente.

| Partidas × método | Mediana até commit | Pior até commit | Mediana da validação | Pior validação | Até releitura integral |
| --- | ---: | ---: | ---: | ---: | ---: |
| 500 × UNNEST | 819,8 ms | 1.073,7 ms | 241,1 ms | 318,7 ms | 825,2–1.341,2 ms |
| 500 × VALUES | 732,7 ms | 893,8 ms | 236,6 ms | 311,3 ms | 826,8–1.202,6 ms |
| 1.663 × UNNEST | 2.058,9 ms | 2.497,4 ms | 775,4 ms | 908,6 ms | 2.546,8–3.502,8 ms |
| 1.663 × VALUES | 1.997,2 ms | 2.435,7 ms | 788,3 ms | 939,6 ms | 2.411,4–3.379,7 ms |

O grupo de 500 confirmou todos os pares abaixo de 1.500 ms. Os dez ensaios de estresse de 1.663 confrontos excederam o limite antes de incluir jornada diária ou navegador. O SQL final consumiu 53–80 ms nesse extremo. O maior RSS observado foi 918,6 MiB. A validação tem sobreposição parcial com o trabalho das outras threads, portanto subtrair sua duração do tempo total não prevê o resultado de movê-la para outro processo.

Na carreira oficial isolada de 31/07 → 01/08, os cinco pares de 10 partidas entre 20 clubes usaram 13 consultas de preparação e 6 de revalidação, incluindo a fronteira transacional. A primeira execução chegou ao commit em 241,8 ms. As nove seguintes levaram 61,7–75,5 ms. A validação anterior à escrita custou 3,2–5,8 ms e a leitura integral ficou entre 66,1 e 248,7 ms. A fonte 55458 permaneceu somente leitura. A jornada Chromium de data, caixa e próximo clique é medida em outro ensaio.

Os dados brutos estão em `qa-astra-wire-pareados.json` e `qa-astra-wire-oficial.json`. São do desenho conservador com decoder integral no consumidor e devem ser comparados separadamente de novas alternativas.

## Validação no worker e conferência na fronteira

O caminho com atestado mantém a validação integral no worker, com o `MatchInput` congelado, antes de transferir cada bloco. O consumidor pede à infraestrutura uma cópia exclusiva dos bytes autenticados. Confere a carreira, a data, as duas revisões, as fixtures, as versões, a semente e a identidade da tentativa antes de extrair as linhas do bloco. O SQL recebe apenas frações da cópia validada. O consumidor escolhe o caminho integral para objetos de origem sem atestado. O relógio de prontidão do gestor usa a conclusão da conferência e aceita a fixture de mandante ou visitante.

A prova cobriu alterações de bytes, versão, estatísticas, identidade, ordem e semente, além do uso em uma carreira/revisão distinta. Um clone com digest criado pelo chamador foi tratado como sem atestado e a cronologia inválida foi rejeitada. Um clone válido e as oito entregas da factory de teste seguiram pelo decoder integral. A falha injetada no último bloco manteve a publicação invisível até que a nova execução entregasse todos os resultados válidos.

~~~powershell
node --import tsx backend/tests/qa/match-simulation-r3-qa-publication.ts 55450 futebas_t029r3qa55450 witness-faults 0 0 C:/w/t029r3-runs/qa-astra-witness-green.json
~~~

### Cinco pares com o atestado habilitado

As duas cargas de estresse usaram quatro threads, um gravador, blocos de 64 e TOAST LZ4. As 340 entregas chegaram pelo caminho com atestado e tiveram paridade de bytes por identidade. O decoder pleno correu nas threads, com o elenco congelado. A coluna de validação nas threads soma seus tempos; essa soma inclui trabalho simultâneo.

| Partidas × método | Mediana até commit | Pior até commit | Validação nas threads, mediana da soma | Verificação no coordenador, mediana | Pior até reler e auditar |
| --- | ---: | ---: | ---: | ---: | ---: |
| 500 × UNNEST | 677,2 ms | 819,7 ms | 356,5 ms | 16,9 ms | 1.026,8 ms |
| 500 × VALUES | 614,9 ms | 643,3 ms | 351,0 ms | 14,9 ms | 918,6 ms |
| 1.663 × UNNEST | 2.027,7 ms | 2.048,6 ms | 1.095,3 ms | 60,7 ms | 2.700,0 ms |
| 1.663 × VALUES | 2.025,4 ms | 2.060,4 ms | 1.153,1 ms | 61,3 ms | 2.663,5 ms |

As dez execuções de 1.663 partidas sintéticas excederam 1.500 ms, com menor valor de 1.902,6 ms. O RSS máximo observado nos limites dos blocos foi 953 MiB. Este caminho inclui preparação de elenco, cálculo dos jogos, validação, transferência e gravação real no banco de QA. A jornada do calendário e o navegador têm relógios próprios.

Na agenda oficial de 10 jogos em 01/08, os cinco pares produziram 20 blocos atestados. O commit durável levou 66,4–240,2 ms, com primeira execução de 240,2 ms e pior aquecida de 80,1 ms. A releitura integral levou 72,5–247,3 ms. A verificação no coordenador custou 0,4–1,2 ms. O reader usou a sexta carreira de QA como fonte, em transação somente leitura. A conclusão foi aferida na projeção do cluster 55450.

Dados brutos em `qa-astra-witness-integridade.json`, `qa-astra-witness-pareados.json` e `qa-astra-witness-oficial.json`. As medições anteriores no mesmo relatório preservam o caminho conservador de comparação.

### Blocos de 32, reposição antes da entrega e dois gravadores

A montagem da entrada sintética e a seleção esportiva continuaram dentro do cronômetro. A construção redundante de elencos só para obter a identidade e a semente da tentativa foi retirada. No mesmo produto e banco, a comparação direta com a construção anterior preservou o digest em 10 e 33 confrontos para blocos de 16, 32 e 64, com ambos os gravadores SQL. A sonda de gravador lento registrou até dois blocos pendentes, sem novas submissões nos 125 ms de espera após a entrega.

O piloto de 1.663 comparou tamanhos 16, 32 e 64, um gravador em cada opção, e 32 com dois gravadores. Todo o corpus teve o mesmo digest e 506.784 eventos. Cada configuração teve um par, com UNNEST primeiro.

| Bloco × gravadores | UNNEST até o commit | VALUES até o commit |
| --- | ---: | ---: |
| 16 × 1 | 2.092,7 ms | 1.771,9 ms |
| 32 × 1 | 2.110,9 ms | 1.868,7 ms |
| 64 × 1 | 2.119,1 ms | 1.734,8 ms |
| 32 × 2 | 2.085,6 ms | 1.849,4 ms |

A qualificação escolheu 32 com dois gravadores pelo menor máximo observado no piloto. A diferença de 7,2 ms sobre 16 com um gravador é pequena e a amostra do piloto não estabelece superioridade estatística. A série qualificada usou cinco pares com ordem alternada, quatro threads e TOAST LZ4 na projeção de QA. Todas as 680 entregas seguiram pelo caminho atestado. Os dois gravadores mantiveram a durabilidade e a visibilidade atômica da rodada.

| Partidas × método | Mediana até commit | Melhor–pior até commit | Pior com releitura integral |
| --- | ---: | ---: | ---: |
| 500 × UNNEST | 558,6 ms | 533,2–832,2 ms | 1.056,3 ms |
| 500 × VALUES | 543,8 ms | 517,8–580,7 ms | 765,1 ms |
| 1.663 × UNNEST | 1.755,9 ms | 1.745,6–1.935,1 ms | 2.543,5 ms |
| 1.663 × VALUES | 1.733,3 ms | 1.718,3–1.744,2 ms | 2.507,4 ms |

Os dez ensaios de 500 ficaram abaixo de 1.500 ms até o commit. Os dez de 1.663 excederam esse valor, antes de incluir o calendário e o navegador. O RSS máximo observado nos limites dos blocos foi 931,4 MiB. O WAL em 1.663 variou de 11.679.792 a 11.735.224 bytes. A verificação no coordenador teve mediana de 72,7 ms em UNNEST e 72,1 ms em VALUES; o decoder integral nas threads somou 1.151,4 e 1.133,8 ms de mediana, respectivamente. Esses tempos de threads e de gravações paralelas são somas e podem se sobrepor.

Os quatro pilotos estão nos JSON `qa-configuracao-pilot-*.json`. Os cinco pares por volume estão em `qa-configuracao-pairs-32w2.json`.

~~~powershell
$env:FUTEBAS_QA_MATCH_TOAST='lz4'
$env:FUTEBAS_QA_MATCH_WRITERS='2'
node --import tsx backend/tests/qa/match-simulation-r3-qa-publication.ts 55450 futebas_t029r3qa55450 pipeline-world 500,1663 5 C:/w/t029r3-runs/qa-final-pairs-32w2.json 32
~~~

## ASTRA-09 · identidade do elenco e da semente

O QA reproduziu a terceira rodada da auditoria em PostgreSQL descartável 55450, no ponto entre a entrada de um bloco e suas instruções de escrita. Os ataques usaram confrontos sintéticos e deixaram a publicação fechada para observar separadamente a chegada ao staging.

| Caso adversarial | Em ae0e6de | Após a correção |
| --- | --- | --- |
| Clone sem atestado com atleta inventado e estatística recalculada | 1 linha de staging | Rejeitado, 0 linhas |
| Clone sem atestado com semente esperada diferente | 1 linha de staging | Rejeitado, 0 linhas |
| Worker genuíno recebeu elenco adulterado com mesma fixture, dia e tentativa | 1 linha de staging | Rejeitado, 0 linhas |
| Clone sem elenco congelado | 1 linha de staging | Rejeitado, 0 linhas |
| Clone sem semente esperada | 1 linha de staging | Rejeitado, 0 linhas |

O consumidor captura o binding antes do despacho, com mapas próprios e registros de elenco e escalações imutáveis. Em blocos atestados, compara a impressão canônica de data, origem, atletas e táticas dos participantes com a impressão do material realmente consumido pelo worker. Em blocos sem atestado, reconstrói a escalação autorizada, decodifica a cronologia nesse contexto e executa novamente a tentativa com a semente registrada. A gravação exige igualdade entre cronologia, resumo e replay autorizado. A ausência de contexto ou semente termina a operação antes da escrita.

O controle positivo do clone legítimo passou pelo replay e confirmou uma partida. A bateria de witness voltou a exercitar confirmação idempotente, recuperação, gestor visitante, desempate com prorrogação e pênaltis, interrupção e atraso de escrita. O ataque e a contraprova estão em `qa-astra-authority-red.json` e `qa-astra-authority-green.json`. O recorte de witness está em `qa-astra-authority-witness-green.json`. Os tempos dessas sondas não compõem a série de desempenho.

~~~powershell
node --import tsx backend/tests/qa/match-simulation-r3-qa-publication.ts 55450 futebas_t029r3qa55450 authority-faults 0 0 C:/w/t029r3-runs/qa-astra-authority-green.json
node --import tsx backend/tests/qa/match-simulation-r3-qa-publication.ts 55450 futebas_t029r3qa55450 witness-faults 0 0 C:/w/t029r3-runs/qa-astra-authority-witness-green.json
~~~

## ASTRA-11 · campos extras no envelope de versão

A sonda usou uma partida sintética, com fixture, identidade e semente corretas. O objeto `versions` recebeu elencos adulterados nos campos extras `home` e `away`, além de uma remoção no campo `changes`. Os atletas injetados tinham ocorrências marcadas por `qa-version-IMPOSTOR-`.

No fallback anterior, a simulação adulterada passou pela comparação e gravou 1 linha privada. Após a correção, o binding do consumidor e a montagem do `MatchInput` copiaram apenas `engineVersion` e `parametersVersion`. A contraprova enviou também o binding bruto, com os extras, diretamente ao consumidor. O pacote forjado foi rejeitado com 0 linhas preparadas e 0 publicadas.

O executor direto e o worker real receberam a mesma tentativa com extras e produziram bytes idênticos ao pacote limpo. Todos os atletas do evento pertenciam aos times congelados. Uma partida autorizada passou pela projeção, pelo commit e pela releitura. O recorte ASTRA-09 continuou rejeitando os cinco casos anteriores. Foram sondas funcionais no cluster isolado 55450.

Veja `qa-astra-version-red.json` e `qa-astra-version-green.json` para as contagens e os digests.

~~~powershell
node --import tsx backend/tests/qa/match-simulation-r3-qa-publication.ts 55450 futebas_t029r3qa55450 version-faults 0 0 C:/w/t029r3-runs/qa-astra-version-green.json
~~~

## Equivalência da projeção sintética com o leitor real

O corpus sintético passou a carregar a mesma projeção esportiva de `WorldMatchRosterPlayer`. Foram conferidos todos os valores que o leitor entrega, incluindo posição, atributos, condição, dados de contrato, prazo e tipo de vínculo. As partidas, os elencos, as escolhas esportivas e as sementes foram mantidos.

| Partidas | Atletas | Roster anterior serializado | Roster projetado serializado | Eventos idênticos |
| --- | ---: | ---: | ---: | ---: |
| 1 | 33 | 26.262 bytes | 19.995 bytes | 308 |
| 10 | 420 | 330.018 bytes | 252.113 bytes | 3.122 |
| 33 | 1.386 | 1.087.347 bytes | 830.621 bytes | 10.104 |

A contraprova usou o mesmo executor direto e as mesmas sementes para os dois formatos, com casos sem gestor, gestor mandante e gestor visitante. Os resumos e cada cronologia compacta coincidiam byte a byte. A série com 33 partidas preservou o digest `fcc3978c87b463e2c265937fee6a407d3d8ad2837607d4803e3aa3ef71e45db9` e reduziu os bytes serializados em 23,6%. Esta sonda mede volume em memória. A série anterior de PostgreSQL permanece registrada com o corpus usado na época.

## Qualificação do L2 na candidata publicada 07eca3f

Worktree com a revisão `07eca3f1e9c96e561dedf151cae41d2725ea0ed4`. A segunda medição integrou a projeção esportiva do elenco, a prova do elenco autorizado e as restrições de runtime corrigidas. Foram cinco pares alternados com blocos de 32, quatro threads, dois gravadores e compressão LZ4 exclusiva na coluna da projeção descartável. Os pares tiveram o mesmo digest entre estratégias de escrita.

| Confrontos × método | Mediana durável | Pior durável | Mediana da verificação no coordenador | Pior até releitura auditada |
| --- | ---: | ---: | ---: | ---: |
| 500 × UNNEST | 654,3 ms | 875,6 ms | 123,2 ms | 1.089,4 ms |
| 500 × VALUES | 628,9 ms | 674,8 ms | 120,8 ms | 910,9 ms |
| 1.663 × UNNEST | 1.978,0 ms | 2.089,5 ms | 422,7 ms | 2.746,6 ms |
| 1.663 × VALUES | 2.007,7 ms | 2.055,0 ms | 423,2 ms | 2.761,0 ms |

Em 500 jogos, os dez commits ficaram dentro de 1.500 ms. Em 1.663, os dez commits excederam esse valor, entre 1.914,0 e 2.089,5 ms. A carga de estresse entregou 680 blocos com atestado e zero pelo decoder no consumidor. O RSS máximo observado nos limites dos blocos foi 1.032,2 MiB e o WAL ficou entre 11.663.840 e 12.527.440 bytes para 1.663 partidas. Os tempos incluem execução, validação e gravação na projeção de QA. A ação no Chromium e o tempo do calendário têm medição separada.

No recorte oficial de 01/08/2027, foram cinco pares alternados com 10 confrontos entre 20 clubes. A revisão 699 da carreira em 31/07, a origem somente leitura 55458 e o catálogo oficial coincidiram com o ensaio anterior. A preparação executou 13 consultas e a revalidação executou 6. O commit foi de 255,1 ms na primeira execução e 73,0–89,2 ms nas seguintes. A releitura auditada levou 263,0 ms na primeira execução e 77,7–94,7 ms nas seguintes. Os 20 blocos oficiais passaram pelo caminho atestado.

A projeção foi gravada exclusivamente na instância QA 55450, com `fsync`, `synchronous_commit` e `full_page_writes` ativos. A conferência posterior encontrou zero contas, saves, escopos, resultados e publicações no banco de teste. A origem oficial operou somente em leitura. Os dados brutos estão em `qa-L2-07eca3f-pareado.json` e `qa-L2-07eca3f-oficial.json`.
