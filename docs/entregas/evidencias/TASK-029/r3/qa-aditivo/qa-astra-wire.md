# QA · correção ASTRA-07 e ASTRA-08

A reprodução e a contraprova ocorreram no PostgreSQL 18.7 descartável da porta 55450, com marcador `futebas:task-004:test`, administrador de migração `futebas_migrator`, sem contas ou saves da aplicação. O resultado esportivo é gravado exclusivamente na projeção técnica `qa_task029_day`.

Nos dois casos, a ação cobriu o caminho do executor até a transação de publicação. A entrada adulterada elevou para 99 os gols do mandante somente no compacto, mantendo o resumo original.

| Oráculo | Reprodução no código de 022f210 | Contraprova |
| --- | --- | --- |
| Revisão, data e caixa | Revisão 2, 29/07/2027, saldo 1.000.063 centavos | Revisão 1, 28/07/2027, saldo 1.000.000 centavos |
| Área de preparação e leitor | 2 linhas preparadas, 2 resultados publicados e 4 linhas de classificação quando a releitura encontrou o erro | Zero linhas preparadas, publicadas ou de classificação |
| Partida do gestor como visitante | O consumidor só procurava o clube entre os mandantes e interrompia a prova | A cronologia do confronto visitante foi validada e os dois resultados foram confirmados |
| Prorrogação, pênaltis e decisão | Cobertura adicional da candidata | Copa válida com prorrogação 1×1, pênaltis 1×3, 396 eventos. Foram rejeitados o resumo de prorrogação, o de pênaltis e a estatística adulterados, além de vencedor alheio à fixture mesmo com resumo e cronologia concordando entre si. O pacote original foi confirmado. |

A fronteira de staging verifica o bloco inteiro antes do primeiro comando de escrita. Ela decodifica e descarta uma cronologia por vez, preserva os bytes recebidos e compara placares regulamentar e extra, pênaltis, decisão, contagem e estatísticas com o resumo responsável pelos efeitos. O relógio do gestor só registra disponibilidade depois dessa validação. Na leitura, a conferência byte a byte e a reconstrução permanecem como oráculos independentes.

Na saída dos workers, o consumidor tem a identidade, data e regulamento confirmados da fixture. Não recebe o elenco congelado que o worker usou. Nesse caminho aplica o decoder, a recontagem e a decisão do regulamento da fixture, sem refazer uma escalação só para reconstruir o contexto. No ensaio serial, que já possui a entrada congelada, o decoder recebe o `MatchInput` completo. A sonda não representa confirmação oficial da carreira.

Para reproduzir os dois achados e as contraprovas adicionais use o comando com as variáveis de conexão da projeção de QA configuradas.

~~~powershell
node --import tsx backend/tests/qa/match-simulation-r3-qa-publication.ts 55450 futebas_t029r3qa55450 wire-faults 0 0 C:/w/t029r3-runs/qa-astra-wire-green.json
~~~

## Custo da validação antes da escrita

Foram cinco pares alternados de `VALUES` e `UNNEST` em cada volume. O executor de quatro threads preparou e simulou os confrontos sintéticos. A validação ocorreu no consumidor QA antes do staging durável, com um gravador, LZ4 na coluna de payload e releitura auditada. Os mesmos bytes e fatos foram obtidos em ambos os métodos para cada semente.

| Partidas × método | Mediana até commit | Pior até commit | Mediana da validação | Pior validação | Até releitura integral |
| --- | ---: | ---: | ---: | ---: | ---: |
| 500 × UNNEST | 819,8 ms | 1.073,7 ms | 241,1 ms | 318,7 ms | 825,2–1.341,2 ms |
| 500 × VALUES | 732,7 ms | 893,8 ms | 236,6 ms | 311,3 ms | 826,8–1.202,6 ms |
| 1.663 × UNNEST | 2.058,9 ms | 2.497,4 ms | 775,4 ms | 908,6 ms | 2.546,8–3.502,8 ms |
| 1.663 × VALUES | 1.997,2 ms | 2.435,7 ms | 788,3 ms | 939,6 ms | 2.411,4–3.379,7 ms |

O grupo de 500 confirmou todos os pares abaixo de 1.500 ms. Os dez ensaios de estresse de 1.663 confrontos excederam o limite antes de incluir jornada diária ou navegador. O SQL final consumiu 53–80 ms nesse extremo. O maior RSS observado foi 918,6 MiB. A validação tem sobreposição parcial com o trabalho das outras threads, portanto subtrair sua duração do tempo total não prevê o resultado de movê-la para outro processo.

Na carreira oficial isolada de 31/07 → 01/08, os cinco pares de 10 partidas entre 20 clubes usaram 13 consultas de preparação e 6 de revalidação, incluindo a fronteira transacional. A primeira execução chegou ao commit em 241,8 ms. As nove seguintes levaram 61,7–75,5 ms. A validação anterior à escrita custou 3,2–5,8 ms e a leitura integral ficou entre 66,1 e 248,7 ms. A fonte 55458 permaneceu somente leitura. A jornada Chromium de data, caixa e próximo clique é medida em outro ensaio.

Os dados brutos estão em `qa-astra-wire-pareados.json` e `qa-astra-wire-oficial.json`. São do desenho conservador com decoder integral no consumidor e devem ser comparados separadamente de novas alternativas.
