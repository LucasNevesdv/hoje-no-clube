# TASK-027 R4 · reproduções de QA

## Ambiente

Base publicada `5e03be463740fa3586412786afe5b77814fb1823`. Worktree `C:\w\t027r4`, Node 26.14.0, npm 11.21.3 e Vitest 5.1.0. O QA de navegador usou Chromium 158.0.8127.18 pelo script do projeto e PostgreSQL 18.7 descartável em `127.0.0.1:55429`, marcador `futebas:task-004:test`, proprietário `futebas_migrator`, cluster identificado como `7724406066164908276`. Os testes criaram contas e carreiras sintéticas, excluíram suas próprias contas e restauraram os dados temporários da fixture. O teste P11 usou um recorte local do catálogo oficial. Logs brutos em `C:\w\t027r4-ui`.

## Agenda

Dois processos Node 26.14.0 independentes e sequenciais carregaram `createWorkerSchedulingServices` na publicação R3. O escritor (PID 9324) publicou a partida sintética 001 em 10/08/2027 e remarcou para 11/08/2027 por chuva, revisão 2. Só depois da saída desse processo, o leitor (PID 13708) consultou a mesma conta e save sintéticos. `snapshot` e `next` retornaram `null` sem republicação.

O recorte `npm test -- calendar-persistence` em PostgreSQL, depois das alterações esportivas e ainda com o adaptador de agenda da R3, comprovou falhas adicionais. O legado tinha partidas na base e a consulta de agenda retornou `null`. Em processos distintos, as duas remarcações concorrentes na revisão 1 foram aceitas. Uma cópia real criada por `copy` e lida por `loadCopy` trouxe partidas de origem e nenhuma data remarcada no teste. [Prova de integração](../../../../../backend/tests/integration/calendar-persistence.integration.test.ts)

## Vigência, calendário e classificação

`node node_modules/vitest/vitest.mjs run backend/tests/unit/qa-r4-sport-regressions.test.ts --reporter=verbose --no-color`. Antes do reparo, **15 falhas de asserção e 2 aprovações**, sem pulos. Após a implementação esportiva, **17 aprovações**, sem pulos. A comparação inclui estes oráculos:

| ID | Observado na base | Resultado esperado confirmado no recorte |
| --- | --- | --- |
| QA-35 | Término anterior ou igual ao início marcado como vigência efetiva. A duração era desconhecida. | A origem não é apresentada como par efetivo para o par inválido. |
| QA-36 | Returno com mando igual ao da ida passou em regulamento com inversão expressa. | Aceitou calendário válido e recusou o par com dois mandos no mesmo sentido. |
| QA-37 | Aceitou doze partidas de quatro clubes no mesmo dia e gerou seis rodadas em dois dias. | Recusou as duas colisões e preservou jogos simultâneos de clubes distintos na fixture válida. |
| QA-38 | Aceitou 01/01/2040 na edição anual de 2027. | Rejeitou a data fora da edição e conservou as datas em 2027 e 2028 para a cruzada. |
| QA-39 | Omitiu o 13º jogo com fase ou grupo inexistente sem diagnóstico. | Recusou as duas referências inválidas. |
| QA-40 | Em quatro clubes, um jogou os três fora. Também houve desequilíbrio em 5, 18 e 20. | Balanceou mandos, confrontos e rodadas para 2, 3, 4, 5, 18 e 20, com inversão no returno. |
| QA-41 | Faltou a volta e A subiu sobre B, apesar de +1 contra +2 no saldo geral. Posição compartilhada não foi aplicada. | B liderou pelo saldo em política que continua os critérios. A e B compartilharam a posição quando exigido, e o confronto completo separou os clubes. |
| QA-42 | A liderou pelo saldo direto mesmo com saldo geral posterior aos pontos diretos. | B liderou com seis pontos e saldo +4, diante de seis pontos e saldo +3 de A, sob a ordem configurada. Inverter os dados não alterou a classificação. |

## Interface na base publicada

