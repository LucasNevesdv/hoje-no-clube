# TASK-024 — modelo temporal e contrato de processamento

**Estado:** descrição do patch em revisão em 16/12/2026. Resultados de execução e limites constam no [relatório](../../TASK-024.md), na [matriz de QA](matriz-qa.md) e no parecer final do revisor quando emitido.

## Fontes e fronteiras

`saves.world_date` e `save_worlds.world_date` representam a última data civil **confirmada** da carreira. `save_world_advance_jobs.cursor_date` acompanha essa data no job; `processing_date` identifica a data seguinte enquanto os efeitos são processados. Um job possui origem e alvo imutáveis, chave de pedido, revisão pedida, status, cursor, lease e contagem de passos. O índice parcial permite no máximo um job ativo por save. A chave de idempotência e o recibo de comando devolvem o mesmo pedido após perda de resposta; uma chave nova para o mesmo save ativo encontra conflito. O frontend conserva a chave e a revisão do pedido ainda sem resposta confirmada mesmo se o polling observar uma revisão posterior, permitindo replay da **mesma** operação.

O servidor calcula o próximo compromisso entre partida agendada do clube, obrigação persistida, receita TV/patrocínio ainda não materializada, competência salarial de termos efetivos de jogadores/funcionários e limiar contratual. A projeção de receita chama o mesmo `generateRecurringInputs` do worker para um clube e até o mesmo mês do ano seguinte; a de salários chama `salaryForCompetence` a partir dos termos persistidos, inclusive início arbitrariamente futuro e pró-rata. Essas consultas não criam obrigação. Sem compromisso, a API declara ausência; o usuário não pode escolher arbitrariamente uma data futura. O destino livre existe apenas no método de ensaio controlado, sem rota HTTP. Partida agendada exige parada manual e não recebe placar, resultado ou efeito esportivo fictício nesta task.

## Passo durável

```mermaid
flowchart TD
    A[POST Continuar com revisão e chave] --> B[Recibo idempotente e job por save]
    B --> C[Worker reivindica job com lease]
    C --> C1[Drena geração e vencimentos da data confirmada atual]
    C1 --> D[Lock do save, revalida trabalho/partida e persiste processing_date]
    D --> E[Gerador financeiro recorrente na data em processamento]
    E --> F[Liquidador de obrigações nessa data]
    F --> G[Transação: confirma duas datas, revisão, alertas, evento e cursor]
    G --> H{Partida ou alvo?}
    H -- Partida --> I[manual_stop]
    H -- Alvo --> J[completed]
    H -- Próximo dia --> C
```

Cada chamada `runStep` executa um lote financeiro limitado ou uma transição de dia; não mantém uma transação aberta entre chamadas. Antes de iniciar o próximo dia, também drena vencimentos da **data já confirmada** e revalida sob lock que não surgiu trabalho devido no intervalo. Essa etapa foi acrescentada após um teste PostgreSQL reproduzir liquidação de vencimento 01/01 somente em 02/01. Recorrência e liquidação reutilizam obrigações, chaves de origem, conciliação e workers das TASK-020–023, com data efetiva explícita do `processing_date` para o dia novo. A falta de caixa conserva a política existente de inadimplência e não impede eternamente o relógio. O checkpoint de dia confirma `saves` e `save_worlds`, revisão, `world.date-advanced`, alerta contratual e cursor na **mesma transação**. Um erro antes desse commit não publica a nova data. A retomada disputa o lease expirado e reutiliza recibos/origens para evitar efeitos duplicados.

O worker independente de finanças não deve competir pela carreira enquanto houver `processing_date` ativo, inclusive em estado de diagnóstico. Leituras de elenco, táticas, finanças e recuperação devem observar a condição de processamento no mesmo snapshot/lock que usam para os dados; a lista de carreiras não apresenta caixa parcialmente atualizado. O QA mantém um ensaio específico de checkpoint financeiro para comprovar essa proteção durante falha e retomada; inspeção do código não substitui esse ensaio.

## Ordem e calendário

As datas são civis `YYYY-MM-DD` no backend. Para cada dia, a precedência implementada é: geração financeira recorrente, vencimentos/liquidação, estado contratual/alertas e, então, parada no compromisso manual. Identidades de origem e desempate estável das obrigações pertencem ao mecanismo financeiro já existente; partidas são consultadas em ordem `(match_date, match_id)`. Um compromisso inserido durante o job deve ser revalidado antes de ultrapassá-lo. Nenhuma fase esportiva futura é simulada.

O vínculo é ativo em `[startsOn, endsOn)`; antes do início, a API informa estado `future` e não concede elegibilidade temporal. A origem imutável da carreira ancora os prazos iniciais, sem recalculá-los a partir do relógio do PC. A [convenção dos seis meses](../../../decisoes/2026-12-16-task-024-limiar-civil-contratos.md) usa `shiftCalendarMonths(endsOn,-6)` para prazo, alerta e elegibilidade temporal. Quando o contrato começa depois desse limiar, o primeiro dia possível do alerta e sua data de ativação são `startsOn`. O alerta independe da idade; pré-contrato exige 24 anos completos e não implementa negociação. A identidade `(save, occurrence_id, term_key)` distingue homônimos e renovações. Alertas de termos vencidos ou substituídos ficam históricos e inativos. A leitura de páginas não gera alertas.

Se uma carreira começa já dentro da janela de seis meses e não possui outro compromisso futuro, `GET` apenas informa que existe uma ação contratual corrente. O `POST` idempotente de Continuar registra o alerta do dia confirmado, o evento e o recibo em transação, sem criar job nem mover a data. Uma resposta perdida dessa ação também é recuperada pela chave e revisão originais. A leitura nunca escreve alertas.

## Rotas, cópia e extensão

- `GET /saves/:saveId/world-time` devolve data/revisão confirmadas, próxima partida/compromisso, último job e alertas ativos; requer acesso autenticado ao save e envia `Cache-Control: no-store`.
- `POST /saves/:saveId/world-time/continue` requer `Idempotency-Key` e `{ "expectedRevision": "<inteiro>" }`; devolve `202` com job, `200` para alerta corrente síncrono ou ausência de compromisso e `409` para revisão alterada, trabalho concorrente ou partida pendente. Não há endpoint público para alvo arbitrário.
- Uma cópia de recuperação não é criada durante job com data parcial. Após conclusão, inclui os alertas históricos pertinentes e a data confirmada, sem transplantar um job executável; saves legados sem job permanecem legíveis.

As TASK-025–029 poderão fornecer produtores de compromissos e efeitos esportivos por identidade estável, data e precedência explícita, sem reimplementar a camada financeira. Qualquer cadeia de novos eventos do mesmo dia precisará conjunto de identidades já visitadas e limite finito por checkpoint, com estado `diagnostic` em ciclo; nenhum produtor esportivo recursivo existe nesta entrega. O QA de 15 carreiras em 15 países, quatro temporadas completas e entrada na quinta permanece obrigação da TASK-075.
