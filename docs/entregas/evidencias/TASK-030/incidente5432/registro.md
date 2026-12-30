# Incidente de destino do runner durante a TASK-030

Em 30/12/2026, o coordenador executou um filtro Vitest por nome no checkout principal. O filtro `match-simulation` também seleciona `backend/tests/integration/match-simulation-qa.integration.test.ts`. O comando npm carregou o `.env` existente e os URLs de teste apontavam para `127.0.0.1:5432/gestor_futebol_test`. A execução deveria ter usado exclusivamente um cluster QA verificado.

## Alterações confirmadas

A consulta posterior, em transação somente leitura, encontrou 38 migrations aplicadas às 11h07, das versões 0051 até 0088, e a 0089 aplicada às 11h23. O inventário posterior tinha zero contas, zero saves, onze versões de catálogo e 89 migrations. O teste importa uma versão sintética de catálogo, cria contas próprias e inicializa dois formatos de save. Seu `afterAll` exclui somente os UUIDs das contas que ele criou. O código desse teste não executa reset global.

A migration 0089 ficou aplicada com checksum `92b893323b540e00f17f8621ce2e8d8b1553a705407cd60a49fc2bf6253dc940`. O arquivo foi congelado nesse conteúdo. Qualquer correção posterior exigirá migration incremental.

Não há inventário imediatamente anterior dessa base nesta execução para afirmar igualdade integral de todos os dados. O banco de desenvolvimento da porta 5432 não foi alvo dos testes. A inspeção do incidente usou apenas o banco de teste e consultas de leitura. [Inventário e datas de aplicação](inventario-somente-leitura.json)

## Contenção

O usuário foi informado durante a execução. O coordenador interrompeu o uso desse destino. Não houve tentativa de desfazer migrations ou de remover catálogos residuais. Não foi executado reset, restore ou limpeza adicional em 5432.

Os próximos testes usam checkout próprio sem `.env`, contexto QA explícito e verificação das cinco variáveis de conexão, além de nome, porta, owner, marcador e identificador do cluster. O cluster funcional autorizado da TASK-030 é o novo 55475. A correção do runner mantém a configuração pessoal do checkout principal.

Este incidente permanece como falha operacional da execução. O resultado de uma suíte posterior em QA não o elimina.

## Decisão de Lucas

Após perguntar o que havia ocorrido e receber a explicação do coordenador, Lucas respondeu em 30/12/2026 que não havia problema. Essa resposta autoriza manter o estado atual do banco de teste e prosseguir com a execução no QA isolado. A exceção é específica a este incidente. Ela não equivale ao aceite pessoal da TASK-030 nem a autorização para novos experimentos em 5432. O registro factual e a ausência do inventário anterior permanecem.
