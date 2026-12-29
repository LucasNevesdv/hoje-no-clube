# TASK-029 R3 · GPT-6.3 Astra, terceira rodada

O revisor GPT-6.3 Astra confirmou `ae0e6de66daaee0b610b0b6003cbdbb400188f8d` em checkout independente e em `origin/homologação`. Os 74 testes focados passaram. A sonda confirmou que uma lista incompleta de tentativas gera zero despachos, que falha tardia no preparo rejeita as três promessas, que gestor visitante recebe prioridade e que o cache invalida a recomendação após alteração da condição física. O consumidor pausado também demonstrou a sobreposição e o limite de blocos em execução.

| Identificação | Severidade | Reprodução |
| --- | --- | --- |
| R3-ASTRA-09 | S1 na projeção de QA | Um clone sem atestado com um atleta `intruso` e resumo coerentemente alterado chegou à tentativa de conexão. Um clone intacto também passou com a semente esperada trocada. Houve o mesmo problema no caminho atestado quando o bloco genuíno foi calculado para um elenco adulterado `FAKE-` e entregue ao binding do dia original. O Astra interceptou as sondas antes do SQL. O QA reproduziu o defeito em linhas privadas do banco descartável e preservou a ausência de publicação. |
| R3-ASTRA-10 | S2 | Após o preparo e o cálculo, chamar `cancel()` antes da primeira leitura ainda entregava o bloco em buffer. Cancelar após o único bloco permitia concluir sem observar a interrupção. |

O parecer bloqueou esse SHA. A correção precisa vincular o atestado ao elenco autorizado, reproduzir a entrada com contexto e semente esperados em qualquer fallback, e conferir o cancelamento após cada espera e antes de entregar um resultado. A verificação da projeção confirmou que a leitura só vê a rodada depois do recibo no commit. O estresse de 1.663 partidas permaneceu acima de 1.500 ms na prova integrada.
