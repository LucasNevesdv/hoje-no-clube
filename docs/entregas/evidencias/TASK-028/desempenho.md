# TASK-028 · referência dirigida do avanço no PC T

Código de referência R4 `ee22c4df53875dff987e08fb8ba3a6cb7cd704d5`. O PostgreSQL 18.7 isolado na porta 55428 reutilizou a projeção 1, regra esportiva v2, com 78.405 atletas, 3.326 clubes e 8.232 confrontos-base. Duas carreiras sintéticas independentes do mesmo clube alemão receberam a mesma semente e percorreram os primeiros 28 dias de julho pelo caso de uso normal. Os cliques medidos começaram em 29/07/2027. Sessões do jogador foram abertas no Chromium com Playwright 1.65.0 e Chromium headless em viewport desktop. Os comandos do usuário seguem pelo script oficial `npm run test:e2e` com uma spec local de comparação.

| Transição | Clique até central utilizável | Requisição aceita até commit, incluindo espera do worker | Transação do worker |
| --- | ---: | ---: | ---: |
| Dia comum · 29→30/07 | 444,0 ms | 269 ms | 68,8 ms |
| Fechamento · 30→31/07 | 3.048,9 ms | 2.888 ms | 2.696,2 ms |
| Virada civil · 31/07→01/08 | 379,4 ms | 232 ms | 26,0 ms |

A abertura inicial a partir do painel de saves levou 549,7 ms. O cronômetro da interface começa no evento de clique real capturado no navegador. A tela conta como utilizável quando a data renderizada e a data da prévia de caixa concordam e o botão de ação volta a estar habilitado. Os tempos de backend vêm dos eventos de aceite e commit do job real. No fechamento, foram 1.603,6 ms de leituras, 451,2 ms de cálculo, 563,3 ms de escrita e 52,3 ms de commit. O perfil da R4 teve 7, 25 e 7 respostas HTTP, respectivamente. O navegador registrou zero 5xx. [Amostra estruturada R4](c18-baseline-r4.json)

Cada carreira pareada estava em 29/07 antes de iniciar os três cliques medidos. A comparação exclui do cronômetro o provisionamento, o carregamento inicial do mundo e os 28 dias de preparo. As centenas de avanços e os workflows especializados da TASK-024 não foram executados.

A reabertura em sessão aquecida, após voltar aos saves e abrir novamente o painel, levou 170,3 ms e quatro respostas HTTP. A amostra foi separada e dispensou novos avanços.

## Carreiras e calendário oficiais conferidos

| Carreira | Relógio inicial | Edição lida no PostgreSQL | Calendário |
| --- | --- | --- | --- |
| Brasil, anual | 01/01/2027 | Série A 2027, 20 clubes | 380 confrontos entre 27/01 e 01/12 de 2027 |
| Alemanha, cruzada | 01/07/2027 | Bundesliga 2027/28, 18 clubes | Mesma edição com 135 confrontos em 2027 e 171 em 2028, de 21/08/2027 a 13/05/2028 |

São duas carreiras descartáveis em 55428, preparadas pelo fluxo de criação e worker reais. A SQL de conferência conta as partidas por ano civil a partir de `save_world_matches` vinculada a `save_world_editions`. O recorte com partidas exatamente em 31/12 e 01/01 pertence à fixture independente do QA. O catálogo também disponibiliza as referências dos 96 países e 200 divisões. A materialização oficial nessas carreiras contém 686 partidas de duas edições. Os catálogos continental e intercontinental retornaram listas vazias.
PC T com AMD Ryzen 5 5600GT (12 processadores lógicos) e 15,37 GiB de RAM. O PostgreSQL de QA rodou na unidade NVMe C:.

## Comparação pareada e repetição em ordem inversa

Duas duplas de carreiras do mesmo clube e mesma projeção. Na primeira a R4 foi medida antes. Na segunda a candidata foi medida primeiro em janela reservada, após a pausa das outras suítes. O relógio partiu das mesmas datas nos quatro casos. Em todas as transições o caixa e a revisão resultantes coincidiram entre os braços, e o monitor apontou zero 5xx.

| Dupla | Versão | Dia comum utilizável | Fechamento utilizável | Virada civil utilizável | Dia comum até commit | Fechamento até commit | Virada até commit |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | R4 | 444,0 ms | 3.048,9 ms | 379,4 ms | 269 ms | 2.888 ms | 232 ms |
| 1 | TASK-028 | 607,0 ms | 3.306,9 ms | 446,5 ms | 430 ms | 3.172 ms | 307 ms |
| 2 | TASK-028 | 544,0 ms | 2.794,5 ms | 463,1 ms | 318 ms | 2.693 ms | 307 ms |
| 2 | R4 | 575,9 ms | 2.980,9 ms | 244,2 ms | 464 ms | 2.701 ms | 127 ms |

