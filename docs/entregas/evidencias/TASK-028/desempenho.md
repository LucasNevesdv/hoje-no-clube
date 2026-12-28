# TASK-028 · referência dirigida do avanço no PC T

Código de referência R4 `ee22c4df53875dff987e08fb8ba3a6cb7cd704d5`. O PostgreSQL 18.7 isolado na porta 55428 reutilizou a projeção 1, regra esportiva v2, com 78.405 atletas, 3.326 clubes e 8.232 confrontos-base. Duas carreiras sintéticas independentes do mesmo clube alemão receberam a mesma semente e percorreram os primeiros 28 dias de julho pelo caso de uso normal. Os cliques medidos começaram em 29/07/2027. Sessões do jogador foram abertas no Chromium com Playwright 1.65.0 e Chromium headless em viewport desktop. Os comandos do usuário seguem pelo script oficial `npm run test:e2e` com uma spec local de comparação.

| Transição | Clique até central utilizável | Requisição aceita até commit, incluindo espera do worker | Transação do worker |
| --- | ---: | ---: | ---: |
| Dia comum · 29→30/07 | 444,0 ms | 269 ms | 68,8 ms |
| Fechamento · 30→31/07 | 3.048,9 ms | 2.888 ms | 2.696,2 ms |
| Virada civil · 31/07→01/08 | 379,4 ms | 232 ms | 26,0 ms |

A abertura inicial a partir do painel de saves levou 549,7 ms. O cronômetro da interface começa no evento de clique real capturado no navegador. A tela conta como utilizável quando a data renderizada e a data da prévia de caixa concordam e o botão de ação volta a estar habilitado. Os tempos de backend vêm dos eventos de aceite e commit do job real. No fechamento, foram 1.603,6 ms de leituras, 451,2 ms de cálculo, 563,3 ms de escrita e 52,3 ms de commit. O perfil da R4 teve 7, 25 e 7 respostas HTTP, respectivamente. O navegador registrou zero 5xx. [Amostra estruturada R4](c18-baseline-r4.json)

A carreira pareada da candidata ficou pronta em 29/07 e ainda não avançou. A comparação exclui do cronômetro o provisionamento, o carregamento inicial do mundo e os 28 dias de preparo. As centenas de avanços e os workflows especializados da TASK-024 não foram executados.

A reabertura em sessão aquecida, após voltar aos saves e abrir novamente o painel, levou 170,3 ms e quatro respostas HTTP. A amostra foi separada e dispensou novos avanços.

## Carreiras e calendário oficiais conferidos

| Carreira | Relógio inicial | Edição lida no PostgreSQL | Calendário |
| --- | --- | --- | --- |
| Brasil, anual | 01/01/2027 | Série A 2027, 20 clubes | 380 confrontos entre 27/01 e 01/12 de 2027 |
| Alemanha, cruzada | 01/07/2027 | Bundesliga 2027/28, 18 clubes | Mesma edição com 135 confrontos em 2027 e 171 em 2028, de 21/08/2027 a 13/05/2028 |

São duas carreiras descartáveis em 55428, preparadas pelo fluxo de criação e worker reais. A SQL de conferência conta as partidas por ano civil a partir de `save_world_matches` vinculada a `save_world_editions`. O recorte com partidas exatamente em 31/12 e 01/01 pertence à fixture independente do QA. O catálogo também disponibiliza as referências dos 96 países e 200 divisões. A materialização oficial nessas carreiras contém 686 partidas de duas edições. Os catálogos continental e intercontinental retornaram listas vazias.
PC T com AMD Ryzen 5 5600GT (12 processadores lógicos) e 15,37 GiB de RAM. A máquina tem SSD SATA e NVMe.
