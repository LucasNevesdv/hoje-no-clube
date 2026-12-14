# TASK-019.1 — Escalação, escolhas técnicas e elegibilidade

**Estado técnico:** `PRONTA_PARA_REVISAO` · aceite de Lucas em aberto

**Rota de conferência:** Central da carreira → **Elenco e táticas** → **Escalação**

**Branch:** `homologação`

Roteiro versionado desta correção: [TASK-019.1-roteiro.md](../decisoes/TASK-019.1-roteiro.md).

## Entrega

- O editor substitui os painéis antigos por campo interativo e lista ordenada de disponíveis. A linha mostra retrato, nome, posição de origem, cor acessível por texto e OVR. O marcador mantém a cor da origem e informa a função de destino; selecionar e apontar para um destino revela a prévia contextual do OVR antes da troca.
- As 24 formações têm onze vagas distintas, linhas/sub-linhas, lados e coordenadas próprias. Trocar o esquema mantém posições compatíveis, preserva o centroavante e libera os dois pontas no 4-3-3. A troca de atletas é feita selecionando um e depois outro, em campo↔campo, campo↔banco ou banco↔banco. Não há setas para trocar ou ordenar jogadores. Arrastar e o controle **Ajustar por toque** movem coordenadas dentro do setor; mudar a função não altera as coordenadas.
- A sugestão determinística do técnico escolhe esquema, onze e ordem de reservas usando o elenco, posições, OVR e condição; **Desfazer** restaura o rascunho. Estilo, postura e ritmo são independentes.
- O backend revalida elegibilidade ao abrir, gerar, desfazer, carregar escolha e salvar. Contundidos ficam abaixo de toda a lista de disponíveis; suspensão se aplica à competição da partida e é apresentada com seu nome. Titular impedido deixa vaga pendente; reserva impedido sai da relação efetiva e o próximo disponível sobe. As escolhas originais permanecem guardadas para recuperação futura. A API recusa impedidos como titular ou reserva sem alterar a última gravação.
- A ordem completa do elenco e a escalação confirmada persistem em `snapshot_v1` e `catalog_base_v2`. A migração `0021_tactics_choices_and_order.sql` cria três escolhas independentes por save e clube, com unicidade no PostgreSQL; carregar não altera a confirmação até **Salvar escalação**. `0022_world_base_statement_invalidation.sql` troca invalidações linha a linha por gatilhos por instrução para manter os fluxos de migração/preparação do banco de teste utilizáveis.
- Ajustei os testes de migração da TASK-020 para contabilizar as migrações novas; regras, movimentos e dados financeiros não foram alterados.

## Evidências

Os ensaios de API/PostgreSQL usam `gestor_futebol_test`, com dados descartáveis e os dois modelos de save. A lista detalhada de formações, escolhas, tentativas recusadas, revisão preservada, suspensão restrita à liga, elegibilidade na copa e nove reservas está em [api-postgres.json](evidencias/TASK-019.1/api-postgres.json).

A prova no Chromium parte da central de uma carreira descartável, cobre desktop 1440×900 e telefone em paisagem 844×390, e grava o resumo dos controles usados em [browser.json](evidencias/TASK-019.1/browser.json). Capturas reais:

- [Campo e lista em desktop — 6-3-1](evidencias/TASK-019.1/formacao-6-3-1-desktop.png) e [3-6-1](evidencias/TASK-019.1/formacao-3-6-1-desktop.png).
- [Disponíveis, nove reservas, contundidos e suspensão vinculada ao Brasileirão](evidencias/TASK-019.1/disponiveis-contundidos-suspensos-desktop.png).
- [Limite dos 15 reservas e posição 16 fora da relação](evidencias/TASK-019.1/disponiveis-fronteira-15-16-desktop.png).
- [Campo/lista em paisagem, 844×390](evidencias/TASK-019.1/editor-elenco-844x390-viewport.png) e [captura da página completa](evidencias/TASK-019.1/editor-elenco-844x390.png).
- [Três escolhas no desktop](evidencias/TASK-019.1/escolhas-tecnicas-desktop.png) e [telefone deitado](evidencias/TASK-019.1/escolhas-tecnicas-844x390.png).
- [Prévia real de OVR improvisado antes da troca](evidencias/TASK-019.1/previa-ovr-goleiro-desktop.png): origem 70, projeção como goleiro 8.
- [Trocas por dois cliques](evidencias/TASK-019.1/trocas-por-clique-desktop.png), incluindo titular↔reserva e banco↔banco, sem setas.
- [Mudança de função, ajuste por toque e arraste](evidencias/TASK-019.1/funcao-ajuste-e-arraste-desktop.png); o teste confere que função preserva as coordenadas e que arrastar não seleciona para troca.
- [Vaga aberta para titular contundido](evidencias/TASK-019.1/titular-contundido-vaga-aberta-desktop.png) e [substituição de escolha por toque](evidencias/TASK-019.1/substituir-escolha-toque-844x390.png).
- [Retry após perda de resposta](evidencias/TASK-019.1/retry-resposta-perdida-desktop.png) e [comparação do conflito entre duas abas](evidencias/TASK-019.1/comparacao-conflito-duas-abas-desktop.png).