A prévia esportiva da candidata apareceu após 681,9, 3.348,3 e 493,3 ms na primeira dupla. Na segunda, após 590,3, 2.828,8 e 497,5 ms. Houve uma única resposta esportiva por transição. Os máximos de interface foram 607 ms no dia comum e 3,307 s no fechamento, abaixo dos tetos de 1,5 s e 5 s em ambas as duplas.

No fechamento da primeira dupla, o tempo das leituras dentro do worker subiu de 1.603,6 para 1.895,0 ms, enquanto cálculo e escrita diminuíram. Na dupla seguinte a candidata foi mais rápida no fechamento de ponta a ponta. O delta de 218,9 ms da segunda virada civil veio principalmente da diferença de 180 ms até o commit. A diferença nas transações do worker foi de 1,7 ms (25,0 e 23,4 ms). O cálculo do relógio, o worker, o financeiro e as migrations seguem com o mesmo código da R4. A consulta adicional ocorre depois que o navegador recebeu o estado da nova data. Duas duplas dirigidas verificam os tetos no PC T e deixam visível a variabilidade das medições. Servidor e hardware de jogador distintos não foram medidos.

O volume de rede depende do número de consultas de acompanhamento enquanto o job está na fila ou executando. A amostra registra cada rota agrupada, tempo de espera do worker, abertura fria e reabertura. [Amostras pareadas e saldos exatos](c18-pareamento.json)

## Consultas e payload no PostgreSQL oficial

Cada linha abaixo corresponde a uma chamada do leitor, medida no QA 55428. Um proxy de instrumentação contabilizou as chamadas reais a `pg`, incluindo o início e o commit da transação. As linhas contam a saída do SQL, inclusive uma linha que encapsula uma página JSON. Os bytes JSON do banco são uma estimativa reproduzível da serialização dos resultados já decodificados, distinta do tráfego efetivo do protocolo PostgreSQL.

| Recorte | Universo e quantidade devolvida | SELECTs / SQL total | Linhas SQL | Bytes JSON de saída | Buscas de clubes |
| --- | --- | ---: | ---: | ---: | ---: |
| Central | 1 clube controlado, recorte de 5 posições | 8 / 10 | 11 | 2.273 | 1 lote com 6 IDs |
| Calendário Série A, página de 1 | 1 jogo, 2 clubes na página | 5 / 7 | 204 | 1.112 | 1 lote com 2 IDs |
| Calendário Série A, página de 20 | 20 jogos e 20 clubes | 5 / 7 | 222 | 12.018 | 1 lote com 20 IDs |
| Edição Série A | 20 clubes, 380 jogos na edição, 20 na página | 8 / 10 | 25 | 16.359 | 1 lote com 20 IDs |
| Explorador, página de 50 | 3.326 clubes no catálogo de origem, 96 países e 200 referências nacionais | 4 / 6 | 297 | 18.786 | 0 |
| Ficha | 1 jogo e 2 clubes | 5 / 7 | 5 | 1.259 | 1 lote com 2 IDs |

O explorador consulta as referências das edições, divisões e países em conjunto. O retorno inclui somente a página pedida e as facetas, sem listar individualmente os 3.326 clubes. Nas páginas de 1, 20 e 50 referências, foram os mesmos seis comandos SQL. A agenda anual carregou 200 referências de divisão em um SELECT e uma busca de metadados por lote. Depois das leituras, o fingerprint repetido manteve data, revisões, eventos, outbox, jobs e lançamentos. [Volume da base oficial](c18-volume-oficial.json)

## Conferência da interface com o catálogo oficial

Um teste Chromium com carimbo `79d9a61` abriu a carreira anual de Fluminense, verificou 01/01/2027 e o próximo jogo de 27/01, acionou o card Calendário, retornou com o foco restaurado e seguiu o link direto da edição da Série A. O navegador exibiu os 20 clubes. O escudo da primeira linha carregou imagem com largura natural positiva e o `data-club-id` coincidiu com a resposta da API. A legenda restaurada apareceu como “Classificação geral”. O teste isolado passou em 2,6 s com zero 5xx. Uma execução anterior em paralelo expirou no clique e o erro não se repetiu no reteste isolado.

[Central oficial](ui/oficial-central-1440x900.png) · [Agenda anual oficial](ui/oficial-agenda-1440x900.png) · [Série A oficial](ui/oficial-classificacao-1440x900.png)
