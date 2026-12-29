# Auditoria de recibos e aberturas

A leitura do PostgreSQL comparou cinco carreiras R3 em 55457 e cinco C4 em 55458, com oráculos iniciais idênticos, catálogo oficial e data final de 01/08/2027. Os papéis, marcadores e identificadores das instâncias foram verificados. As transações de captura foram `REPEATABLE READ READ ONLY`.

Cada carreira tinha 637 recibos financeiros na mesma ordem, sendo 416 `finance.recurring-batch` e 221 `finance.obligations-process-due-step`. Os 497 eventos vinculados tinham outbox. O total das liquidações registradas nos recibos foi de 1.361.123.165.000 centavos. O digest canônico dos cinco pares foi `8f17ed23ba3340f947b8f3d68ed4fb9d2450604966e2fb82d020d7e7e389b316`.

1. O oráculo verifica em cada save a chave de idempotência e o hash originais, usando o cursor persistido nos lotes recorrentes e data, revisão e save nos recibos de liquidação. A data efetiva do pedido integra a entrada verificada.
2. A comparação substitui somente as identidades derivadas de cada save. Identidades de obrigações e transações persistidas são ligadas às respectivas origens. Eventos são ligados à revisão, índice e tipo. Para artefatos de liquidação agrupada que só existem no conteúdo do recibo, são preservadas as referências pela chave canônica, o campo e a posição original na lista. Um UUID inesperado fora desse contrato aborta a prova. São preservados conteúdo, ordem, nomes e centavos.
3. As 3.326 aberturas por carreira também coincidiram em identificador de clube, catálogo, valor, `opening_source` e `source_reference` integral. Digest dos cinco pares `91fe0408ba93f97539f0f4dbca3b30679d93a491f7b881e64349b8ae768dd33b`.
4. Três controles negativos foram rejeitados. Trocamos dois recibos de ordem, alteramos um nome de beneficiário e acrescentamos um centavo a uma liquidação. Cada variante falhou na comparação de recibos.

Use as ações `receipt-capture`, `opening-capture` e `compare` de `backend/tests/qa/match-simulation-r4-finance-oracle.mjs`. Os originais do QA estão em `C:/w/t029r3-runs`, fora do Git.
