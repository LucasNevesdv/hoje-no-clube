# R07 · um supervisor no Windows

No PC T, em uma árvore sem arquivo de ambiente local, a coordenação iniciou apenas `npm run dev`. As variáveis do processo apontavam para a instância PostgreSQL 18.7 de loopback na porta 55438. O provisionador oficial criou ali o banco de desenvolvimento exigido pelo supervisor, com as 84 migrations, dono `futebas_migrator`, papel `futebas_app` e marcador `futebas:task-004:development`. Uma carreira sintética criada para este ensaio entrou no jogo pelo fluxo de login do Chromium.

O processo supervisor 5488 iniciou o worker 3044 e as cadeias de processos da API 13868 e do Vite 9056. O healthcheck respondeu `ok` e a página inicial respondeu HTTP 200. Na central, o avanço recebeu HTTP 202, o worker registrou `Calendário da carreira: completed` e a data visível mudou de 1 para 2 de janeiro de 2027. O monitor do navegador contou zero 5xx. Ctrl+C encerrou os filhos observados e liberou as portas. Um segundo `npm run dev` conseguiu ocupá-las, servir as duas rotas e encerrar pelo mesmo comando de teclado. [Árvore de processos e dados da sessão](supervisor.json)

# R08 · comparação dirigida

Dois pares independentes de carreiras do mesmo clube alemão usaram a mesma semente, os mesmos 28 dias preparatórios, a projeção oficial com 3.326 clubes e 78.405 atletas e a mesma instância PostgreSQL em 55428. O ensaio inverteu a ordem no segundo par. O código de referência foi `a2bd022` e o de produto da R3 está em `9d82e1a`. Cada amostra é um clique real no Chromium. A central foi considerada utilizável quando data e caixa confirmaram o novo dia e o botão de avanço voltou a ficar disponível. A medição das prévias aguardou sua renderização. Os tempos do backend vão da criação do job no PostgreSQL até o commit observado pelo worker. Datas, revisões e saldos em centavos coincidiram dentro de cada par.

| Ordem e versão | Dia comum até a central | Fechamento até a central | Virada civil até a central |
|---|---:|---:|---:|
| 1º par · R2 | 396,1 ms | 3.283,3 ms | 380,7 ms |
| 1º par · R3 | 540,5 ms | 4.607,6 ms | 592,8 ms |
| 2º par · R3 | 711,3 ms | 3.814,0 ms | 274,0 ms |
| 2º par · R2 | 594,9 ms | 3.814,5 ms | 533,8 ms |

No fechamento do primeiro par, a transação do worker R3 consumiu 4.198,7 ms. No par inverso, consumiu 3.416,1 ms. Em ambas as ordens a central ficou dentro dos limites de 1.500 ms no dia comum e 5.000 ms no fechamento. O primeiro par registrou aumento de 1.324,3 ms no fechamento, o segundo, diferença de 0,5 ms. O dia comum teve duas amostras mais lentas para a R3. O experimento mede variação no PC T e não demonstra equivalência estatística nem aceleração do worker. O diff de produto está restrito às leituras esportivas e à apresentação. A medida de ambos os braços inclui o tempo das filas locais. A edição e seus filtros só são consultados quando abertos pelo jogador. [Amostras, componentes do tempo e saldos](desempenho.json)

No ensaio de leitura, a mesma carreira tinha 686 partidas nativas distribuídas entre duas edições. Resumo, agenda sem filtro adicional, agenda de agosto com mando de casa e ficha foram medidos com um contador no executor PostgreSQL. As leituras confirmaram o mesmo estado persistente antes e depois. O resumo usou oito SELECTs em ambas as versões, com seis identidades de clubes em um lote. A agenda usou cinco SELECTs nas páginas de tamanho 1, 20 e 50 e na consulta com filtros. A classificação buscou 18 clubes em um lote. O arquivo estruturado contém os tempos individuais, que incluem cache e carga do computador. Ao final, a versão ativa anterior do catálogo de QA foi restaurada e conferida. [Medições por consulta](desempenho.json)

Uma segunda comparação aqueceu os leitores e alternou R2 e R3 oito vezes, usando a mesma conexão e a mesma carreira. As medianas R2/R3 foram 9,1/9,2 ms para o resumo, 10,8/10,8 ms para a agenda anual e 9,8/9,4 ms para agosto com mando de casa. As respostas coincidiram nos campos já presentes na R2. [Amostras de leitura pareadas](leitura-pareada.json)
