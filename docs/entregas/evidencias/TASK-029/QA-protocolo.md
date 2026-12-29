# TASK-029 | Protocolo de QA fixado antes da implementação

Baseline de produto: `5471729`. Este registro fixa sementes, cenários e critérios antes de executar o simulador da TASK-029. Os valores observados terão registro próprio.

## Amostra e decisões

- Série `futebas/task-029/qa/v1/`, índices `0000` a `0511` (512 por contraste principal). A semente textual é o SHA-256 UTF-8 do prefixo seguido do índice decimal preenchido à esquerda até quatro dígitos, em hexadecimal minúsculo. Se o contrato aceitar menos bytes, usar os bytes iniciais, big-endian para entrada numérica. Cada par usa a mesma semente e o mesmo contexto, mudando só a intervenção.
- Se um contraste primário ficar inconclusivo, ampliar em ordem para `0512`–`1023`, preservando os resultados originais. Aumentos posteriores usam o próximo bloco contíguo de 512.
- Perfis fictícios simétricos: escala 1–99 se vigente, base 60, fraco 35 e forte 85. Se a escala for distinta, mapear linearmente a partir dos mesmos quantis. Duas equipes de IDs estáveis distintos, a mesma formação comum, estilo equilibrado, postura e ritmo normais, campo neutro e contexto opcional ausente. Para intervenções isoladas, variar de 60 a 85 apenas os atributos e o setor descritos.
- Agregar jogos, gols, vitórias, empates, derrotas, saldo, chances, chutes, chutes no alvo, precisão, posse, defesas, frequência de placares e autores. Precisão = alvo/chutes, conversão = gols/chutes. Denominador zero é ausência de observação. IC95% primário = média das diferenças por semente ± 1,96 × desvio amostral / raiz de n. Taxas primárias por exposição comparam os pares com exposição dos dois lados e reportam o tamanho efetivo. Sinal previsto com intervalo cruzando zero é inconclusivo. Nenhum jogo isolado exige placar, vencedor, zebra ou variedade.
- M11: nas duas orientações neutras, o IC95% da diferença mandante–visitante deve permanecer entre −0,25 e +0,25 gol/jogo e −10 e +10 pontos percentuais de vitórias. Inspecionar também empate exato de pesos e participação de atletas elegíveis de mesma função.
- M12: o favorito contra o fraco amplia saldo médio e saldo de chances e chutes em relação ao jogo entre iguais, com IC95% primário acima de zero. Medir saldo de vitórias.
- M13: só atributos do goleiro melhoram resistência a chutes no alvo, só finalização melhora conversão, só passe/controle do meio melhora retenção ou progressão. Contrastes primários direcionais com IC95% acima de zero. Conferir fatores de lances comparáveis e efeitos em mecanismos alheios antes de o estado divergir.
- M14: para o mesmo clube, mando próprio > neutro > mando adversário em saldo médio, com IC95% acima de zero nos dois contrastes direcionais. Verificar as duas orientações e IDs fixos.
- M15: contrastes complementares entre ofensiva e defensiva, ritmo rápido e lento, contra-ataque contra adversário exposto e fechado, treinador compatível e incompatível. Medir respectivamente volume/exposição, volume, chances de transição e ações favorecidas pelo ajuste contextual. Buscar contrapartida de postura/ritmo e inspecionar interações, sem cotas.
- Investigar concentração de um placar acima de 50% entre equivalentes, monopólio de oportunidades em grupos simétricos ou interrupção sistemática de lances após gol. Reportar inclusive 0 a 0, minutos vazios e ausência de chutes quando observados.
- Buscar contraste de escalações oficiais de Bayern e Mirassol quando disponíveis e com onze elegíveis. Identificar fonte e adaptação. Outro par oficial requer limitação explícita do par original.

## Cenários e oráculos independentes

| ID | Caso e oráculo pré-fixado | Ambiente |
| --- | --- | --- |
| M01 | Onze titulares e goleiro válido por clube, banco vazio e com 15. Sem entradas, o banco não muda a sequência e nenhum reserva participa. | Domínio |
| M02 | Duplicata titular, nos dois clubes, titular/reserva, vaga nula, impedido, reserva repetido, excesso e goleiro ausente. Rejeição específica anterior ao primeiro sorteio. Tentativa inválida ausente ou inutilizável em SQL. | Domínio e PostgreSQL |
| M03 | Homônimos com IDs e atribuições distintos. Troca de nomes de clubes e atletas preserva a sequência esportiva. | Domínio |
| M04 | Congelar a entrada aninhada, permutar coleção sem ordem contratual e manter saída. Uma troca real de atleta entre funções contrastantes muda os perfis aplicáveis. | Domínio |
| M05 | Processos Node novos com entrada, versão e semente iguais retornam a mesma cronologia, autores e estatísticas. | Processos isolados |
| M06 | Simular A/B/A/B e B/A com sementes próprias e equivalência de cada registro completo à execução isolada. | Domínio |
| M07 | Duas conexões concorrem pela primeira tentativa. Resposta perdida após commit. Instância nova recupera congelamento e semente. Contexto incompatível choca, chave legítima nova tem fonte própria e SQL contém um registro por chave. | PostgreSQL e processos |
| M08 | Contador independente dos eventos. Conferir por lado gols, chances, posses, chutes, chutes no alvo, defesas, autores, assistências e participação elegível. | Domínio |
| M09 | Ordenação por minuto e sequência, prefixos em 0, 1, 45, 46, 90 e período adicional aplicável. Cobrir minuto vazio e empate de minuto entre eventos, nenhum lance além do período. | Domínio |
| M10 | Fonte injetada prova gol cedo. Antes de saída ou entrada controlada no minuto 46, mesmos eventos. Depois, atleta que saiu fica ausente e o estado ou as ações demonstram efeito causal. | Domínio |
| M11 | 512 pares entre equivalentes e inversão de lados. Aplicar critérios de equidade. | Domínio |
| M12 | 512 pares de favorito–inferior versus iguais. Verificar saldos. | Domínio |
| M13 | 512 pares por atributo isolado. Inspecionar setores alheios ao fator. | Domínio |
| M14 | 512 trincas em mando próprio, neutro e adversário, com controle de identidade. | Domínio |
| M15 | Todas as 24 formações, seis estilos, três posturas, três ritmos e quatro contrastes complementares. | Domínio |
| M16 | Opcional ausente e neutro explícito, zero válido e presença diagnóstica, extremos e rejeição de inválidos. Probabilidades dentro de [0,1]. | Domínio |
| M17 | Liga empatada, copa única, volta cujo vencedor perde no agregado. Comparar com regras existentes e separar cobranças de gols regulamentares. | Domínio e competição |
| M18 | Duas contas e carreiras, mesmos times e datas, incluindo legado e catálogo quando aplicáveis. Rejeitar leitura alheia e isolar tentativas, sem avanço ou efeito oficial. | PostgreSQL |
| M19 | Diagnóstico ligado e desligado na mesma tentativa preserva eventos, autores e totais. | Domínio |
| M20 | Lote de 512 jogos em memória. Reportar Node, duração, mediana, p95, RSS inicial/final e inspeção da fronteira de I/O. | Processo local |

TASK-030: saída injetada sem gerar lesão, falta ou cartão. TASK-031: entrada injetada sem decidir substituições. TASK-032: persistência técnica sem confirmar efeitos esportivos. TASK-033: consumidor visual futuro. TASK-035: calibração extensa futura.
