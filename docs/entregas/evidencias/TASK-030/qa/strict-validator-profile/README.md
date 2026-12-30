# Diagnóstico do validador estrito de saúde

Experimento independente de QA, sem alteração de produto. A hipótese foi registrada em [hipotese.md](hipotese.md) antes da medição. O candidato troca somente o percurso dos buckets por índice e reutiliza extrações numéricas e de datas após os guards. Mantém os predicados, limites e tratamento de exceções da referência.

## Ambiente e preservação

Executado com Node v26.14.0, PostgreSQL 18.7, checkout isolado `C:/w/q30uf` na fonte `0e045dd4a6d09d958a949e40c62be5563903a5a5`, sem `.env`. O contexto `ctx55478-92.ps1` e `Confirm-Targets` validaram URLs, porta 55478, diretório, roles, owners, marcadores e todos os 92 checksums registrados. System identifier: `7725132425213907052`. A função candidata foi criada somente em `pg_temp`, por uma conexão nova do migrator, dentro de uma transação encerrada com `ROLLBACK`.

A função pública permaneceu com SHA-256 `7a974507f8a1ebd94514d59c7ef1b08c11204eb49c6311f63c48cf54f452482b`. Os 11.000 estados públicos do destino 2 permaneceram com SHA-256 `2f76fa0a201c4ee0af67157eed17eab63a987caffc07aa46b74b98487eaeea8c`. A função e a tabela âncora temporárias estavam ausentes após o rollback. Não houve DDL/DML em tabelas públicas nem conexão à porta 5432.

## Equivalência observada

- 11.000 estados reais: 11.000 `true` nas duas funções, zero divergências.
- 177 entradas adversariais: 31 `true`, 142 `false` e quatro exceções de conversão JSON anteriores à entrada da função; classificações e códigos coincidiram.
- O corpus inclui chaves ausentes, SQL NULL, JSON null, tipos incorretos, números enormes/fracionários, limites de revisão, datas inválidas e bissextas, lesões malformadas, buckets duplicados/futuros/negativos e 64 buckets em ambas as ordens.

Nenhuma entrada foi eliminada após observar o resultado. O corpus é finito: esta comparação não prova equivalência para todo JSON possível e não substitui revisão adversarial do patch de produto. Não cobre o validador de disciplina nem todos os critérios SQL C01/C02/C03/C16/C17/C18 da matriz.

## Medição

Cada amostra usa `EXPLAIN (ANALYZE, BUFFERS, WAL, FORMAT JSON)` sobre as mesmas 11.000 linhas públicas, em uma sessão, sem simulação ou outra carga de testes concorrente. A é a referência pública; B é a candidata TEMP. Ordem ABBA repetida duas vezes, definida antes da execução. A comparação de equivalência precedeu e aqueceu ambas as funções. Tempos abaixo são `Execution Time` do servidor, sem subtração de overhead.

| Amostra | Função | Tempo do servidor |
| --- | --- | ---: |
| 1 | A | 311,584 ms |
| 2 | B | 118,597 ms |
| 3 | B | 117,971 ms |
| 4 | A | 323,212 ms |
| 5 | A | 335,875 ms |
| 6 | B | 127,880 ms |
| 7 | B | 118,649 ms |
| 8 | A | 306,991 ms |

Mediana A: **317,398 ms**. Mediana B: **118,623 ms**. Redução observada: **62,63%**, superior ao limiar exploratório de 10% pré-declarado. Todos os planos registraram 595 shared buffer hits e zero WAL. São SELECTs aquecidos: não medem INSERT, FK, commit, I/O persistente ou latência do avanço do jogo. Nenhum tempo foi transferido ou subtraído de um ensaio C20 anterior. C20 continua bloqueado pelo último avanço de 3.332 ms frente ao limite de 1.500 ms.

## Reprodução e evidência

Com o contexto privado autorizado carregado e o guard aprovado, executar em checkout isolado sem `.env`:

```powershell
node backend/tests/qa/task030-strict-validator-micro.mjs <perfil.private.json> <novo-diretorio-com-candidate.sql>
```

O harness recusa sobrescrever o resultado e o corpus. [candidate.sql](candidate.sql) tem SHA-256 `f08761cf0d59db94599c98625480faa7fa27f3135476d68eca3f1893136e87d1`. [preregistered.json](preregistered.json), [corpus.json](corpus.json), [equivalence.json](equivalence.json) e [result.json](result.json) preservam entradas, comparações, planos completos e verificações de integridade. O comando terminou com código 0; lint do harness passou.

Resultado: hipótese de ganho material confirmada neste corpus. Recomendação ao coordenador: entregar o candidato ao desenvolvedor e ao revisor para avaliação de uma eventual migration incremental; nenhuma adoção de produto ou aceite foi feito por QA. A execução terminou após este perfil.
