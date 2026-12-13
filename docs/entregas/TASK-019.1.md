# TASK-019.1 — Escalação, escolhas técnicas e elegibilidade

**Estado:** `PRONTA_PARA_REVISAO` · aceite de Lucas em aberto

**Rota de conferência:** Central da carreira → **Elenco e táticas** → **Escalação**

**Branch:** `homologação`

Roteiro versionado desta correção: [TASK-019.1-roteiro.md](../decisoes/TASK-019.1-roteiro.md).

## Entrega

- O editor substitui os painéis antigos por campo interativo e lista ordenada de disponíveis. A linha mostra retrato, nome, posição de origem, cor acessível por texto e OVR. O marcador mantém a cor da origem e informa a função de destino; selecionar e apontar para um destino revela a prévia contextual do OVR antes da troca.
- As 24 formações solicitadas têm onze posições distintas, linhas/sub-linhas, lados e coordenadas próprias. Trocar o esquema mantém posições compatíveis, preserva o centroavante e libera acesso aos dois pontas no 4-3-3. Campo, lista, escolha por clique/toque, arraste, ordenação por mouse/toque/teclado e movimento de marcador por teclado estão ligados ao mesmo rascunho.
- A sugestão determinística do técnico escolhe esquema, onze e ordem de reservas usando o elenco, posições, OVR e condição; **Desfazer** restaura o rascunho. Estilo, postura e ritmo são independentes.
- O backend revalida elegibilidade ao abrir, gerar, desfazer, carregar escolha e salvar. Contundidos ficam abaixo de toda a lista de disponíveis; suspensão se aplica à competição da partida e é apresentada com seu nome. Titular impedido deixa vaga pendente; reserva impedido sai da relação efetiva e o próximo disponível sobe. As escolhas originais permanecem guardadas para recuperação futura. A API recusa impedidos como titular ou reserva sem alterar a última gravação.
- A ordem completa do elenco e a escalação confirmada persistem em `snapshot_v1` e `catalog_base_v2`. A migração `0021_tactics_choices_and_order.sql` cria três escolhas independentes por save e clube, com unicidade no PostgreSQL; carregar não altera a confirmação até **Salvar escalação**.
- Corrigi a expectativa do teste de migração financeira da TASK-020 para considerar também a nova migração 0021 ao atualizar um banco legado. O modelo financeiro e os dados da TASK-020 não foram alterados.

## Evidências

Os ensaios de API/PostgreSQL usam `gestor_futebol_test`, com dados descartáveis e os dois modelos de save. A lista detalhada de formações, escolhas, tentativas recusadas, revisão preservada, suspensão restrita à liga, elegibilidade na copa e nove reservas está em [api-postgres.json](evidencias/TASK-019.1/api-postgres.json).

A prova no Chromium parte da central da carreira, cobre desktop 1440×900 e telefone em paisagem 844×390, e grava o resumo dos controles usados em [browser.json](evidencias/TASK-019.1/browser.json). Capturas reais:

- [Campo e lista em desktop — 6-3-1](evidencias/TASK-019.1/formacao-6-3-1-desktop.png) e [3-6-1](evidencias/TASK-019.1/formacao-3-6-1-desktop.png).
- [Disponíveis, nove reservas, contundidos e suspensão vinculada ao Brasileirão](evidencias/TASK-019.1/disponiveis-contundidos-suspensos-desktop.png).
- [Limite dos 15 reservas e posição 16 fora da relação](evidencias/TASK-019.1/disponiveis-fronteira-15-16-desktop.png).
- [Campo/lista em paisagem, 844×390](evidencias/TASK-019.1/editor-elenco-844x390-viewport.png) e [captura da página completa](evidencias/TASK-019.1/editor-elenco-844x390.png).
- [Três escolhas no desktop](evidencias/TASK-019.1/escolhas-tecnicas-desktop.png) e [telefone deitado](evidencias/TASK-019.1/escolhas-tecnicas-844x390.png).
- [Prévia real de OVR improvisado antes da troca](evidencias/TASK-019.1/previa-ovr-goleiro-desktop.png): origem 70, projeção como goleiro 8.

Os ensaios cobrem 24 formações em gravação e reabertura nos dois formatos, três escolhas com postura e titulares próprios, carregar/desfazer, substituir, excluir e reutilizar uma escolha, OVR contextual, fronteira 15/16, teclado, toque, arraste, clique nos marcadores de 6-3-1 e 3-6-1, os três atacantes do 4-3-3, nove reservas, suspensão somente no Brasileirão e atleta simultaneamente contundido/suspenso exibido uma vez. As fixtures de navegador e API são descartáveis.

## Preservação e limites

A migração foi aplicada e verificada no banco de desenvolvimento. Antes e depois, a vaga 1 continuou com o save `2b0feaad-341d-5d87-881d-fad9ed1046ad`, Novorizontino, gestor `teste`, data mundial 2027-01-01, revisão 2 e 78.405 ocorrências snapshot. Nenhuma linha de escalação ou escolha foi escrita nessa carreira durante os ensaios.

O guia visual segue **“aguardando aceite visual”**. Estas capturas são evidência para a revisão desta entrega, não exemplos aprovados pelo usuário. A TASK-020 permanece `PRONTA_PARA_REVISAO`; a TASK-021 continua `NAO_INICIADA`.

## Verificações

| Verificação | Resultado |
|---|---|
| `npm run typecheck` | passou |
| `npm run lint -- --no-warn-ignored` | passou |
| `npm run verify:architecture` | passou |
| Testes focados de táticas e migração | 19 testes passaram |
| Suíte completa `npm test` | 26 arquivos e 104 testes passaram |
| `npm run build` | passou (backend e Vite frontend) |
| Chromium E2E de escalação | 1 passou (22,7 s); inclui captura 15/16 e bloqueio de controles indisponíveis |
| Chromium E2E completo | 17 passaram (4,5 min), inclusive TASK-017.1, TASK-018 e TASK-019.1 |
| Migração/verificação dev | `0021` aplicada; papel runtime verificado |

Durante as primeiras rodadas completas, a suíte apontou três expectativas antigas no harness: contagem de migrations fixada em 20, origem de escudos fixada na porta 5173 e preview inicial de tática que esperava ausência de escalação. Atualizei os testes para a migração 0021, a URL dinâmica do navegador e o padrão 4-3-3 solicitado; alinhei também a interceptação do endpoint de prévia à porta dinâmica. O E2E completo final passou sem cenários pulados.

**Commit de implementação publicado em `origin/homologação`:** `8d7afa07474c007d8880e05edb2e1c1b96d9199d`.
