# TASK-026 — Motor de copas e fases combinadas

**Estado: `APROVADA` — revisão corretiva R4 sobre a base `81e31c30512f58e7decc53bf889424b2c3f951e8`.**
**Ramo:** `homologação`
**SHA de produto R4 publicado:** `4500e726691374be3a983007cd0a01c9b64acad3`.
**Candidata auditada na R3:** `d46e94a8fdafeef8a3b7c3a81240c96345b337a2` (histórico).
**Aceite pessoal de Lucas registrado em 28/12/2026.** [Decisão](../decisoes/2026-12-28-aceite-task-026.md)

## Revisão corretiva R4

- **Gol fora.** Quando o agregado regulamentar empata e o gol visitante já é suficiente para decidir o confronto em uma das etapas possíveis, o motor exige a regra explícita antes de usar o placar da prorrogação. A rejeição preserva o resultado da ida, mantém a volta em aberto e permite reapresentar o mesmo ID com uma decisão válida.
- **Vagas de semifinalistas.** O motor conta as vagas pedidas por colocação, confere os fatos da origem e usa cada semifinalista uma vez. Uma vaga para escolher entre dois clubes continua pendente. O resolver preserva a distinção entre IDs canônicos e segue rejeitando duplicidade de fatos, de clube e de vaga.

No PC T, os 109 testes esportivos publicados passaram. Com os 13 testes adicionais, a base apresentou 116 aprovações e seis falhas nos dois defeitos. Com os mesmos testes, o QA obteve 122/122 após o patch, sem pulos. O desenvolvedor também confirmou os 13 casos novos. A matriz registra as 56 combinações de gol fora, as 24 ordens dos fatos, o consumo da rota em uma final em dois jogos e os casos de rejeição, retry e idempotência. Typecheck, lint, arquitetura e build completo passaram. [Matriz e logs](evidencias/TASK-026/r4/matriz-qa.md)

