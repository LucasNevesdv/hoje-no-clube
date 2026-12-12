# TASK-018 — formações, posicionamento e elegibilidade

Entrega em 12/12/2026, PC 2, branch `homologação`. **PRONTA_PARA_REVISAO**; aceite de Lucas em aberto. A TASK-019 não foi iniciada; o guia visual continua **aguardando aceite visual**.

O servidor consulta e confirma a escalação do clube controlado na carreira autenticada. A central mostra a formação persistida, ou “Formação não confirmada”. A confirmação ainda é feita pela API; campo editável, arraste e controles de edição pertencem à TASK-019.

## Contrato para o editor futuro

| Rota autenticada | Resultado |
|---|---|
| `GET /saves/:saveId/tactics` | Escalação confirmada, revisão atual, posições/setores/formações suportados, disponibilidade e adaptação dos jogadores, compatibilidade da escolha com treinador/elenco. Usa o próximo confronto realmente agendado, se existir. |
| `GET /saves/:saveId/tactics?base=true` | Escalação-base; contexto `competition_pending`, sem inventar confronto. |
| `GET /saves/:saveId/tactics?matchId=…` | Elegibilidade para um confronto agendado daquele clube e save. Não combina `base` com `matchId`. |
| `GET /saves/:saveId/tactics/summary` | Contagem efetiva do elenco e formação confirmada; consulta paginada de uma ocorrência para contar, sem carregar atributos dos 78.405 atletas. |
| `PUT /saves/:saveId/tactics` | Confirma todo o comando de forma atômica, com `Idempotency-Key`, `expectedRevision`, `lineup` e `matchId` (nulo para escalação-base). |

Leituras não gravam configuração. `confirmed: null` significa que o gestor ainda não confirmou. Sugestão do treinador é separada e exige confirmação. `confirmedAvailability` permite ao editor reconhecer um atleta da escalação anterior que deixou o clube ou ficou indisponível; a leitura não apaga a escolha salva.

Exemplo reproduzível no navegador autenticado de **uma carreira descartável criada com a fixture TASK-018**. O auxiliar `prepareTacticsFixture` e o cenário E2E preparam o catálogo de 50 jogadores no banco de teste. Substitua `saveId` pelo ID dessa carreira; não execute na carreira pessoal:

