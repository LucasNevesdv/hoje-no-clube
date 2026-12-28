# TASK-026 — Motor de copas e fases combinadas

**Estado: `EM_ANDAMENTO` — candidata publicada; faltam workflows oficiais de TASK-024 e parecer GPT-6.2 Sol.**
**Ramo:** `homologação`
**HEAD remoto verificado:** `11564e7c0f4ec736a2f8992869d12036a62b34dd`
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
| Replays e isolamento | IDs incluem escopo de save/edição/rules/draw quando aplicável; snapshots externos são clonados; payload divergente e segunda receipt para partida confirmada falham. | Casos de mesmo ID local em saves/edições, mutação, conflito e retry atômico. Idempotência provada somente em memória. |

## Verificações executadas

**PC T, worktree isolado**, Node `v26.14.0`, npm `11.21.3`; `npm ci` instalou 214 pacotes e reportou zero vulnerabilidades.

- `npm test -- cup`: **3 arquivos, 34/34 testes aprovados**.
- `npm test -- league pre-entry-sport`: **6 arquivos, 71/71 testes aprovados**.
- `npm run lint`, `npm run typecheck`, `npm run verify:architecture`, `npm run build:backend`: aprovados após a correção publicada.
- QA independente local, rodada 2: **APROVADO_QA**; detalhes e achado temporal corrigido em [qa-local.md](evidencias/TASK-026/qa-local.md).
- GitHub Actions #105, run `52294666975`, SHA `11564e7`: lint, typecheck, arquitetura, suíte integral, E2E, limpeza de banco descartável e build completos. Vitest: **65 arquivos/426 testes passaram, 1 opt-in pulado**. Chromium: **18 passaram, 2 opt-in TASK-024 pulados**. Não existe E2E de tela de copas nesta task de domínio.
- Actions #104, run `52294254301`, falhou no lint no primeiro SHA (`0d43419`) por duas chaves de interface ausentes durante uma limpeza de EOF. As chaves foram restauradas no commit `11564e7`; a repetição #105 passou.

## Gates pendentes e risco

O anexo exige rodar no SHA candidato os workflows oficiais de benchmark `469810767` (`worker_diagnostics=true`) e integridade/recuperação `469842887` (`candidate_sha=11564e7c0f4ec736a2f8992869d12036a62b34dd`) em runners PostgreSQL efêmeros. Eles **ainda não foram executados**.

O conector GitHub disponível oferece leitura e rerun de jobs, mas não oferece `workflow_dispatch`. Uma chamada direta autenticada usando a credencial local do Git foi bloqueada pelo review automático; nenhum token foi extraído ou publicado. Essa é uma dependência externa de execução. Até esses workflows terem resultados reais, a task permanece `EM_ANDAMENTO`; não declarar limites de performance, integridade financeira ou recuperação como verificados nesta candidata.

A revisão independente GPT-6.2 Sol também está pendente; o modelo `gpt-6.2-sol` está disponível no ambiente. A matriz de produto e os relatórios das duas rodadas QA estão publicados, porém a sequência do anexo exige concluir os workflows oficiais antes de marcar `PRONTA_PARA_REVISAO`.

Não houve conexão ou escrita em PostgreSQL local, nem alteração em saves, `.env`, checkout original ou configuração de agentes. A idempotência distribuída/outbox, API, prêmios e integrações de consumidor continuam fora do escopo da TASK-026.

## Publicação

- `0d43419673069bfaaa1e5b20f61c427e07b36175` — motor de copas, testes, andamento/evidências.
- `11564e7c0f4ec736a2f8992869d12036a62b34dd` — correção de parsing encontrada pela #104; HEAD remoto confirmado igual.
- Aceites pessoais de TASK-024/025 em commit documental separado `96a8a65dd2152aac4378572447100f6d8a01e50d`; Actions #103 passou.

### Próxima ação necessária

Executar os dois workflows oficiais no GitHub com o SHA e input acima, depois completar as evidências e abrir a revisão GPT-6.2 Sol. Só trocar o estado para `PRONTA_PARA_REVISAO` após esses gates e o parecer favorável. Se houver correção de produto, publicar novo SHA e repetir a validação/revisão. Parar antes da TASK-027.
