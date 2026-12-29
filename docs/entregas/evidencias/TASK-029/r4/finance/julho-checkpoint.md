# TASK-029 R4 — QA do fechamento de julho no PC T

## Desenho da prova

Em Ryzen 5 5600GT, Node.js 26.14.0 e PostgreSQL 18.7, cinco carreiras por braço abriram em 29/07/2027 com o mesmo clube, seed inicial `2a` repetida em 32 bytes e versão de catálogo `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`. Os dois braços usaram o botão normal da central nos três dias. O controle rodou em 55457. Em 55458, o fechamento de 31/07 recebeu uma sobreposição controlada de dez partidas de 01/08, executada a partir da agenda e dos elencos reais de uma sexta carreira QA somente leitura. O mesmo braço usou a agenda efetiva de 01/08 na virada civil. Os dois jogos de datas diferentes usaram projeções separadas da carreira financeira, confirmadas e relidas no cluster QA dedicado 55450.

A medida começa no clique real do Chromium e termina quando a central exibe data, caixa, prévias atualizadas e o comando de avanço já disponível, com a projeção relida no braço combinado. O cronômetro correu dentro do navegador. Fila e transação foram correlacionadas por job, com tempos locais dos processos. Os pares de cada versão têm entradas equivalentes comprovadas por digest. As três séries de versões do checkpoint são sequenciais. A R3 rodou controle seguido de carga. C1 e C3 inverteram a ordem dos braços. Em cada braço de projeção, a primeira passagem iniciou o subprocesso no clique. As demais iniciaram um subprocesso novo antes do clique, preservando a preparação de elencos e o processamento depois do clique.

O cluster 55457 tinha identidade `7724722903133410308`. O cluster 55458 tinha identidade `7724723439810978440`. Ambos foram verificados como `gestor_futebol_test`, proprietário `futebas_migrator` e marcador `futebas:task-004:test`. Usaram PostgreSQL com `fsync=on` e `synchronous_commit=on`. O cluster separado de projeção exigiu o papel/marker esperados, `fsync=on`, `synchronous_commit=on`, `full_page_writes=on` e nenhuma conta ou save de produto. As contas de jogo do ensaio foram criadas exclusivamente pela fixture QA. A cópia usada como fonte esportiva permaneceu somente leitura.

## Resultados de latência

Cada célula apresenta mínimo, mediana e máximo em ms. O controle tem cinco cliques por dia. O braço que habilita esporte também tem cinco cliques por dia, com zero partidas no dia comum.

| Código | Braço | Dia comum | Fechamento | Virada civil |
| --- | --- | --- | --- | --- |
| `3a6044e` | Controle | 289,7 / 390,0 / 456,5 | 2.164,8 / 2.469,0 / 2.676,4 | 242,1 / 281,3 / 398,6 |
| `3a6044e` | Esporte | 331,9 / 426,2 / 557,8 | 2.736,2 / 2.795,4 / 3.638,5 | 345,6 / 525,6 / 811,3 |
| `5f37cf8` | Controle | 393,2 / 405,9 / 498,0 | 1.942,5 / 2.081,0 / 2.560,1 | 375,8 / 385,6 / 418,8 |
| `5f37cf8` | Esporte | 362,1 / 412,7 / 520,0 | 1.980,8 / 2.882,9 / 3.138,1 | 413,4 / 479,2 / 925,4 |
| `bf14e1d` | Controle | 288,5 / 319,3 / 423,8 | 1.735,4 / 1.773,5 / 1.931,0 | 269,0 / 304,8 / 319,7 |
| `bf14e1d` | Esporte | 305,1 / 315,7 / 399,5 | 1.744,4 / 1.836,2 / 2.284,6 | 342,2 / 361,0 / 714,6 |

Os 90 cliques da tabela retornaram HTTP 202 e os monitores dos seis ensaios registraram zero HTTP 5xx. Todos os 15 fechamentos isolados cumpriram 5.000 ms. Os 15 combinados excederam 1.500 ms. A projeção esportiva da C3 terminou entre 311,9 e 1.184,5 ms nos cinco fechamentos, antes da central em todos. O pior clique ainda precisa reduzir 784,6 ms mesmo depois da queda de 1.353,9 ms frente ao pior da R3.

Na C3, a espera entre aceitação da API e início de transação ficou entre 18 e 53 ms sob carga. Os contratos consumiram 397,5 a 482,5 ms. A montagem de candidatos em TypeScript consumiu 276,8 a 403,0 ms. O cálculo levou 182,0 a 226,2 ms. A escrita consumiu 390,0 a 617,0 ms, seguida de 64,6 a 102,4 ms de commit. Na amostra fria, o escritor mediu 110,1 ms para 3.326 aberturas novas e 315,9 ms para 3.325 postagens. Etapas internas já integram o tempo externo correspondente.

### Perfis e experimento COPY

