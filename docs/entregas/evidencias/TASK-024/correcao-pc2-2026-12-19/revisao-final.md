# Parecer independente — TASK-024 — checkpoint PC 2

**Baseline revisto:** `435f7e21fe385b1b65f7b393ec7a8a0ad2456eba`. Revisão somente de leitura; sem consulta aos bancos e sem execução de testes pelo revisor.

## Decisão

Manter `TASK-024 EM_ANDAMENTO`, sem aceite de Lucas, e `TASK-025 NAO_INICIADA`. A prova funcional integrada passou, mas não há correção ou melhora de desempenho demonstrada. O benchmark anual anterior parou aos 540 s sem concluir janeiro; o cruzado levou 476,98 s.

## Evidências confirmadas por leitura

- O fluxo `snapshot_v1` criou dois saves descartáveis por HTTP, avançou 30 dias pelo worker CLI, reconciliou abertura de 5.000.000 + receita de 100.000 − despesas salariais de 800.000 = 4.300.000 centavos, verificou replay sem duplicação e manteve o save-controle em 01/01.
- QA reporta que o mesmo save foi reaberto no navegador. Data e saldo persistiram após reload em 1440×900, 844×390 e 667×375, sem 5xx ou erros de página. Inspecionei as seis capturas financeiras; contêm somente a fixture Northvale e dados de teste. A central foi confirmada por asserção de navegador, mas não tem captura própria.
- O cleanup reportado voltou a 0 contas/saves/cópias e preservou catálogo e migrations.
- Na tentativa oficial de diagnóstico, o worker chegou a `processing_date=31/01`, cursor `30/01`; 208 lotes do recurring worker materializaram 78.348 salários + 9.978 receitas, 88.326 `scheduled`, zero `settled`, em 2m49,740s. O harness acessou `januarySalaries`; o PostgreSQL devolveu o alias não citado como `januarysalaries`, causando falso erro antes do ledger count e do `EXPLAIN`. Não houve retry.
- Portanto, ledger count e planos SQL são **NÃO TESTADOS**. A medição terminou com trabalho agendado, sem liquidação/reconciliação, e não pode ser descrita como benchmark completo ou melhora.
- Varredura dos JSONs não encontrou padrões de sessão/cookie, URL PostgreSQL com credencial, Bearer, password ou token.

## Limites

O parecer inicial e este adendo são leitura das evidências; o revisor não afirma ter reproduzido o fluxo, consultado PostgreSQL ou executado suites. Nenhuma alteração de produto foi submetida a revisão porque não houve patch de produto. Uma futura correção de desempenho exige nova revisão independente, planos reais e benchmark oficial completo.
