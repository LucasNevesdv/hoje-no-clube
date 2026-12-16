# Reauditoria — reuso de origem econômica no worker

**Parecer: sem bloqueio identificado neste delta.** Somente leitura, sem banco/arquivos alterados. Não registra aceite humano nem substitui gates/QA pendentes.

O revisor conferiu o lock do save antes de consultar/processar; a busca em lote por conta/save/origens, incluindo liquidadas; a comparação econômica com preservação de ID, rótulos, fingerprint e liquidação; e o reuso integral com cursor na mesma transação, sem nova revisão, evento ou recibo. No lote misto, IDs/contagens/índices dos eventos correspondem somente a ausentes; o cursor continua baseado nos clubes examinados. Divergência ocorre antes das escritas e a UoW reverte toda a transação. A chave única permanece e não há `ON CONFLICT DO NOTHING` silencioso.

Prova pura executada: reuso integral retornou zero novos itens; misto retornou apenas a origem ausente; rótulos antigos permaneceram. Valor, clube, contraparte, beneficiário ou vencimento divergentes produziram `FINANCE_OBLIGATION_ORIGIN_CONFLICT`.

O auditor leu os testes PostgreSQL de programada/liquidada, misto, contagens e rollback. Não executou esses testes, concorrência real ou recovery; a prova integrada é do desenvolvedor/QA e dos gates. O lock compartilhado indica serialização dos workers; não foi apresentado como teste de concorrência executado pelo revisor. O coordenador transcreveu este parecer.
