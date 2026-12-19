# QA integrado — snapshot_v1, API HTTP, worker e financeiro

## Ambiente e proteção

- Branch/SHA de execução: `homologação`, `435f7e21fe385b1b65f7b393ec7a8a0ad2456eba`.
- Node 26.14.0; PostgreSQL QA5438, cluster `7721002215889191840`, database `gestor_futebol_test`, role/owner `futebas_migrator`, marcador `futebas:task-004:test`, 30 migrations.
- O preflight read-only encontrou 0 contas, 0 saves e 0 cópias preexistentes; catálogo oficial d57…1987 íntegro (78.405 jogadores, 3.326 clubes e 8.232 partidas). O ensaio usou fixture sintética derivada de `catalog-small-v1.json`, declarada no relatório, sem representar carreira histórica.
- Evidências: [preflight](preflight-readonly.json), [execução final sanitizada](snapshot-http-worker.json), [harness reproduzível](snapshot-http-worker.mjs).

## Fluxo integrado confirmado

Autenticação e criação de dois saves descartáveis ocorreram pela API HTTP real. O endpoint de criação não expõe `storageModel`; com a migration vigente, os saves criados por essa rota usam o default `snapshot_v1`. A inicialização e o avanço usaram o worker CLI real (`--target=test --once --save-id=…`), sem UPDATE de data.

No save A, o GET de relógio/financeiro confirmou 01/01/2027. Um oráculo independente derivado do contrato mensal da fixture calculou recebimento de 100.000 centavos em 31/01/2027. O POST público de avanço retornou 202 e apontou essa data; o worker concluiu 30 dias e o GET posterior reportou job `completed` e data mundial 31/01/2027.

Reconciliação HTTP/PG do clube selecionado: abertura 5.000.000 centavos + recebimento 100.000 − despesas salariais 800.000 = saldo 4.300.000; `reconciled=true`. As três obrigações do clube (recibo de 100.000 e dois salários de 400.000) e suas transações foram liquidadas em 31/01, sem evento financeiro futuro. O save B permaneceu em 01/01. Replay da mesma chave/revisão retornou 202 com `idempotency-replayed=true`; contagens permaneceram em 67 recibos, 74 eventos e 5 transações.

Tempo do fluxo HTTP/worker/PostgreSQL com fixture pequena, dois saves, 30 dias, leituras e cleanup: 6,9 s. A rodada Playwright final também reabriu o mesmo save e verificou Financeiro antes e depois de reload em 1440×900, paisagem touch 844×390 e 667×375. Em todas as dimensões, a central mostrou `31 de janeiro de 2027`, Financeiro mostrou `R$ 43.000,00`, reload manteve `2027-01-31` e zero HTTP 5xx/erros de página foram registrados. Seis capturas reais (antes/depois) estão em [screenshots](screenshots/). O JSON tem `browser.viewportRuns` com três dimensões. Esse tempo e essa fixture não são benchmark do catálogo oficial.

## Tentativas preliminares de harness — não são defeitos de produto

1. **Fixture inválida:** a primeira versão omitiu `valor_anual`/formatação monetária válida. O worker registrou bloqueio de geração financeira e a leitura de relógio retornou 500. A fixture foi corrigida para valores decimais em centavos válidos; no reteste, GET relógio retornou 200. A tentativa está em [failure-01](snapshot-http-worker-baseline-failure-01.json). O 500 pertence ao harness inválido e não é atribuído ao produto.
2. **Oráculo incompleto:** o harness passou `monthlyCents` sem o campo requerido `annualCents`, causando `BigInt(undefined)` depois dos GETs terem retornado 200. Corrigido sem alteração de produto; cleanup confirmou o inventário original.
3. **Coluna errada no SQL:** o harness consultou `obligations.status`; o schema usa `state`. Corrigido após ler a migration.
4. **Expectativa de replay:** o endpoint reproduziu 202 (resposta original continha job) com o header de replay verdadeiro, não 200. O oráculo foi corrigido para comparar contagens antes/depois; nenhuma duplicação ocorreu. A tentativa e o resultado final estão preservados no [failure-03](snapshot-http-worker-baseline-failure-03.json) e na evidência final.
5. **Oráculos visuais:** a primeira checagem esperava data numérica, mas a central renderiza data longa pt-BR; a rodada seguinte usou um locator amplo para o saldo, que encontrou cinco ocorrências e falhou em strict mode. Nenhuma das falhas alterou o produto nem deixou save: cleanup passou em ambas. O helper final restringe o saldo à região acessível “Resumo financeiro”; a execução final passou nos três viewports e produziu as seis capturas.

