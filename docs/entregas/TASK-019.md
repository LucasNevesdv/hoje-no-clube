# TASK-019 — Escalação pelo navegador

**PRONTA_PARA_REVISAO** em 13/12/2026. Aceite de Lucas em aberto. TASK-020 não iniciada. [Roteiro autorizado](../decisoes/TASK-019-roteiro.md) e [aceites funcionais/técnicos da TASK-017 e TASK-018.1](../decisoes/2026-12-13-aceites-task-017-task-018.1-e-task-019.md). O guia geral permanece **aguardando aceite visual**.

## Caminho para conferir

1. Executar `npm run dev`, entrar na conta e continuar uma carreira.
2. Abrir **Elenco e táticas → Escalação**. O acesso aparece mesmo sem titulares confirmados ou próxima partida.
3. Selecionar **4-3-3**, tocar/clicar numa vaga e escolher o atleta na lista. A busca percorre os até 50 profissionais; nomes, retratos, IDs, OVR geral, projeção na posição e disponibilidade distinguem as opções.
4. Relacionar onze titulares e até quinze reservas. Trocar titulares/reservas, retirar e ordenar o banco pelos controles.
5. Arrastar dentro da faixa ou selecionar a vaga e usar **Posicionar por toque**, setas do teclado ou botões direcionais. Fora da faixa, a posição anterior é restaurada com explicação.
6. Escolher estilo, postura e ritmo. **Aplicar estilo sugerido** muda só o estilo do rascunho. Conferir e clicar **Salvar escalação**.
7. Voltar à central: a prévia mostra os onze confirmados sem F5. Reabrir Escalação recupera posições, coordenadas, banco e escolhas persistidas.

As gravações desta entrega usam carreiras descartáveis em `gestor_futebol_test`. A conferência da carreira pessoal usa apenas leitura.

## Implementação e contrato

- Rota de interface: `/career/:saveId/squad/lineup`; retorno ao elenco mantém a query de filtros. Editor isolado por save, sem autosave ou atualização ao focar outra aba.
- `GET /saves/:saveId/tactics?base=true`: opções, setores e subfaixas do servidor, adaptação, disponibilidade e `confirmedAvailability`. Contexto anunciado como time-base; suspensões de confronto não são confundidas com elegibilidade global.
- `PUT /saves/:saveId/tactics`: cliente autenticado, `expectedRevision`, `Idempotency-Key`, `lineup` e `matchId:null`. Regras e persistência continuam no backend existente.
- Falhas de rede conservam rascunho, chave e corpo. Envios pendentes bloqueiam duplicação. HTTP 422 conserva escolhas e explica a indisponibilidade. HTTP 409 exige carregar/comparar a versão atual e uma decisão explícita antes de nova confirmação. Replay seguido de revisão posterior mostra o estado mais recente sem sobrescrevê-lo.
- `GET /saves/:saveId/tactics/summary`: extensão mínima com `starters`, nomes efetivos e coordenadas. Uma busca SQL pelos onze IDs por requisição, além da contagem existente; nenhuma chamada individual de perfil ou resposta detalhada de táticas na central. Integração verifica resposta inferior a 4 KB na fixture, nos dois modelos. O navegador confirma que a prévia solicita somente `tactics/summary`; no StrictMode de desenvolvimento há duas tentativas desse mesmo GET, com cancelamento da primeira montagem.
- UI em `frontend/src/features/tactics/`, cliente em `frontend/src/api/tactics-api.ts`, navegação em `saves-screen.tsx`/`squad-screen.tsx`. A lista de rotas privadas em `use-auth-session.ts` reconhece o editor para permitir reabertura direta e reload. Backend alterado somente no resumo e no filtro interno de IDs do leitor do mundo. Sem migração de esquema.

## Provas e verificações

