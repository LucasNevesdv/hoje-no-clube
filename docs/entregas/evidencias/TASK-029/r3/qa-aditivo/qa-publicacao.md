# TASK-029 R3 · persistência, leitura e falhas

## Ambientes

PC T, Node.js 26.14.0, PostgreSQL 18.7. Escrita somente em `127.0.0.1:55450/gestor_futebol_test`, instância `futebas_t029r3qa55450`, identificador `7724720926588629420`, 84 migrations. Proprietário `futebas_migrator`, marcador `futebas:task-004:test`. Contas e saves da aplicação estavam em zero. `fsync`, `synchronous_commit` e `full_page_writes` estavam ligados.

A projeção foi criada no esquema `qa_task029_day` só nesse banco descartável. Ela modela cabeçalho consultável, conteúdo compacto em `bytea`, agenda esperada, revisão, saldo em centavos, recebimento idempotente e classificação. Usa tabelas com WAL, índices e FKs. O caixa é um efeito de teste determinístico. Os pontos são a regra 3/1/0 para liga. A projeção não instala migration nem é ligada ao avanço oficial.

A fonte esportiva da prova oficial foi a carreira de QA na porta 55458, conexão de runtime com `default_transaction_read_only=on`. A instância fonte foi verificada pelo identificador `7724723439810978440`. Catálogo `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`. Origem 31/07/2027, data solicitada 01/08/2027, revisão do save 699 e revisão de publicação adicional 0. Nenhuma alteração foi feita nessa carreira. Os bancos pessoais não entraram no teste.

## Persistência com commit e consulta

A agenda espera pares de edição e confronto. Cada pacote pertence a uma conta, save, revisão e tentativa. O leitor consulta uma projeção que só ganha visibilidade após a confirmação atômica. A confirmação compara conjunto, data, versão, revisão e dependência; a operação guarda o recibo na mesma transação que libera resultados, atualiza caixa e grava classificação. Cada bloco tem restrições de identidade e recebe commit próprio, sem expor progresso parcial. A leitura após o commit compara os bytes e reconstrói a cronologia com o decoder da TASK-029.

Foram comparados arrays tipados com `UNNEST` e instruções parametrizadas multi-linha com `VALUES`, com os mesmos pacotes e digest por par, alternando a ordem. Os primeiros pares incluíram geração sintética, motor com times já escalados, escrita serial, commit e releitura. Em 500 confrontos, cinco pares levaram 508,5–707,6 ms até o commit e 786,2–1.092,4 ms até o fim da auditoria da releitura. Em 1.663 confrontos, foram 1.553,8–2.481,5 ms até o commit e 2.361,6–3.587,3 ms até o fim da auditoria. Esse ensaio separa o disco e o protocolo da preparação esportiva com workers.

O piloto do executor de quatro threads também incluiu escalação e elegibilidade de elencos sintéticos, compactação, transporte por buffer e sobreposição de CPU com os commits dos blocos. Um par de 500 chegou ao commit em 665,8–763,8 ms; o gestor técnico ficou disponível em 116,5–122,7 ms. Em 1.663 jogos, incluindo um do gestor, foram 2.104,1–2.382,9 ms até o commit e 245,5–302,4 ms até a cronologia do gestor. Foram 506.784 eventos, 14.539.440 bytes de conteúdo compacto. Os cenários de estresse não são datas do calendário oficial. Os tempos não incluem o avanço cotidiano, rede HTTP nem pintura no navegador.

## Diagnóstico do SQL de publicação

Um `EXPLAIN (ANALYZE, BUFFERS, SETTINGS)` com 1.663 linhas novas reproduziu baixa estimativa de cardinalidade. O PG repetia o mesmo intervalo de índice para cada confronto e só filtrava pelo identificador depois da busca. Na completude, foram 2.765.569 pares descartados ao procurar predecessoras e 1.381.953 ao conferir resultados. A reescrita com `LATERAL` e a chave completa manteve as restrições e removeu as varreduras repetidas.

