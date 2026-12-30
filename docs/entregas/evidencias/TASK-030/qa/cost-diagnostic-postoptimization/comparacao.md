# TASK-030 — comparação após otimização de CPU e transporte

A mesma família de sementes e a mesma massa sintética foram usadas antes e depois: identidades distintas, forças e formações variadas, 15 reservas por equipe. Cada tamanho teve **uma medição por versão**, em processos separados e após 32 partidas de aquecimento. As amostras não foram executadas simultaneamente; o desenvolvedor reservou a CPU para esta janela. Não se alteraram taxas, probabilidades ou sementes em resposta aos tempos.

|Partidas|Simulação V4 antes (ms)|Simulação V4 depois (ms)|Empacotar depois (ms)|Serializar pacote depois (ms)|Expandir depois (ms)|Pacote depois (bytes)|
|---|---:|---:|---:|---:|---:|---:|
|1|2,87|1,35|0,12|0,01|0,42|1.774|
|100|137,72|67,03|0,49|0,71|2,28|192.923|
|500|538,79|253,14|2,19|3,69|6,84|941.699|
|1.000|880,74|395,65|3,46|6,51|10,98|1.884.786|
|1.663|1.309,01|585,41|4,88|11,58|15,44|3.143.751|

No lote de 1.663, preparar as entradas levou 31,06 ms. O agregado expandido ocupou 8.681.721 bytes; o pacote ocupou 3.143.751 bytes. O JSON anterior, com efeitos de reservas não utilizadas, tinha 18.529.926 bytes. Os 36.586 efeitos atuais possuem exposição; antes havia 86.476 efeitos, dos quais 49.890 não tinham participação. O RSS máximo registrado no processo V4 passou de 261.988 KiB para 241.008 KiB. A V3 contemporânea levou 341,43 ms para simular esse lote; a medição V3 anterior havia levado 409,56 ms, mostrando a variação entre janelas.

A comparação semântica não usa somente paridade interna da implementação nova. Antes da edição de CPU e transporte, foram congeladas fontes e saídas completas de **1.000 tentativas**: 500 de liga, 250 copas de jogo único, 250 jogos de volta, com retirada do goleiro em 200 casos. A candidata conservou os 1.000 resultados, eventos e fatos físicos, permitindo somente omissão de efeitos com zero segundos, zero minutos e sem lesão e normalização da ordem dos efeitos. Essa prova não permite ajustar sorteios, probabilidades ou acontecimentos para obter desempenho.

Também passaram 262 verificações temporais independentes, 34 controles verificáveis do codec, 100 reordenações e dez comparações com detalhado por versão. Um controle do codec continua bloqueado pela ausência da entrada necessária para inferir a pessoa. Todos os pacotes dos cinco tamanhos expandiram exatamente para seus agregados: 3.264 comparações sem perda.

O motor candidato estava no HEAD `94499c0d0eb17a7481674662dbf8ce73e24e4204`, com diff SHA256 `ceb978e19cf288d9c972f23fc12da7ddb081e6d94340ab09d0a752cdd74ecedb` e hash das fontes, incluindo arquivos novos, `0027419d2bc356fa5ebbb33a10784651500424bc9bdc38ac0c4673ff12ceaf53`. Esses hashes permaneceram estáveis durante a verificação e o diagnóstico. A referência V3 é `07dd706b2f7a4244ad82d1cefce666d5c24b30ff`.

Os arquivos `diagnostic.json` e os artefatos anteriores preservam valores brutos, memória, CPU e fases. Este ensaio é **somente de domínio serial**: não mede perfil web, transporte real do worker, custo SQL, commit ou releitura utilizável. Uma passagem por tamanho não estima quantis, não prova o teto de 1.500 ms e não substitui a comparação realista com a R4. A redução observada orienta a próxima medição; não é aceite técnico da entrega inteira.
