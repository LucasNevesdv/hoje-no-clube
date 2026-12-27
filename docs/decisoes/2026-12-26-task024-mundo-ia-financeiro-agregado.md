# TASK-024 — histórico financeiro agregado dos clubes da IA

A decisão de 27/12 estabelece o teto mensal de 5 segundos e o armazenamento único de cada valor agregado. [Critério vigente](2026-12-27-task024-fechamento-5000ms.md)

**Decisão posterior de Lucas, 26/12/2026.** Para cada clube controlado pela IA, a carreira precisa conservar totais financeiros mensais por clube, categoria e vencimento, sem persistir o detalhamento individual de salários, TV ou patrocínios daquele período. Ao assumir um clube, o gestor passa a registrar seus detalhes individuais a partir do mês da entrada. O passado não é reconstituído com contratos atuais. Grupos individuais já presentes em saves antigos continuam válidos e imutáveis.

O agregado identifica clube, competência, vencimento, valores devidos e pagamentos em centavos. A separação de receitas e despesas preserva a dívida e permite conciliá-la com o caixa. O worker confirma o agregado e seus eventos na mesma transação PostgreSQL. A partir da migration 0079, a consulta ao diário deriva os dois lados contábeis do valor publicado. Repetir o dia encontra os mesmos IDs. A troca de clube preserva o histórico agregado.

O protótipo de preparação antecipada permanece desativado no worker normal. A implementação vigente calcula e publica os agregados em lote no vencimento. Os limites vigentes são 1,5 s para o dia comum e 5 s para o fechamento com efeito mensal.

Referências de desenho: [PostgreSQL recomenda COPY e escrita em lote](https://www.postgresql.org/docs/current/populate.html); [Uber descreve contabilização em lote por entidade com lançamento atômico](https://www.uber.com/cu/en/blog/ubers-payments-platform/); [Stripe usa chaves de idempotência para retries](https://stripe.com/blog/idempotency); [AWS documenta a publicação transacional de eventos](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html). Essas fontes não substituem a medição no FUTEBAS.
