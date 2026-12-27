# TASK-024 — critério de latência para dia comum

O limite mensal vigente desde 27/12 é 5.000 ms. [Decisão posterior de Lucas](2026-12-27-task024-fechamento-5000ms.md)

Em 23/12/2026, Lucas corrigiu explicitamente a interpretação do critério de tempo da TASK-024:

- avanço de dia comum: no máximo **1.500 ms**, do clique até a data e os efeitos daquele dia estarem utilizáveis na interface;
- fechamento mensal ou virada: no máximo **10.000 ms**, somente quando a execução registrar trabalho legítimo de fechamento ou da competência correspondente;
- o primeiro clique de uma carreira continua sujeito ao limite de dia comum. Ele só pode ser medido separadamente como preparação/abertura antes de ficar disponível para o jogador; custos financeiros devidos não podem ser postergados para depois de a interface indicar conclusão;
- tempos devem ser medidos com relógio monotônico e reconciliados com estado persistido e UI utilizável;
- a classificação precisa seguir datas e efeitos registrados. Primeiro clique, duração alta ou nome de série não transformam dia comum em fechamento/virada;
- não se pode alterar vencimentos, salários, TV, patrocínios, ordem financeira, precisão de centavos, auditoria, durabilidade ou conteúdo de jobs para caber no limite;
- primeiro carregamento/preparação da carreira e latência dos avanços devem ser publicados separadamente;
- medição instrumentada deve aparecer separada do fluxo sem tracing; só par controlado de seed/estado pode atribuir custo ao trace;
- meta por dia é máximo absoluto, sem substituição por p95. A soma do mês não é critério.

Esta decisão substitui o critério de 10 segundos para qualquer avanço em [2026-12-22-task024-avanco-diario-limite-10s.md](2026-12-22-task024-avanco-diario-limite-10s.md). O documento anterior permanece como registro histórico da decisão então vigente.

O baseline de 432 avanços em `docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/latencia-dia-comum-2026-12-23/` encontrou 300/397 dias `daily` acima de 1.500 ms. A evidência existente não registra competências e obrigações efetivamente processadas em todos os registros. Nenhum dia pode receber exceção de 10 segundos sem essa prova.