Os ensaios cobrem 24 formações nos dois formatos de save, três escolhas técnicas com formação/postura/titulares próprios, carregar/desfazer/substituir/excluir/reutilizar, prévia de OVR, fronteira reserva 15/16, teclado, toque e arraste, seleção de cada um dos 528 centros em 1440×900 e 844×390, os três atacantes do 4-3-3, nove reservas elegíveis, suspensão restrita à competição e jogador contundido/suspenso exibido uma vez. Os testes de interação usam Chromium e emulação móvel; não representam aparelho físico. Os saves e as alterações de API/PostgreSQL são descartáveis.

## Preservação e limites

A vaga pessoal 1 do Novorizontino foi consultada apenas por leitura através do navegador normal; nenhuma linha de escalação, escolha, data ou evento foi escrita nela. Os testes E2E e as gravações de escalação ocorreram exclusivamente em `gestor_futebol_test`, em carreiras descartáveis. As migrações de desenvolvimento não reinicializaram carreiras.

O guia visual segue **“aguardando aceite visual”**. Estas capturas são evidência para a revisão desta entrega, não exemplos aprovados pelo usuário. A TASK-020 permanece `PRONTA_PARA_REVISAO`; a TASK-021 continua `NAO_INICIADA`.

## Revisão QA em 14/12/2026

A carreira pessoal do Novorizontino foi aberta apenas para leitura pelo fluxo Meus jogos → Vaga 1 → Continuar jogo → Elenco e táticas → Escalação. A consulta autenticada da escalação respondeu HTTP 200 com 22 atletas e onze titulares identificados; a tela abriu. O erro relatado não se reproduziu antes nem depois desta correção nesta instalação. O incidente fica aberto, sem causa atribuída e sem captura que contenha dados pessoais.

O primeiro lote desta revisão cobre QA-01–14, QA-20, QA-30–34 e QA-43 (21 achados), agora marcados **CORRIGIDO E VALIDADO** no [controle dos 43 achados](../futebas/controle/QA-757b3dc.md). Os outros 22 permanecem pendentes em seus lotes responsáveis; não iniciam aqui.

QA-05 foi reproduzido no PC 2 antes do ajuste final: o centro de um marcador atingiu outro marcador em 4-4-2 no desktop e 6-3-1 em paisagem. A causa era a reserva das posições-base dos marcadores ainda não distribuídos e o fallback na posição sobreposta quando o raio de busca fixo se esgotava. A distribuição agora calcula colisões com marcadores já posicionados, percorre o campo para encontrar espaço e reduz os cartões para cerca de 46×52 px em telefone deitado. O ensaio final conferiu 528 centros com `elementFromPoint` e clique real: 264 no desktop e 264 em paisagem.

Os demais achados do lote foram reportados pela auditoria independente, não observados falhando no PC 2 antes de a implementação deste turno ser retomada. Cada correção foi validada por testes de domínio, integração PostgreSQL ou interação do navegador conforme aplicável. Os fluxos adicionais exigidos por Lucas foram implementados: troca apenas por dois cliques (campo↔campo, campo↔banco e banco↔banco), sem setas; ajuste por toque e arraste sem selecionar o atleta; movimento restrito ao setor; e mudança da função com x/y preservados.

O visual continua **aguardando aceite visual**. As capturas desta entrega são evidência para revisão e não exemplos visuais aprovados. Nenhum aceite de Lucas foi registrado. A TASK-020 permanece `PRONTA_PARA_REVISAO`; a TASK-021 continua `NAO_INICIADA`.