| Consulta em transação de diagnóstico | Antes | Depois | Buffers de leitura lógica antes → depois |
| --- | ---: | ---: | ---: |
| Completude da rodada | 1.267,903 ms | 6,240 ms | 920.170 → 8.385 |
| Agregação de pontos | 323,596 ms | 15,499 ms | 313.183 → 5.777 |

As consultas do plano usaram payload de tamanho calibrado e rollback após a inspeção. Os tempos de commit, WAL e releitura na tabela de benchmark vieram da saída real do motor.

## Agenda oficial e leitura agrupada

Foram cinco pares alternados para a data real de 01/08. A agenda devolveu 10 partidas entre 20 clubes, nenhuma pendência e nenhuma partida do gestor. A rotina de preparação carregou os dados em conjunto e rejeitou revisão obsoleta. A revalidação ocorreu imediatamente antes da publicação no outro banco.

| Métrica, em ms | Primeira execução | Amostras seguintes, mínimo–máximo |
| --- | ---: | ---: |
| Preparação PostgreSQL agrupada | 88,9 | 31,3–47,1 |
| Revalidação da agenda e revisão | 4,1 | 3,8–6,4 |
| Até commit durável | 269,2 | 68,2–93,3 |
| Até releitura da projeção e auditoria do pacote | 280,3 | 73,8–98,9 |

Essa prova mede um fluxo de leitura oficial com publicação representativa num banco separado. Os dez confrontos e elencos vieram do catálogo e do calendário da carreira. Os resultados ficaram no esquema QA e não se tornaram resultados oficiais do jogo.

## Falhas testadas

- Publicação antes do último bloco rejeitada. O consumidor recuperou zero resultados ou linhas de classificação durante o staging.
- Último bloco com confronto fora da agenda causou erro de FK e rollback do bloco. A publicação continuou rejeitada.
- Repetição byte a byte aceita. Pacote divergente, partida duplicada no bloco, versão incorreta e data incorreta rejeitados.
- Conta incorreta não leu nem gravou. Competição dependente sem predecessora confirmada não pôde publicar.
- A publicação e a retomada foram exercitadas a partir de processos Node novos, entre o staging e a primeira confirmação e após a perda da resposta. A mesma resposta foi devolvida sem aplicação repetida.
- Dois comandos concorrentes produziram exatamente um efeito. Uma segunda tentativa com a revisão antiga continuou invisível.
- Numa carga de 14 confrontos, uma thread foi terminada de verdade após iniciar. O pool de duas threads criou uma substituta e terminou com os bytes idênticos à referência.
- A espera de 125 ms foi uma injeção de teste no gravador. Durante a espera havia no máximo dois blocos em voo e zero resultados parcialmente visíveis.

Veja `qa-projecao-serial.json`, `qa-projecao-oficial.json` e `qa-projecao-executor-piloto.json` para as medições brutas.

## Reprodução

A sonda só aceita a projeção no cluster isolado conhecido, usando as variáveis de conexão de teste e as duas senhas correspondentes. A variante com leitura oficial usa ainda `FUTEBAS_QA_SOURCE_DATABASE_URL`, uma conexão ao runtime QA com a porta 55458, e um manifesto local de identidade da carreira. A senha e o manifesto ficam fora do Git. As variáveis de destino `FUTEBAS_QA_SINK_RUNTIME_URL`, `FUTEBAS_QA_SINK_MIGRATOR_URL`, `FUTEBAS_QA_SINK_RUNTIME_PASSWORD` e `FUTEBAS_QA_SINK_MIGRATOR_PASSWORD` permitem reservar os `TEST_*` para o Chromium.