O cenário `TASK-019` em `frontend/tests/e2e/saves.spec.ts` usa a fixture de 50 profissionais existente, API/worker/PostgreSQL reais e controles visíveis. As chamadas de criação apenas preparam as duas carreiras; nenhum PUT de escalação é construído pela prova para substituir as decisões da UI. Os interceptadores de falha encaminham o comando real da tela ou interrompem a resposta/rede.

| Prova | Resultado observado |
|---|---|
| Primeira confirmação em `snapshot_v1` e `catalog_base_v2` | Sem partida agendada, campo inicialmente vazio; 4-3-3, 11 titulares e 1 reserva escolhidos pela UI. Meia em `x=0,53`, `y=0,58`; estilo vertical, postura ofensiva, ritmo rápido. GET e `save_tactics.confirmed` iguais à tela, também após recarregar/reabrir. |
| Cinco formações | Todas selecionadas e confirmadas. Arraste de atacante para o meio no 4-3-3 e travessia entre subfaixas do 4-2-3-1 rejeitados, com rascunho e posição anterior preservados. |
| Relação e atletas | 50 disponíveis, inclusive o último ID; dois Alex Homonym distintos. Troca titular/reserva e ordem do banco verificadas. 26 relacionados aceitos; tentativa de 27 recusada. Atacante improvisado no gol: OVR geral 70, projeção 8, perda 62; confirmação permitida. |
| Indisponibilidade | Correção de estado apenas no save descartável de teste; lesão visível ao reabrir, HTTP 422 com motivo e rascunho intacto; substituição e confirmação pelos controles. Regressão backend preserva suspensão por competição, contratos desconhecidos e avaliação dos confirmados. |
| Treinador | Sugestão explícita aplica contra-ataque sem alterar atletas, formação, postura ou ritmo; escolha manual posterior preservada. Avaliação confirmada identificada separadamente do rascunho. |
| Rede e abas | Falha antes do commit, resposta perdida depois do commit, retry com chave/corpo idênticos, confirmação posterior de outra aba preservada, 409 com comparação explícita e bloqueio enquanto pendente. |
| Isolamento | Alterações sucessivas no save B não mudam a confirmação do save A. |
| Teclado e toque | Teclado move e confirma. Em 844 × 390: troca de atleta, arraste real por dedo, destino por toque, ajuste direcional e salvamento. Em 667 × 375: seleção, ajuste e salvamento. Sem transbordamento horizontal. |

O arraste por dedo usa `Input.synthesizeScrollGesture` com fonte `touch`, evitando o estado de gesto incompleto observado na combinação manual de eventos de baixo nível do teste. O restante usa os controles reais por toque; a prova não altera estado React nem grava táticas por script. As coordenadas e o estado final são comparados com a leitura HTTP.

[Dados completos da prova](evidencias/TASK-019/browser.json), com IDs descartáveis e confirmações restauradas. As contas e carreiras de teste são removidas pelo teardown.

Capturas reais, ainda sujeitas à revisão de Lucas:

- Editor desktop: [snapshot](evidencias/TASK-019/editor-modelo-1-desktop.png), [base preparada](evidencias/TASK-019/editor-modelo-2-desktop.png).
- Prévia desktop: [snapshot](evidencias/TASK-019/previa-modelo-1-desktop.png), [base preparada](evidencias/TASK-019/previa-modelo-2-desktop.png).
- [Subfaixas do 4-2-3-1](evidencias/TASK-019/formation-bands.png).
- [Editor 844 × 390](evidencias/TASK-019/editor-844.png), [prévia 844 × 390](evidencias/TASK-019/previa-844.png), [editor 667 × 375](evidencias/TASK-019/editor-667.png). Recortes sem rolagem estendida: [844 × 390](evidencias/TASK-019/editor-844-viewport.png) e [667 × 375](evidencias/TASK-019/editor-667-viewport.png). As imagens completas incluem a rolagem vertical da tela. Depois da sequência de cinco formações, posições compatíveis permanecem onde foram deixadas; atletas próximos podem ser reposicionados pelo gestor.

Verificações executadas:

