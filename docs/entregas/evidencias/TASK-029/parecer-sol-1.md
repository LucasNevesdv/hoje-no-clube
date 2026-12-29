# TASK-029 · Parecer independente 1

**Decisão: BLOQUEIA a candidata `edf3a779a4287f16ebf6acf7d4f3900a4fab28cd` para fechamento.** A preparação de uma tentativa aceita pelo domínio falhou em PostgreSQL com um campo opcional explícito. O segundo adendo também exige prova de que a representação compacta preserva consequências esportivas.

Revisei o checkout dedicado `C:/w/t029-sol`, com HEAD e `origin/homologação` iguais ao SHA acima durante a revisão inicial. Base de produto `5471729`, registro de aceite da TASK-028 `055b28f`. Delegação de revisão rotulada GPT-6.2 Sol pelo coordenador. A interface desta execução não expõe uma confirmação independente da variante exata do modelo.

## Achados

### [S2] Campo opcional válido derruba a preparação da tentativa · Reproduzido

`backend/src/modules/match-simulation/application/match-attempts.ts:84-92`; `backend/src/modules/match-simulation/domain/validate-input.ts:142`; `backend/src/modules/save-context/application/canonical-json.ts:17-21`.

Pré-condição: carreira pronta, revisão atual, dois elencos válidos e goleiro em cada lado. Inclua uma remoção injetada aos 46 minutos e use `inOccurrenceId: undefined` explicitamente. O TypeScript do projeto admite a propriedade e a validação a aceita. A simulação direta emite o evento. A preparação real em PostgreSQL falha com `TypeError: Cannot convert undefined or null to object` e a consulta por conta, save e chave retorna zero recibos. A cópia estruturada mantém a propriedade, então o hash aciona `Object.keys(undefined)`. Um campo opcional omitido na preparação deve produzir a mesma entrada de replay que o campo opcional explicitamente indefinido.

Correção mínima na fronteira da tentativa: estabilizar propriedades opcionais antes de construir o payload e o recibo, mantendo a validação em valores originais. Testar preparação com undefined, retry com o campo omitido e mesmo ID, igualdade da cronologia e manutenção das rejeições de valores inválidos. Conferir opcionais equivalentes do fixture, mudanças e do loader.

### Evidência pendente · Compactação esportiva do segundo adendo

`backend/src/modules/match-simulation/application/match-execution.ts:29-37` calcula pelo mesmo motor e, em `includeTimeline:false`, descarta os eventos. A projeção ainda traz o placar e os totais previstos, mas perde minuto e identidade de substituição/remoção, os chutes e defesas individuais e a ordem causal. A saída padrão preserva o registro inteiro. O resumo atual deve continuar identificado como resumo. O benchmark compacto para IA precisa provar uma representação que baste ao coletor esportivo, por exemplo um transporte reversível com reconstrução e igualdade de todos os fatos.

## Cobertura

- Leitura das instruções, ficha e escopo oficial, protocolo permanente, contratos, registro de QA e ambos os adendos. O controle da candidata ainda traz TASK-029 em andamento.
- Revisão da preparação até a autorização por conta/save, lock do save, revisão esperada, chave de recibo, carregamento tático, validação, commit e eventual replay. A retomada fecha a transação antes de simular. A autoridade do fixture e a confirmação única por confronto pertencem à TASK-032.
- `npm ci`, `git diff --check 5471729 HEAD` e `npm test -- match-simulation` após checar o destino dedicado. Cinco arquivos e 40 testes focados aprovados. A cobertura inclui corrida em conexões distintas, retry depois de revisão nova, subprocesso, dois modelos de save, chave em outro escopo, banco recomposto, mudança em campo, desempates e placar/estatísticas recontados. A sonda inédita de opcionais falhou conforme descrito.
- Leitura de seleção e adaptação por posição, ordenação estável, fontes aleatórias locais, fluxo de posse até o chute, linha do tempo, resolução de copa e resumo. O lote é lazy, consome um job por leitura e usa o mesmo executor da retomada.
- CI push #141, job 162490204064, estava em execução na primeira checagem. Checkout, dependências, provisionamento, migrations dev/test, lint, typecheck e arquitetura concluíram. Logs completos pendentes da conclusão.

## Sondas próprias de distribuição e volume

Rodei o Node v26.14.0 em Windows e Ryzen 5 5600GT, com outros processos de QA em atividade. A expansão de 512 sementes usa `qaSeed(512..1023)`, campo neutro, mesmas posições e tática equilibrada nos dois lados. Cada atributo e OVR foi fixado no nível da equipe:

| Força | Vitórias–empates–derrotas do favorito | Gols médios | Máximo do favorito |
|---|---:|---:|---:|
| 85 / 85 | 206–105–201 | 1,58 × 1,57 | 5 |
| 85 / 75 | 438–50–24 | 3,12 × 0,61 | 10 |
| 85 / 65 | 507–3–2 | 5,63 × 0,18 | 13 |
| 85 / 55 | 512–0–0 | 8,99 × 0,03 | 20 |
| 85 / 45 | 512–0–0 | 13,48 × 0,004 | 25 |
| 85 / 35 | 512–0–0 | 19,96 × 0,00 | 30 |