~~~powershell
node --import tsx backend/tests/qa/match-simulation-r3-qa-publication.ts 55450 futebas_t029r3qa55450 worker-faults
node --import tsx backend/tests/qa/match-simulation-r3-qa-publication.ts 55450 futebas_t029r3qa55450 bench 500,1663 5 C:/w/t029r3-runs/qa-pg-publicacao-pareados.json
node --import tsx backend/tests/qa/match-simulation-r3-qa-publication.ts 55450 futebas_t029r3qa55450 pipeline 0,10,100,500,1000,1663 1 C:/w/t029r3-runs/qa-pg-pipeline-piloto.json
node --import tsx backend/tests/qa/match-simulation-r3-qa-publication.ts 55450 futebas_t029r3qa55450 official-read C:/w/t029r3-runs/qa-l2-readonly.json 5 C:/w/t029r3-runs/qa-pg-pipeline-oficial-job.json
~~~

O modo `official-clock` usa IPC. O filho avisa `ready`, aguarda `execute` e envia `done` após o commit e a releitura. Os registros continuam disponíveis até o pai enviar `finish`. A resposta tem apenas métricas, contagens e digest.

## Cinco pares com executor e PostgreSQL, sem partida do gestor

A variante final manteve quatro threads, blocos de até 64, um gravador e compressão TOAST LZ4 só no `bytea` da projeção descartável. Os casos alternaram `VALUES` e `UNNEST` e executaram a mesma entrada em cada par. O pico de RSS é o maior observado nos limites de bloco, não um limite máximo garantido. O tempo até releitura inclui conferir todos os bytes, decodificar a cronologia e reconciliar pontos. A central de uma carreira consultaria cabeçalhos e pontos; a releitura integral serve como auditoria.

| Jogos × método | Mediana até commit | Melhor–pior | Violações de 1.500 ms | Pior com releitura integral |
| --- | ---: | ---: | ---: | ---: |
| 500 × UNNEST | 612,1 ms | 603,7–882,8 ms | 0/5 | 1.092,6 ms |
| 500 × VALUES | 649,7 ms | 584,1–661,3 ms | 0/5 | 944,4 ms |
| 1.663 × UNNEST | 2.118,0 ms | 2.017,0–2.182,1 ms | 5/5 | 2.835,7 ms |
| 1.663 × VALUES | 1.974,7 ms | 1.916,3–2.042,4 ms | 5/5 | 2.668,4 ms |

A primeira execução de 500 com threads frias levou 882,8 ms até o commit. Em 1.663 com `VALUES`, a construção do material sintético no coordenador levou 200–238 ms e a confirmação SQL, 57–95 ms. As somas do trabalho nas quatro threads foram 3.594–3.676 ms para selecionar escalações, 1.156–1.229 ms para simular e 603–645 ms para empacotar. As fases se sobrepõem. O RSS máximo observado foi 917 MiB em `VALUES` e 929 MiB no conjunto completo. O cenário extremo excede 1.500 ms sem calendário, rede ou tela. Não se observou essa concentração de jogos no calendário oficial da data exercitada.

### Compressão e quantidade de gravações concorrentes

Em um par de 1.663 jogos por configuração e digest idêntico, `VALUES` com um gravador caiu de 687,4 para 311,2 ms na soma das escritas ao passar de pglz para LZ4. O WAL passou de 9.343.856 para 11.703.456 bytes. O tempo até commit caiu de 2.241,4 para 1.970,8 ms. LZ4 com dois gravadores ficou em 2.049,5 ms. Por isso a série de cinco pares manteve um único gravador. Essa foi uma escolha da projeção de QA, sem alteração no PostgreSQL do produto.

Arquivos `qa-projecao-pglz-1.json`, `qa-projecao-lz4-1.json`, `qa-projecao-lz4-2.json` e `qa-projecao-executor-pareado.json`. Prova reproduzível com `FUTEBAS_QA_MATCH_TOAST=lz4`, `FUTEBAS_QA_MATCH_WRITERS=1` e os argumentos `pipeline-world 500,1663 5`.