- `npm run lint`, `npm run typecheck`, `npm run verify:architecture`: passaram.
- `npm test -- frontend/tests/unit/lineup-draft.test.ts backend/tests/integration/tactics.integration.test.ts`: primeira rodada focada passou, 5 testes / 2 arquivos em 14,91 s. A suíte final inclui também a comparação de JSON independente da ordem das propriedades.
- `npm test`: **96 testes / 24 arquivos passaram**, 196,36 s, sem pulados e sem build concorrente.
- `npm run test:e2e -- --grep TASK-019`: roteiro completo final passou, 55,1 s de cenário (1,1 min com serviços), incluindo troca de formação com o modo de posicionamento por toque ativo.
- `npm run build`: backend e frontend passaram; Vite gerou 43 módulos.
- `npm run test:e2e`: **17 cenários passaram**, 5,4 min, sem pulados. Inclui regressão de autenticação, vagas, recuperação, elenco/ficha, retratos, escudos e táticas.
- `node --env-file-if-exists=.env --import tsx frontend/tests/manual/lineup-editor-dev-proof.ts`, com `npm run dev`: passou em desktop e nos dois telefones, apenas leitura.
- `npm run build:frontend`: repetido após os ajustes finais do editor e passou, 11,36 s. Lint e tipos também foram repetidos e passaram.

## Novorizontino preservado

Com API, frontend e worker de `npm run dev`, a navegação real **Central → Elenco e táticas → Escalação** foi conferida por teclado em desktop e por toque nos telefones. Escudo, retratos e disponibilidade carregaram para os **22 profissionais**. A confirmação continua nula e o contexto continua `competition_pending`.

Save `2b0feaad-341d-5d87-881d-fad9ed1046ad`, vaga **1**, gestor **teste**, revisão **2**, data **01/01/2027**. Contagens e hashes de **19 tabelas** do mundo e catálogo ficaram iguais antes/depois. Nenhuma requisição HTTP de gravação; nenhuma chamada individual de ficha. A sessão temporária de autenticação foi removida. Os serviços foram encerrados por Ctrl+C ao final da conferência.

[Comparação completa](evidencias/TASK-019/dev-readonly.json). Capturas: [desktop](evidencias/TASK-019/oficial-editor-desktop.png), [844 × 390](evidencias/TASK-019/oficial-editor-844.png), [667 × 375](evidencias/TASK-019/oficial-editor-667.png).

Durante a validação foram corrigidos os nomes acessíveis dos seletores, a comparação de JSON persistido independente da ordem das propriedades, o reconhecimento da rota na reabertura, a sobreposição da navegação sobre o campo e o encerramento do modo de toque ao trocar formação. A disponibilidade sem dados permanece explicitamente desconhecida. As falhas de instrumentação do gesto de teste e da asserção de GET sob StrictMode foram corrigidas antes da validação final.

## Publicação

Base: `98969237fd1bc3947fc3eb5bbaf4d6657a29e80c`, branch `homologação`. Implementação e evidências publicadas por push normal em `origin/homologação`: **`8dc4851a58b18e0d597db4a06d2a054a444887ad`**. `git ls-remote origin refs/heads/homologação` confirmou esse mesmo hash em 13/12/2026. O commit documental seguinte registra esta conferência.

As evidências antigas regeneradas pela suíte foram restauradas. A pasta local preexistente `.vscode/` foi preservada e ficou fora do commit. TASK-019 pronta para revisão, aceite de Lucas em aberto; TASK-020 não iniciada.

## Correção da revisão: troca de formação

Na revisão baseada em `f58b2fa4270344987395fca1aeb36688d85e3ecc`, a distribuição anterior encaixava o primeiro atleta no primeiro espaço do setor e conservava sua coordenada. No 4-2-3-1 → 4-3-3, o centroavante podia ocupar nominalmente a vaga esquerda em `x=0.5`, enquanto outro atacante era colocado no centro também em `x=0.5`.