No último contraste, a chance média condicionada à progressão foi 61,1% e o gol condicionado ao alvo 82,2%. Nenhuma observação de gol dado alvo saturou em 0,975. A mesma diferença de habilidade altera posse, progressão, criação, qualidade, acerto e conversão. A força se acumula ao longo dessas etapas e depois entra na reação tática ao placar. O motor conserva probabilidades competitivas por ação. A ausência de zebras na amostra extrema indica concentração, sem demonstrar vitória matematicamente garantida. O recorte oficial de 450–41–21 mede outro cenário e a calibração ampla fica na 035. Registrar a concentração e preservar esta série para verificar mudanças de parâmetros sem impor cotas de resultados.

No ensaio de lote em memória com dois times de 15 reservas, geração lazy de 1.663 partidas, forças 85/72 e semente por índice, cinco passagens produziram 505.276 eventos cada. As passagens levaram de 1.021 a 1.198 ms e o pico amostrado ficou em 43,3 MB de heap e 146,5 MB de RSS. Este ensaio usa coleta explícita entre execuções, então não demonstra comportamento contínuo de um processo residente.

No ensaio de transporte, usei dois perfis heterogêneos do catálogo oficial Bayern/Mirassol, invertidos alternadamente, dois jogos neutros a cada três, SHA-256 do prefixo `sol-transfer-corpus-v1-` e do índice com truncamento a 32 caracteres. As três medições do caso de 1.663 partidas geraram 528.076 eventos, cerca de 83,7 MB de JSON. Em quatro workers aquecidos, blocos de até 24 partidas com um ACK pendente por worker:

| Caminho local | Faixa |
|---|---:|
| Sequencial com serialização JSON por partida | 1.247–1.363 ms |
| CPU de quatro workers, retorna somente contagens | 340–403 ms |
| Quatro workers com structured clone dos objetos completos | 598–728 ms |
| Quatro workers serializando e transferindo bytes de JSON | 436–505 ms |

O último caso mede codificação e transferência, sem parse ou gravação. RSS agregado chegou a 586 MB no processo dos quatro workers e do coletor, com retenção do heap de medições anteriores possível. Essas medidas não comparam memória em processos novos. Elas confirmam que o transporte pesa e deixa o cenário sequencial extremo com pouca margem no orçamento de 1.500 ms, antes de I/O.

Medi também só a chamada de `recommendLineup` para os mesmos perfis oficiais já em memória. Após 30 chamadas de aquecimento, três rodadas de 200 levaram 447–475 ms cada. A extrapolação condicional a 3.326 chamadas semelhantes é 7,44–7,90 s sequenciais, sem I/O, classificação, cálculo ou escrita. Isso identifica a preparação tática repetitiva como risco de capacidade maior que o núcleo isolado. O cenário extremo não representa uma data real.

## Arquitetura e lacunas

O tempo isolado do motor permite investigar o objetivo até o oitavo segundo. A projeção depende de preparar a escalação antes ou em paralelo, agrupando as leituras e reutilizando derivados com invalidação por revisão, elenco, disponibilidade, data, competição e edição. A apresentação da partida do gestor deve começar quando seus primeiros fatos estiverem prontos, com CPU mundial fora do event loop da API. Manter blocos limitados em trânsito e respeitar dependências, como a ida confirmada antes da volta.

A preparação e o avanço mundial devem vincular partidas e sementes duráveis à identidade do avanço. O coletor deve drenar blocos com backpressure e confirmação idempotente, atualizar projeções pela data e marcar uma versão de leitura concluída só depois de resultados e consequências necessários estarem duráveis. As consultas devem servir a mesma versão por conta/save até o marco de publicação. O servidor precisa aplicar a regra de revelação a todas as consultas acessíveis durante a apresentação, inclusive ao retomar a aba. Ações e placares de datas futuras, adiadas ou dependentes ficam sujeitos à elegibilidade esportiva.

O prazo de 1.500/5.000 ms e a transição de até 200 ms dependem de leitura, fila, consolidação, commit, consulta, API e navegador. Essa prova integrada pertence às tarefas designadas no adendo. Nenhuma medição desta revisão verificou essas fronteiras, uma restauração integral de backup ou a suíte ordinária completa local. As evidências da CI e da coordenação devem ser conferidas contra o SHA final.

## Integridade

A execução PostgreSQL ocorreu só no cluster QA descartável da porta 55444, PG18.7, identificador `7724698533023930088`, após checagem de caminho, owner, papéis, marcadores e porta. O teste focado criou e limpou somente contas próprias no banco de teste. Os demais bancos, saves preservados e arquivos versionados permaneceram intocados. Sem commit, push ou alteração de controle por esta revisão.
