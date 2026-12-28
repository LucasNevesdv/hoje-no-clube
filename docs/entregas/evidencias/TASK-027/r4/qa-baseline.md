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