`changeFormation` agora faz um pareamento determinístico de um para um entre titulares e vagas, considerando setor, posição e distância às posições padrão. Preserva posição e coordenadas quando continuam válidas no mesmo setor e subfaixa; atletas que mudam de setor recebem a posição e o ponto padrão da nova vaga. Ao trocar a formação, coordenadas que ainda cobririam o centro clicável de outro marcador são acomodadas no ponto legal mais próximo. Essa acomodação só ocorre na troca de esquema; o gestor continua livre para aproximar atletas manualmente.

Na reprodução com p1–p11, p11 permanece como ST no centro (`x=0.5`, `y=0.85`); p8 e p10 ocupam LW (`x=0.25`) e RW (`x=0.75`). Os onze IDs, a ordem do banco e estilo/postura/ritmo são mantidos. Os testes percorrem todas as combinações das cinco formações e validam as subfaixas do 4-2-3-1, além de preservar uma posição manual compatível.

`fromServer` não corrige nem grava coordenadas durante a leitura. Um seletor acessível lista cada vaga com número, posição, nome e ID do atleta, permitindo escolher individualmente marcadores antigos sobrepostos. No save legado descartável, a abertura manteve os dois atletas em `x=0.5`, `y=0.85` sem alterar o JSON do PostgreSQL; a correção manual pelas setas e o salvamento normal foram confirmados após reabrir.

### Prova visual e persistência

- [Troca 4-2-3-1 → 4-3-3 em desktop](evidencias/TASK-019/formation-switch-desktop.png).
- [Troca em telefone paisagem 844 × 390](evidencias/TASK-019/formation-switch-844x390-viewport.png) e [tela completa](evidencias/TASK-019/formation-switch-844x390.png).
- [Save antigo com dois marcadores sobrepostos, antes do ajuste](evidencias/TASK-019/legacy-overlap-before-manual.png) e [após correção manual e reabertura](evidencias/TASK-019/legacy-overlap-after-manual.png).
- [Registro dos IDs, slots selecionados, coordenadas, saves e reaberturas](evidencias/TASK-019/browser.json).
- A prova e os screenshots usam somente saves descartáveis em `gestor_futebol_test`. A consulta posterior à carreira pessoal foi somente leitura: save `2b0feaad-341d-5d87-881d-fad9ed1046ad`, vaga 1, gestor `teste`, revisão 2, data `2027-01-01`, 78.405 ocorrências, 78.348 contratos, nenhuma partida ou escalação confirmada. [Verificação PostgreSQL](evidencias/TASK-019/personal-save-check.json).

### Verificações da correção

- `npm test -- frontend/tests/unit/lineup-draft.test.ts`: **6 testes passaram**, incluindo centroavante central, lados distintos, transições entre as cinco formações, coordenada manual compatível e leitura de coordenadas duplicadas.
- `npm run test:e2e -- --grep TASK-019`: **1 cenário passou** com API, worker e PostgreSQL reais; montagem e troca pelo navegador, cliques/toques físicos no centro dos três marcadores antes de ajuste, gravação e reabertura em desktop e em 844 × 390, além do save legado.
- `npm test`: **99 testes em 24 arquivos passaram**.
- `npm run test:e2e`: **17 cenários passaram**, sem pulados.
- `npm run lint`, `npm run typecheck`, `npm run verify:architecture` e `npm run build`: passaram.

TASK-019 permanece `PRONTA_PARA_REVISAO`, com aceite de Lucas em aberto. TASK-020 não iniciada.

### Publicação da correção

Base revisada: `f58b2fa4270344987395fca1aeb36688d85e3ecc`, branch `homologação`. Implementação, relatório e evidências publicados por push normal em `origin/homologação` no commit **`18cc8baafd2044750f5d89dcc6ca7773873f2a8a`**. `git ls-remote origin refs/heads/homologação` confirmou esse hash após o push. Este registro documental foi publicado em commit posterior da mesma branch.