```js
const url = `http://127.0.0.1:3000/saves/${saveId}/tactics`;
const current = await (await fetch(`${url}?base=true`, {
  credentials: "include"
})).json();
const roles = ["GK", "CB", "CB", "LB", "RB", "CM", "CM", "CAM", "LW", "RW", "ST"];
const ys = [.05, .25, .25, .25, .25, .5, .5, .5, .85, .85, .85];
const lineup = {
  formation: "4-3-3",
  starters: [0,1,2,3,4,5,6,7,8,9,49].map((n,i) => ({
    occurrenceId: `tactics-player-${String(n).padStart(2,"0")}`,
    position: roles[i], x: .5, y: ys[i]
  })),
  reserves: [],
  tactic: {style: "possession", posture: "attacking", tempo: "controlled"}
};
const key = crypto.randomUUID();
const body = JSON.stringify({expectedRevision: current.revision, lineup, matchId: null});
const send = () => fetch(url, {
  method: "PUT", credentials: "include",
  headers: {"Content-Type": "application/json", "Idempotency-Key": key}, body
});
const saved = await (await send()).json(); // HTTP 200; revisão incrementada
const retry = await send(); // mesmo resultado; idempotency-replayed: true
lineup.starters[5].y = .9;
const rejected = await fetch(url, {
  method: "PUT", credentials: "include",
  headers: {"Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID()},
  body: JSON.stringify({expectedRevision: saved.revision, lineup, matchId: null})
}); // HTTP 422, position_outside_sector; última confirmação preservada
```

Outros erros: `related_count_invalid`, `duplicate_or_invalid_occurrence`, `formation_sector_count_invalid`, `players_ineligible` e `match_unavailable` retornam 422 com mensagem e detalhes. Corpo malformado retorna 400. Revisão desatualizada ou reutilização da chave para outro comando retorna 409. Outra conta recebe 404. Mesmo comando/chave após perda da resposta recupera o recibo original, sem outro evento ou incremento. Dois comandos diferentes na mesma revisão produzem um 200 e um 409.

## Regras adotadas

Coordenadas `x/y` são normalizadas entre 0 e 1; ataque segue o sentido crescente de `y`. Limite inferior é inclusivo; superior exclusivo, exceto 1 no ataque. `x` permite distribuir o jogador aberto ou centralizado sem mudar seu setor.

| Setor | Faixa de y | Posições |
|---|---|---|
| Goleiro | `[0, 0.15)` | GK |
| Defesa | `[0.15, 0.4)` | CB, RB, LB, RWB, LWB |
| Meio | `[0.4, 0.7)` | CDM, CM, CAM, RM, LM |
| Ataque | `[0.7, 1]` | RW, LW, CF, ST |

Formações presentes nos dados de treinadores do projeto: 4-3-3, 4-4-2, 3-5-2, 5-3-2 e 4-2-3-1. Todas incluem um goleiro. No 4-2-3-1, os cinco meias se dividem em dois na faixa `[.4,.55)` e três na faixa `[.55,.7)`. A validação é autoritativa no domínio, inclusive em chamadas diretas. O 4-3-3 exige quatro defensores, três meias e três atacantes.

São exatamente onze titulares e zero a quinze reservas, sem ocorrência repetida. Não há corte dos primeiros 26 do elenco. A fixture confirma simultaneamente os homônimos `tactics-player-00` e `tactics-player-49`, escolhidos entre 50 profissionais. Um elenco com onze atletas confirma banco vazio.

Disponibilidade usa o leitor efetivo existente nos modelos `snapshot_v1` e `catalog_base_v2`. Vínculo liberado/transferido prevalece sobre o catálogo. Lesão ativa impede atuação; `initialState.injuryUntil`, quando presente, é o primeiro dia disponível. Sem data de recuperação, uma lesão ativa continua impedindo. Suspensão usa `initialState.suspensions[]` com `competitionId`, `editionId`, `remainingMatches` e `effectiveFrom` opcional. Liga e copa na mesma data são avaliadas separadamente; consultar/confirmar não decrementa suspensão. A produção/consumo esportivo dessas ocorrências pertence aos módulos futuros.

Contrato usa `contractData.startsOn/endsOn` efetivos, quando presentes. Para contratos iniciais, a duração em anos é ancorada no evento de origem da carreira; não é reancorada a cada consulta. A compatibilidade de registros sem evento usa a data mundial disponível como fallback, explicitado no adaptador; os saves criados pelo fluxo existente têm evento de origem. Vigência: início inclusivo e fim exclusivo. Um contrato com fim em 01/02/2027 já impede escalação nesse dia. A consulta com confronto usa a data dele; sem confronto, usa a data mundial. Exibição em meses, relógio, alertas e renovações continuam nas tasks futuras.

Adaptação é derivada, versão 1: prioriza `overallByPosition` efetivo; na posição principal sem rating específico usa overall geral. Na secundária, estima com teto de 95% do overall; improvisação de linha usa 70%; troca entre goleiro e linha usa 20%. Com atributos pertinentes válidos, usa a média deles e do teto, limitada ao teto; sem atributos, usa só o teto. Arredonda para inteiro entre 0 e 100. A resposta informa fonte, atributos usados/ausentes, posição principal/secundária/improvisada e perda em relação ao overall geral. Não grava essa estimativa no atleta. Na fixture, atacante no gol = 8 e meia como volante secundário = 66, ambos pelos ratings próprios; os fallbacks também têm testes.

Estilo (`reactive`, `counter_attack`, `possession`, `vertical`), postura (`defensive`, `balanced`, `attacking`) e ritmo (`controlled`, `balanced`, `fast`) são dimensões independentes. Treinador de contra-ataque permite escolha de posse/ataque. Compatibilidade informa alinhamento e média dos atributos efetivos pertinentes do elenco; é consultiva. Não simula partidas nem promete resultado.

## Persistência e mudanças transversais

- Migração `0019_confirmed_tactics.sql`: tabela `save_tactics` por conta/save/clube, chave estrangeira para o save e configuração JSON. Sem backfill ou configuração dos 3.326 clubes.
- Confirmação trava o save e usa a unidade de trabalho existente: validação, revisão, configuração, evento `tactics.confirmed` e recibo idempotente confirmam ou revertem juntos.
- Unidade de trabalho tornou-se genérica para compor as portas de tática; leitor de mundo aceita o cliente da mesma transação. Domínio permanece sem PostgreSQL/HTTP.
- Recuperação inclui `save_tactics`, valida estrutura, revisão, clube e isolamento da conta. Cópia de base preparada continua referenciando o catálogo compartilhado, sem exigir sua duplicação dentro do arquivo.
- Composição, servidor normal e servidor E2E registram as rotas. CORS da origem autorizada admite PUT e expõe o cabeçalho de replay; autenticação/guarda de mutação permanecem obrigatórias.
- Prévia `SquadPreview` usa `/tactics/summary`; mantém contagem, escudo, navegação, carregamento e erro. Atualiza ao retornar à central e após F5.

## Evidências e verificações

Testes de estado controlado usam exclusivamente `gestor_futebol_test`, catálogo sintético de 50 jogadores e contas descartáveis. A prova de desenvolvimento é de leitura, com catálogo oficial e `npm run dev`; a formação pessoal não é confirmada artificialmente.

- [HTTP + PostgreSQL](evidencias/TASK-018/http-postgres.json): dois modelos, 11/26 válidos, seis rejeições estruturais/vínculo por modelo, revisão, confirmação e eventos; terceiro save independente.
- [Navegador](evidencias/TASK-018/browser.json): comando via fetch autenticado no Chromium, retry, retorno à central, F5, rejeição sem perda e interação de navegação por teclado/toque.
- Capturas de confirmação: [snapshot desktop](evidencias/TASK-018/central-modelo-1-desktop.png), [snapshot telefone deitado](evidencias/TASK-018/central-modelo-1-telefone.png), [base preparada desktop](evidencias/TASK-018/central-modelo-2-desktop.png), [base preparada telefone deitado](evidencias/TASK-018/central-modelo-2-telefone.png).
- [Novorizontino, leitura oficial](evidencias/TASK-018/dev-readonly.json), [desktop](evidencias/TASK-018/dev-desktop.png), [telefone deitado](evidencias/TASK-018/dev-landscape.png): fingerprints antes/depois da carreira e do catálogo, nenhuma requisição de escrita no jogo. Só uma sessão de autenticação temporária é criada e removida.

No catálogo oficial, `Continuar jogo` até a prévia utilizável levou **455 ms**; a consulta completa de tática/disponibilidade/adaptação dos **22 atletas** levou **546 ms**. São observações de uma abertura de leitura nesta execução, não um benchmark de criação. Vaga 1, gestor `teste`, ID `2b0feaad-341d-5d87-881d-fad9ed1046ad`, revisão 2 e data 01/01/2027 permaneceram iguais. Os hashes das linhas do save, 78.405 ocorrências, 78.348 contratos, 3.326 clubes e demais tabelas enumeradas na evidência coincidiram antes/depois; catálogo fixado `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987` preservado. A carreira pessoal continua sem formação confirmada. Sem confronto existente nela, a API retornou `competition_pending`, corretamente.

| Verificação executada | Resultado |
|---|---|
| `npm test -- backend/tests/unit/tactics.test.ts backend/tests/integration/tactics.integration.test.ts` | 6 testes / 2 arquivos, 10,04 s |
| `npm run lint` | Passou |
| `npm run typecheck` | Passou |
| `npm run verify:architecture` | Passou |
| `npm test` | 86 testes / 21 arquivos, 175,94 s; nenhum pulado |
| `npm run build` | Backend e frontend passaram |
| `npm run build:frontend`, lint e typecheck após o último ajuste visual | Passaram novamente; build frontend 13,80 s |
| `npm run test:e2e` | 14 cenários passaram, 3,3 min; nenhum pulado |
| `npm run test:e2e -- frontend/tests/e2e/saves.spec.ts -g TASK-018` | Passou novamente após o ajuste final de quebra da formação; 44,8 s no total, cenário de 21,4 s |
| `npm run db:migrate:dev` | Aplicada somente `0019_confirmed_tactics` |
| `npm run dev` + `node --env-file-if-exists=.env --import tsx frontend/tests/manual/tactics-dev-proof.ts` | Leitura oficial, desktop, teclado, paisagem/toque e integridade passaram |

Runtime observado no PC 2: Node v24.16.0 e npm 11.13.0. O manifesto já declarava Node 26.x/npm 11.21.3; esta task não alterou a instalação local. Os resultados acima correspondem às versões efetivamente executadas.

A primeira execução completa, simultânea ao build/typecheck/lint, terminou com dois timeouts nos testes existentes: retomada de worker (120 s, incluindo lease real de 60 s) e consultas de mundo (limite padrão de 5 s). A repetição da suíte, sem esses comandos pesados concorrentes, passou integralmente. Não foram aumentados timeouts, retiradas verificações ou pulados cenários.

Durante a implementação, dois defeitos foram encontrados e corrigidos: PUT faltava no preflight CORS; a validação da cópia de recuperação exigia clubes materializados também no modelo que usa referência compartilhada. A inspeção visual detectou sobreposição do novo texto com a ilustração em largura estreita; a prévia agora reserva espaço próprio para cada um e mantém o nome da formação inteiro na quebra de linha. Os estados de carregamento e falha de rede foram conferidos no E2E, incluindo acesso ao elenco quando a prévia falha.

## Planejamento futuro — somente documentação

[Decisão de Lucas](../decisoes/2026-12-12-aceite-task-017.1-e-diretrizes-task-018.md), `docs/futebas/FUTEBAS_Tarefas.md`, `docs/futebas/controle/tasks.json` e `docs/futebas/referencias/Jogo_Futebol_Escopo_Oficial.md` registram:

- TASK-043: valor de mercado no elenco/ficha/mercado; salário separado; preço negociado distinto; livres podem ter valor positivo e taxa zero. Filtros opcionais independentes e combináveis, faixas inclusivas, zero válido, apenas teto/piso, paginação após filtros e retorno da ficha preservado.
- Nacionalidade: lacuna nas 78.405 ocorrências, enriquecimento versionado por identidade comprovada, fonte/cobertura auditáveis e desambiguação de homônimos. Não inferir pelo país do clube; desconhecidos permanecem na busca sem esse filtro. Casos mínimos estão escritos na ficha 043, incluindo teto isolado de R$ 5 milhões.
- TASK-024/036/038: data final e relógio mundial, origem dos contratos legados, meses civis/dias abaixo de mês, fevereiro/fim do mês, renovação propagada. TASK-024/038: alerta de seis meses para todas as idades, idempotente por vínculo; pré-contrato mantém mínimo de 24 anos. TASK-051: reavaliação de valor. Referência Airton preservada: R$ 7.754.000 de valor e R$ 488.050/mês.

O aceite técnico da TASK-017.1 foi registrado conforme a mensagem explícita de Lucas; suas 21 pendências continuam documentadas. Não há aceite registrado para a TASK-018 nem para o guia visual.

## Fechamento

TASK-018 **PRONTA_PARA_REVISAO**, aceite de Lucas em aberto. TASK-019 **NAO_INICIADA**. Testes, evidências HTTP/PostgreSQL e capturas reais concluídos; Novorizontino preservado.

Commit de implementação: **`b29e5a1afe46dc435c4125d45254a97f3952de75`**. Publicado com `git push origin homologação`, sem força. Antes deste complemento documental, `git rev-parse HEAD` e `git ls-remote origin refs/heads/homologação` retornaram exatamente esse hash. Este complemento registra a conferência da publicação; não altera a implementação verificada. A pasta `.vscode/` preexistente foi preservada fora dos commits.