As três tentativas de harness terminaram com cleanup e inventário igual. O artefato final mantém apenas `cookieIssued: true`; a sessão e a conta QA foram invalidadas pela exclusão da conta descartável. A cópia local não sanitizada foi removida após a sanitização, e o scanner não encontrou valores `futebas_session` nos JSONs publicados. Nenhuma senha/cookie foi incluída neste relatório.

## Limites e estado

| ID | Prova | Resultado | Oráculo |
|---|---|---|---|
| QA24-SNAP-HTTP-01 | Login e criação dos saves A/B pela API | PASSOU | HTTP 200/201; cookie mantido apenas em memória |
| QA24-SNAP-HTTP-02 | Inicialização snapshot_v1 pelo worker CLI | PASSOU | Dois saves `ready`; logs do worker |
| QA24-SNAP-HTTP-03 | Leitura de relógio/financeiro antes do avanço | PASSOU | HTTP 200, worldDate 01/01/2027, caixa e agenda conferidos |
| QA24-SNAP-HTTP-04 | POST de avanço e conclusão pelo worker | PASSOU | HTTP 202, 30 dias, job completed em 31/01/2027 |
| QA24-SNAP-HTTP-05 | Receita/salários/ledger e saldo em centavos | PASSOU | Oráculo 100.000; despesas 800.000; saldo final 4.300.000; reconciliação true |
| QA24-SNAP-HTTP-06 | Isolamento e replay | PASSOU | Save B não avançou; replay 202 sem alterar contagens de receipt/event/transaction |
| QA24-SNAP-UI-01 | Reabrir a carreira pela interface e recarregar financeiro | PASSOU | Mesmo save; central 31 jan; R$ 43.000; reload preservado em 1440×900, 844×390 e 667×375; zero 5xx/erros de página; seis capturas reais |
| QA24-SNAP-HARNESS-01 | Fixture com dinheiro malformado | FALHA DE HARNESS | Worker reportou entrada inválida; tentativa guardada separadamente; sem atribuição ao produto |
| QA24-SNAP-HARNESS-02 | Campos do oráculo e SQL de estado | FALHA DE HARNESS, CORRIGIDA | `annualCents` ausente e coluna `status` inexistente; reteste final passou |
| QA24-SNAP-HARNESS-03 | Código HTTP esperado no replay | FALHA DE ASSERTION, CORRIGIDA | API devolveu 202 idempotente; comparação final de contagens ficou igual |

- API, Postgres, worker CLI, replay e isolamento de save foram provados em um fluxo combinado `snapshot_v1`.
- A tentativa que retornou HTTP 500 foi capturada somente como status no harness inicial; essa versão não armazenou body/stack e o logger estava em `silent`. O reteste com a fixture corrigida retornou HTTP 200. Não há evidência para classificar o primeiro 500 como defeito de produto.
- A prova navegador confirmou reabertura e persistência visual no mesmo save, inclusive paisagem touch. Não representa execução em aparelho físico.
- Não é benchmark oficial anual/cruzado. A medição oficial do catálogo e seu relatório pertencem ao engenheiro/desenvolvedor/coordenação.
- QA5438 foi liberado após postflight: 0 contas/saves/cópias; 27 versões de catálogo; 78.405 jogadores oficiais; 30 migrations. Nenhum listener próprio ficou ativo. Scanner final no JSON não encontrou padrões de sessão, cookie, senha, authorization, Bearer ou URL PostgreSQL.

## Medição oficial isolada — gate atingido, EXPLAIN não executado

Uma segunda experiência oficial, separada do fluxo de interface e sem liquidação, iniciou avanço por HTTP até `processing_date=2027-01-31`, cursor `2027-01-30`, em 267 passos do world worker. O recurring worker isolado então executou 208 lotes e materializou 78.348 salários `salary.player` e 9.978 receitas externas (6.652 patrocínios e 3.326 TV), total 88.326 `scheduled`, zero `settled`. Duração total 2m49,740s.

O harness recebeu as contagens corretas, mas comparou `januarySalaries`, enquanto o PostgreSQL normalizou o alias não citado para `januarysalaries`; um falso assertion interrompeu a tentativa antes da contagem do ledger e dos dois `EXPLAIN ANALYZE`. Não houve retry. **Ledger row count e planos são NÃO TESTADOS** e nenhum custo causal de SQL foi inferido. A tentativa inicial em 01/01 também encerrou antes dos planos por premissa errada sobre a etapa de salários; seu detalhe está em [official-query-plan-block](official-query-plan-block.md). Ambos os ensaios fizeram cleanup e postflight 0/0/0; o artefato oficial está sanitizado.
