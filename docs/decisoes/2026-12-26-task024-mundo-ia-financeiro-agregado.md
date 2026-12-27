# TASK-024 — histórico financeiro agregado dos clubes da IA

A decisão de 27/12 estabelece o teto mensal de 5 segundos e o armazenamento único de cada valor agregado. [Critério vigente](2026-12-27-task024-fechamento-5000ms.md)

**Decisão posterior de Lucas, 26/12/2026.** Para cada clube controlado pela IA, a carreira precisa conservar totais financeiros mensais por clube, categoria e vencimento, sem persistir o detalhamento individual de salários, TV ou patrocínios daquele período. Ao assumir um clube, o gestor passa a registrar seus detalhes individuais a partir do mês da entrada. O passado não é reconstituído com contratos atuais. Grupos individuais já presentes em saves antigos continuam válidos e imutáveis.

Um agregado é um fato contábil do save, em centavos, com identidade estável, competência, data de vencimento, estado de pagamento e reflexo no caixa. Receitas e despesas brutas permanecem separadas, pois um saldo líquido isolado não revela uma dívida vencida nem permite conciliação. A publicação do agregado, seus eventos e as duas partidas do pagamento compartilham uma transação PostgreSQL. Repetir o dia encontra os mesmos IDs e não gera cobrança nova. Trocar de clube não permite recriar individualmente origens de um mês já publicado em agregado.

O cálculo da IA pode ser preparado antes do vencimento, desde que a preparação seja invisível no caixa e perca validade quando contratos ou clube controlado mudarem. A preparação experimental ainda não está habilitada no worker normal; sua ativação depende da prova do limite de 1,5 s nos dias comuns e de 10 s no fechamento oficial.

Referências de desenho: [PostgreSQL recomenda COPY e escrita em lote](https://www.postgresql.org/docs/current/populate.html); [Uber descreve contabilização em lote por entidade com lançamento atômico](https://www.uber.com/cu/en/blog/ubers-payments-platform/); [Stripe usa chaves de idempotência para retries](https://stripe.com/blog/idempotency); [AWS documenta a publicação transacional de eventos](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html). Essas fontes não substituem a medição no FUTEBAS.
