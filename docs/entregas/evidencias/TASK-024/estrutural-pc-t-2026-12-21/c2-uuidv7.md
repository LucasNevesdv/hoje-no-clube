# C2 — UUIDv7 ordenável

`nodeIdGenerator.next` usa timestamp Unix em milissegundos nos 48 bits mais altos, versão 7, variante RFC e 74 bits inicializados aleatoriamente. Chamadas no mesmo milissegundo avançam o campo de 74 bits; o relógio lógico não recua se o relógio do sistema recuar. `nodeIdempotentSaveIdGenerator` continua UUIDv5.

Provas locais: 20.000 IDs no mesmo milissegundo foram únicos e ordenados; versão, variante e timestamp foram conferidos no teste unitário `node-uuidv7.test.ts` (2/2). O fluxo PostgreSQL QA de conta, save, transferência, ledger e limpeza continuou passando 16/16 em `qa-c2-uuidv7-ledger.json` (cluster 5433, schema 32, 0/0/0 antes e depois).

`compareDueObligations` desempata por `obligationId`. Com UUIDv7, o desempate deixa de ser aleatório e acompanha a criação. A ordem de eventos em empates pode mudar; o grupo pagador é liquidado integralmente ou deixado em atraso conforme o caixa total, então esse desempate não altera o conjunto liquidado nesse caminho. A equivalência completa do mês ainda exige teste com oráculo.

Layout conforme [RFC 9562, seção 5.7](https://www.rfc-editor.org/rfc/rfc9562.html#section-5.7).
