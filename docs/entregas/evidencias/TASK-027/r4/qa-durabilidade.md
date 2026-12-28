# TASK-027 R4 · agenda persistente e isolamento de duas carreiras

## PostgreSQL e processos independentes

O QA executou o recorte em `C:\w\t027r4` com PostgreSQL 18.7 do cluster descartável `7724406066164908276`, porta 55429. Primeiro, criou duas carreiras sintéticas na composição da R3 com 81 migrations. Snapshot_v1 anual em 01/01/2027 e catalog_base_v2 cruzado em 01/07/2027 tinham 24 jogos e duas tabelas cada. Criou e carregou uma cópia real de cada uma na R3. Após aplicar a migration 0082, conferiu o estado lógico da identidade, revisão do save, datas, partidas, mandos, placares e classificação pela comparação integral dos registros. Nenhum desses valores divergiu. A agenda leu os 24 jogos de cada carreira com revisão 0 e os próximos compromissos corretos sem republicação. As duas cópias anteriores à migration continuaram usáveis. O carregador da R4 abriu as cópias anteriores no formato 2 e criou novas no formato 3. A identidade, a revisão e 13 coleções lógicas mantiveram os valores em cada par. As coleções de abertura financeira, salário recorrente e tática dessa amostra estavam vazias.

O recorte `npm test -- calendar-persistence --reporter=verbose` executa as provas abaixo com a composição de produção e o script de processo `qa-r4-process.ts`.

| Caso | Evidência observada |
| --- | --- |
| P01, P02 e P14 (pools) | O escritor 7272 remarcou o jogo de 01/01 para 02/01/2027. O leitor 15448, iniciado antes da gravação, leu o novo dia. Após saída desses processos, o leitor 13808 recuperou o histórico e a revisão 2. O leitor 10916 recuperou a revisão 3 após perda da resposta do escritor. Não houve republicação da fonte no leitor. |
| P04 | A ida atrasada sem data e a volta dependente continuaram pendentes num processo novo. Aplicar um placar de 2–1 ao motor de copa em 16/08 levou a volta para 17/08 sem inventar placar para ela nem vencedor. |
| P05 e P06 | A revisão 2 foi devolvida por replay quando a corrente já era 3. A mesma chave com outra data foi rejeitada. Dois escritores concorrentes tiveram um efeito em chaves iguais e um vencedor em chaves distintas, também na primeira publicação. |
| P07 | O processo terminou após gravar e antes de responder. Novo processo leu o estado e repetiu pela chave. A falha induzida por trigger no registro da revisão manteve plano, data e histórico anteriores. Remover a trigger e repetir a mesma chave publicou o adiamento uma vez. |
| P08 | O código inicialmente deixava uma publicação, um ajuste de data e três revisões no save marcado como excluído. A limpeza transacional posterior levou todos os três contadores a zero. O save B do mesmo clube preservou seus dados. A conta alheia ficou sem acesso aos dados de A. |
| P09 | Além da leitura dos dois formatos anteriores à migration, publicar e adiar apenas um confronto do conjunto legítimo de um save com 24 jogos preservou os demais. A visão SQL na 0083 conservou uma linha do jogo adiado com data nula. O próximo compromisso no relógio usou a data vigente e excluiu o adiado. |
| P10 | `copy` e `loadCopy` preservaram a remarcação e o adiamento. Remover a coleção de revisões da cópia atual fez o carregador recusar a cópia. A partida de origem conservou o valor anterior da data. |
| P11 | Catálogo de QA formado por recorte de 38 clubes das duas divisões verificadas no arquivo oficial. As 992 tuplas de edição, partida, mandante, visitante e data coincidiram. Projeções civis com 126, 695 e 171. A união posterior à reabertura tinha apenas a data autorizada diferente. A comparação integral das tuplas do outro save confirmou que esse conjunto permaneceu idêntico. |

## P13 · armazenamento e latência observada no primeiro candidato durável

Com 686 partidas na carreira anual, a mediana de 100 alterações pela aplicação em outro processo foi **69,42 ms**. A consulta IPC do próximo jogo levou **27,75 ms**. Pesquisa SQL instrumentada na porta real devolveu 687 linhas e 994.962 bytes de JSON em quatro chamadas incluindo controle transacional. Esse caminho não leu a relação de recibos. Os valores incluem IPC e PostgreSQL e não medem avanço diário ou fechamento.

| Alterações da amostra | Revisões acumuladas | Bytes lógicos das revisões | Publicações correntes | Ajustes de data |
| --- | ---: | ---: | ---: | ---: |
| 1 | 3 | 2.816 | 1 | 1 |
| 10 | 12 | 14.840 | 1 | 1 |
| 100 | 102 | 135.080 | 1 | 1 |

A publicação corrente permaneceu com cerca de 78.681 bytes. Repetir 100 vezes o recibo antigo não mudou contadores nem bytes nesses registros. Os números acima são os do primeiro candidato durável na rodada, antes da medição com consulta direcionada.

### Consulta direcionada após a indexação

