# TASK-027 R4 · investigação focal da prévia financeira

Código publicado testado `7df9cec667ff13023022dcbd6ba8c75a5ecb8c2a`, checkout `C:\w\r4-check`. Chromium pelo script oficial e PostgreSQL 18.7 isolado na porta 55430, cluster `7724412286128362628`. A verificação de identidade precedeu as escritas das fixtures. As provas usaram contas e carreiras sintéticas.

## Resultado

O navegador abre a carreira com um resumo de revisão antiga enquanto o worker ou um comando legítimo aumenta a revisão. A primeira resposta real do financeiro chega com a revisão mais nova, caixa e data corretos. `FinancePreview` compara a revisão com a do detalhe já carregado e chama `setError(true)` ao encontrar a diferença. A data fica ausente no DOM e a tela exibe “Movimento e vencimentos indisponíveis. Abra o financeiro para tentar novamente.”. O caminho `cashMismatch` exige revisões iguais e caixa divergente, condições que os dados observados descartam.

| Prova | GET detalhe B | GET resumo B | Evidência |
| --- | --- | --- | --- |
| Natural 1 | HTTP 200, 01/02/2027, rev. 2, caixa 0 | HTTP 200, mesma data, rev. 2, caixa 0 | Prévia carregou. |
| Natural 2 | HTTP 200 em 281 ms, 01/02/2027, rev. 2, caixa 0 | HTTP 200 em 321 ms, mesma data, rev. 3, caixa 0 | Quatro obrigações criadas entre as leituras. Falhou na data esperada, após 5 s sem atributo. |
| Natural 3 | HTTP 200, 01/02/2027, rev. 3, caixa 0 | HTTP 200, mesma data, rev. 3, caixa 0 | Prévia carregou. |
| Worker real com ordem controlada | HTTP 200 em 335 ms, 01/02/2027, rev. 2, caixa 0 | HTTP 200 em 476 ms, mesma data, rev. 3, caixa 0 | Revisão 3 e quatro obrigações confirmadas em SQL antes da consulta. Aos 5 s, o DOM mostrava R$ 0,00 e indisponibilidade, com data e revisão ausentes. |
| Comando concorrente real em save novo | HTTP 200, 01/01/2027, rev. 2, caixa 5.000.000 centavos | HTTP 200, mesma data, rev. 3, mesmo caixa | Criação de obrigação de 100 centavos com vencimento em 25/01 entre as duas consultas. Mesmo estado indisponível no DOM, sem mudanças SQL no calendário e sem alternar entre carreiras. |

A contraprova do worker manteve o HTTP real. Um lock temporário de escrita em `save_finance_obligations`, no cluster descartável, ordenou a geração das obrigações depois da primeira leitura. A liberação deixou o worker terminar normalmente. A revisão 3 registrou o lote e as quatro obrigações. As revisões 4 e 5 registraram liquidações e atrasos após o primeiro resumo. A prova com comando real manteve a data e o caixa. Ela passou 1/1 porque sua asserção exigia a observação do defeito, sem respostas HTTP 5xx.

O navegador cancelou requisições de A com `net::ERR_ABORTED` tanto com B aprovado quanto no controle vermelho. O Sol registrou `Route is already handled!` ao liberar A na limpeza. Na reprodução controlada, o defeito de B ocorreu sem esse erro. O cenário com comando real confirmou a falha usando somente B. Nos recortes, a prévia não exibiu caixa de outro save.

## Evidência local

- Três resultados naturais instrumentados (`C:\w\t027r4-fresh\f06-7df-diagnostics.log`). Essa execução parcial foi interrompida após três casos F06 e não constitui uma suíte completa.
- Controle temporal com o worker (`C:\w\t027r4-fresh\f06-7df-controlled.log`).
- Comando real em carreira recém-criada (`C:\w\t027r4-fresh\f06-7df-real-concurrency.log`).
- Spec diagnóstico arquivado fora do Git (`C:\w\t027r4-fresh\f06-browser-revision-probe.spec.ts`). Ele usa imports relativos a `frontend/tests/e2e` quando colocado em checkout isolado do SHA acima.
