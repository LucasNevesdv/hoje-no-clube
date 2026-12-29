# TASK-029 R3 · Resultado agregado dos clubes da IA

Lucas pediu que apenas a partida do clube controlado tenha cronologia detalhada. A execução diária entrega aos demais jogos um pacote agregado com placar, autores dos gols e os atletas envolvidos em cartões e lesões. Partidas de copa carregam ainda o placar da prorrogação e do desempate e a decisão esportiva. Cobranças da disputa de pênaltis não contam como gols dos atletas.

Os dois caminhos usam a mesma entrada, semente, seleção de atletas, probabilidades e sequência de sorteios. Ao emitir um fato, o modo integral conserva os dados cronológicos. O modo agregado conserva somente os fatos pertinentes e evita criar a lista de eventos minuto a minuto. A TASK-029 ainda não produz cartões e lesões. O contrato já reserva os campos correspondentes e a geração desses fatos pertence à TASK-030.

O modo normal do executor separa a partida do gestor das demais, inclusive quando o gestor joga como visitante. O agregado tem versão própria de formato e zero fatos é um resultado válido para um 0 × 0 sem incidentes. O atestado do worker vincula formato, bytes, resumo, elenco, semente, confronto, data e revisão. Quando o atestado não acompanha o bloco, a projeção técnica repete o cálculo com a entrada autorizada antes de permitir persistência.

A prova usa um schema próprio de QA para resultados mistos. O formato autorizado é associado a cada confronto na preparação e conferido pela chave estrangeira na escrita. O leitor só consulta resultados depois do commit da rodada. A prova de replay exerce confirmação repetida, exposição parcial, formatos trocados e adulteração de autores e de fatos. Os recibos V1 e o formato de cronologia do gestor preservam as regras anteriores.

No piloto com os mesmos elencos e sementes, os digests esportivos coincidiram entre os formatos. Para 500 jogos sem gestor, foram 4.522.702 bytes com cronologia e 171.706 bytes agregados. Para 1.663 jogos, foram 15.158.304 e 581.307 bytes, redução de 96,2%. Os cronômetros do piloto dividiram o PC T com testes funcionais. As amostras comparáveis de desempenho integrado são registradas em separado. [Agregado](piloto-agregado.json) · [Cronologia de controle](piloto-cronologia-controle.json)

Na comparação de controle com 26 perfis oficiais reaproveitados, o ensaio serial verificou a paridade integral de cronologia, estatísticas e placar dos primeiros cem confrontos. A prova de transporte dos 1.663 confrontos verificou o digest de cada resultado. Com quatro workers, a mediana do compacto transferido e reconstruído no consumidor foi de 2.109,8 ms, ante 1.429,0 ms para a saída integral serializada e 1.100,6 ms para o resumo de referência sem fatos individuais. Este ensaio começou com as entradas montadas e mede formas de retorno do núcleo, sem escrita, dia corrente ou interface. Rodaram também verificações funcionais separadas no PC T. [Núcleo e 26 perfis](corpus-26-perfis-6d94075.json) · [Transporte](transportes-26-perfis-controle.json)

Em `92d34d7`, no Chromium isolado de outras suítes ou medições, a virada com os dez jogos de IA da agenda nativa levou 391,4–647,5 ms no mesmo clique. O dia comum sem partidas levou 302,6–560,0 ms. O fechamento sob a sobreposição contrafactual levou 2.514,5–3.058,5 ms e excedeu 1.500 ms nas cinco passagens. A parte esportiva chegou em até 1.041 ms. O monitor não encontrou HTTP 5xx, e os 15 avanços foram confirmados em PostgreSQL. Na última passagem da virada, os dois blocos gravaram dez agregados que somaram 2.127 bytes e 33 gols, com zero cronologias. O resultado público da partida continua reservado à integração do jogo. [Amostras e fases do clique](avanco-combinado-92d34d7.json) · [Amostra com carga funcional concorrente](avanco-combinado-92d34d7-concorrente.json)

Na projeção integrada, com quatro workers, 32 jogos por bloco, até dois gravadores e LZ4, o QA alternou `UNNEST` e `VALUES` em cinco pares por tamanho e formato. Os dois formatos usaram os mesmos confrontos sintéticos e sementes. A comparação por resultado em memória usou placar, decisão, autores e fatos agregados.

| Jogos | Cronologia até commit, mediana / pior | Agregado até commit, mediana / pior | Agregado acima de 1.500 ms |
| --- | ---: | ---: | ---: |
| 500 | 602,4 / 874,7 ms | 451,5 / 657,4 ms | 0/10 |
| 1.663 | 2.070,2 / 2.350,6 ms | 1.398,6 / 1.567,3 ms | 2/10 |

Em 1.663 jogos, o agregado chegou a **1.616,9 ms** na pior passagem até commit e releitura. Os dez jogos nativos levaram 235,4 ms até o primeiro commit a frio e chegaram a 239,0 ms até a releitura nessa mesma passagem. O cronômetro de estresse não inclui o calendário, a rede ou a interface. [Agregados](../qa-aditivo/qa-L2-92d34d7-final-aggregate.json) · [Controle integral](../qa-aditivo/qa-L2-92d34d7-final-timeline.json) · [Dez jogos nativos](../qa-aditivo/qa-L2-92d34d7-final-oficial.json)

