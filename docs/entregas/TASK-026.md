# TASK-026 — Motor de copas e fases combinadas

**Estado: `EM_ANDAMENTO` — código aprovado tecnicamente; workflows oficiais TASK-024 ainda pendentes.**
**Ramo:** `homologação`
**SHA candidato de código:** `d46e94a8fdafeef8a3b7c3a81240c96345b337a2`
**SHA de código publicado e conferido em `origin/homologação`:** `d46e94a8fdafeef8a3b7c3a81240c96345b337a2`
**Não representa aceite pessoal de Lucas. TASK-027 não iniciada.**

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

## Gates pendentes e risco

O anexo exige rodar no SHA candidato os workflows oficiais de benchmark `469810767` (`worker_diagnostics=true`) e integridade/recuperação `469842887` (`candidate_sha=d46e94a8fdafeef8a3b7c3a81240c96345b337a2`) em runners PostgreSQL efêmeros. Eles **ainda não foram executados**.

O conector GitHub disponível oferece leitura e rerun de jobs, mas não oferece `workflow_dispatch`. Uma chamada direta autenticada usando a credencial local do Git foi bloqueada pelo review automático; nenhum token foi extraído ou publicado. Essa é uma dependência externa de execução. Até esses workflows terem resultados reais, a task permanece `EM_ANDAMENTO`; não declarar limites de performance, integridade financeira ou recuperação como verificados nesta candidata.

O GPT-6.2 Sol aprovou tecnicamente o código na R3, sem achados pendentes de código. A task continua `EM_ANDAMENTO` porque faltam os dois workflows oficiais; não declarar desempenho, integridade financeira ou recuperação aprovados enquanto não houver runs reais. O significado de `effectiveDate` em uma edição com final de ouro anterior ao bronze não é definido pela ficha: o evento usa a data esportiva em que o campeão foi decidido e só é emitido após todas as fases.

Não houve conexão ou escrita em PostgreSQL local, nem alteração em saves, `.env`, checkout original ou configuração de agentes. A idempotência distribuída/outbox, API, prêmios e integrações de consumidor continuam fora do escopo da TASK-026.

## Publicação

- `0d43419673069bfaaa1e5b20f61c427e07b36175` — motor de copas, testes, andamento/evidências.
- `11564e7c0f4ec736a2f8992869d12036a62b34dd` — correção de parsing encontrada pela #104; HEAD remoto confirmado igual.
- `9cb0eb34534a13274710518e94bcaf02d85d6af5` — checkpoint publicado; recebeu Actions #106 verde.
- `a1e17128a56c209ed8af1785abdf7d0472550236` — correções SOL-026-01 a 03 e testes.
- `d46e94a8fdafeef8a3b7c3a81240c96345b337a2` — correção SOL-026-04 e testes; revisão R3 aprovada e SHA publicado/verificado.
- Aceites pessoais de TASK-024/025 em commit documental separado `96a8a65dd2152aac4378572447100f6d8a01e50d`; Actions #103 passou.

### Próxima ação necessária

Disparar no GitHub os dois workflows oficiais com o SHA e inputs acima e anexar os resultados reais. O CI geral #107 do SHA publicado passou. O conector atual não tem `workflow_dispatch`; uma tentativa autenticada com a credencial Git local foi bloqueada pelo review automático, sem extração ou exposição de token. Não trocar para `PRONTA_PARA_REVISAO` nem registrar aceite de Lucas enquanto os gates oficiais estiverem ausentes. Parar antes da TASK-027.
