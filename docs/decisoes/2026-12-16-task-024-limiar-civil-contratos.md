# TASK-024 — convenção civil para os últimos seis meses de contrato

**Data:** 16/12/2026. **Estado:** decisão técnica de implementação da TASK-024; não representa aceite de Lucas.

O vínculo é vigente no intervalo civil `[startsOn, endsOn)`. Para um fim efetivo conhecido, o primeiro dia dos últimos seis meses é `shiftCalendarMonths(endsOn, -6)`, com ajuste para o último dia quando o mês de destino não tiver o mesmo dia. Alerta de vencimento e indicador `withinSixMonths` usam esse único limiar e exigem `worldDate < endsOn`. A elegibilidade temporal para pré-contrato acrescenta a condição independente de idade mínima de 24 anos completos; a negociação continua fora da TASK-024.

Um vínculo com `startsOn` futuro não está ativo e não gera alerta ou elegibilidade antes do início. Se `startsOn` vier após o limiar matemático, a data de ativação do alerta e o próximo marco da agenda são `startsOn` (`max(startsOn, limiar)`). O campo de referência temporal do alerta registra essa ativação efetiva; o cálculo dos seis meses permanece ancorado em `endsOn`.

Exemplos de borda: fim em 31/08/2027 tem limiar em 28/02/2027; fim em 31/08/2028 tem limiar em 29/02/2028. Em ambos, o prazo exibido no limiar é seis meses civis. Na véspera, ainda não há alerta nem elegibilidade por prazo. Para evitar divergência entre texto e indicador, a decomposição de meses e dias restantes deve usar o mesmo fim efetivo como âncora.

O QA reproduziu a divergência no primeiro draft: o worker usava a subtração com ajuste de fim de mês, enquanto `contractRemaining` comparava o fim com a soma de seis meses à data atual. Essas operações não são inversas nos meses curtos. O parecer do `engenheiro_software` recomendou a convenção acima, e a correção/retorno do QA ficam registrados na entrega da TASK-024. Esta decisão não modifica regras de contratação além do critério temporal pedido.
