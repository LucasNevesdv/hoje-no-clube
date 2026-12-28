# Antes da implementação da TASK-027

O `engenheiro_software` analisou a base `3231b26171b05900ff42c7af4616a8df38103d5b` em leitura. O agendador precisa receber partidas dos motores esportivos, publicar um plano por carreira e expor consultas. O avanço diário atual não é produtor dessa agenda.

| Fronteira | Contrato e efeito na TASK-027 |
| --- | --- |
| `league/league-engine.ts:160` | `LeagueEngine.matches()` mantém ID, mando, rodada e grupo. O resultado confirmado traz data efetiva e escopo. A partida agendada precisa ser associada pelo agendador ao contexto interno da carreira. |
| `cup/cup-engine.ts:297` e `cup/competition-engine.ts:225` | `CupEngine.matches()` expõe todos os confrontos materializados. A consulta atual da copa composta exibe a próxima partida jogável e omite o histórico. Uma consulta adicional de calendário pode expor o histórico sem mudar a consulta existente. |
| `competition-catalog/domain/model.ts:184` e `validate.ts:28,459` | Usar a janela esportiva e a fase declarada. A janela de transferências tem outra finalidade. Validar datas civis em UTC e calcular descanso nas duas bordas. |
| `workers/main.ts:79–83` e `shared/composition.ts` | A iteração atual processa inicialização, relógio e finanças. A nova entrada de agendamento recebe mudanças explícitas de fonte, fase ou data. Consultar o plano publicado não requer recalcular no loop diário. |
| `0012_pre_entry_alignment.sql:38` e `pre-entry-alignment-store.ts:111–119` | A tabela de pré-entrada exige data e compara o calendário guardado com a definição original. Falta contrato de revisão, data anterior e adiamento. A TASK-027 usa publicação em memória por carreira, com porta para troca de revisão. |

## Riscos e decisão de implementação

- O calendário usa chave composta de edição e partida. Mando e estado esportivo permanecem com seus produtores. Vaga de fase ainda abstrata aparece como origem pendente, sem gerar ID de confronto.
- Reserva fixa e resultado efetivo entram antes dos jogos móveis. Datas limítrofes também ocupam clube e recinto. Falha de revisão, conflito imutável e erro de publicação preservam a última agenda. Uma publicação parcial precisa revalidar componentes retidos e independentes no mesmo plano.
- A alocação usa componentes por recursos, janelas e dependências, com busca limitada. A escolha da primeira data ou da partida com menos alternativas pode perder uma solução. A matriz CAL-05 inclui um caso que exige reconsiderar uma escolha. O resultado distingue falta de solução, conflito sem prioridade definida e orçamento atingido.
- `catalog_stadiums.source_id` vem de uma ficha por clube. Esse dado, nome ou slug isolado não comprova equivalência física. O planejador exige vínculo explícito e informa pendência quando falta identidade. A agenda diária usa a data inteira para os recursos, compatível com as fontes atuais.
- Na fonte de 992 partidas, o engenheiro encontrou zero conflitos por clube e data, zero jogos fora da janela de fase e intervalo mínimo de três dias. A prova do produto pode usar recintos explicitamente sintéticos por mandante e dois dias livres no fixture, mantendo a fonte original. A comparação deve conferir todas as tuplas e atribuir eventual conflito à fonte ou à projeção conforme a reprodução.

A recomendação foi produzida sem editar produto, utilizar PostgreSQL local ou repetir verificações especializadas da TASK-024.