`npm run test:e2e -- frontend/tests/e2e/task027-r4-qa16.spec.ts` coletou oito provas. Duas passaram. Cinco defeitos foram demonstrados por asserções e o caso QA-21 exigiu um comando focado após trocar a interação para teclado. Com o foco no seletor do país e Enter no país atual, o campo Divisão exibiu vazio em vez de Annual Test League. O arquivo `qa21-keyboard-before.log` separa essa prova do timeout anterior do acionamento com mouse.

| ID | Observado no navegador antes |
| --- | --- |
| QA-15 | End alterou a opção ativa para a última de 33 opções, fora da área rolável visível. |
| QA-16 | A busca pelos termos sem acento em dois homônimos sintéticos NFC/NFD mostrou zero ou um item, conforme o termo. A consulta paginada da API com jose devolveu total 1 em vez de 2. |
| QA-17 | Digitar as seis letras de Morgan acrescentou seis paradas de histórico. |
| QA-18 | R$ 4.321,09 por mês ficou visível na ficha em desktop 1440×900 e telefone em paisagem 844×390. |
| QA-19 | A ficha com data mundial de 01/01/2027 exibiu os prazos civis de 12, 11, 9, 6 e 1 mês, 14 dias e vencimento segundo o fim de vigência da fixture. Há testes puros anteriores para ano bissexto e data desconhecida. |
| QA-21 | Reselecionar Testland com Enter e alternar a aba deixou Divisão vazia. |
| QA-22 | Enter em nome branco ou com espaços gerou zero POST, sem mensagem de validação nem descrição associada ao campo. |
| QA-23 | Tab e Shift+Tab transferiram o foco ao fundo, Escape deixou o diálogo aberto e o botão de origem não recuperou o foco ao cancelar. O banco confirmou que a carreira continuou ativa até confirmação explícita no teste. |

## Reteste em Chromium após as migrations 0082 a 0084

`npm run test:e2e -- frontend/tests/e2e/task027-r4-qa16.spec.ts` executou **10 provas em 28,2 s** após a migration 0084, com 10 aprovações, zero falhas, zero pulos e zero respostas HTTP 5xx. Com a 0083, o mesmo recorte passou 10/10 em 28,1 s. O recorte inclui os oito casos da interface, P03 e F06. [Spec executado](../../../../../frontend/tests/e2e/task027-r4-qa16.spec.ts)

| ID | Evidência observada |
| --- | --- |
| QA-15 | End, Seta para cima e Home mantiveram a opção ativa à vista na lista de 33 países, sem rolar a página. Enter selecionou a opção, Escape fechou a lista e o toque selecionou Testland em paisagem. |
| QA-16 | Busca sem acento e com caracteres decompostos encontrou os dois homônimos. A API autenticada retornou duas páginas com um ID distinto em cada uma e `total: 2`. A ficha e a lista recuperaram a identidade e o foco corretos. |
| QA-17 | Seis letras geraram no máximo uma entrada no histórico. Voltar preservou texto, posição, ordenação e foco no jogador. Avançar e recarregar mantiveram a ficha. |
| QA-18 | R$ 4.321,09 por mês ficou visível em desktop e em paisagem com toque. Depois de mudar a fixture para zero, a ficha recarregada mostrou R$ 0,00 por mês. |
| QA-19 | A data mundial de 01/01/2027 produziu os mesmos prazos civis e vencimento observados na base. |
| QA-21 | Confirmar o mesmo país e retornar de outra aba preservou divisão, clube, busca, gestor e vaga. Trocar para outro país limpou divisão, clube e busca, preservando gestor e vaga. |
| QA-22 | Enter em nome vazio ou espaços mostrou erro associado ao campo e preservou o foco e o clube. A rede registrou zero POST e o PostgreSQL confirmou zero saves criados. |
| QA-23 | Tab e Shift+Tab circularam dentro do modal. Escape cancelou e devolveu foco ao acionador, com o save ainda `ready`. A confirmação posterior retornou HTTP 200, tornou a vaga visível e marcou o save sintético `deleted`. |

