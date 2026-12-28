# TASK-028 · Parecer independente 1

Candidata auditada `be91fcd9600bc452e5b34bb45eb347f681d23570`. Base R4 `ee22c4df53875dff987e08fb8ba3a6cb7cd704d5`. O commit documental de aceite da 027 `077668c27e7fb54ff7157e6c3798adb0a79e4ffd` está entre eles. O `git ls-remote` devolveu a candidata como HEAD de `origin/homologação`. A candidata foi instalada por `npm ci` em `C:\w\s28`. O diff passou em `git diff --check`. O último commit contém documentação e evidências, e a revisão percorreu o alcance completo desde a R4.

Modelo de execução confirmado pelo coordenador, `gpt-6.2-sol`, agente `revisor`.

## Provas executadas

- Chromium, API 4493/web 4482, PostgreSQL QA 55431 verificado. `npm run test:e2e -- task028-sports.spec.ts --output C:\w\t028-perf\sol\playwright` passou 12 casos em 59,8 s, zero 5xx. Cobriu remarcação, adiamento, reabertura por novo contexto, edição cruzada, copa externa com pênaltis, secundária, fase e grupo, intercontinental, dois saves do mesmo clube, resposta real retida, conta sem acesso, sessão expirada, retry, legado, link direto, foco, teclado, troca de orientação e paginação.
- Reconciliação própria `task028-sol.spec.ts`. A SQL expandiu cada placar confirmado do PostgreSQL em uma linha para cada clube, somou pontos e V/E/D/GF/GA por clube e ordenou por pontos e saldo. Comparou todos os campos calculados dos quatro clubes com a resposta HTTP da edição e verificou conservação de gols. Passou em 1,2 s, zero 5xx.
- Prova oficial própria `task028-sol-official.spec.ts`, QA 55428, catálogo oficial validado no servidor Chromium. Inverti as posições dos 20 clubes de uma Série A descartável, conferi a troca dos IDs e URLs das imagens da primeira e última linhas após reload e validei que ambas as imagens de escudo renderizaram com largura natural positiva. Passou em 2,9 s, zero 5xx. A captura está em `playwright-official`.
- O ensaio em 55431 mediu 223,1 ms até a primeira central utilizável e 255,4 ms até terminar as prévias. Na reabertura, 148,8/163,5 ms. O avanço comum chegou a 441,2 ms até utilização e 449,1 ms até a prévia, com uma resposta esportiva após o avanço. A ficha e o diretório foram consultados sob demanda. O avanço passou tanto com tráfego normal quanto com o GET financeiro real retido. O diff não altera backend do worker, cálculo financeiro ou migrations.
- Examinei os pares PC T do relatório `desempenho.md` e os JSON de volume e pareamento. Os piores tempos medidos pela equipe foram 607 ms em dia comum, 3.306,9 ms no fechamento, 463,1 ms na virada. As duas duplas, em ordem invertida, têm os mesmos saldos em centavos e revisão após cada transição. A equipe instrumentou oito SELECTs na central, uma busca de clubes em lote e 2.273 bytes JSON de saída SQL. Esses pares e a instrumentação SQL são evidência da equipe, além da minha reexecução local em dados sintéticos.
- O catálogo oficial verificado tem 96 países, 200 referências de divisão/grupo, 3.326 clubes, 78.405 ocorrências de atletas e 8.232 jogos-base. A edição oficial anual que exercitei materializou 20 clubes. O material publicado registra a Bundesliga cruzada 2027/28 e os retornos vazios de continentais e intercontinentais nos saves oficiais medidos. A copa externa, fase internacional secundária e intercontinental foram verificadas com a fixture persistida em PostgreSQL, e a ausência nas carreiras oficiais da amostra é cobertura de dados.

## Integridade

Árvores originais e seus arquivos locais foram preservados. Usei apenas os dois clusters QA autorizados e conferidos. O 55428 manteve o catálogo ativo e as contas preexistentes. As alterações em classificações foram restritas à carreira criada para o ensaio, cuja conta foi removida ao final. Nenhuma edição de produto, stage, commit, push, mudança de controle QA ou aceite pessoal. As specs temporárias estão em `C:\w\s28\frontend\tests\e2e`.

## Decisão 1 · BLOQUEIA

Dois defeitos de navegação reproduzidos diretamente no SHA auditado mantêm em aberto os critérios obrigatórios de continuidade e paginação da TASK-028. A revisão da próxima candidata precisa de um SHA próprio. Este parecer técnico não registra aceite pessoal.

### [S2] SOL-028-01 · Busca exibe filtro diferente do aplicado após Voltar

- Estado reproduzido no Chromium. Código em `frontend/src/features/competitions/competitions-screen.tsx:90`. O campo usa `defaultValue` e mantém a mesma chave dentro do país e escopo. O histórico troca `q`, porém o valor editado do campo sobrevive.
- Pré-condição. Edição de liga aberta por link direto na mesma carreira. Pesquisar `sol-primeira`, esperar o URL, abrir **Fases e resultados**, pesquisar `sol-segunda`, esperar o URL e usar Voltar do navegador.
- Esperado. URL, lista e campo recuperam `sol-primeira`. Observado. O URL recuperou `q=sol-primeira` e o campo permaneceu `sol-segunda` por todas as 14 verificações em 5 s. O jogador vê um filtro diferente da consulta aplicada. Um reload corrige a apresentação.
- Evidência. `frontend/tests/e2e/task028-sol.spec.ts:188`, `playwright-search`, screenshot `sol-search-history.png` e falha da asserção `toHaveValue`. Zero HTTP 5xx.
- Correção mínima. Sincronizar o valor visível com `q` ao restaurar uma entrada no histórico. Reexecutar Voltar/Avançar entre entradas de mesma edição e país, digitação com debounce, Back após busca vazia e ação logo após digitar.

