# Simulação das partidas do mundo e limites do avanço

Em 29/12/2026, Lucas determinou que a apresentação minuto a minuto de aproximadamente dez segundos reais se aplica exclusivamente às partidas do clube controlado pelo usuário.

Todas as partidas usam o mesmo núcleo, com os atributos, escolhas táticas, contexto e regras esportivas de cada confronto. O processamento dos demais clubes ocorre em segundo plano. A transmissão visual da partida do gestor usa os acontecimentos do motor. A IA processa seus jogos sem animação, interação ou espera artificial e mantém os fatos que sustentam estatísticas, histórico, disciplina, lesões, substituições e demais consequências quando os respectivos módulos os integrarem.

O dia comum tem limite de 1.500 milissegundos e o fechamento financeiro de 5.000 milissegundos, medidos até a central utilizável. O custo de cálculo isolado de lotes é uma parcela do orçamento. Leitura, gravação, commit, fila, API e navegador também consomem tempo. A origem e as condições de cada medição devem ser registradas.

A TASK-029 estabelece a execução individual e em lote do núcleo, mede o consumo e prova que sementes, entradas e versões iguais reproduzem os mesmos acontecimentos em qualquer ordem de processamento. A TASK-032 planeja carga agrupada, confirmação idempotente e gravação em grupos curtos. A TASK-033 faz a apresentação do clube controlado. A TASK-065 fornece as decisões dos demais clubes. A TASK-071 valida a carga integrada e o custo de cada etapa. O adendo atualiza essas fichas e seus critérios.