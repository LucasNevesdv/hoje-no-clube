# TASK-017 — Elenco e perfil do atleta

**Aceite registrado em 13/12/2026:** APROVADA por Lucas quanto à entrega funcional de elenco e ficha. [Decisão explícita](../decisoes/2026-12-13-aceites-task-017-task-018.1-e-task-019.md). Os estados de revisão abaixo registram o histórico da entrega; o aceite visual geral continua em aberto.


**Estado:** PRONTA_PARA_REVISAO; aceite de Lucas em aberto. TASK-018 não iniciada. O guia continua **aguardando aceite visual**.

## Roteiro no navegador

1. Execute `npm run dev`, entre na conta e continue uma carreira pronta.
2. Na central, o card inteiro **Elenco e táticas** mostra o total real de profissionais e abre o elenco desse save. Os 13 painéis foram preservados.
3. Busque pelo nome, selecione uma posição ou ordene por nome, idade ou overall. A posição inclui alternativas. Abra uma linha para consultar a ficha; **Voltar ao elenco** conserva filtros, ordem e restaura o foco no atleta.
4. Recarregue a ficha ou copie seu endereço. A sessão e a autorização continuam necessárias. No celular, use paisagem; o retorno permanece acessível por toque.

## Rotas e dados

| Tela | Endereço | Fonte efetiva da carreira |
|---|---|---|
| Central | `/career/:saveId` | Prévia independente em `GET /saves/:saveId/world/players?clubId=:clubId&pageSize=1`; só o total é usado. |
| Elenco | `/career/:saveId/squad` | `GET /saves/:saveId/world/roster?clubId=:clubId`, sem corte em 26 e sem fichas por linha. |
| Atleta | `/career/:saveId/squad/players/:occurrenceId` | `GET /saves/:saveId/world/players/:occurrenceId`; condição, lesão e moral vêm da ocorrência no elenco autorizado. |

O clube vem do `SaveView` autorizado. As APIs existentes resolvem `snapshot_v1` e `catalog_base_v2` na data mundial, com o catálogo e as diferenças daquele save. A interface não recalcula idade, contratos ou regras esportivas. Busca, posição e ordenação ficam em `name`, `position` e `sort` na query string; o desempate usa occurrenceId. Homônimos não compartilham endereço.

O cliente HTTP existente fornece cookies, cancelamento, tratamento de sessão expirada e erros. Ao mudar de carreira, componentes e leituras são isolados por saveId; respostas canceladas não atualizam a nova tela. Retornar à central refaz a prévia. Retornar ao elenco refaz a leitura, preservando os filtros. Não há persistência do mundo em localStorage.

Os estados de carregamento, falha com nova tentativa, clube sem profissionais e filtro sem correspondência são distintos. Falha não vira total zero. Se o atleta deixou o clube, a ficha informa a mudança e oferece retorno ao elenco atualizado.

## Apresentação e limites

- Grafite, verde e âmbar, Barlow Condensed e IBM Plex Sans; linhas compactas com comparação de posição, overall, idade, condição, função conhecida e contrato.
- Ficha com tradução de atributos; fundamentos `gk_*` têm prioridade no goleiro e não disputam espaço com os fundamentos do jogador de linha. Salário usa inteiro em centavos (`BigInt`), sem passagem por ponto flutuante.
- Overall técnico permanece separado de condição, lesão, moral e forma recente. Idade estimada é identificada. Potencial mostra intervalo e confiança quando disponíveis.
- Não há fonte individual de participações/histórico nas APIs atuais: períodos anterior à carreira e dentro dela têm mensagens distintas de ausência, sem inventar estatísticas. Forma recente e função ausentes também são explícitas.
- A prévia não equipara quantidade de profissionais a disponibilidade para a próxima partida. Formação e posicionamento dependem da TASK-018; arraste no campo, da TASK-019. Nenhuma dessas tasks foi iniciada.

## Integrações transversais necessárias

Além dos caminhos autorizados de elenco, central, navegação e cliente HTTP, duas alterações pequenas fecham o percurso real:

- `use-auth-session.ts` reconhece lista e ficha como caminhos privados válidos. Sem isso, F5 e nova verificação de sessão redirecionavam para Meus jogos. A mensagem de sessão expirada também é preservada em verificações consecutivas: o teste completo detectou que um segundo foco/401 removia o aviso depois de bloquear corretamente a área privada; o E2E agora exercita explicitamente essa repetição.
- `backend/scripts/auth-e2e-server.ts` passa `composition.worldStateReader` ao servidor, assim como `backend/src/main.ts`. Sem isso, o servidor E2E não registrava as rotas do mundo e a prévia falhava antes de testar o módulo.

A TASK-016 foi aceita conforme [decisão de Lucas](../decisoes/2026-12-11-aceite-task-016.md); ambos os controles foram atualizados. A cópia do PC 2 começou limpa e recebeu `git pull --ff-only` até `6dc9988839c6b114c47600606d15feccac8658b7` antes das alterações.

## Prova automatizada

`frontend/tests/e2e/saves.spec.ts` usa API, worker e `gestor_futebol_test` reais. A variante isolada contém 50 profissionais, goleiro lesionado com condição 64, moral 70, atributos `gk_*` e salário de 432109 centavos. Dois Alex Example têm IDs diferentes e overall 60/52. As contas descartáveis são removidas ao final.

