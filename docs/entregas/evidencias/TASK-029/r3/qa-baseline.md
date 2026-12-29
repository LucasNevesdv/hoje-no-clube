# QA independente R3 — reprodução antes das correções

Baseline `ae00d0d18262f18439fb0071159b865ccbf87d72`, Node.js 26.14.0 no PC T. Os cenários deste documento são reproduções em memória com equipes sintéticas. Não abriram conexões com PostgreSQL nem tocaram em saves. Revisão do baseline separada das medições da candidata.

## A — saída de goleiro

Em 100 partidas com a remoção do goleiro mandante no minuto 10, os visitantes acertaram **402** chutes no alvo após a remoção. Os **402** vieram com `keeperId: null`; foram **402** gols e **zero** defesas. O teste falhou pelo invariante de goleiro funcional. Impacto S1 na regra esportiva.

## B — persistência compacta

Cada teste partiu de um pacote válido, serializado e relido via JSON. Todos os cinco pacotes adulterados chegaram à consolidação, sem rejeição. Impacto S1 na consistência esportiva após a leitura.

| Mutação única | Resultado anterior |
| --- | --- |
| Placar da casa alterado para 99 | Placar declarado 99, contagem de gols 1 |
| Minuto da primeira posse em −6 | Cronologia consolidada |
| Chute aponta para chance inexistente | Cronologia consolidada |
| Resultado de chute substituído por `oops` | Cronologia consolidada |
| Duração da primeira posse em −9.000 s | Total de posse consolidado em −3.634 s |

Comando `npm test -- backend/tests/unit/match-simulation-r3-qa.test.ts --disableConsoleIntercept`. Resultado de baseline: 6 falhas esperadas, 0 aprovados, 0 pulados, 695 ms reportados pelo Vitest.

## C — sensibilidade do motor

Cada série usa 512 partidas em campo neutro com as escalas uniformes indicadas. V/E/D referem-se ao mandante. Dois dígitos contam partidas com pelo menos dez gols de um lado. A série QA foi fixada antes de medir a correção e não se sobrepõe às séries anteriores.

| Força | Início da série | V/E/D | Média de gols M × V | Dois dígitos |
| --- | ---: | ---: | ---: | ---: |
| 60 × 60 | 0 | 204/135/173 | 1,299 × 1,207 | 0 |
| 85 × 85 | 0 | 198/119/195 | 1,631 × 1,598 | 0 |
| 85 × 80 | 0 | 331/93/88 | 2,359 × 1,080 | 0 |
| 85 × 75 | 0 | 441/50/21 | 3,240 × 0,658 | 2 |
| 85 × 65 | 0 | 505/5/2 | 5,508 × 0,201 | 17 |
| 85 × 55 | 0 | 511/1/0 | 9,059 × 0,037 | 213 |
| 85 × 45 | 0 | 512/0/0 | 13,820 × 0,000 | 466 |
| 85 × 35 | 0 | 512/0/0 | 20,045 × 0,000 | 510 |
| 35 × 85 | 0 | 0/0/512 | 0,004 × 20,066 | 512 |
| 85 × 35 | 9.000 | 512/0/0 | 20,363 × 0,000 | 512 |
| 85 × 35 | 24.000 | 512/0/0 | 19,947 × 0,000 | 512 |
| 85 × 65 | 24.000 | 502/8/2 | 5,408 × 0,193 | 17 |
| 60 × 60 | 24.000 | 173/130/209 | 1,184 × 1,354 | 0 |

No primeiro 85 × 35, o visitante ficou sem chutar em 384 partidas. Funil visitante: 28.269 posses, 9.455 progressões, 251 chances, 150 chutes, 19 no alvo, zero gols. As 9.455 probabilidades de chance chegaram ao piso de 2,5%; a fórmula reconstruída antes da limitação apresentou média de −0,7414%, mínimo de −1,044% e máximo de 0,2%. A reconstrução coincidiu em 9.455/9.455 observações com o valor limitado. Neutralizar apenas o efeito do placar nos mesmos contextos deslocou a média bruta para −0,6766%, ainda abaixo do piso. As 19 probabilidades condicionais de chutes no alvo também caíram no piso, com média bruta de −12,6031%. Nas séries externas 9.000 e QA 24.000, a probabilidade de chance do visitante também atingiu o piso em 9.583/9.583 e 9.314/9.314 observações.

### Ablação de grupos

Em 256 partidas por cenário com sementes 24.000–24.255, a base é 60 × 60. Aumentar um só grupo mandante a 85 difere de elevar todos menos esse grupo. Os grupos medidos e suas chaves estão no script. Isso mantém o RNG, demais atributos e tática fixos, sem presumir aditividade entre estágios.

| Grupo | Gols M × V com apenas o grupo elevado | Gols M × V com todos menos o grupo | Jogos com dois dígitos sem o grupo |
| --- | ---: | ---: | ---: |
| Passe | 2,094 × 1,211 | 4,645 × 0,098 | 4 |
| Controle | 1,508 × 1,188 | 5,871 × 0,082 | 15 |
| Marcação | 1,309 × 0,211 | 7,133 × 0,594 | 46 |
| Movimento | 2,168 × 1,188 | 4,512 × 0,086 | 6 |
| Finalização | 2,293 × 1,289 | 4,422 × 0,086 | 4 |
| Goleiro | 1,195 × 0,664 | 7,004 × 0,246 | 45 |

Com os seis grupos elevados em conjunto, o mandante venceu 256/256, média de 6,965 × 0,090 e 46 jogos com dois dígitos. O efeito em cadeia aparece sem elevar o overall nem os atributos fora dos grupos controlados.

Reprodução a partir da raiz do checkout da revisão, passando o checkout limpo do baseline como primeiro argumento e um arquivo de saída como segundo.

```powershell
node --import tsx backend/tests/qa/match-simulation-r3-qa-funnel.ts C:/w/t029 C:/w/t029r3-qa-baseline-c.json
```

O JSON produzido inclui distribuições de placar e observações por estágio, lado e série, além das contagens, pisos e tetos. A neutralização de placar é uma estimativa nos contextos observados, sem executar uma partida contrafactual completa.
