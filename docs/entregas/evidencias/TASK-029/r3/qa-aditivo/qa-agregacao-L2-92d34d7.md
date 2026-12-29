# TASK-029 — Projeção QA com saída agregada da IA

## Ambiente e execução

Qualificação do commit publicado `92d34d7108de9d37dd59a7e199f13ed95b130dcd` no PC T, com AMD Ryzen 5 5600GT (6 núcleos, 12 threads), 15,4 GiB de RAM, Node.js 26.14.0 e PostgreSQL 18.7.

- **Gravação.** Cluster QA dedicado `futebas_t029r3qa55450` em `127.0.0.1:55450/gestor_futebol_test`, sem contas e saves de produto. A sonda autenticou os papéis e registrou `fsync=on`, `synchronous_commit=on` e `full_page_writes=on`. Escreveu na projeção `qa_task029_day_v2`. O script removeu os escopos descartáveis que abriu.
- **Fonte oficial.** Clone QA em `127.0.0.1:55458`, papel de aplicação confirmado e `transaction_read_only=on`. Save QA em 31/07/2027, revisão 699, revisão de publicação do calendário 0, seleção de partidas de 01/08/2027. O catálogo efetivamente lido tem SHA-256 `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`. A projeção recebeu os resultados no cluster 55450 e a fonte permaneceu somente leitura.
- **Comparação sintética.** Cinco pares por tamanho e formato. Cada par usou a mesma massa nos gravadores `unnest` e `values`, com ordem alternada. Quatro threads do motor, blocos de 32, até dois escritores e compressão LZ4. Foram executados primeiro o processo agregado e depois o processo cronológico, na mesma janela reservada. As duas versões do pacote usaram as mesmas famílias de sementes, os mesmos elencos e o mesmo SHA.
- **Consulta oficial.** Cinco pares no recorte de 10 jogos reais e 20 clubes. Dois workers, um escritor, bloco efetivo de 8 e pglz. A primeira passagem do processo foi fria. Cada passagem fez 13 consultas na preparação e seis na revalidação do snapshot de origem.

## Tempo e volume

Cada linha tem 10 passagens. Os valores de tempo mostram mínimo, mediana e máximo em ms. O tempo até confirmação durável inclui o cálculo, a confirmação dos blocos e a publicação atômica da projeção. O total acrescenta a releitura e a verificação da saída gravada.

| Carga | Saída | Confirmação durável (ms) | Total com releitura (ms) | Bytes gravados (mediana) | WAL (mediana, bytes) |
| --- | --- | --- | --- | ---: | ---: |
| 500 sintéticas | Agregada | 405,4 / 451,5 / 657,4 | 416,2 / 463,1 / 668,9 | 105.551 | 1.373.536 |
| 500 sintéticas | Cronológica | 579,4 / 602,4 / 874,7 | 757,0 / 816,4 / 1.121,2 | 4.354.494 | 3.631.832 |
| 1.663 sintéticas | Agregada | 1.331,2 / 1.398,6 / 1.567,3 | 1.370,8 / 1.441,4 / 1.616,9 | 351.930 | 4.672.176 |
| 1.663 sintéticas | Cronológica | 1.904,4 / 2.070,3 / 2.350,6 | 2.532,5 / 2.704,8 / 2.952,7 | 14.534.465 | 12.188.344 |
| 10 oficiais | Agregada | 57,7 / 61,3 / 235,4 | 58,8 / 62,3 / 239,0 | 2.194 | 36.460 |

- No lote de 1.663, a saída agregada reduziu em 97,58% a mediana de bytes persistidos, 61,67% a mediana de WAL e 32,45% a mediana de tempo até o commit. O pico de RSS foi de 957,2 MiB no agregado e de 1.087,3 MiB na cronologia.
- No mesmo lote agregado, 8 de 10 passagens ficaram abaixo de 1.500 ms até a confirmação durável. As duas acima foram 1.552,1 ms com `unnest` e 1.567,3 ms com `values`. Se o horizonte incluir a releitura, 6 de 10 ficaram abaixo de 1.500 ms.
- O recorte oficial ficou em 235,4 ms até a confirmação na primeira passagem e 57,7 a 75,0 ms nas nove seguintes. A agenda devolveu 10 partidas da IA. Na série, foram gravados 29 a 47 gols por lote, zero cartões, zero lesões e zero eventos de cronologia. O controle cronológico pareado desta execução é o sintético da tabela.

## Equivalência esportiva e limites

Os 25 pares SQL confirmaram igualdade do digest entre gravadores para o respectivo formato. A autenticação de blocos cobriu 1.380 blocos medidos. Os testes de falsificação, pacote misto e caminho com decodificação integral foram executados separadamente.

A contraprova de domínio comparou 10.815 execuções pareadas distribuídas pelos mesmos dez casos da série sintética. Houve igualdade de placar regulamentar, prorrogação, pênaltis, decisão e autores por lado e atleta. Os dois formatos concordaram em 34.629 gols. Cada caso produziu um digest canônico. A TASK-029 ainda não gera cartões ou lesões, de modo que os agregados conservaram essas listas vazias.

O recorte oficial mede leitura real de agenda, elenco e tática, junto com persistência na projeção QA. A qualificação de 1.663 usa massa sintética e confirma uma meta de infraestrutura apenas quando o tempo individual fica dentro do limite. A integração mundial usa o fluxo de calendário e persistência esportiva das tarefas correspondentes. O recorte do gestor com cronologia integral foi exercitado na sonda mista, fora das séries de tempo desta tabela.