No perfil separado do worker com `--once --target=test`, a geração dos candidatos passou de 804,6 ms na R3 para 337,6 ms na C3. A construção e a normalização individuais do trecho perfilado saíram de 300,6 e 148,9 ms para 0. A filtragem indicada passou de 142,5 para 18,6 ms. Foram observadas 37 e 25 pausas de GC, acumulando 161,2 e 88,8 ms por processo. Os tempos são inclusivos e o perfil exclui os concorrentes do Chromium. O diagnóstico está em [perfil-clique-isolado-r3-c3.json](perfil-clique-isolado-r3-c3.json).

O piloto de uma carreira em `1d1bec7` escreveu os postings via COPY. Os três cliques responderam sem HTTP 5xx. O fechamento combinado demorou 2.448,6 ms. A escrita levou 694,9 ms e o COPY de postings, 322,1 ms para 998.131 bytes. O caso frio da C3, com outra técnica, levou 2.284,6 ms e 315,9 ms no trecho equivalente. A amostra unitária por condição indica ausência de ganho demonstrado. O candidato foi revertido em `8a701d7`. Os valores e o caixa do piloto foram iguais aos da primeira carreira R3. As duas colunas de override estavam nulas em cada uma das 3.325 linhas do piloto. A amostra tem zero overrides com valor explícito zero. [Cronômetro do piloto](copy-julho-piloto.json)

## Oráculo financeiro independente

O script [match-simulation-r4-finance-oracle.mjs](../../../../../../backend/tests/qa/match-simulation-r4-finance-oracle.mjs) lê as tabelas em transação `REPEATABLE READ READ ONLY`. Captura todas as aberturas, centavos de postings e respectivos overrides, origens e fingerprints das obrigações, atrasos, alertas, transações e movimentos sem usar o planejador da candidata. Calcula caixa e totais em BigInt e rejeita lançamentos desbalanceados, postagens com evento incorreto e eventos financeiros sem outbox.

A R3, C1 e C3 produziram o mesmo estado inicial em 29/07 e o mesmo final em 01/08 nos cinco pares de cada braço. Por save, 3.326 clubes foram reconciliados com 3.325 postagens de clubes IA e 40 obrigações individuais do gestor. O saldo total passou de 4.754.346.100.000 para 4.978.386.775.000 centavos. Os créditos foram 792.581.920.000 centavos, compostos por 486.280.290.000 de TV e 306.301.630.000 de patrocínio. A folha individual mais agrupada somou e liquidou 568.541.245.000 centavos. Este recorte teve nenhum salário de funcionário, atraso ou alerta de insuficiência. Casos dirigidos ainda são necessários para esses ramos. O caixa exibido nos 30 cliques da R3 foi comparado ao oráculo SQL.

A conciliação de [3.326 clubes](oraculo-julho-por-clube.csv) publica um caso representativo. A comparação verificou igualdade dos valores em todos os saves dos seis braços. SHA-256 do JSON canônico de cada conjunto de cinco antes do clique `6f8ed7ee5e236d06e1111b3d1b84421ea5d1f92a23981cf5ef4d5c4a914aea94`. Depois da virada `fa291ab0aef704f19191b3ad94e17772826ab558b32b6ae0361a48d1460285e3`. O extrato reconstruído por competência produziu `b54b408d0ff7f308bc82c6bfe13f9eca5043ee6e2ead0237a9511e52d14df378`.

## Arquivos e comandos

- [R3 controle](r3-julho-controle.json) e [R3 com carga](r3-julho-carga.json).
- [C1 controle](c1-julho-controle.json) e [C1 com carga](c1-julho-carga.json).
- [C3 controle](c3-julho-controle.json) e [C3 com carga](c3-julho-carga.json).

A fixture do relógio exige o identificador explícito do cluster isolado, o marcador de teste e papéis verificados. O manifesto guarda apenas a conta descartável de QA e fica em arquivo privado fora do Git. O spec manual é copiado temporariamente ao diretório configurado para E2E. Em seguida, use `npm run test:e2e -- t029-clock-reference-local.spec.ts`. Para a sobreposição, configure `FUTEBAS_TASK029_FINANCIAL_LOAD=1`, o manifesto QA esportivo em 31/07, a URL da fonte somente leitura e as variáveis da projeção na porta 55450. O controle executa com a sobreposição desativada. O perfil usa o script `match-simulation-r4-finance-profile.ts` em carreira de QA em 30/07 e o worker de teste com perfil e rastreamento de GC. A evidência sanitizada é produzida por `match-simulation-r4-finance-clock-summary.mjs`.

Os originais locais ficam em `C:/w/t029r3-runs`. A seleção e configuração da projeção são de QA. A publicação esportiva na mesma revisão do save permanece no escopo das tarefas de integração. Parecer neste checkpoint. Equivalência financeira oficial comprovada para o recorte, requisito do fechamento combinado ainda bloqueado.