## Verificações

| Verificação | Resultado |
|---|---|
| `npm run typecheck` | passou |
| `npm run lint` | passou |
| `npm run verify:architecture` | passou |
| `npm test` | 26 arquivos, 108 testes passaram |
| `npm run build` | passou: backend TypeScript e frontend Vite |
| E2E focada TASK-019 | 1 passou (cerca de 2 min), com 528 alvos e fluxos de persistência |
| E2E completa, banco de teste recriado | 17 passaram, 0 pulados (6,0 min); base oficial de 78.405 atletas preparada durante o fluxo |
| E2E completa, base preparada | 17 passaram, 0 pulados (4,7 min); catálogo oficial reutilizado com 78.405 atletas |
| `npm run db:reset-test` | recriou somente `gestor_futebol_test` com marcador FUTEBAS |
| `npm run verify:architecture` | passou |

O harness executa serialmente porque os testes alternam catálogo e estado em um banco PostgreSQL compartilhado. A rotina de reset verifica banco e marcador antes de recriar o banco de teste. O cenário final executou todos os casos, sem `test.skip` ativo nem execução interrompida.

**Commit de código, testes e evidências publicado em `origin/homologação`:** `0d648cf2e46c2412486fe64fc1564a429b017ae0`.

## Revisão corretiva no PC 1 — 14/12/2026

Esta retomada atualizou a branch local `homologação` por fast-forward de `origin/homologação`, preservando o estado prévio do PC 1. O SHA de `.env` antes e depois foi `D43690E7CF278E715EB7BDD7E3E8055B2A658A04F7C73C13A3BF96F15FBE500D`; o arquivo continua ignorado pelo Git. Instalei as dependências com `npm ci` e usei Node 26.14.0/npm 11.21.3 isolados em `%LOCALAPPDATA%`, sem alterar o PATH global. As migrações 0012–0022 foram aplicadas pelos scripts do projeto nos bancos FUTEBAS de desenvolvimento e teste, sem apagar ou recriar banco.

### QA-05 — centros dos marcadores

O erro de clique no centro relatado na auditoria do PC 2 não se reproduziu no baseline desta instalação: os 528 centros do elenco de teste e os dois zagueiros legados coincidentes já recebiam o clique esperado. Mantive o achado em acompanhamento e ampliei a verificação com 22 jogadores do catálogo oficial do KF Teuta. Depois da correção, o Chromium verificou cada centro de 24 formações com teste de hitbox e clique real: 264 no desktop 1440×900 e 264 em paisagem 844×390. Também validei as duas posições de zagueiro com coordenadas legadas iguais em ambos os viewports; as coordenadas persistidas não mudam e um seletor acessível por nome distingue as vagas coincidentes pelo teclado. Não afirmo que o misclick original foi observado no PC 1.

### QA-44 — rascunho obsoleto ao reabrir o editor

Antes da correção, reproduzi a sequência em duas abas: a aba A manteve um 6-3-1 não salvo; a aba B gravou um 3-6-1 em revisão mais nova; ao voltar à A, a cache local substituía a revisão de origem pela resposta recente e permitia que o rascunho velho sobrescrevesse a outra aba. A evidência de baseline está em [pc1-before-correction.browser.json](evidencias/TASK-019.1/pc1-before-correction.browser.json).

A cache agora preserva a revisão de origem, o jogo e o estado sujo junto com o rascunho. Ao reabrir, divergência de revisão cria conflito explícito, mantém as duas versões para comparação e bloqueia a gravação até uma escolha do usuário. O cenário corrigido observou revisão de origem 5 e gravação concorrente 6, mostrou 3-6-1 no servidor e 6-3-1 no rascunho, exigiu escolha explícita do servidor e confirmou que a revisão mais nova não foi sobrescrita. O mesmo cenário perdeu deliberadamente a resposta após o commit e voltou ao editor: a tentativa reutilizou a mesma chave de idempotência e o mesmo corpo, deixando um recibo, um evento e a revisão 4.

### QA-45 — recomendação do técnico usa elegibilidade desatualizada

Antes da correção, marquei como contundido um jogador que ainda constava da recomendação já carregada no navegador. A API, consultada novamente, excluiu o jogador da recomendação fresca, mas o botão “Escolha do técnico” ainda aplicava a recomendação antiga. O registro do baseline indica `staleRecommendationStillApplied: true`.