O comparativo validou os objetos Git de 25 arquivos usados pela regressão em `3c4a238` e `81e31c3`. A [CI geral #109](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52306069053) da base passou com 430 testes Vitest e 18 E2E. Um Vitest e dois E2E opcionais da TASK-024 ficaram pulados.

O GPT-6.2 Sol repetiu os 122 casos em checkout limpo do SHA publicado e verificou duas variantes próprias contra a base. O parecer da R4 não identificou bloqueio de código. [Revisão independente](evidencias/TASK-026/revisao-sol/sol-r4.md)

A CI geral do candidato passou em lint, tipagem, arquitetura, testes, E2E Chromium, limpeza do banco efêmero e build. O Vitest registrou **443 testes em 68 arquivos aprovados** e um cenário opcional da TASK-024 pulado. O Chromium registrou **18 aprovados** e dois opcionais da TASK-024 pulados. [GitHub Actions #110](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52309581421)

Delegações efetivas desta rodada: `qa_tester` para a reprodução e a revalidação dos testes, `desenvolvedor` para os dois arquivos de produto e `revisor` com `gpt-6.2-sol` para a auditoria independente. O coordenador conferiu o ambiente, executou os checks locais e administrou publicação e CI.

### Roteiro de conferência

Em um checkout da candidata com o lockfile instalado, execute a regressão esportiva de domínio.

~~~powershell
node node_modules/vitest/vitest.mjs run cup league pre-entry-sport
~~~

No caso do gol fora, a ida A 2×1 B e a volta B 1×0 A empatam o agregado. A prorrogação B 0×1 A deve ficar pendente sem regra de etapa. Com a regra anterior à prorrogação, B classifica sem período extra. Com a regra posterior, A vence no agregado. No caso das vagas, confira que dois fatos de semifinalistas da mesma origem produzem dois IDs distintos e que ambos chegam à final, com um único título após a decisão.

## Entrega implementada

O domínio em `backend/src/modules/competition-catalog/domain/cup/` representa eliminatória simples e ida/volta, folgas, sorteio injetado/chave publicada, fases de grupos por `LeagueEngine`, qualificação por rotas, transições em grafo e eventos de resultado, confronto, avanço e título. Não altera catálogo JSON, contratos compartilhados, API, frontend, banco, migrations, simulação de placares, finanças ou saves.

| Critério | Implementação | Evidência local |
|---|---|---|
| Copa nacional e supercopa | `participants.ts` filtra todos os clubes catalogados pelo país; IDs canônicos eliminam referências repetidas. Origens duplicadas sem regra de substituição ficam pendentes. | `cup-participants.test.ts`: país/divisões, exclusão de outro país, duplicidade pendente, Unicode e homônimos. |
| Chave, seeds e byes | `bracket.ts` valida chave publicada ou sorteio determinístico injetado; IDs incluem draw identity. Bye não gera fixture nem vitória esportiva. | `cup-engine.test.ts`: chaves de 5/6 clubes e sweep 67 tamanhos N=2–65, 127–129; N−1 jogos reais e um campeão. |
| Resultado e desempate | `tie-resolution.ts` soma gols por identidade do clube, restringe ET/pênaltis ao formato, separa shootout do placar e exige política quando gol fora após ET seria decisivo. | Casos de agregado, vencedor da volta eliminado, ET, pênaltis e gol fora pendente/ativo. |
| Fases combinadas | `competition-engine.ts` usa `LeagueEngine` nos grupos e resolve o grafo sem depender da ordem do array. Uma fase com várias origens só abre após todas concluírem e fornecerem vagas únicas. | Grupos X/Y + duas semifinais + final: 9 jogos, um campeão, zero título de liga; também tabela, `phase_finishers` e múltiplas origens. |
| Datas efetivas | Rodada seguinte e fase descendente herdam a maior data efetiva das origens. Datas anteriores são rejeitadas antes de receipt/evento; replay válido pode ser tentado com a mesma chave. | Reproduções de fase anterior, liga→mata-mata e duas predecessoras em `cup-competition.test.ts`. |
| Replays e isolamento | IDs incluem escopo de save/edição/rules/draw quando aplicável; snapshots externos são clonados; payload divergente e segunda receipt para partida confirmada falham. | Casos de mesmo ID local em saves/edições, mutação, conflito e retry atômico. Replays com propriedades JSON reordenadas funcionam em mata-mata e grupos; idempotência provada somente em memória. |

## Verificações executadas

**PC T, worktree isolado**, Node `v26.14.0`, npm `11.21.3`; `npm ci` instalou 214 pacotes e reportou zero vulnerabilidades.

- `npm test -- cup`: **3 arquivos, 38/38 testes aprovados** na candidata atual.
- `npm test -- league pre-entry-sport`: **6 arquivos, 71/71 testes aprovados**.
- `npm run lint`, `npm run typecheck`, `npm run verify:architecture`, `npm run build:backend`: aprovados na candidata atual. ESLint focado também passou.
- QA independente: achado temporal inicial corrigido; QA posterior confirmou SOL-026-01 a 04 em [qa-local.md](evidencias/TASK-026/qa-local.md), [qa-sol-fixes.md](evidencias/TASK-026/qa-sol-fixes.md) e [qa-sol-026-04.md](evidencias/TASK-026/qa-sol-026-04.md).
- GPT-6.2 Sol R3 aprovou tecnicamente o SHA `d46e94a`; histórico das três revisões em [R1](evidencias/TASK-026/revisao-sol/sol-r1.md), [R2](evidencias/TASK-026/revisao-sol/sol-r2.md) e [R3](evidencias/TASK-026/revisao-sol/sol-r3.md).
- GitHub Actions #105, run `52294666975`, SHA `11564e7`: lint, typecheck, arquitetura, suíte integral, E2E, limpeza de banco descartável e build completos. Vitest: **65 arquivos/426 testes passaram, 1 opt-in pulado**. Chromium: **18 passaram, 2 opt-in TASK-024 pulados**. Actions #106, run `52296831566`, também passou integralmente no checkpoint documental SHA `9cb0eb3`. Actions #107, run `52300598072`, passou no SHA publicado `d46e94a`: **65 arquivos/430 testes passaram, 1 opt-in pulado; Chromium 18 passaram e 2 opt-in TASK-024 foram pulados; limpeza do banco efêmero e build passaram**. Não existe E2E de tela de copas nesta task de domínio.
- Actions #104, run `52294254301`, falhou no lint no primeiro SHA (`0d43419`) por duas chaves de interface ausentes durante uma limpeza de EOF. As chaves foram restauradas no commit `11564e7`; a repetição #105 passou.

## Decisão sobre as verificações

Os workflows especializados de benchmark e integridade/recuperação da TASK-024 estão **dispensados por escopo e não executados**, por [decisão de Lucas em 28/12/2026](../decisoes/2026-12-28-task026-testes-por-impacto.md). A revisão R4 exige regressões esportivas, CI geral e parecer independente no SHA de produto publicado.

Na R3, o conector GitHub não oferecia `workflow_dispatch` e a tentativa de chamada autenticada com credencial Git local foi bloqueada pelo review automático. Esse registro permanece no [parecer histórico](evidencias/TASK-026/revisao-sol/sol-r3.md). A decisão vigente encerra essa pendência para a TASK-026.

O parecer do GPT-6.2 Sol na R3 cobre o código daquele SHA. Na edição com final de ouro anterior ao bronze, a data efetiva do título é a data esportiva em que o campeão decidiu a final. O evento sai após todas as fases, e a ficha não distingue a data do título da data de encerramento da edição.

Não houve conexão ou escrita em PostgreSQL local, nem alteração em saves, `.env`, checkout original ou configuração de agentes. A idempotência distribuída/outbox, API, prêmios e integrações de consumidor continuam fora do escopo da TASK-026.

## Publicação

- `0d43419673069bfaaa1e5b20f61c427e07b36175` — motor de copas, testes, andamento/evidências.
- `11564e7c0f4ec736a2f8992869d12036a62b34dd` — correção de parsing encontrada pela #104; HEAD remoto confirmado igual.
- `9cb0eb34534a13274710518e94bcaf02d85d6af5` — checkpoint publicado; recebeu Actions #106 verde.
- `a1e17128a56c209ed8af1785abdf7d0472550236` — correções SOL-026-01 a 03 e testes.
- `d46e94a8fdafeef8a3b7c3a81240c96345b337a2` — correção SOL-026-04 e testes; revisão R3 aprovada e SHA publicado/verificado.
- Aceites pessoais de TASK-024/025 em commit documental separado `96a8a65dd2152aac4378572447100f6d8a01e50d`; Actions #103 passou.

### Estado da entrega

Os dois defeitos foram reproduzidos e as correções foram verificadas com os mesmos testes. A CI geral e a revisão independente passaram no SHA de produto. Lucas aprovou pessoalmente a entrega na retomada da TASK-027.
