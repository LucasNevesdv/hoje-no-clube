# TASK-029 | QA independente no PC T

**36 testes aprovados, zero falhas e zero pulos na execução focal final.** Os defeitos QA-029-01 e QA-029-02 foram reproduzidos e corrigidos no PostgreSQL. O lote preservou a cronologia esportiva de 1.663 jogos. O contraste sintético extremo de força mostrou saturação e os tempos em memória deixam margem variável para futura integração com o relógio mundial.

## Ambiente e integridade

- Baseline de produto `5471729`, árvore de revisão `C:/w/t029`. Node v26.14.0, Vitest 5.1.0, Windows e PostgreSQL 18.7. O recorte QA é de domínio, processo e PostgreSQL. A prova de interface pertence à regressão ordinária da coordenação.
- Próprio cluster descartável, `127.0.0.1:55443/gestor_futebol_test`, inicializado nesta execução. Owner `futebas_migrator`, leitura de aplicação `futebas_app`, marcador `futebas:task-004:test`. `initdb` encontrou somente `postgres`, `template0` e `template1`. Ambiente sem cópia restaurada, sem processos de aplicativo preexistentes e com arquivamento de WAL desligado. Aplicadas 84 migrations, da `0001` à `0084`. `catalog:fixture:verify` verificou `catalog-small-v1`; a integração acrescentou catálogo sintético com 50 e 22 atletas para o adaptador.
- SQL antes e depois registrou zero contas e zero saves no cluster QA. Foram removidas somente contas sintéticas criadas pela suíte. Nenhuma conexão aos PostgreSQL originais. Data, revisão, eventos, outbox, jogos e caixa foram comparados por save e permaneceram iguais após preparar e retomar. Uma alteração explícita de tática em M07 mudou apenas a revisão de 2 para 3 e registrou seu evento/outbox, mantendo a data `2027-01-01`.

## Cobertura

| ID | Estado | Prova |
| --- | --- | --- |
| M01 | Passou | Zero e 15 reservas, com igualdade integral de cronologia sem substituição. |
| M02 | Passou | Oito entradas rejeitadas antes de sorteio e escalação incompleta sem recibo no PostgreSQL. |
| M03 | Passou | Nomes trocados e homônimos, com IDs de ambos os clubes na cronologia e resultado idêntico. |
| M04 | Passou | Entrada congelada, banco/perfis reordenados e alteração de função observável no diagnóstico. |
| M05 | Passou | Dois processos Node novos reproduziram eventos e estatísticas completos. |
| M06 | Passou | Execução isolada, intercalada e invertida preservou A e B. |
| M07 | Passou | Duas conexões, um recibo e uma geração por chave, retry de resultado perdido, conflito de payload, revisão antiga recusada para chave nova e reexecução após nova revisão tática em processo distinto. Outro comando com a chave bruta coexistiu. |
| M08 | Passou | Contador independente reconciliou posses, chances, chutes, defesas, gols, assistências e participação. Fonte injetada comprovou 0 a 0 sem chutes. |
| M09 | Passou | Prefixos em 0, 1, 45, 46 e 90, sequência estável em eventos com mesmo tempo, minutos sem chances e 5.400 segundos de posse registrados. Períodos adicionais verificados em M17. |
| M10 | Passou | Gol aos 22:59 altera o placar observado na posse seguinte. Entrada e saída injetadas no minuto 46 preservaram o prefixo e a saída deixou dez atletas ativos. |
| M11 | Passou após expansão prevista | A semente inicial do confronto neutro foi exercitada nas duas orientações. A primeira amostra de 512 ficou inconclusiva no limite de vitória. Em 1.024, os dois intervalos ficaram dentro da faixa predefinida. |
| M12 | Passou sensibilidade com ressalva de calibração | 512 pares confirmaram os efeitos em saldo, chances e chutes. Os perfis extremos 85/35 saturaram o modelo. |
| M13 | Passou | Goleiro +13,43 p.p. de defesas por chute no alvo, finalização +7,44 p.p. de conversão, meio +6,68 p.p. de progressão por posse. |
| M14 | Passou | Mando próprio − neutro +0,176 gol/jogo e neutro − mando adversário +0,359, ambos com IC95% positivo nas duas orientações. |
| M15 | Passou | 24 formações e todas as escolhas declaradas. Maior exposição sob ataque, diferenças de ritmo e +1,99 chance de transição atribuída ao contraste específico de contra-ataque perante adversário exposto. |
| M16 | Passou | Treinador ausente e nulo idênticos, zero distinto de ausência, limites 0/100, rejeições de valores inválidos e probabilidades finitas. |
| M17 | Passou | Liga empatada, copa única com e sem prorrogação, disputa separada, virada insuficiente na volta e erro se a etapa dos gols fora estiver pendente. |
| M18 | Passou | Duas contas, `snapshot_v1` em save versão 1 e `catalog_base_v2` em versão 2. Cruzamentos recusados. O adaptador real congelou 11 titulares de cada clube, conferidos contra o elenco do PostgreSQL. |
| M19 | Passou | Diagnóstico ligado/desligado conservou a quantidade de sorteios e todo o registro esportivo. |
| M20 e lote | Passou cálculo em memória | Cinco tamanhos, 1.663 cronologias comparadas item a item, ordens normal e inversa, divisão em blocos, consumo sob demanda, copa e opção de resumo. Medição e limites abaixo. |

