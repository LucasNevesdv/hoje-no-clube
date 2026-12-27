# TASK-024 — folha da IA agregada sem histórico individual

**Complementada pela decisão posterior sobre todas as finanças da IA:** [histórico agregado por clube](2026-12-26-task024-mundo-ia-financeiro-agregado.md). A preparação descrita abaixo ainda é experimental e está desabilitada no worker normal até cumprir os limites de desempenho.

**Decisão posterior de Lucas, 26/12/2026.** Para cada clube administrado pela IA, o jogo guarda o total mensal da folha por clube e categoria, sem gravar salários individuais daquele período. Ao assumir o clube, o gestor passa a ter lançamentos individuais a partir do mês da entrada. O passado da IA permanece agregado. Esta decisão substitui, para novas competências, a exigência de 78 mil detalhes individuais por mês da opção B registrada em 21/12. Grupos individuais de saves anteriores continuam legíveis e imutáveis.

O total agregado continua uma obrigação real por clube, competência e categoria. Seu valor, vencimento, pagamento, caixa, inadimplência, recibo, evento e outbox precisam permanecer persistidos e conciliados em centavos. A ausência de detalhes históricos não autoriza reconstruí-los usando o elenco atual, pois transferências e cortes posteriores mudariam o passado.

## Processamento

O worker calcula a folha da IA antecipadamente em lotes de clubes. A projeção pendente registra somente grupo, quantidade de beneficiários e total em centavos. Ela não altera caixa, obrigação exigível, evento ou data mundial. Uma mudança salarial ou de clube invalida a projeção pela época dos insumos. No vencimento, a transação do dia cria a obrigação usando o ID estável do grupo, publica o grupo e confirma os efeitos contábeis juntos. Se a preparação não estiver pronta ou válida, o caminho síncrono continua correto; esse fallback ainda precisa ser medido para o limite de tempo.

O clube controlado nunca entra nesse grupo. Desde o mês em que o gestor assume um clube, os salários daquele clube seguem como obrigações individuais. O banco rejeita nova obrigação salarial individual para clube que não está sob gestão. Os grupos históricos da IA continuam agregados depois da troca de clube.

## Referências externas

- [Modern Treasury, estados pending/posted](https://docs.moderntreasury.com/ledgers/docs/transaction-status-and-balances): publicar somente fatos confirmados no livro.
- [Stripe, idempotência](https://stripe.com/blog/idempotency): manter identidade estável para retry.
- [AWS, outbox transacional](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html): evento e efeito compartilham o commit.
- [PostgreSQL, isolamento](https://www.postgresql.org/docs/current/transaction-iso.html): validar épocas e serializar a transição no banco.

Essas referências explicam o desenho; o limite de 1,5 s por dia comum e 10 s por fechamento depende de medição no PC 2 com catálogo oficial, navegador e PostgreSQL QA.
