# Parecer independente complementar · TASK-028 R3 · CI

Modelo GPT-6.2 Sol (gpt-6.2-sol). Base 43b6634cfdf69b672685ca1afb3c02007f4627f8. Candidata 6e2ff30a1140b3e1dcd77d0d9213e772ae85dab4 em homologação, conferida via git ls-remote e checkout destacado em C:/w/r3-sol28. Este complemento vincula a prova da CI ao parecer funcional anterior.

## Falha da primeira execução

Conferi o log bruto do job 162448862357 da CI #128. A consulta GET de resumo financeiro req-jw retornou HTTP 500 durante a campanha de escudos, perto de 11:21:58.9 UTC. O erro de aplicação registrou SQLSTATE 53100, e o contêiner PostgreSQL 18.6 registrou o mesmo segmento /PostgreSQL.3835088048 e a tentativa de ampliação para 8.388.608 bytes. O comando docker create usava as opções de healthcheck sem parâmetro explícito de memória compartilhada. O Playwright executou 53 cenários e pulou dois. O monitor registrou um 5xx esperado e um inesperado e fez o job falhar. A passagem dos asserts de tela durante a leitura de fundo não atendia ao critério de saída. [CI #128](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52508762212/job/162448862357)

## Mudança revisada

O delta contém seis arquivos. A única alteração executável é --shm-size=256m nas opções do serviço PostgreSQL da CI, em .github/workflows/ci.yml. Os demais arquivos registram evidências. Conferi a ausência de alterações em código, migrations, testes, dependências, comandos do job ou monitor de HTTP. git diff --check passou e a árvore está limpa. As 58 verificações Vitest e os 12 cenários Chromium do parecer funcional continuam aplicáveis ao mesmo produto. Não reiniciei a instância local porque a falha ocorreu no contêiner Linux do job. Recalculei as medianas do ensaio pareado a partir das 48 medidas registradas. As seis medianas coincidem com as casas decimais publicadas.

## Prova na candidata

A CI #130 passou no job 162454912361. O log de checkout confirmou homologação e o SHA completo 6e2ff30a1140b3e1dcd77d0d9213e772ae85dab4. Às 11:26:43 UTC, o comando real docker create iniciou o serviço postgres:18.6 com --shm-size=256m. A campanha de escudos encerrou as três visitas a carreiras e o log integral não registrou SQLSTATE 53100 nem erro de expansão de segmento compartilhado. O Vitest passou 541, com um opt-in pulado. O Chromium passou 53, com dois opt-ins da TASK-024 pulados, em 4,7 minutos. O monitor registrou um 5xx esperado e zero inesperados. Provisionamento, migrations, lint, tipos, arquitetura, limpeza da base efêmera e build concluíram com sucesso. [CI #130, log e etapas](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52510540570/job/162454912361)

## Decisão técnica

**Sem bloqueio identificado para 6e2ff30.** A prova real exigida foi executada na mesma branch, com o novo limite e a mesma cobertura elegível do navegador. O erro de #128 permanece registrado. Este resultado cobre esta execução sob a carga da suíte. O aceite pessoal permanece com Lucas.
