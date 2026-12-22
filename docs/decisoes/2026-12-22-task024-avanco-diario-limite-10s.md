# TASK-024 — avanço de um dia civil e limite de 10 segundos

Em 22/12/2026, Lucas definiu que cada comando normal do jogador deve processar **um único dia civil**. O fechamento do mês e o primeiro dia do mês seguinte são jobs próprios, cada um limitado ao trabalho da sua data.

O critério de desempenho para revisão é de **até 10 segundos por avanço individual**, medidos do clique até a data e os efeitos daquele dia estarem utilizáveis no navegador. Isso inclui o fechamento e a virada mensal. A soma de vários dias do mês é informativa e pode passar de 10 segundos; não é o limite de aceite. Esta decisão substitui a meta anterior de 6 segundos e a interpretação de que o mês completo precisava terminar em até 6 ou 10 segundos.

O processamento deve mostrar uma barra de carregamento vinculada ao estado real do job. Sem unidades concluídas/total fornecidas pelo backend, ela será indeterminada e não apresentará percentual ou estimativa inventados. Um job só pode ser mostrado como concluído após a confirmação durável de data e efeitos financeiros. Polling, reload, repetição de request e duas abas devem acompanhar/reutilizar o mesmo comando sem duplicar efeitos.

Esta decisão fixa o critério de desempenho e apresentação. Não é aceite da implementação, não altera regras financeiras ou esportivas, e não autoriza iniciar TASK-025. O status técnico permanece sujeito à evidência de QA e revisão independente.