## QA-029-01 | S1 | Corrigido e validado

Na fixture sintética, confirme a escalação com o reserva `tactics-player-10` e injete lesão após a confirmação. O leitor de táticas preserva a escolha gravada e expõe onze titulares com quinze reservas elegíveis, incluindo a reposição. Antes da correção, `prepare` rejeitava a partida inteira com `match_player_ineligible`, pois usava o banco confirmado bruto. A reprodução focal falhou 2/2, com os seis casos fora do filtro pendentes daquela execução.

O adaptador passou a resolver a tática efetiva antes de congelar a tentativa. O mesmo teste passou nos formatos 1 e 2, com troca no banco congelado, escolha original intacta e partida retomável. Nos dois formatos, afastar um titular continuou abrindo vaga e cancelando o comando antes de persistir recibo. A suíte PostgreSQL pós-correção aprovou 8/8 sem pulos.

## Cronologia e estatística

Na semente `0000` (`307c146473afe4453bf0a3c89e0ce997`), Alfa empatou 1 a 1 com Beta. `alfa-s10` marcou aos 22:59 com assistência de `alfa-s6`, chance 72 e finalização 73. `beta-s6` empatou aos 66:59 após passe de `beta-s9`, em chance 216 e finalização 217. Alfa registrou 14 chances, dez chutes, dois no alvo, uma defesa e 2.493 segundos de posse. Beta registrou 13 chances, nove chutes, dois no alvo, uma defesa e 2.907 segundos. O reconstrutor independente obteve os mesmos totais de gols, chutes, autores e assistências.

No neutro com 1.024 sementes, ocorreram 391 vitórias de um lado, 276 empates e 357 do outro. O IC95% de saldo foi de −0,062 a +0,133 gol/jogo e o de diferença de vitórias, de −1,91 a +8,55 p.p. O placar modal foi 1 a 1 (135/1.024). As duas orientações empregaram as mesmas sementes e não são amostras independentes entre si.

O perfil sintético extremo 85/35 produziu 512 vitórias do forte em 512, média de 20,045 a 0 gol e 384 jogos em que o fraco não chutou. A diferença de atributos se acumula durante o lance. Para o fraco, a progressão média ficou em 33,75%, a criação ficou no piso de 2,5% nas 9.455 oportunidades após progressão e a chance de gol ficou também em 2,5% nos 19 chutes no alvo. Para o forte, as taxas médias respectivas foram 94,65%, 61,08% e 82,15%. Uma fonte controlada comprovou a trajetória possível de gol do fraco a 1:21 com os mesmos atributos.

No contraste intermediário 75/55, as mesmas 512 sementes produziram 506 vitórias do forte, cinco empates e uma vitória do fraco, com médias de 5,039 a 0,160 gol e 17 partidas sem finalização do fraco. Os perfis sintéticos são homogêneos por construção, inclusive nos setores que mais pesam para cada fase. No contraste real entre escalações com OVR médio 85,18 e 72,45, o favorito sofreu 21 derrotas. A amostra evidencia alta amplificação em disparidades uniformes e deixa a calibração da distribuição na TASK-035. [Sondagem causal](QA-forca-diagnostico.json) · [Contraste real](catalogo-oficial.json)

## Lote em memória

Processo Node dedicado no AMD Ryzen 5 5600GT entre 09:28:50 e 09:28:58 no PC T. Corpus sintético pré-carregado com 1.663 jogos e 3.326 clubes distintos em 67,94 ms, RSS de 57,62 para 104,72 MiB. Primeira partida a frio entregue em 4,55 ms. Aquecimento executou 100 jogos. Três passagens consecutivas por tamanho após o aquecimento, com coleta explícita entre grupos e sem coleta solicitada entre as três passagens. A tabela usa a mediana da duração de parede, com CPU, primeira entrega e p95 por jogo da mesma passagem. O pico de RSS é o maior observado nas três.

