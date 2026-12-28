# TASK-026 — retomada no PC T

**Atualizado:** 28/12/2026
**Estado:** `APROVADA`, com [aceite pessoal de Lucas](../../../decisoes/2026-12-28-aceite-task-026.md) registrado após o fechamento R4.

## Revisão corretiva R4

- Base remota conferida em `81e31c30512f58e7decc53bf889424b2c3f951e8`. O checkout original `C:\Pj\FUTEBAS` estava limpo nesse SHA. O worktree isolado `C:\Pj\FUTEBAS-TASK026` avançou por fast-forward desde `3c4a238`.
- Conferidos nos dois SHAs os 25 objetos de código, dados e testes da regressão esportiva descritos no manifesto do pacote. A comparação de nomes para `backend/`, `frontend/` e `.github/` também veio vazia. O commit recuperou o acervo histórico e modificou `AGENTS.md` e `.gitignore`.
- Node `v26.14.0`, npm `11.21.3`, Vitest `5.1.0`. A instalação existente foi conferida com `npm ls --depth=0`; o lockfile permaneceu igual. O ZIP foi extraído em pasta temporária.
- A [CI geral #109](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52306069053) passou na base. Em testes locais focados, a rodada usa o motor de domínio em memória.
- A [decisão de Lucas](../../../decisoes/2026-12-28-task026-testes-por-impacto.md) dispensa os workflows especializados da TASK-024. Os critérios atuais são correção de gol fora e vagas de semifinalistas, regressão esportiva, CI geral e revisão independente do SHA de produto.
- QA confirmou 116 aprovados e seis falhas na base e 122/122 após a correção, sem pular casos. O desenvolvedor alterou `participants.ts` e `tie-resolution.ts`. O coordenador conferiu lint, tipagem, arquitetura e build e publicou `4500e726691374be3a983007cd0a01c9b64acad3` em `origin/homologação`. [Matriz e logs](r4/matriz-qa.md)
- O [GPT-6.2 Sol na R4](revisao-sol/sol-r4.md) revisou o SHA publicado e retomou duas provas próprias contra a base. Os 122 testes passaram na revisão. Parecer sem bloqueio de código.
- A [CI #110](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52309581421) passou no SHA de produto com 443 testes Vitest e 18 E2E. Os três cenários opcionais da TASK-024 ficaram pulados. A CI executou limpeza do banco efêmero e build. Foi registrado `PRONTA_PARA_REVISAO` para a TASK-026, com aceite pessoal em aberto e TASK-027 `NAO_INICIADA`.

## Baseline e preservação no checkpoint anterior

- Checkout original `C:\Pj\FUTEBAS`: branch `homologação`, HEAD local `35ec60121d6529780a925bb69ece4c1126707a19`, com 1.425 entradas staged/alteradas/untracked. O checkout não foi editado nem limpo; os originais e saves locais não foram acessados.
- Remoto recebido por fast-forward: `e8ec6ef9b1fda64370f89c169a8ae46465a5427f`. Os commits de produto 024 (`8ad75bdf24780aa437b71824ab0571a5cbb161a8`) e 025 (`df0de65f805661829eb17d819887d630369c0e19`) são ancestrais.
- Os aceites pessoais expressos para TASK-024 e TASK-025 foram registrados antes do produto 026 no commit documental `96a8a65dd2152aac4378572447100f6d8a01e50d`, publicado em `origin/homologação`. A GitHub Actions #103 (`52286284399`) concluiu verde, incluindo lint, typecheck, arquitetura, testes, E2E e build.
- A candidata de código atual está no worktree isolado `C:\Pj\FUTEBAS-TASK026`, branch `codex/task026-pc-t`, no SHA `d46e94a8fdafeef8a3b7c3a81240c96345b337a2`. Esse SHA recebeu aprovação técnica GPT-6.2 Sol R3, foi publicado por fast-forward e `git ls-remote` confirmou igualdade com `origin/homologação`. O remoto tinha sido confirmado em `9cb0eb34534a13274710518e94bcaf02d85d6af5` antes das correções R1/R2.
- Node.js `v26.14.0`, npm `11.21.3`. `npm ci` instalou 214 pacotes e reportou zero vulnerabilidades. Não há `.env` no worktree.
- Quatro TOMLs locais `.codex/agents/*.toml` foram disponibilizados no worktree para a equipe e restaurados ao conteúdo versionado antes do stage; não entram nos commits. Os arquivos e as 1.425 entradas do checkout original permanecem preservados.

## Desenho e implementação local

O engenheiro confirmou que `LeagueEngine` deve ser reutilizado para grupos e que o domínio não tem regra para certos desempates/rotas. O patch atual cobre `backend/src/modules/competition-catalog/domain/cup/`, uma função de comparação tipada compartilhada em `domain/league/league-engine.ts` e quatro arquivos de teste:

- `bracket.ts`: chave publicada ou sorteio injetado e determinístico, byes sem fixture e identidade do draw nos IDs.
- `participants.ts`: IDs canônicos, elegibilidade nacional filtrada pelo país da edição, referências de divisão deduplicadas e vagas de qualificação pendentes quando falta política de substituição.
- `tie-resolution.ts` e `cup-engine.ts`: jogo único/ida e volta, aggregate por clube, etapas autorizadas, penalidades fora dos gols, eventos separados e datas planejadas/efetivas.
- `competition-engine.ts`: grupos via `LeagueEngine`, grafo topológico, transições e múltiplas predecessoras. A próxima fase herda a maior data efetiva de todas as origens; rodada seguinte herda a data efetiva mais recente da anterior. `titlePhaseId` explicita qual mata-mata terminal disputa o título quando há fases paralelas de colocação.

Não foram alterados modelo compartilhado, catálogo, API, worker, frontend, migrations, financeiro, sorteio de resultados ou integrações de save. A idempotência comprovada até aqui é do agregado em memória, não persistência distribuída.

## QA independente e correção

- QA pré-implementação definiu os oráculos de 5 e 6 clubes, copa nacional, supercopa pendente, agregado, pênaltis, ET, fases combinadas, 9 jogos no caso de grupos e sweep estrutural.
- Primeira QA local reproduziu `FND-026-01`: a candidata aceitava uma final efetiva antes das semifinais e retrodatava o título. A implementação foi reaberta.
- A correção deriva data mínima do maior dia efetivo de cada predecessor e da rodada anterior. Tentativa anterior a esse limite falha antes de mudar partida/evento; retry com mesma chave e data válida passa. O caso de duas predecessoras e o caso liga→mata-mata são cobertos.
- A segunda QA independente aprovou a candidata temporal anterior. Ela inverteu chegada de resultados independentes e comparou tabelas, fases, campeão e conjunto canônico de eventos; a ordem bruta de emissão continua representando a chegada dos comandos.
- R1 do Sol reproduziu três defeitos: título suprimido por duas chaves terminais; replay reconstruía datas já materializadas; comparação de receipt de mata-mata dependia da ordem das propriedades. A correção exige `titlePhaseId` explícito nas chaves terminais paralelas, preserva calendário materializado e compara campos tipados/significativos.
- R2 do Sol confirmou os três reparos e encontrou SOL-026-04: replay de receipt de grupo reordenada era bloqueado pelo wrapper antes da comparação do `LeagueEngine`. A correção compartilha `sameLeagueResult`; QA verificou retries antes/depois da conclusão e conflito para placar divergente.
- R3 do Sol aprovou tecnicamente o SHA `d46e94a`; relatórios [R1](revisao-sol/sol-r1.md), [R2](revisao-sol/sol-r2.md), [R3](revisao-sol/sol-r3.md) e [QA de SOL-026-04](qa-sol-026-04.md).

## Verificações locais realmente executadas

- `npm test -- cup`: 3 arquivos, **38 testes aprovados**; inclui 67 tamanhos de chave (N=2–65 e 127–129), byes e N−1 partidas reais na chave simples.
- `npm test -- league pre-entry-sport`: 6 arquivos, 71 testes aprovados.
- `npm run typecheck`: passou.
- ESLint focado nos 8 arquivos alterados de domínio/teste: passou.
- `npm run build:backend`: passou.
- `npm run verify:architecture`: passou.
- Após SOL-026-04, typecheck, arquitetura, ESLint focado e `npm run build:backend` foram repetidos; todos passaram. GPT-6.2 Sol reportou `cup` 38/38 e `cup league pre-entry-sport` 109/109.
- A QA repetiu a reprodução temporal, retry, múltiplas origens, eventos canônicos e os testes focados. Os comandos e achados estão em `qa-local.md`.
- Nenhum banco PostgreSQL foi conectado ou escrito nesta execução. Não rodamos E2E local nem `npm test` integral local porque poderiam alcançar configurações locais fora deste worktree.
- GitHub Actions #104 (`52294254301`) falhou no lint por duas chaves de interface ausentes, introduzidas durante a limpeza de EOF; correção publicada em `11564e7`. A #105 (`52294666975`) passou no SHA `11564e7`: 65 arquivos/426 testes passaram e 1 teste opt-in foi pulado; Chromium passou 18 E2E e pulou 2 testes opt-in TASK-024; limpeza do QA efêmero e build completo passaram. A #106 (`52296831566`) passou integralmente no checkpoint documental `9cb0eb3`. A #107 (`52300598072`) passou no SHA publicado `d46e94a`: Vitest 65 arquivos/430 testes passaram e 1 opt-in foi pulado; Chromium 18 passaram e 2 opt-in TASK-024 foram pulados; limpeza e build passaram.

## Histórico da dispensa

No checkpoint R3, os workflows especializados de benchmark e de integridade da TASK-024 constavam como pendência. O conector disponível não tinha `workflow_dispatch`, e o review automático bloqueou a tentativa de disparo autenticado via credencial Git local. A decisão de Lucas para a R4 substitui esse requisito por verificações proporcionais ao impacto esportivo. Os workflows ficam **dispensados por escopo e não executados**.