Agora a ação busca a recomendação e as táticas atuais no servidor antes de aplicá-las e compara a revisão/contexto. O teste real confirmou que o contundido não entra na nova recomendação nem na formação. Também simulou falha no GET: o rascunho e o estilo alterado foram preservados, o erro apresentou uma ação de nova tentativa e o retry refez a ação do técnico. Desfazer consulta o estado atual e revalida elegibilidade antes de restaurar o rascunho.

Os resultados pós-correção estão em [browser.json](evidencias/TASK-019.1/browser.json). Capturas novas: [matriz dos 22 jogadores oficiais em paisagem](evidencias/TASK-019.1/qa05-elenco-oficial-22-matriz-844x390.png) e [falha e nova tentativa do técnico no desktop](evidencias/TASK-019.1/qa45-retry-choice-coach-1440x900.png). Os três achados constam individualmente no [controle QA](../futebas/controle/QA-757b3dc.md).

### Verificações no PC 1

| Verificação | Resultado observado |
|---|---|
| `npm ci` | passou; lockfile usado, 0 vulnerabilidades reportadas |
| `npm run lint` | passou |
| `npm run typecheck` | passou |
| `npm run verify:architecture` | passou |
| `npm test` | 26 arquivos, 108 testes passaram |
| `npm run build` | passou para backend e frontend |
| `npm run test:e2e -- --grep "TASK-019: escalação pelos controles"` | passou no Chromium, API real e PostgreSQL `gestor_futebol_test`; 1 cenário, incluindo QA-05, QA-44 e QA-45 |
| `npm run test:e2e` | tentativa diagnóstica inicial da suíte completa não terminou; os registros detalhados abaixo identificam a consulta ativa e o cenário. Essa tentativa não foi contada como aprovada. |
| `npm run db:verify:dev` | passou; conexão runtime ao banco correto validada |
| `npm run catalog:verify` | passou; hash oficial `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`; 96 países, 200 divisões, 3.326 clubes, 78.348 jogadores vinculados, 57 livres e 78.405 ocorrências |
| `npm run crests:verify` | passou; 3.305 escudos integrados e 21 pendentes, sem alterar o catálogo |

Na primeira execução diagnóstica, leitura direta confirmou `gestor_futebol_dev` com 0 contas e 0 saves e `gestor_futebol_test` com 1 conta técnica da suíte e 0 saves. Isso antecede os ciclos finais documentados abaixo. Nenhuma carreira existente foi alterada. A cópia `FUTEBAS_PC1_Handoff_Completo_2026-12-14.zip` não estava acessível no caminho de Downloads informado; usei o Markdown de revisão e as evidências de QA presentes no repositório. Não foi possível comparar capturas desse ZIP.

Os 22 achados originais QA-15–19, QA-21–29 e QA-35–42 continuam pendentes nos lotes responsáveis. A TASK-020 permanece `PRONTA_PARA_REVISAO` com aceite em aberto, incluindo os defeitos financeiros; a TASK-021 continua `NAO_INICIADA`. Esta entrega está `PRONTA_PARA_REVISAO`; nenhum aceite de Lucas foi registrado.

## Complemento da revisão corretiva PC 1 — suíte integral e limpeza

Este complemento supersede os resultados **incompletos e anteriores** registrados acima. Na primeira tentativa, o teste 17 avançava pela matriz oficial e atingiu o timeout original de 480 segundos sem progresso intermediário visível. Separadamente, a reprodução limpa localizou a parada depois do 14º caso: no cenário 15 (TASK-017.1), a preparação do mundo oficial iniciava a junção dos 78.405 atletas antes de as estatísticas do PostgreSQL terem sido atualizadas. A consulta ficou ativa por 729 s, sem espera ou lock bloqueador; o reporter `list` só emitia resultado ao fim do caso. Uma amostra de `pg_stat_activity` identificou a instrução e o processo `gestor-de-futebol`. A tentativa diagnóstica com plano antigo foi encerrada e não foi contada como aprovada. O reporter de ciclo de vida agora registra início, fim, duração e etapas internas sem dados de autenticação.

### Causa e correção