| Jogos | Parede mediana / pior (ms) | CPU (ms) | Primeiro (ms) | p95 jogo (ms) | Jogos/s | Pico RSS (MiB) |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 1,21 / 1,83 | abaixo da resolução | 1,21 | 1,21 | 826 | 142,0 |
| 100 | 47,94 / 51,16 | 78 | 0,38 | 0,78 | 2.086 | 144,1 |
| 500 | 189,19 / 248,37 | 218 | 0,34 | 0,65 | 2.643 | 146,2 |
| 1.000 | 448,49 / 492,38 | 562 | 1,37 | 0,66 | 2.230 | 146,1 |
| 1.663 | 528,29 / 805,99 | 547 | 0,30 | 0,50 | 3.148 | 146,5 |

O lote máximo percorreu 506.654 eventos. Pico de heap de 63,74 MiB e delta mediano de RSS de +1,02 MiB durante suas passagens. A opção de resumo teve mediana de 608,60 ms no mesmo tamanho, com variação de 517,14 a 697,44 ms. A serialização separada do lote completo produziu 76.982.870 bytes em 147,50 ms, sem acumular os itens em memória. São medidas de um corpus e ambiente locais, com efeito de JIT, GC e agendamento do Windows.

Na mediana do lote máximo, sobram 971,7 ms do orçamento de 1.500 ms e 4.471,7 ms do de 5.000 ms. Na pior passagem, sobram 694,0 e 4.194,0 ms. A soma hipotética com as referências R3 de 711,3 ms de dia comum e 4.607,6 ms de fechamento deixa +260,4/−135,9 ms na mediana e −17,3/−413,6 ms na pior passagem. Esses números avaliam pressão sobre o orçamento de integração. O recorte mediu somente o núcleo em memória, sem consultas, concorrência do worker, confirmação ou avanço mundial.

## Reexecução e parecer

- `npm run db:provision`, `npm run db:migrate:test` e `npm run catalog:fixture:verify` no cluster de QA descartável.
- `npm test -- match-simulation-qa --disableConsoleIntercept` passou 31 testes em 4 arquivos, 11,97 s e zero pulos. `npm run typecheck` e lint focal dos arquivos QA passaram. CI, ensaio do catálogo oficial e regressão ordinária ficam na entrega da coordenação.
- `node --expose-gc --import tsx backend/tests/qa/match-simulation-qa-benchmark.ts` repete o lote sem PostgreSQL. [Protocolo do lote](QA-lote-protocolo.md) · [Medições brutas do lote](QA-lote-medicoes.json) · [Medições do domínio e persistência](QA-medicoes.json)
- `node --import tsx backend/tests/qa/match-simulation-qa-strength-probe.ts` repete a sondagem causal das três diferenças de força.
- O recorte após os dois adendos rodou novamente em `bc9ed11` pelo mesmo filtro e passou 36 testes em 5 arquivos, 18,63 s e zero pulos. Incluiu as três regressões de campos opcionais e as duas provas de cronologia compacta.
- A grade oficial de oito tamanhos e três modos fez 480 medições. No lote extremo, a execução completa em série levou 1.464,05 ms na mediana, 1.564,60 ms no p95 e 1.568,42 ms na pior. O p95 excedeu o limite isolado de dia comum. A janela de oito segundos segue viável para esse cálculo, sem comprovação de jornada mundial ou transição de 200 ms. [Prova serial oficial](QA-lote-oficial-serial.md) · [Transporte paralelo](lote-transporte.md)
- As falhas iniciais M09 e M17 foram corrigidas no oráculo. A primeira confundia ausência de criação de chance com ausência de contabilidade de posse. A segunda emparelhava a volta com um jogo de liga apesar do efeito causal do agregado sobre a postura. Uma expectativa do teste do lote foi corrigida para respeitar que a operação individual devolve apenas o resultado e os IDs externos pertencem ao item do lote.

O recorte funcional e de integridade da TASK-029 ficou sem defeito reproduzível pendente após as correções QA-029-01 e QA-029-02. O perfil 85/35 e a margem hipotética do fechamento são riscos observados que a calibração e a integração precisarão medir em fluxos próprios. O parecer independente sobre o SHA remoto e o aceite pessoal são entregas distintas.
## QA-029-02 | S2 | Corrigido e validado

O mesmo campo opcional era aceito no domínio tanto ausente quanto como `undefined` explícito. No PostgreSQL, uma remoção com `inOccurrenceId: undefined`, uma regra de copa com `awayGoalsAfterExtraTime: undefined` e um perfil com `coachStyle` ou `overallByPosition` explícitos interrompiam a preparação em `canonicalJson`, com `Cannot convert undefined or null to object`. O filtro executou os três casos e reproduziu os três erros. Oito casos fora do filtro ficaram pendentes dessa passagem.

A tentativa técnica passou a normalizar campos opcionais na fronteira do JSON. A nova execução aprovou 11/11 no PostgreSQL. Cada um dos três cenários provou tentativa utilizável, exatamente um recibo, retry com a forma omitida na mesma chave, retomada e integridade do save. A normalização é aplicada à entrada técnica da partida.