O percurso verifica: prévia igual ao total da API; todos os 50 incluindo lesionado; posição secundária; homônimos; goleiro por teclado; filtros após F5, troca de aba e Voltar/Avançar; foco de retorno; salário R$ 4.321,09; ausência honesta de histórico; filtro vazio; falha de rede com nova tentativa mantendo a busca; save B com atleta liberado (49 contra 50 no A); ficha fora do clube; conta sem acesso; resposta real de A atrasada até depois de B carregar; elenco realmente vazio; toque em 844×390; ausência de rolagem horizontal e aviso de retrato. A central continua com 13 cards e apenas o destino entregue é ativado.

## Catálogo oficial e capturas

Conferência pelo comando normal `npm run dev` (API, frontend e worker), usando Chromium e duas contas descartáveis, removidas depois da prova. Nenhum dado esportivo foi preparado ou alterado na conta pessoal. O save pessoal `2b0feaad-341d-5d87-881d-fad9ed1046ad`, gestor `teste`, manteve o fingerprint `c945ef05d1fc98558d5e75d7c584b50c` antes e depois das duas passagens.

Catálogo fixado: `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`. Novorizontino: **22 profissionais** em 01/01/2027. Airton (`j_bc0bab000afe223d`): **33 anos, overall 75**, reflexos 72, elasticidade 77, manejo 74, posicionamento 79 e reposição 74. Contrato da ocorrência: **48805000 centavos → R$ 488.050,00**. Os 29 fundamentos adicionais ficam em uma seção expansível, conferida por mouse e toque; a apresentação inicial prioriza os cinco atributos de goleiro.

| Leitura no Chromium | Primeira passagem após iniciar os serviços | Segunda passagem após ajuste visual |
|---|---:|---:|
| POST de criação até central com 13 painéis utilizáveis | 3.219 ms | 3.037 ms |
| Clique em Continuar jogo até central utilizável | 243 ms | 200 ms |
| Clique no card até o elenco completo | 925 ms | 418 ms |

A criação da conta descartável usa POST autenticado no navegador, seguido da rota real de preparação; a medição começa antes do POST, não inclui preencher o formulário. A central carrega independentemente da prévia. Maior tempo observado de entrada: **3,219 s**. O worker foi o iniciado por `npm run dev`, sem processamento manual substituto.

Evidência estruturada da última passagem: [TASK-017-oficial.json](evidencias/TASK-017-oficial.json). Reprodução: com `npm run dev` ativo, execute `node --env-file-if-exists=.env --import tsx frontend/tests/manual/task017-official-proof.ts`. O script cria e remove somente sua conta com nome único e confere o save pessoal apenas por leitura.

Capturas reais para revisão, **ainda sem aceite visual**. Desktop: 1440×900; telefone com toque: viewport 844×390. Central e ficha foram capturadas em página inteira; a lista registra a área visível, com cabeçalho, filtros e linhas do elenco:

| Tela | Catálogo oficial — desktop | Catálogo oficial — telefone |
|---|---|---|
| Central com prévia | [Central](evidencias/TASK-017-oficial-central-desktop.png) | [Central](evidencias/TASK-017-oficial-central-telefone.png) |
| Elenco | [Lista](evidencias/TASK-017-oficial-elenco-desktop.png) | [Lista](evidencias/TASK-017-oficial-elenco-telefone.png) |
| Goleiro Airton | [Ficha](evidencias/TASK-017-oficial-goleiro-desktop.png) | [Ficha](evidencias/TASK-017-oficial-goleiro-telefone.png) |

O conjunto `TASK-017-{central,elenco,goleiro}-{desktop,telefone}.png` registra também a variante de 50 atletas, com homônimos e goleiro lesionado. A revisão visual conferiu alinhamento e legibilidade das capturas; teclado, foco, toque, retry e navegação foram exercitados no navegador. Nenhuma captura foi declarada aprovada por Lucas.

## Verificações e entrega

| Comando | Resultado executado |
|---|---|
| `npm run lint` | Passou |
| `npm run typecheck` | Passou |
| `npm run verify:architecture` | Passou |
| `npm test` | 18 arquivos, 78 testes passaram; 119,58 s |
| `npm run build` | Backend e frontend passaram |
| `npm run test:e2e` | Execução final: 12 testes passaram, nenhum pulado; 57,6 s |
| Prova oficial com `npm run dev` | Passou nas duas execuções, incluindo expansão por toque e preservação do save pessoal |

Durante o desenvolvimento, o E2E detectou a ausência das rotas de mundo no servidor de teste, o redirecionamento de F5 na guarda de sessão e a perda do foco quando a leitura atualizada substituía o elenco ao voltar. A restauração agora espera a resposta atualizada e é cancelada se o usuário já entrou nos filtros, evitando disputar o foco durante a edição. Uma resposta HTTP deliberadamente atrasada prova que a busca continua focada e preenchida quando os dados chegam; atualizações de filtro compõem a URL mais recente. As integrações e a restauração do foco foram corrigidas; as verificações finais cobrem esses percursos. Ajustes de seletores e de coluna SQL ficaram restritos à prova no banco de teste.

Implementação publicada por push normal em `origin/homologação`: **`695fe4d0860b92c64b7c8240e6171929e240b239`**. `git rev-parse HEAD` e `git ls-remote origin refs/heads/homologação` retornaram esse mesmo hash após o push. O commit posterior deste registro é exclusivamente documental e conserva a implementação verificada. Esta entrega não altera o guia para aprovado e não inicia a TASK-018.
