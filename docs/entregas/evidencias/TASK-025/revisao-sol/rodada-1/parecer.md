# Parecer independente da TASK-025 — rodada 1

**CORRIGIR.** Base a16fd12fd6116a84f758d5724ebb4d0d4d094f84 e candidata 9eb48f5abffa2c2003d45d14fd142aae56b93b1b. A candidata correspondia à referência remota de homologação durante a conferência. Revisor instanciado pelo coordenador com o ID de modelo gpt-6.2-sol.

## Achados

- **[S1] Evento final pode atribuir campeão a grupo que só classifica** — league-engine.ts, construtor e complete, linhas 134–138 e 231–233 — reproduzido. Use uma edição classificatória com grupo único A/B e sem designação de título. Após A 2×1 B, o evento de edição traz championClubId A. O contrato precisa permitir conclusão classificatória sem campeão. Para edição de múltiplas fases, a ordem do array também interfere: declarar explicitamente o grupo final numa edição que enumera a fase final antes da classificatória resulta em LEAGUE_INVALID_TITLE_GROUP. A ordem do array não é definida pelo validador das transições oficiais. Exigir decisão de título declarada, preservar conclusão sem campeão quando cabível e testar permutações da configuração.
- **[S1] Calendário oficial de ida e volta pode ser recusado pelo motor** — fixtures.ts, validatePublished, linhas 65–81 — reproduzido. Com dois clubes e dois jogos localizados, passe o calendário oficial A em casa em ambos os jogos, nas rodadas 1 e 2, sem regra de inversão. prepareSchedule preserva ambos os jogos e seus IDs. LeagueEngine recusa LEAGUE_RETURN_HOME_NOT_REVERSED mesmo quando o consumidor acrescenta leg. O contrato ScheduledMatch também não fornece leg. Isso impede classificação e conclusão a partir de calendário aceito na pré-entrada. Aceitar o formato legado e aplicar mandos e turnos segundo o calendário autorizado, com teste direto prepareSchedule → LeagueEngine.

## Matriz da candidata

| Critério | Resultado | Evidência |
|---|---|---|
| SHA remoto, base e escopo | PASSOU | git ls-remote, diff de 14 arquivos e git diff --check vazio |
| A por rodada, 3/1/0 e 2/1/0 | PASSOU | oraculo.mts, totais manuais e oráculo por clube |
| B de três e dois empatados | PASSOU | oraculo.mts, B/A/C pelos critérios propostos e inversão do primeiro troféu na variante de quatro |
| Replay, duplicação, atomicidade e identidades | PASSOU | oraculo.mts, ordem reversa e competição pela mesma partida na mesma instância; 60 testes focados |
| Fixture adiada, junho/dezembro e cartões ausentes | PASSOU | oraculo.mts, manutenção da pendência, data efetiva e critérios com/sem cartão |
| Grupos paralelos, isolamentos e escala 5/18/20 | PASSOU | npm test -- league no checkout separado, incluindo 380 jogos e grupos adjacentes |
| Evento de título e calendário oficial geral | FALHOU | Dois contraexemplos reproduzidos |
| Regressão oficial de Chromium desktop e paisagem | NÃO VERIFICADO | C5 e integridade ainda em execução na verificação inicial |
| Suíte/CI final e pulos | NÃO VERIFICADO | CI geral ainda em execução na verificação inicial |

Checkout destacado em C:\FS25, Node v24.16.0, npm ci local e 60/60 testes de liga passando em 1,73 s. CI usa Node v26.14.0. O script e as saídas desta revisão estão em C:\FS25-PROVAS. Os cenários em memória não testam consistência entre processos; o motor entrega idempotência dentro de uma instância e seu futuro consumidor detém a garantia durável. Nenhum banco ou save local foi acessado. Sem edição de produto, commit, push ou aceite por Lucas.

- [CI geral](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52052795334)
- [C5 oficial](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52052818647)
- [Integridade oficial](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52052822325)
