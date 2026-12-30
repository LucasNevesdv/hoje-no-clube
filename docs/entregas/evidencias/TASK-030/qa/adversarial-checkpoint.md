# TASK-030 — verificação adversarial do codec

Verificação somente de domínio, na árvore de trabalho anterior ao SHA final. Nenhum PostgreSQL ou navegador foi executado nesta rodada. A primeira fixture com cartão e lesão entre as 256 sementes declaradas foi o índice 4, semente `4b56992fcd32077d903d17cac213a70b`. Essa seleção de fronteira não estima incidência natural.

A evidência válida anterior à correção é `adversarial-wire-checkpoint-before.json`: **29 aprovados, cinco falhos, um bloqueado e zero pulados**. O ESLint do harness `task030-adversarial.mjs` passou.

|Achado|Reprodução|Observado e esperado|Impacto e limitação|
|---|---|---|---|
|Exposição diverge da entrada congelada|Gerar a fixture V4 70×70 com a semente indicada, codificar e transferir por JSON. Alterar resistência para zero, intensidade para zero, posição de atleta de linha para GK ou posição desconhecida; chamar decodeMatchTimeline(compact,input).|As quatro adulterações foram aceitas. Esperava-se rejeição porque os fatos de carga deixaram de corresponder aos atributos/tática/posição congelados.|S2 proposto para integridade do contrato: efeito aceito pode transportar parâmetros de carga falsos. O worker também compara resumo independente, limitando o impacto nesse consumidor; não foi alegado exploit real ou save corrompido.|
|Timeline com lesão perde todos os efeitos sem entrada original|Na mesma fixture, atribuir compact.physicalEffects=[] e chamar decodeMatchTimeline(compact).|Aceito apesar dos eventos de lesão. Esperava-se rejeição pela falta de cobertura entre evento e efeito.|Lacuna de robustez S2/S3 proposta; o worker atual fornece input e rejeita esse vetor vazio. A severidade depende dos consumidores futuros; nenhuma perda persistida foi alegada.|

Os demais controles rejeitaram cartões inválidos, ordinais de causa adulterados, referências de atleta desconhecidas/fora do intervalo, frames retirados, lesão nula/gravidade desconhecida/data inválida, efeitos ausentes/nulos, identidades duplicadas e divergências de minutos/segundos/pessoa/lado/lesão. Saúde ausente continua válida; saúde nula ou malformada é rejeitada. Inferir a pessoa somente da ocorrência, sem entrada ou mapa canônico, ficou **bloqueado por informação insuficiente**, sem alegação de defeito.

O artefato anterior `adversarial-checkpoint-before.json` permanece preservado como exploração **substituída**: structuredClone manteve referências compartilhadas entre a lesão do evento e do efeito. Alterar uma também alterava a outra; por isso, a aparente divergência não era um contraditório válido. O harness corrigido reproduz transporte JSON, separa as referências e rejeita a divergência verdadeira. O artefato anterior não representa sete defeitos de produto.

Após a correção, o mesmo harness e a mesma semente produziram **34 aprovados, zero falhos, um bloqueado e zero pulados**, em `adversarial-wire-checkpoint-after.json`. Todas as cinco adulterações antes aceitas foram rejeitadas. Isso valida a correção focada do codec, sem concluir a TASK-030 inteira. Desenvolvedor e coordenador receberam os reprodutores. Nenhum aceite do usuário foi registrado.
