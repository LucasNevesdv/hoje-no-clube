# QA independente — baseline anterior ao patch

Baseline `a1fe9aaaad423e43c996768188002451843ed998`, branch `homologação`. Antes da execução da regressão, `git diff --name-only -- backend/src/modules/finance frontend/src/features/finance` retornou vazio. As alterações simultâneas do coordenador eram documentais. Os resultados estruturados e as identidades das fixtures estão em [qa-baseline.json](qa-baseline.json).

## Ambiente e proteção

Node v24.16.0; PostgreSQL 18, cluster exclusivo `FUTEBAS-QA-TASK023-REV-5435`, endpoint `127.0.0.1:5435/gestor_futebol_test`. Usuários de execução/migration: `futebas_app`/`futebas_migrator`; owner `futebas_migrator`, marker `futebas:task-004:test`, 27 migrations. Preflight independente confirmou inicialmente 0 contas, 0 saves e 0 cópias. Foram criados catálogo, conta e dois saves descartáveis próprios. Nenhum banco original, carreira pessoal ou cópia de recuperação foi acessado. Não houve reset. Sessão HTTP descartável ficou somente em memória; nenhum segredo foi registrado.

## Reproduções

| Achado | Prova anterior à correção | Resultado |
| --- | --- | --- |
| FIN-023-01 | HTTP autenticado de overview em 01/01/2027, nos dois modelos de save | Antes da materialização: R$ 20.000.000; depois de somente janeiro: R$ 24.000.000; esperado em dezembro: R$ 32.000.000. Regra anual omitida. |
| FIN-023-02 | Inspeção independente do cliente e da tela | Ausência da ação `pay-category` confirmada estaticamente. Navegador e ação de pagamento não foram executados nesta fase. |
| FIN-023-03 | Comparação direta de `impactAt` com `salaryForCompetence` | Admissão 16/01/2027, término exclusivo 01/01/2028, salário mensal R$ 3.100: simulador R$ 3.100 versus regra real R$ 1.600. |
| FIN-023-04 | Overview HTTP; financiamento e estorno reais pelos comandos financeiros; consulta de conciliação; leitura da tela | Composição por categoria ausente; UI usa UUID original no texto do estorno. Caixa e dívida do par financiamento/estorno reconciliaram corretamente. Não foi reproduzido erro aritmético nesse par. |

Oráculo independente de FIN-023-01: R$ 20 milhões de caixa + R$ 30 milhões de TV + R$ 18 milhões de patrocínio − R$ 36 milhões de folha = R$ 32 milhões. A folha foi representada por um termo salarial efetivo de funcionário; salários do catálogo QA foram zerados para isolar a soma. TV e patrocínio são metadados do catálogo fixado da fixture, ativos no período; não se fabricaram 12 competências persistidas.

Nos dois saves, GET não mudou contagens de obrigações, transações, eventos, outbox, recibos nem aberturas. Antes do GET havia 0 obrigações; após agendar somente janeiro havia 2 (TV/patrocínio). Os dois modelos deram os mesmos valores incorretos. Materializar janeiro alterou uma previsão que deveria conhecer os contratos de todo o horizonte.

No FIN-023-04, financiar e estornar R$ 100 devolveu caixa a R$ 20.000.000, líquido a R$ 0 e dívida a R$ 0. O estorno retornou `classification: Estorno`, `category: Outros`, `cents: -10000` e o vínculo com a transação original. A limitação comprovada é de composição/apresentação; não se inferiu defeito de centavos sem prova.

## Comandos e resultados

Executados com URLs explícitas do endpoint QA e sem carregar `.env`:

```powershell
$env:TEST_DATABASE_URL='postgresql://futebas_app@127.0.0.1:5435/gestor_futebol_test'
$env:TEST_MIGRATOR_DATABASE_URL='postgresql://futebas_migrator@127.0.0.1:5435/gestor_futebol_test'
node --import tsx backend/tests/qa/task023-review-baseline.ts
node --import tsx backend/tests/qa/task023-review-baseline-reversal.ts
node --import tsx backend/tests/qa/task023-review-regression.ts
```

Setup baseline: exit 0, dois modelos comparados. Houve tentativa inicial abortada na preparação de fixture porque substituir `financial_data` removia o saldo inicial exigido; corrigiu-se somente o harness para fazer merge do JSON. A tentativa não alterou produto e deixou catálogo exclusivamente QA. Reversal: exit 0, conciliação verificada. Regressão com oráculo correto: **exit 1 esperado antes do patch**, com duas falhas: ambos receberam `2400000000` centavos quando esperado `3200000000`. Nenhum teste foi pulado nesses scripts; eles são harnesses independentes e não representam execução da suíte completa.

O setup exige DB inicialmente vazia e não deve ser repetido sobre a massa atual. As fixtures permanecem disponíveis para o desenvolvedor e para a regressão, que é somente leitura e pode ser repetida sem mudar as assertions. Reserva exclusiva do DB foi explicitamente liberada após as provas; testes pós-patch dependem de nova reserva.

Após o patch remover a função de cálculo do frontend, o harness histórico guardou uma cópia identificada da função antiga para continuar compilável. A execução original registrada acima importou o código real anterior à correção. Não se reexecutou o setup nem se substituiu evidência histórica por uma execução da cópia.

## Parecer desta fase

Bloqueia tecnicamente pelos FIN-023-01 e FIN-023-03 reproduzidos; FIN-023-02 confirmado estaticamente e FIN-023-04 confirmado na apresentação/composição. Não é aceite. Navegador, casos adversariais adicionais e prova anual contra liquidações reais continuam pendentes do patch.
