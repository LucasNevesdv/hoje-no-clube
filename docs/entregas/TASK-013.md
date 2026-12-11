# TASK-013 — Retomada consistente e recuperação

Data: 11/12/2026. Estado técnico: APROVADA por Lucas em 11/12/2026. Decisão: [aceite da TASK-013](../decisoes/2026-12-11-aceite-task-013.md).

## Caminho transacional

A rota PATCH existente conserva `Idempotency-Key` e `expectedRevision` como string. A sessão fornece a conta; `requireSaveAccess` verifica propriedade. A aplicação normaliza o nome e executa a unidade de trabalho em uma conexão PostgreSQL.

O caminho existente já bloqueava o save e a chave idempotente, comparava tipo, formato do comando, revisão de origem e hash do conteúdo antes de executar um comando novo. Um recibo anterior retorna seu resultado original mesmo após avanço de revisão. Para comandos novos, a atualização da revisão é condicional; nome, revisão, recibo, evento e outbox ficam no mesmo commit. A resposta ocorre depois do commit. Esse caminho foi preservado e recebeu a prova que faltava.

## Formato e recuperação

A migration 0013 acrescenta `save_schema_version` e origem do reconhecimento. A resposta de leitura informa a versão e um diagnóstico de incompatibilidade; saves incompatíveis não são sinalizados como carregáveis nem aceitam novas mutações. O formato do comando permanece separado da versão do save.

O comando real é `npm run save:recover -- diagnose|copy|read-copy`, documentado em [recuperacao-save.md](../recuperacao-save.md). Diagnóstico não escreve. Cópia usa uma transação `REPEATABLE READ`, preserva origem e revisão e valida o snapshot com o mesmo carregador usado na leitura posterior da cópia. A área administrativa não participa das vagas, jobs ou outbox. Não copia credenciais nem sessões.

Uma cópia de formato 1 pode receber a transformação conhecida para 2; o original conserva sua versão, data e histórico. Formato desconhecido gera uma cópia somente de diagnóstico. Não há substituição automática do save original.

## Evidências observadas

O teste de API usa contas temporárias e processos Node separados em `gestor_futebol_test`:

- Resposta descartada após a renomeação: replay retornou o resultado original sem alterar revisão, recibos, eventos ou outbox.
- Após outra renomeação, o recibo da revisão 1 ainda retornou o resultado da revisão 2; o banco continuou na revisão 3.
- Chave reaproveitada com outro nome: conflito 409.
- Duas requisições concorrentes partindo da revisão 3: respostas 200 e 409, revisão final 4 e nome vencedor preservado.
- Trigger restrito à conta temporária provocou falha na escrita da outbox depois das demais escritas. A resposta foi 500; nome, revisão, recibos, eventos e outbox voltaram integralmente ao estado anterior. Removido o trigger, o mesmo retry confirmou revisão 5.
- Outra conta recebeu 404 ao consultar e alterar o save, inclusive reutilizando chave conhecida. Os testes anteriores mantêm cinco vagas por conta sob concorrência.
- A API foi encerrada e iniciada em outro processo. O cookie de sessão persistido continuou válido e recuperou o nome `Atomic retry` na revisão 5.

A prova de recuperação passou usando o mundo completo da fixture de alinhamento: o comando CLI criou a cópia, o carregador conferiu o snapshot, a versão desconhecida ficou diagnosticada e a transformação legada modificou apenas a cópia. Nome, revisão, vagas, partidas e classificação do original permaneceram iguais. Corrupções temporárias de classificação e de resultado futuro foram detectadas, com rollback integral da fixture.

## Verificação final

- `npm run test:world-initialization`: 12 testes passaram, incluindo queda real do worker e recuperação após 60 segundos de lease.
- `npm run test:save-consistency -- --silent=false`: seis testes passaram; execução de CLI, API em processos distintos e PostgreSQL real.
- `npm test`: 63 testes em 14 arquivos passaram, incluindo o diagnóstico HTTP de formato incompatível.
- `npm run lint`, `npm run typecheck`, `npm run verify:architecture` e `npm run build`: passaram.
- Chromium correspondente ao Playwright 1.65.0 instalado; `npm run test:e2e`: quatro testes passaram.
- Migrations 0012 e 0013 aplicadas em desenvolvimento e teste. `npm run catalog:verify` confirmou o catálogo oficial preservado.
- `npm run dev`: `/healthz` respondeu 200 com `status: ok`; frontend respondeu 200 com título Gestor de Futebol. O terminal Windows transmitiu Ctrl+C como tecla, exigindo tratamento explícito no supervisor. Após o ajuste, Ctrl+C encerrou backend e frontend com código 0, e ambas as portas ficaram livres. O tratamento de SIGINT/SIGTERM continua disponível.

O lockfile não mudou. `.env` permanece ignorado. A conta pessoal de Lucas não foi criada pelos testes. Provas de queda, conflito e corrupção ocorreram exclusivamente em `gestor_futebol_test`.

## Ambiente e limites

Node 26.14.0, npm 11.21.3 e PostgreSQL 18.6 na porta 5432. O catálogo de desenvolvimento mantém o hash oficial e suas contagens. O primeiro marco está no commit `55286de94191687645ed75501b09f477fd50e5a4`.

A cópia utilizável é lida pelo carregador administrativo; não é publicada como uma sexta carreira. O snapshot completo é materializado em memória. A alimentação esportiva real permanece nas DAT/CON; esta entrega não pesquisou elencos nem abriu publicamente os 96 países.