### [S2] SOL-028-02 · Link para página de pendências vazia esconde o retorno à página anterior

- Estado reproduzido no Chromium. Código em `frontend/src/features/competitions/competitions-screen.tsx:157`. O bloco e o paginador aparecem só quando `edition.pending.length > 0`.
- Pré-condição. Edição com uma pendência sem data na primeira página, confirmada pela API. Abrir por URL direta o mesmo resultado com `tab=results&pendingPage=2`. Esse estado também pode surgir depois que as pendências de uma página já aberta forem resolvidas.
- Esperado. Recuperar uma página válida ou oferecer **Anterior**, com estado vazio explícito. Observado. A edição carregou e a interface suprimiu a seção de pendências e a paginação. O jogador perde acesso aos itens da primeira página a partir desse link, sem explicação. Reabrir a edição sem o parâmetro permite recuperar a lista.
- Evidência. `frontend/tests/e2e/task028-sol.spec.ts:245`, `playwright-boundary`, falha da asserção de navegação **Páginas de pendências** com **Anterior**. Zero HTTP 5xx.
- Correção mínima. Preservar recuperação da paginação no estado vazio fora da primeira página, como no calendário, ou normalizar o URL para uma página válida. Reexecutar página 1, última página e link/reload após redução do total.

## Verificações complementares

- `npm test -- task028-sports-qa.integration.test.ts task028-sports-ties.test.ts` passou 7 testes em dois arquivos em 11,79 s. O cenário C03 valida dois processos HTTP e dois processos worker diferentes, com a mesma partida, data efetiva, estado e revisão reabertos após a reinicialização e com o save irmão intacto.
- `task028-sol.spec.ts:219` passou em 1,8 s em Chromium. Interceptei o GET de resumo esportivo inicial e mantive a resposta pendente durante o avanço. O botão ficou habilitado, o backend confirmou a nova data, a prévia aceitou a leitura do novo dia e só então liberei a primeira requisição. Zero HTTP 5xx.
- A primeira tentativa de abrir a tabela oficial imediatamente após entrar direcionou para o diretório geral, antes de a prévia resolver a edição. A prova de escudos usa a pré-condição de prévia carregada. A primeira tentativa do cenário de busca caiu no mesmo caminho e foi substituída por URL direta para testar o histórico entre entradas da edição.
- O alcance desta revisão tem catálogo oficial anual e fixture de edição cruzada. Os pares oficiais de desempenho e a cobertura oficial da Bundesliga vêm dos dados da equipe. A bateria especializada da TASK-024 ficou fora da auditoria.
- Prova própria da copa em `task028-sol.spec.ts:254`. Consultou as duas pernas do plano persistido, confirmou ausência de linha nativa da volta, somou gols por identidade do clube e calculou a decisão pelos pênaltis à parte. A API devolveu o mesmo agregado e vencedor. O Chromium mostrou os pênaltis no link direto e abriu a competição secundária a partir do explorador. Passou em 1,1 s, zero 5xx.
- Chromium das regressões R4 `task027-r4-qa16.spec.ts --grep F06|P03` passou quatro casos em 25,5 s, zero 5xx. Preservou a remarcação na reabertura, a prévia financeira após resposta atrasada do outro save e o limite de uma releitura financeira.

## CI por SHA

A execução [Verificações do workspace #125](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52376022886) fez checkout exato do SHA auditado, conforme o log do [job checks 162004146914](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52376022886/job/162004146914). O Vitest passou 538 e pulou um. O passo Browser E2E concluiu com falha, com 40 passados, dois opt-ins pulados, três dependentes sem execução, um HTTP 5xx esperado e zero inesperados. A limpeza do banco de CI passou e o build ficou pulado nessa execução.

### [S1] SOL-028-CI · Verificação obrigatória de escudos falhou

- Estado confirmado pelo log GitHub para o SHA. A prova legada `frontend/tests/manual/crest-scenario.ts:162` abriu a central e tentou verificar o escudo do clube com um seletor global por `data-club-id`.
- Esperado. A prova identifica a ocorrência da identidade do clube e valida o fallback quando a imagem falha. Observado. O seletor encontrou dois elementos do mesmo clube e o Playwright reportou violação de strict mode. A central já pode mostrar o clube tanto no cabeçalho quanto na prévia.
- Impacto. A cobertura obrigatória de fallback e continuidade da suíte ficou interrompida. Esta falha mostra uma premissa inválida do teste global, e não constitui por si só evidência de escudo incorreto no produto. A prova oficial independente de reordenação e imagens carregadas passou.
- Correção mínima. Delimitar a verificação da identidade pelo contêiner do cabeçalho e conferir separadamente as ocorrências da prévia. Reexecutar o cenário de falha de rede com ambos os fallbacks e sem loop de carregamento, além da suíte ordinária no GitHub.

A CI obrigatória falhou nesse SHA. A decisão 1 permanece bloqueada tanto pela CI quanto pelos dois defeitos de navegação.