# TASK-028 · escopo de consulta e proteção do relógio

Em 28/12/2026, Lucas aprovou pessoalmente a TASK-027 R4 publicada em `ee22c4df53875dff987e08fb8ba3a6cb7cd704d5` e autorizou a implementação integral da TASK-028 no PC T. [Registro do aceite](2026-12-28-aceite-task-027-r4.md)

A ficha original menciona `apps/web/src/features/calendar/` e `apps/web/src/features/competitions/`. No repositório atual, as áreas correspondentes são `frontend/src/features/calendar/` e `frontend/src/features/competitions/`. Os pontos transversais autorizados são os mínimos para ligar a central, a navegação, os escudos e as consultas autenticadas com a composição real de API e Chromium.

A tarefa entrega leitura autenticada da data e agenda efetivas da carreira, classificação ou chave, exploração de torneios e ficha factual de partida. Os dados vêm do catálogo da carreira, das edições conhecidas e da agenda publicada. A cobertura de uma competição depende dos dados da edição e deve aparecer explicitamente na interface. Datas, placares, resultados e vínculos continuam sob responsabilidade das funcionalidades que os registram.

O ensaio de desempenho compara fluxos equivalentes da R4 e da candidata no PC T. Mede o backend até o commit e a interface até ficar utilizável. Mantém teto de 1,5 s no dia comum e 5 s no fechamento financeiro, com a virada civil separada, sem disparar os workflows especializados da TASK-024. As comparações usam carreiras descartáveis e a mesma projeção. [Base R4](../entregas/evidencias/TASK-027/r4/desempenho.md)