## Reexecução e evidências

Com as URLs e senhas do cluster QA verificadas em variáveis locais, execute a partir do checkout. Use `FUTEBAS_QA_MATCH_TOAST=lz4` e `FUTEBAS_QA_MATCH_WRITERS=2` nas duas séries sintéticas. No oficial, use pglz e um escritor e forneça `FUTEBAS_QA_SOURCE_DATABASE_URL` do clone QA verificado em 55458. O manifesto do recorte guarda as identidades do save QA, as datas e o identificador do cluster.

```text
node --import tsx backend/tests/qa/match-simulation-r3-qa-publication.ts 55450 futebas_t029r3qa55450 pipeline-world 500,1663 5 <saida-agregada.json> 32 aggregate
node --import tsx backend/tests/qa/match-simulation-r3-qa-publication.ts 55450 futebas_t029r3qa55450 pipeline-world 500,1663 5 <saida-cronologica.json> 32 timeline
node --import tsx backend/tests/qa/match-simulation-r3-qa-publication.ts 55450 futebas_t029r3qa55450 official-read <manifesto-qa> 5 <saida-oficial.json> 32 aggregate
```

Os quatro arquivos originais estão em `C:/w/t029r3-runs`. A tabela usa o hash dos bytes desses originais. Os mesmos dados estão versionados ao lado deste relatório, com codificação UTF-8 para leitura e processamento. [Agregado](qa-L2-92d34d7-final-aggregate.json) · [Cronologia](qa-L2-92d34d7-final-timeline.json) · [Oficial](qa-L2-92d34d7-final-oficial.json) · [Comparação canônica](qa-L2-92d34d7-final-canonico.ndjson)

| Arquivo | SHA-256 |
| --- | --- |
| `qa-L2-92d34d7-final-aggregate.json` | `a1ce1cbb52e5a82ea16b057d5eaa8b5fc52d1f03582c7917dc387a827051d881` |
| `qa-L2-92d34d7-final-timeline.json` | `f6378e15721f9a51715805ba46ff1ef4c35172722f52f05b3690193307940c8d` |
| `qa-L2-92d34d7-final-oficial.json` | `3fca81fccd550506c77e21eacfd3d9194337dc6e43e6a8ab9ed2519b32c46764` |
| `qa-L2-92d34d7-final-canonico.ndjson` | `71f3d86fe34eeed711de5465cfa81f3bb0aa2b72ae1d974857021a34b081fd01` |

## Requalificação em 7774c46 após otimização das escolhas

Repetição no commit `7774c4654de527109b000a45fa309724029e0d51`, em janela exclusiva de CPU e PostgreSQL, com a mesma fonte oficial, catálogo, tamanhos, sementes, projeção, estratégias SQL e tópicos de validação. A execução dos dois comandos levou 22,8 segundos. A referência cronológica acima continua sendo a do commit `92d34d7`.

| Carga agregada | Confirmação durável (ms) | Total com releitura (ms) | Bytes gravados (mediana) | WAL (mediana, bytes) |
| --- | --- | --- | ---: | ---: |
| 500 sintéticas | 395,5 / 469,2 / 695,5 | 406,8 / 480,2 / 709,0 | 105.551 | 1.378.228 |
| 1.663 sintéticas | 1.276,9 / 1.354,4 / 1.416,3 | 1.318,0 / 1.395,5 / 1.461,1 | 351.930 | 4.694.140 |
| 10 oficiais | 59,8 / 65,0 / 239,1 | 60,9 / 66,0 / 241,2 | 2.194 | 29.480 |

- As 10 passagens de 1.663 cumpriram 1.500 ms até a confirmação e com releitura. A menor folga com releitura foi de 38,9 ms. A mediana até a confirmação melhorou 44,2 ms frente ao agregado de `92d34d7`. Para 500, a mediana passou de 451,5 para 469,2 ms.
- Os 10 jogos oficiais consumiram 239,1 ms até a confirmação na primeira passagem e 59,8 a 79,0 ms nas nove seguintes. Foram 13 consultas de preparação e seis de revalidação.
- As 30 passagens correspondentes entre os dois SHAs produziram o mesmo digest de placares, fatos e bytes persistidos. Em `7774c46`, 700 blocos foram atestados sem fallback durante as séries.
- O lote de 1.663 confirma o orçamento da projeção QA neste hardware e recorte. A margem medida depende da execução conjunta com o calendário quando a integração mundial estiver disponível. A prova Chromium do avanço efetivo é registrada em sua própria evidência.

| Bruto local | SHA-256 |
| --- | --- |
| `qa-L2-7774c46-final-aggregate.json` | `1357cb6bb4821cf2fd8cd9fe3244eaee02965f4fe26035dd3f5796ada7e2cab6` |
| `qa-L2-7774c46-final-oficial.json` | `ff55515b89d307f7014c913871246ba1644b053e2740805060b36a4cded68aab` |

As cópias versionadas preservam os dados dos dois arquivos originais em UTF-8. [Sintético agregado](qa-L2-7774c46-final-aggregate.json) · [Agenda nativa](qa-L2-7774c46-final-oficial.json)
