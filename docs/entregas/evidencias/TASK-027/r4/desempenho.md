# TASK-027 R4 · proteção do desempenho do calendário

PC T Windows x64, Ryzen 5 5600GT, 15,4 GiB e Node 26.14.0. PostgreSQL 18.7 isolado na porta 55428. Comparação com duas carreiras cruzadas do mesmo clube, semente fixa e projeção oficial v2 idêntica. A medição usa o serviço normal de continuar um dia, o processamento do worker até o commit e uma nova leitura da carreira. No braço R4, a agenda durável tem uma remarcação futura fora de julho. Este recorte mede o backend e a leitura confirmada, sem incluir o tempo de pintura do Chromium.

O catálogo oficial medido tem 78.405 atletas, 3.326 clubes e 8.232 confrontos-base. A carreira do ensaio tem 686 partidas materializadas. O roteiro local usa `C:\w\t027r4-pg\paired-clock-default.mts` e `paired-clock-plans.mts`. O ensaio confirma as datas civis e o resultado do job. Fora desse recorte, os E2E ordinários continuam responsáveis pela navegação no Chromium.

A tentativa inicial chamou manualmente o preparador opcional da folha. Na própria R3, a presença dessa preparação desativou o caminho do resumo compacto nessa competência. O fechamento em 30→31/07 levou 113.697,2 ms, com 6.690 obrigações físicas, zero lançamentos diários compactos, 45.665,5 ms de escrita e 66.060,6 ms de commit. O caminho padrão do worker só aciona esse preparador com `FUTEBAS_AI_PREPARE_BACKGROUND=1`. A comparação da R4 segue o comportamento padrão e preserva os logs do primeiro ensaio em separado.

| Fluxo padrão · R3 5e03be4 | Resultado no backend |
| --- | ---: |
| 29 dias comuns, sem o dia de processamento do financeiro | Mediana 55,1 ms, máximo 106,2 ms |
| Fechamento financeiro de 30 para 31/07 | 3.302,9 ms |
| Virada civil de 31/07 para 01/08 | 51,5 ms |

A primeira consulta SQL de 0082 usava `CASE` para resolver data vigente. O plano com 686 jogos não aplicou a data no índice do ramo nativo. Em 31/07, o índice original encolheu o conjunto em 0,019 ms e a view fez 0,244 ms após filtrar 360 linhas. Para data com partida, 0,029 ms no original e 0,238 ms na view, com 359 linhas filtradas. O ajuste tem de preservar a data original quando não há override, a data vigente quando há e a ausência do compromisso quando a data foi retirada.

Os testes do relógio não dispararam os workflows especializados da TASK-024. A comparação e a medição direcionada da consulta são gates desta revisão.

## Rodadas que orientaram a correção

A migration 0083 separou os ramos da consulta por data e recuperou o uso do índice nativo. A 0084 acrescentou dois índices parciais para partidas pendentes, um por lado do confronto, e tornou eliminável o join de metadados no relógio. No teste alternado de 0084, com a mesma máquina, mesmo PostgreSQL, pares do mesmo dia e ordem invertida a cada amostra, a mediana do avanço comum até a leitura confirmada foi 54,47 ms na R3 e 59,54 ms na R4. A mediana dos deltas pareados foi +5,17 ms. Os máximos foram 96,44 e 89,80 ms. O fechamento financeiro deu 3.302,00 e 3.369,16 ms. A virada civil deu 79,40 e 62,35 ms. O ensaio bruto ficou em `C:\w\t027r4-pg\paired-clock-final-results.json`.

O perfil isolado do driver PostgreSQL, feito com 100 repetições por consulta em uma carreira de 686 partidas e uma remarcação efetiva, encontrou tempo de planejamento de 0,58/0,71/0,65 ms na view e 0,09/0,10/0,13 ms no caminho anterior. Na mesma ordem, próximo jogo, barreira e jogo na data, as medianas de ida e volta foram 0,416/0,333/0,310 ms na R3, 1,113/0,826/0,972 ms com a view e 0,260/0,157/0,165 ms com instrução preparada. Separar as consultas por lado piorou o teste. A combinação de índices e instrução preparada reutiliza o plano pelo PostgreSQL e continua lendo os dados atuais em cada chamada com os parâmetros do save.


## Resultado no PC T depois de reaproveitar os planos

O commit `f72ede7` prepara os três statements de consulta do relógio por conexão. Os parâmetros atuais continuam vinculados a cada chamada. Os oito testes do recorte de persistência passaram. A prova P09 aqueceu os três statements na mesma conexão, confirmou o reuso em `pg_prepared_statements` e confrontou a leitura de uma remarcação feita em outro cliente, a remoção da data, a ausência no dia original e o isolamento entre contas.

Quatro pares de carreiras percorreram julho completo, de 01/07 a 01/08, com 29 dias comuns, um fechamento financeiro e uma virada civil em cada carreira. As duas versões se alternaram no primeiro lugar de cada dia e a posição inicial mudou entre rodadas. Os números incluem a solicitação, a execução até o commit e a leitura final no backend. O total mensal é a soma desses tempos, sem os intervalos entre comandos.

| Etapa medida | R3 | R4 |
| --- | ---: | ---: |
| Dia comum, mediana de 116 dias | 42,38 ms | 42,06 ms |
| Dia comum, máximo observado | 78,17 ms | 88,48 ms |
| Fechamento financeiro, mediana de quatro | 2.303,99 ms | 2.260,17 ms |
| Fechamento financeiro, máximo observado | 2.377,51 ms | 2.409,09 ms |
| Virada civil, mediana de quatro | 45,15 ms | 43,21 ms |
| Julho inteiro, mediana da soma de 31 avanços | 3.645,20 ms | 3.624,85 ms |

A mediana dos 116 deltas pareados dos dias comuns foi `+0,36 ms`, com medianas por rodada entre `−0,45` e `+0,91 ms`. No fechamento, o primeiro braço de cada rodada foi mais lento nos quatro pares, alternando entre R3 e R4. Os máximos e a variação individual permanecem registrados para auditoria. Os limites de 1,5 s no avanço comum e 5 s no fechamento financeiro foram atendidos nas quatro rodadas no PC T. O ganho de persistência foi obtido com leitura atualizada por save e sem ajustar pool, timeout, configuração PostgreSQL ou regras de agregação financeira. O PC T é a referência mínima provisória. A medição não foi executada em servidor e hardware de jogador distintos. [Dados por dia e por versão](relogio-amostras.json)

Os dois braços usaram a mesma instalação de PostgreSQL já migrada. A R3 executou as consultas nativas, que também podiam se beneficiar dos novos índices físicos. As duas carreiras tinham a mesma projeção v2 para isolar mudanças no avanço de diferenças nas regras de preparação. O recorte P11 avalia separadamente a nova preparação esportiva.
