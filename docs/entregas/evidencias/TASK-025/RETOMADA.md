# TASK-025 · ponto de retomada

Base `a16fd12fd6116a84f758d5724ebb4d0d4d094f84`. A [liberação técnica da TASK-024](../../../decisoes/2026-12-27-task024-liberacao-tecnica.md) autoriza esta task. O checkout de implementação no PC 2 é `C:\FUTEBAS-SOL`.

Primeiro parecer **CORRIGIR** para `9eb48f5`. A corretiva `df0de65f805661829eb17d819887d630369c0e19` preserva a lista publicada mesmo com turnos intercalados e resolve o título pelo grafo de transições. Estágio final: PRONTA_PARA_REVISAO. O Sol aprovou tecnicamente este SHA após repetir seus contraexemplos e o ensaio oficial no Chromium. Aceite pessoal de Lucas aberto e nenhum achado bloqueante pendente. [Parecer final](revisao-sol/rodada-2/parecer.md)

Para retomar, confira `git ls-remote origin refs/heads/homologação`, os três workflows e o parecer mais recente. A suíte local passou 65/65 testes de liga e 71/71 com os testes de pré-entrada. A TASK-026 está fora desta execução. [CI](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52053123338) · [Chromium](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52053145994) · [Integridade](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52053133409)