Após conectar `next` à visão direcional por carreira, a prova com as mesmas 686 partidas obteve **5,14 ms** no processo leitor por IPC. A instrumentação da porta medida registrou **1 comando SQL, 1 linha e 1.813 bytes** de resultado, sem consultar recibos. O candidato manteve uma publicação de aproximadamente 78.933 bytes, um ajuste e 102 revisões com 135.080 bytes ao fim de 100 alterações. Cem replays mantiveram os contadores e bytes idênticos. A mediana de alteração nesta passada foi de **89,30 ms**. As duas passadas não isolam a carga concorrente do PC para uma comparação de custo de escrita e não medem avanço do mundo.

Na segunda rodada do recorte durável, os sete testes do arquivo passaram, incluindo o item de cópia com adulteração, isolamento, exclusão e prazo inválido. Execução local em `C:\w\t027r4-ui\calendar-indexed-next.log`.

Com a migration 0083, a rodada executou **7/7 em 19,27 s**, sem pulos. A mediana de 100 alterações foi 68,69 ms. `next` levou 5,11 ms no processo leitor, com 1 comando, 1 linha, 1.813 bytes e nenhuma leitura de recibos. A publicação com 686 partidas ocupou 78.799 bytes e houve um único ajuste de data ao fim da amostra. Cem replays preservaram os 102 registros de revisão e os 135.080 bytes. Log em `C:\w\t027r4-ui\calendar-0083.log`.

Após a migration 0084, o mesmo recorte passou **7/7 em 21,11 s**, sem pulos. `next` demorou 8,52 ms com a mesma contagem de consultas, linhas e bytes. Mediana de 75,48 ms nas 100 alterações. A comparação de 100 replays manteve os 102 registros e os 135.080 bytes de revisão. O compromisso adiado conservou uma linha com data nula na visão e ficou fora da busca pelo jogo seguinte. Log em `C:\w\t027r4-ui\calendar-0084.log`.

## Navegador e leitura tardia

`npm run test:e2e -- frontend/tests/e2e/task027-r4-qa16.spec.ts --grep 'P03|F06'` passou **2/2**, sem pulos. Em P03, a carreira foi criada pelo formulário, o escritor encerrou, um novo contexto autenticou e abriu Continuar jogo no painel. Outro processo devolveu a revisão 2, dia 11/08/2027 e motivo chuva sem reenviar a publicação. O teste não usa rota de depuração, e P02 prova separadamente o encerramento dos dois processos de agenda.

Em F06, duas carreiras Northvale FC foram abertas pelo painel com caixa e datas mundiais diferentes. A resposta mensal real de A, com 125.000 centavos em 01/01/2027, foi retida até o painel abrir B com caixa zero em 01/02/2027. Após liberar a resposta atrasada, o DOM continuou com a data e caixa de B. A visão completa e o filtro anual mantiveram B. A prova rodou com a proteção compartilhada de rede.

## Vigência inválida em ambos os modelos

O teste operacional de QA-35 passou em catalog_base_v2 e snapshot_v1. Elenco e ficha mostraram prazo desconhecido no par final anterior ao início, mantendo o valor salarial verdadeiro. O consumidor de vencimentos recebeu datas nulas. A recuperação fez cópia de diagnóstico, acusou `CONTRACT_DATES_INVALID` e recusou a abertura como cópia usável. Uma consulta ao original confirmou que as datas inválidas continuavam no dado de origem, sem edição automática.

## P14 · reinício físico do PostgreSQL e migração de carreiras anteriores

O cluster QA 18.7 da porta 55428 foi identificado pelo diretório `C:\w\t027r4-pg\data`, pelo identificador `7724405684746170900` e pelo marcador do banco `gestor_futebol_test`. O escritor PID 7284 publicou 24 partidas, mudou o primeiro jogo de 01/01 para 02/01/2027 por chuva e encerrou após o commit da revisão 2. Com o PostgreSQL parado, o leitor PID 5876 falhou por indisponibilidade. Depois de subir o mesmo cluster, o leitor PID 25860 recuperou a partida, data, motivo, plano original e histórico durável. A leitura do relógio confirmou 02/01. O jogo original em `save_world_matches` conservou 01/01 e a outra carreira continuou na revisão zero. O replay devolveu a revisão 2 sem nova escrita. A publicação levou 30,87 ms, a remarcação 7,64 ms e a primeira consulta `next` no processo após o restart 21,88 ms. As medidas locais incluem o acesso ao PostgreSQL e ficam fora do benchmark de avanço.

Antes da migration 0082, foram criadas duas carreiras de QA e uma cópia de cada formato. A `snapshot_v1` anual abriu em 01/01 e a `catalog_base_v2` cruzada em 01/07. Cada uma tinha 24 partidas e duas classificações. Os quatro registros mantiveram esses dados após a migration, inclusive a versão esportiva v2. A carreira nova criada depois do preparo v3 teve 24 partidas e duas classificações. O ensaio também conferiu a cópia produzida depois de uma remarcação e a recusa de uma cópia com o histórico removido.

O roteiro local do restart ficou em `C:\w\t027r4-pg\calendar-native-restart.mts` e o da migração em `legacy-upgrade-probe.mts`. Os P01–P14 versionados complementam essas duas provas com as assertivas reproduzíveis em CI. [Teste de integração](../../../../../backend/tests/integration/calendar-persistence.integration.test.ts)