O log local da 0084 está em `C:\w\t027r4-ui\qa16-0084.log`. As capturas dessa execução estão em `C:\w\t027r4-ui\evidencias-ui`. Arquivos `qa-15-pais-desktop.png`, `qa-18-salario-desktop.png`, `qa-23-exclusao-desktop.png` e `p03-carreira-reaberta-desktop.png` têm 1440 × 900. Arquivos `qa-15-pais-paisagem.png` e `qa-18-salario-paisagem.png` têm 844 × 390 e foram produzidos com toque habilitado. A conferência final do cluster de QA mostrou 84 migrations, uma conta e dois saves. São a conta e os dois saves legados sintéticos guardados para as provas de recuperação.

**Capturas da última rodada.** [Seletor de país no desktop](ui/qa-15-pais-desktop.png) · [Seletor no telefone em paisagem](ui/qa-15-pais-paisagem.png) · [Contrato no desktop](ui/qa-18-salario-desktop.png) · [Contrato no telefone em paisagem](ui/qa-18-salario-paisagem.png) · [Confirmação de exclusão](ui/qa-23-exclusao-desktop.png) · [Carreira reaberta](ui/p03-carreira-reaberta-desktop.png)

## Investigação da intermitência F06 no Chromium

Na primeira rodada independente de `7df9cec667ff13023022dcbd6ba8c75a5ecb8c2a`, os outros onze cenários passaram. F06 chegou à carreira B, mas o atributo de data ficou ausente por cinco segundos antes de a resposta atrasada de A ser liberada. A limpeza de rota registrou `Route is already handled!`. O recorte focado passou três vezes e o recorte integrado repetido passou 12/12. A causa do primeiro insucesso ainda não estava comprovada no momento do parecer. [Terceira rodada independente](sol-r4-rodada3.md)

O QA reproduziu a falha naturalmente em 55430. O GET da carreira B trouxe 01/02/2027, revisão 2 e caixa zero. O worker confirmou quatro obrigações antes de responder o primeiro resumo de B. O GET do resumo trouxe HTTP 200, a mesma data e caixa, mas revisão 3. O componente rejeitou a incompatibilidade e exibiu a mensagem de prévia indisponível. A contraprova controlou a ordem do commit em QA e obteve os mesmos valores e a mesma mensagem no DOM. Nas passagens verdes, as revisões coincidiam. O cancelamento de A ocorreu também em controles verdes. A inconsistência já existia entre as duas respostas de B, antes da entrega de A.

O teste original gravava a data e o saldo de B com SQL após a carreira estar pronta, sem avançar pelo relógio e com o worker financeiro em execução. As provas de rede e do banco estão nos logs locais `C:\w\t027r4-fresh\f06-7df-controlled.log`. O caso F06 deve manter o transporte HTTP real e confirmar as datas, o caixa e o isolamento entre saves.

No código `4602b71`, o novo oráculo encontrou a falha primeiro com um comando financeiro real. Após o reparo, a revisão mais nova pôde ser confirmada com um único GET adicional de detalhe e sem consultar o resumo novamente. A confirmação exige a mesma carreira, clube, data e caixa. O controle de uma mudança adicional durante a releitura manteve o estado seguro de indisponibilidade e não abriu outro ciclo.

O segundo ajuste, `e0ffac2`, alterou somente a spec. A carreira B sai da tela antes de o job de avanço ser enfileirado. O worker termina os 31 dias e as leituras B de detalhe e resumo são verificadas antes de liberar A. A configuração anterior teve 17 aprovações e um timeout, porque a reabertura podia reutilizar um par já confirmado e não emitir o GET esperado pelo oráculo. A final passou **18/18** em seis repetições dos três cenários F06, **12/12** no arquivo de interface em 49,4 s e **14/14** no Chromium do Sol em 40,2 s. Nenhum desses recortes teve HTTP 5xx real. [Diagnóstico causal](f06-diagnostico.md) · [Parecer independente](sol-r4.md)

O controle independente reteve o GET passivo e avançou de 01 para 02/01 por clique real. O avanço terminou antes da liberação. A atualização estrita fez os mesmos GETs de resumo e detalhe, conservou a nova revisão e não aceitou a resposta antiga após sua liberação. O teste não depende de o transporte cancelar uma requisição que já saiu. [Parecer do código e controle estrito](sol-r4-rodada4.md)
