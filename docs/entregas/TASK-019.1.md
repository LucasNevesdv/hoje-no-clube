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