O cenário `TASK-019: escalação pelos controles, arraste, toque, conflitos e dois modelos`, em `frontend/tests/e2e/saves.spec.ts`, concentra as verificações de QA-05, QA-44 e QA-45. Em QA-05 ele testa `elementFromPoint` e clica no centro de cada vaga em 24 formações, com 11 vagas, dois viewports e dois elencos. O roteiro fazia chamadas redundantes por centro: scroll e medição separados, ação de clique por locator além do mouse no centro, desmarcação por segundo clique e consulta de status em cada vaga. Mantive os dois elencos, todos os 528 alvos de cada elenco, os dois tamanhos e os cliques reais no centro. Passei a obter a posição, rolar o marcador e fazer o hit-test na mesma avaliação; o mouse clica nessas coordenadas, a tecla Enter cancela a seleção e o status é validado uma vez por formação. Teclado e toque continuam verificados explicitamente.

O teste de QA-44 também revelou, após recarregar a página, que o rascunho e o conflito entre abas não eram restaurados: a cópia local existia apenas na memória do módulo. O editor agora guarda somente o rascunho não confirmado, sua revisão/contexto de origem e a tentativa idempotente em `sessionStorage`; o servidor continua sendo a fonte da escalação confirmada. O cenário real confirma restauração após Voltar e recarga, comparação e escolha do estado do servidor ou do rascunho, salvamento após a resolução e conflito também quando competição/data mudam.

A causa da demora no banco novo foi reproduzida no SQL de `PostgresWorldBasePreparation`: `INSERT INTO catalog_world_player_base ... SELECT ... FROM catalog_players JOIN identity_occurrence_assignments`. O importador terminava antes do autoanalyze; a preparação logo em seguida planejava a junção com estatísticas antigas. O autoanalyze só terminou 7 s depois do início da instrução, e a consulta já planejada permaneceu ativa. O setup E2E agora executa `ANALYZE catalog_players` e `ANALYZE identity_occurrence_assignments` imediatamente antes de preparar o mundo. Com Node 26.14.0 e PostgreSQL 18.6, a mesma preparação de 78.405 ocorrências levou 12,704 s no banco novo e 0,220 s no reutilizado, onde a base já estava publicada. O plano com estatísticas atuais usa hash join e varredura sequencial das tabelas de origem. Não alterei o timeout nem reduzi dados; o monitor não encontrou bloqueadores.

Durante a primeira execução integral, observei outro custo: em QA-017.1, a exclusão em `afterEach` executou `DELETE FROM accounts WHERE id = ANY($1::uuid[])` por mais de quatro minutos após a criação de carreiras baseadas no catálogo oficial. O monitor de atividade não mostrou locks bloqueadores. O próprio harness já oferecia `E2E_RETAIN_TEST_ACCOUNTS=1` para bancos exclusivamente descartáveis. Usei essa opção nas duas suítes completas, mantive contas e carreiras isoladas por IDs novos durante cada ciclo e adicionei a mesma variável ao passo E2E do GitHub Actions. Um passo posterior com `if: always()` executa o reset protegido de `gestor_futebol_test`; assim, a limpeza ocorre uma vez depois da suíte, sem cascades caros entre cenários.

### Resultados executados