No ensaio sintético de 1.663, a mediana até o commit caiu 32,45%. A mediana de dados gravados foi de 14.534.465 para 351.930 bytes e a de WAL foi de 12.188.344 para 4.672.176 bytes. A verificação canônica independente comparou 10.815 partidas e 34.629 gols sem divergência. As contagens de cartões e lesões permaneceram em zero nesta versão.

### Reutilização dos pesos no motor

A revisão seguinte reutiliza uma área de pesos por partida nas escolhas de passador, receptor e marcador. O cálculo soma os mesmos valores na mesma ordem, consome um sorteio por escolha e exclui o passador da recepção. O controle isolado no PC T conferiu 144 partidas, 143.684 sorteios e sete casos de fronteira. Foram iguais a cronologia, os diagnósticos e o agregado. A mediana de três pares de 1.663 entradas preexistentes caiu de 483,0 para 422,0 ms. Os tempos não incluem seleção de elencos, transporte ou banco. [Controle isolado](r3-picker-quiet-pair.ndjson) · [Piloto sob carga](r3-picker-scratch-pair.ndjson)

### Executor final no PC T

A série do SHA `7774c46` mediu processamento agregado com quatro workers, distribuição dinâmica e blocos de 32. Em cada tamanho, vinte pares alternaram recomputação e aproveitamento do cache. O cronômetro inclui preparo dos times, motor, codificação e retorno dos blocos. A conferência independente do digest, o PostgreSQL, o calendário e o navegador foram medidos separadamente.

| Jogos | Primeira fria | Recomputa mediana / p95 / máximo | Cache mediana / p95 / máximo | Acima de 1.500 ms |
| --- | ---: | ---: | ---: | ---: |
| 500 | 616,6 ms | 241,1 / 325,4 / 473,7 ms | 198,6 / 246,3 / 283,0 ms | 0/40 |
| 1.663 | 1.389,8 ms | 776,9 / 821,1 / 1.116,7 ms | 627,8 / 792,3 / 860,6 ms | 0/40 |

No recorte frio com o gestor e 1.662 partidas de IA, a primeira cronologia do gestor chegou em 132,5 ms. A entrega completa do executor levou 1.479,7 ms. A série manteve os digests em todos os pares. A prova de caixa e jogos confirmados exige a etapa de publicação e a releitura. [Vinte pares](executor-aggregate-20-7774c46.json) · [Matriz de tamanhos](executor-aggregate-matrix-7774c46.json) · [Parecer independente](../astra-rodada-9.md)

### Projeção PostgreSQL final

| Jogos | Até o commit, mínimo / mediana / máximo | Com releitura, mínimo / mediana / máximo | Acima de 1.500 ms em cada horizonte |
| --- | ---: | ---: | ---: |
| 500 sintéticos | 395,5 / 469,2 / 695,5 ms | 406,8 / 480,2 / 709,0 ms | 0/10 |
| 1.663 sintéticos | 1.276,9 / 1.354,4 / 1.416,3 ms | 1.318,0 / 1.395,5 / 1.461,1 ms | 0/10 |
| 10 nativos | 59,8 / 65,0 / 239,1 ms | 60,9 / 66,0 / 241,2 ms | 0/10 |

Em 1.663 partidas, a projeção gravou até 352.881 bytes de dados, gerou até 4.709.088 bytes de WAL e observou pico de 1.044,7 MiB de RSS. Os 30 digests, os bytes e as identidades pelas mesmas sementes coincidiram com `92d34d7`. Foram atestados 700 blocos, com zero replay de contingência na série. O caso de dez jogos usou blocos efetivos de oito, fez 13 consultas de preparação e seis de revalidação, e incluiu a origem PostgreSQL em modo somente leitura. O cronômetro sintético de 1.663 usa elencos sintéticos e fica fora do avanço cotidiano da carreira. [Qualificação, casos negativos e digests](../qa-aditivo/qa-agregacao-L2-92d34d7.md) · [Amostras sintéticas](../qa-aditivo/qa-L2-7774c46-final-aggregate.json) · [Amostras da agenda nativa](../qa-aditivo/qa-L2-7774c46-final-oficial.json)

### Mesmo clique no Chromium final

Cinco carreiras novas de QA repetiram cada ação no SHA `7774c46`. O navegador observou a confirmação do avanço e a conclusão da carga esportiva a partir do mesmo clique. A comparação separa o fechamento isolado da exigência mais forte com jogos sobrepostos.

| Ação | Mínimo | Mediana | Máximo | Acima de 1.500 ms |
| --- | ---: | ---: | ---: | ---: |
| Dia comum até central e prévias | 298,7 ms | 318,8 ms | 593,8 ms | 0/5 |
| Virada civil com dez jogos nativos em projeção QA | 428,3 ms | 527,8 ms | 658,0 ms | 0/5 |
| Fechamento com os dez jogos como sobreposição contrafactual | 2.545,9 ms | 2.749,6 ms | 2.815,8 ms | 5/5 |

Na sobreposição, a projeção esportiva chegou em até 850,2 ms e o maior tempo da transação financeira foi de 2.433,0 ms. O fechamento respeitou o teto histórico de 5.000 ms em todas as amostras. As cinco ações combinadas ainda excederam 1.500 ms. Os 15 avanços foram confirmados pela releitura PostgreSQL da data, cursor e quantidade de etapas. Houve zero HTTP 5xx. [Amostras e fases do clique](avanco-combinado-7774c46.json)
