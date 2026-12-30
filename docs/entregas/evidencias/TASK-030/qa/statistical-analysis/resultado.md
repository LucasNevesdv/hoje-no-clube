# TASK-030 — confirmação e contrastes causais

Sementes e planos foram declarados antes das rodadas. Os arquivos brutos contêm entradas, hashes, quatro blocos, todas as tentativas, diagnósticos e denominadores. A confirmação usa família reservada. Estes tempos não qualificam C20.

|Confirmação|Tentativas|Concluídas|Diagnósticos|V/E/D|Lesões / 1000 h|IC95% lesões|
|---|---:|---:|---:|---|---:|---|
|70-70|10000|9998|2|3628/2611/3759|18.475|17.997 a 18.964|
|70-70-home|10000|9999|1|4126/2522/3351|18.422|17.959 a 18.899|
|70-70-away|10000|9999|1|4126/2522/3351|18.422|17.941 a 18.891|
|80-65|10000|10000|0|7401/1657/942|18.036|17.569 a 18.482|
|85-35|10000|9995|5|9074/737/184|19.286|18.817 a 19.758|
|85-35-counter|10000|9999|1|8683/1046/270|19.150|18.679 a 19.586|
|bayern-mirassol|10000|9999|1|6325/1880/1794|19.435|18.932 a 19.919|
|guadalajara-pachuca|10000|10000|0|4838/1932/3230|19.373|18.909 a 19.865|

## Causal discovery

Diferença B menos A, com reamostragem de 9.999 pares de jogos completos. IC95% pontual e banda conservadora de Bonferroni para a família de nove contrastes. Tentativas com diagnóstico não são substituídas; os contrastes são condicionais ao conjunto de pares completos.

|Contraste|Pares|Pares com diagnóstico|Diferença|IC95%|Banda família|
|---|---:|---:|---:|---|---|
|Carga/condição baixa: risco (injuryRate)|9986|14|16.470|15.679 a 17.240|15.298 a 17.618|
|Três dias: desempenho (goalDifference)|9985|15|0.096|0.078 a 0.113|0.071 a 0.121|
|Fisioterapia vigente: desempenho (goalDifference)|9988|12|0.042|0.029 a 0.055|0.024 a 0.059|
|Resistência: risco (injuryRate)|10000|0|-6.558|-6.982 a -6.157|-7.153 a -5.973|
|Resistência: desgaste (wear)|10000|0|-532.821|-533.678 a -531.952|-534.047 a -531.604|
|Ritmo: faltas por jogo (fouls)|9991|9|8.297|8.226 a 8.369|8.195 a 8.399|
|Estilo reativo: faltas por jogo (fouls)|10000|0|1.664|1.604 a 1.724|1.577 a 1.750|
|Goleiro: saída tardia versus cedo (goalDifference)|9747|253|0.457|0.429 a 0.484|0.415 a 0.495|
|Atacante: saída tardia versus cedo (goalDifference)|9668|332|0.191|0.167 a 0.216|0.157 a 0.226|

## Causal confirm

Diferença B menos A, com reamostragem de 9.999 pares de jogos completos. IC95% pontual e banda conservadora de Bonferroni para a família de nove contrastes. Tentativas com diagnóstico não são substituídas; os contrastes são condicionais ao conjunto de pares completos.

|Contraste|Pares|Pares com diagnóstico|Diferença|IC95%|Banda família|
|---|---:|---:|---:|---|---|
|Carga/condição baixa: risco (injuryRate)|9992|8|16.760|15.992 a 17.544|15.680 a 17.872|
|Três dias: desempenho (goalDifference)|9992|8|0.108|0.090 a 0.126|0.083 a 0.134|
|Fisioterapia vigente: desempenho (goalDifference)|9993|7|0.046|0.033 a 0.060|0.027 a 0.065|
|Resistência: risco (injuryRate)|9997|3|-6.794|-7.228 a -6.370|-7.402 a -6.203|
|Resistência: desgaste (wear)|9997|3|-531.743|-532.668 a -530.809|-533.041 a -530.419|
|Ritmo: faltas por jogo (fouls)|9988|12|8.321|8.251 a 8.393|8.224 a 8.421|
|Estilo reativo: faltas por jogo (fouls)|9994|6|1.659|1.599 a 1.719|1.578 a 1.740|
|Goleiro: saída tardia versus cedo (goalDifference)|9744|256|0.460|0.433 a 0.489|0.419 a 0.500|
|Atacante: saída tardia versus cedo (goalDifference)|9642|358|0.195|0.169 a 0.219|0.160 a 0.230|

## Séries encadeadas

Mil trajetórias por braço e doze jogos previstos por trajetória. Saúde e D01 realmente acumulam; o ano civil não zera a edição. Disponibilidade insuficiente ou diagnóstico encerra aquela trajetória e permanece no relatório. Resultados descritivos, sem inferência de jogos independentes entre si.

|Família|Dias entre jogos|Jogos / máximo|Séries interrompidas|Lesões / 1000 h|Condição média pós-jogo|Penas cumpridas por lesionados|
|---|---:|---|---:|---:|---:|---:|
|discovery|1|11625/12000|91|30.585|47.981%|62|
|discovery|3|11897/12000|21|25.453|80.485%|60|
|discovery|7|11976/12000|4|17.939|80.372%|12|
|confirm|1|11576/12000|90|30.708|48.048%|71|
|confirm|3|11889/12000|24|25.886|80.493%|65|
|confirm|7|11998/12000|1|18.303|80.380%|17|

A fisioterapia é um contrato de intervalos efetivos, com ausência neutra; não há tela nova de contratação. Recuperação foi projetada a partir das lesões naturais, com igualdade diária versus intervalo e entrada imutável. O mínimo de jogadores é diagnóstico explícito permitido pelo roteiro, sem resultado inventado ou publicação parcial. O ensaio encadeado não implementa a IA do técnico da TASK-031. A primeira execução smoke deste harness rejeitou sua própria lista por incluir atletas lesionados fora da escalação; a fixture foi corrigida para transmitir somente elegíveis, conforme o contrato existente, sem alterar produto.