| Cenário | Resultado |
|---|---|
| Inventário Playwright (`npm run test:e2e -- --list`) | 17 testes listados; nenhuma seleção ou exclusão de casos |
| Banco novo | `db:reset-test` validou nome, proprietário e marcador; 22 migrations aplicadas, sem catálogo, contas ou saves. Depois do `ANALYZE` explícito: **17 aprovados, 0 falhos, 0 pulados**, 6,9 min. O preparo oficial marcou `reutilizada=false`. |
| Banco reutilizado | Sem reset entre suítes; fixture e base oficial reutilizadas. **17 aprovados, 0 falhos, 0 pulados**, 5,1 min; o servidor marcou `reutilizada=true`. |
| Tempos por cenário | Durações individuais de todos os 17 casos nos dois ciclos em [e2e-runs.json](evidencias/TASK-019.1/e2e-runs.json), derivados do reporter de ciclo de vida; não há somente estimativas do console. |
| TASK-017.1 — preparo oficial | Sem estatísticas explícitas, a inserção ficou ativa por 729 s; com `ANALYZE`, 12,704 s em banco novo e 0,220 s no reutilizado. |
| TASK-019 no banco novo | 151,0 s, dentro do timeout existente de 480 s; sem aumento de timeout. |
| TASK-019 no banco reutilizado | 140,9 s, dentro do mesmo timeout de 480 s; sem aumento de timeout. |
| QA-05 | Elenco da fixture: 528/528 centros; elenco oficial KF Teuta: 528/528. Em cada matriz: 264 centros em 1440×900 e 264 em 844×390. Além disso, os dois zagueiros legados sobrepostos receberam o clique esperado nos dois viewports; teclado e toque passaram. |
| QA-44 | Escolhas de servidor e rascunho após conflito, navegação Voltar/recarga, conflito de competição/data, gravação posterior e preservação da revisão mais nova passaram nas duas execuções completas. |
| QA-45 | Lesão inserida após abrir, GET com falha e retry, desfazer com revalidação, escolha salva revalidada, elegibilidade distinta entre liga/copa e consulta HTTP passaram nas duas execuções completas. |
| Testes Vitest | `npm test`: 26 arquivos e 108 testes aprovados; Vitest informou 153,08 s. |
| Checks de código | `npm ci`, lint, typecheck, fronteiras de arquitetura e builds backend/frontend passaram. `db:verify:dev`, `catalog:verify` e `crests:verify` passaram. |
| Limpeza após todos os testes | Reset protegido e migrations reaplicadas somente em `gestor_futebol_test`; snapshot final: 0 contas, 0 saves, 0 catálogos completos, 22 migrations e 0 sessões ativas. |
| Preservação de desenvolvimento | Antes e depois: `gestor_futebol_dev`, 0 contas, 0 saves, 22 migrations, catálogo SHA `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`, 96 países, 200 divisões, 3.326 clubes, 78.405 ocorrências e 140.136 posições. |

### Reprodução no PowerShell

Com Node 26.14.0/npm 11.21.3 disponíveis no PATH e `.env` local configurado:

```powershell
npm ci
npm run db:reset-test
npm run db:migrate:test
$env:E2E_RETAIN_TEST_ACCOUNTS = '1'
$env:E2E_DIAGNOSTICS_FILE = 'docs/entregas/evidencias/TASK-019.1/e2e-node26-fresh-lifecycle.ndjson'
npm run test:e2e
# Para validar o banco reutilizado, execute novamente sem resetar entre as suítes.
$env:E2E_DIAGNOSTICS_FILE = 'docs/entregas/evidencias/TASK-019.1/e2e-node26-reused-lifecycle.ndjson'
npm run test:e2e
# Ao encerrar, limpe apenas o banco descartável e deixe suas migrations prontas.
npm run db:reset-test
npm run db:migrate:test
```

`db:reset-test` recusa bancos sem nome, proprietário e marcador FUTEBAS esperados. A prova pós-limpeza mostra `gestor_futebol_test` reduzido de 741 MB para 10 MB; `gestor_futebol_dev` permaneceu em 387 MB com catálogo e contagens preservados.

Os [resultados consolidados](evidencias/TASK-019.1/e2e-runs.json) contêm 17 durações por ciclo e os tempos medidos. Os logs estruturados do Node fixado estão em [banco novo](evidencias/TASK-019.1/e2e-node26-fresh-lifecycle.ndjson) e [banco reutilizado](evidencias/TASK-019.1/e2e-node26-reused-lifecycle.ndjson); a amostra SQL/locks está em [diagnóstico PostgreSQL](evidencias/TASK-019.1/e2e-node26-fresh-db.ndjson). Os snapshots finais estão em [após o ciclo novo](evidencias/TASK-019.1/after-node26-fresh-e2e.json), [após o ciclo reutilizado](evidencias/TASK-019.1/after-node26-reused-e2e.json) e [depois da limpeza exclusiva do banco de teste](evidencias/TASK-019.1/after-node26-disposable-cleanup.json). O snapshot após a limpeza mostra 0 contas, saves e catálogos completos em `gestor_futebol_test`; as migrations permanecem aplicadas. A prova de tela/API/PostgreSQL está em [browser.json](evidencias/TASK-019.1/browser.json), com as capturas adicionais QA-05/QA-44 e duas execuções completas do cenário no Chromium.

Os 22 achados QA-15–19, QA-21–29 e QA-35–42 continuam pendentes nos lotes responsáveis. TASK-020 continua `PRONTA_PARA_REVISAO`, com aceite em aberto e problemas financeiros ainda pendentes; TASK-021 continua `NAO_INICIADA`. A TASK-019.1 permanece `PRONTA_PARA_REVISAO`, sem aceite registrado.
