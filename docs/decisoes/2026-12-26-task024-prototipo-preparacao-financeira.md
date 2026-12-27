# TASK-024 — protótipo de preparação financeira antes do vencimento

**Direção atualizada por Lucas:** a [decisão posterior de folha agregada](2026-12-26-task024-folha-ia-agregada-sem-detalhe-retroativo.md) dispensa detalhes individuais para os clubes da IA. Os invariantes abaixo descrevem a hipótese anterior com detalhes; a publicação atômica, a época dos insumos e a idempotência continuam válidas.

**Estado:** Lucas autorizou explicitamente em 26/12/2026 desenhar e testar, dentro da TASK-024, registros financeiros preparados antes do vencimento e invisíveis até ativação atômica. A autorização abrange migration, leitura, cópia, recuperação e revisão de integridade. Não é aceite da TASK-024 nem aprovação de um desenho específico.

## Motivo

Com 3.326 clubes no catálogo oficial, os fechamentos observados no PC 2 levaram de 28,6 a 46,6 segundos, acima do limite de 10 segundos. O perfil separou até 7,2 segundos de leitura, 2,4 de cálculo, 18,7 de escrita e 4 de commit. A escrita de aproximadamente 78 mil detalhes individuais respondeu por 8,2–8,5 segundos. Os dias comuns do candidato final ficaram abaixo de 1,5 segundo.

## Invariantes do protótipo

- O detalhe individual de cada origem, em centavos exatos, deve continuar único, imutável depois da publicação e consultável por atleta; grupo e pagamento continuam reconciliados.
- Preparação não pode alterar caixa, data mundial, obrigação exigível, evento, outbox ou extrato antes da ativação. Uma transação atômica confirma ou rejeita o fechamento inteiro.
- Contrato, corte, clube, base de save e origem individual criada após a preparação precisam invalidá-la ou impedir sua ativação. A exclusão entre origem individual e agrupada deve valer nas duas direções, também sob concorrência e `REPEATABLE READ`.
- Queda, retry, duas abas, saves legados, cópia e recuperação não podem duplicar efeitos nem perder detalhes. Projeção incompleta ou vencida não pode ser publicada.
- O custo da preparação não pode reaparecer em `npm run dev`, abertura de save, dia comum ou clique seguinte. A medição precisa incluir primeiro quadro utilizável e COMMIT.

## Revisão inicial

O engenheiro propôs projeção provisória por save, competência e época salarial. A revisão adversarial identificou um bloqueio: apenas referenciar detalhes preparados no grupo definitivo não dispara as guardas atuais contra uma obrigação individual com a mesma origem. O protótipo só pode adotar ativação por referência depois de implementar exclusão mútua no PostgreSQL e adaptar leitura, auditoria e recuperação. Um cache de cálculo com publicação pelo writer atual preserva a integridade, mas ainda não demonstrou o teto de 10 segundos.

## Padrões externos examinados

- [Modern Treasury: transações pendentes e publicadas](https://docs.moderntreasury.com/ledgers/docs/transaction-status-and-balances) separa estado alterável de histórico publicado imutável. O FUTEBAS pode usar uma projeção pendente, mas o lançamento só afeta caixa após publicação atômica.
- [Modern Treasury: transação contábil](https://docs.moderntreasury.com/ledgers/docs/ledger-transactions-overview) exige partidas balanceadas e publicadas em conjunto. O grupo da IA continua com pagamento agregado e soma exata dos detalhes individuais.
- [Stripe: idempotência](https://stripe.com/blog/idempotency) e [TigerBeetle: IDs de transferências](https://docs.tigerbeetle.com/reference/transfer/) mostram o uso de identidade estável para retry após resposta perdida. Os recibos e origens do save precisam manter essa garantia na transição pendente → publicada.
- [AWS: outbox transacional](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html) confirma que evento/outbox e efeito financeiro devem compartilhar o commit. Não publicar aviso antes de confirmar a data e o livro.
- [PostgreSQL: isolamento transacional](https://www.postgresql.org/docs/18/transaction-iso.html) mostra que um `SELECT` isolado não substitui chave única ou protocolo de escrita ao enfrentar concorrência. A exclusão entre origem individual e agrupada deve ser materializada no banco.

Essas fontes informam o desenho; nenhuma delas prova o desempenho no PC 2. O teste decisivo continua sendo o navegador com catálogo oficial, PostgreSQL QA e reconciliação.

**Critério de decisão:** somente medições oficiais completas dos calendários anual e cruzado, com integridade financeira e revisão independente favorável, podem promover a TASK-024. TASK-025 permanece não iniciada.
