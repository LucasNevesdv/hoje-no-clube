# TASK-026 — QA independente local

**Instalação:** PC T, Node `v26.14.0`, npm `11.21.3`.
**Worktree:** `C:\Pj\FUTEBAS-TASK026`; baseline do branch `96a8a65dd2152aac4378572447100f6d8a01e50d`.
**Banco:** nenhum banco foi acessado. A prova é de domínio em memória.

## Rodada 1 — achado e reprodução

Com quatro clubes, semifinais efetivas em `2027-06-10` e `2027-06-11`, e final efetiva em `2027-06-01`, a primeira candidata aceitava a final, declarava `A` campeão e emitia título datado de 1º de junho, antes da conclusão da semifinal de 11 de junho.

**FND-026-01 — severidade S1 provável — ordem temporal entre rodadas.** O resultado observado violava coerência temporal da fase. Foi encaminhado ao desenvolvedor e corrigido antes de qualquer publicação.

A QA também observou que `events()` preservava a ordem de chegada dos comandos. Ao inverter a chegada de jogos independentes, estados, campeão e conjunto de IDs/conteúdos eram iguais; somente a ordenação da lista mudava. O contrato de emissão segue a ordem dos comandos. Foi acrescentado teste que compara os dados esportivos e o conjunto canônico de eventos, sem exigir uma ordem artificial de chegada.

## Rodada 2 — após correção

Com a correção, a mesma final em `2027-06-01` falha com `CUP_RESULT_BEFORE_PHASE_MINIMUM_DATE`, sem consumir receipt nem alterar partidas/eventos; retry com a mesma chave em `2027-06-12` termina e data o título nesse dia. A fase seguinte deriva o limite da maior data efetiva entre todas as predecessoras. As datas planejadas também são verificadas.

| Comando | Resultado real |
|---|---|
| `npm test -- cup` | 3 arquivos, 34 testes aprovados |
| `npm test -- league pre-entry-sport` | 6 arquivos, 71 testes aprovados |
| `npm test -- cup-engine -t "rejects a final dated before the latest completed semifinal"` | 1 teste aprovado |
| `npm test -- cup-competition -t "enforces the league completion date|keeps final standings and canonical events stable|waits for every parallel predecessor"` | 3 testes aprovados |

Casos conferidos: ida/volta e aggregate por ID do clube; gol fora antes/depois de ET configurado e estado pendente quando ambíguo; pênaltis fora do score; byes; 67 tamanhos de chave; rota nacional e país; vagas duplicadas; grupos que ainda não podem classificar; fases e predecessoras paralelas; `phase_finishers`; isolamento entre saves/edições; IDs Unicode e clubes homônimos por ID; mutação de objetos de entrada/retorno; payload divergente e nova receipt para partida concluída; score/data inválidos; falha do callback de agenda sem consumir a receipt; datas mínimas e retry.

## Veredito e limites

**APROVADO_QA para a candidata local** após a correção. A ordem retornada pelo log segue a ordem das operações recebidas; a comparação canônica confirma os mesmos eventos, IDs, classificação, fases e campeão para ordens independentes diferentes.

Persistência distribuída, concorrência PostgreSQL, E2E e CI não foram executados nesta rodada local. Eles são gates separados e permanecem pendentes até execução nos runners descartáveis oficiais. A aprovação QA não substitui a revisão GPT-6.2 Sol.
