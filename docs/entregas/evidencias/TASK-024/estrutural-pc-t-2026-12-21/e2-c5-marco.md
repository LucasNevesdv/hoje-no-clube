# TASK-024 — marco E2/C5 no PC T

Estado: medição intermediária; meta inferior a 10 s ainda não atingida. Sem aceite da TASK-024.

## Execução oficial

- Cluster QA isolado PostgreSQL 18.7, porta 5433, banco `gestor_futebol_test`, marcador `futebas:task-004:test`; pré e pós voo sem contas/saves/cópias remanescentes e catálogo oficial preservado.
- Avanço anual com cruzamento de mês pelo worker normal: 63.401,4917 ms de worker e 64.911 ms até utilização. Baseline E0: 176.008 ms de worker.
- Resultado: 88.326 obrigações liquidadas, 88.326 transações, 176.652 partidas com soma zero e 3.326 clubes conciliados. Evidência em `e2-annual-clean-c5-0040/`.
- Dia de fechamento: leitura 3.919,3862 ms, cálculo 10.905,3971 ms, escrita antes do COMMIT 40.687,5689 ms, outras operações 27,3028 ms e COMMIT 3.007,0989 ms. Dias sem trabalho financeiro evitam carregar o catálogo financeiro inteiro.
- O extrato foi aberto pelo navegador no fluxo normal, com duas folhas de R$ 4.000, duas partidas por pagamento e saldo final compatível. Evidência em `e2-normal-flow/` e `frontend/tests/e2e/task024-c5.spec.ts`.

## Integridade e gargalo restante

- Migrations incrementais 0038, 0039 e 0040 foram aplicadas somente no QA isolado; 0040 substitui o plano quadrático da 0039 por diferença de conjuntos. Em teste misto de 10 mil itens, COMMIT 403,7 ms. Inserção direta inválida, alteração de evento e identidade de outbox foram rejeitadas nos testes negativos.
- No perfil anual, `UPDATE save_finance_obligations` custou 10,338 s para 88.326 linhas e `INSERT save_finance_obligations` 7,241 s para 88.326. A implementação ainda insere a obrigação agendada e atualiza para liquidada no mesmo dia. Este é o alvo E3.
- As tentativas anteriores em 0038 e 0039 expiraram no COMMIT e não foram usadas como prova de desempenho. Seus logs e recuperação do QA permanecem registrados.
- SQL normalizado, atividade do cluster, fases do worker e prova de limpeza estão em `e2-annual-clean-c5-0040/`.
