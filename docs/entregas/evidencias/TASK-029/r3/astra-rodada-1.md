# TASK-029 R3 · GPT-6.3 Astra, primeira rodada

O revisor independente GPT-6.3 Astra auditou `3bdf5338778d6ad51eccd8cab6710d37cd51f379` em checkout limpo no PC T e confirmou o SHA em `origin/homologação`. Comparou com `ae00d0d18262f18439fb0071159b865ccbf87d72`. O parecer bloqueou a candidata pelos quatro casos abaixo, todos reproduzidos até a consolidação.

| Identificação | Severidade | Reprodução independente |
| --- | --- | --- |
| R3-B-ASTRA-01 | S1 | Em copas com disputa de pênaltis, substituir o terceiro cobrador pelo primeiro passou com a escalação congelada. Sementes V2 `38004` e V1 `38001`. A repetição ocorreu antes do primeiro ciclo completo de sete atletas. |
| R3-B-ASTRA-02 | S2 | A primeira posse da partida foi alterada de `restart` para `retained` e aceita com contexto em V1 e V2. |
| R3-B-ASTRA-03 | S1 | V2, copa com pênaltis, semente `40006`. Alterar `decision.regulation.homeGoals` para 99 sem contexto aceitou decisão declarada de 99 × 0 seguida de pênaltis de 6 × 5. |
| R3-B-ASTRA-04 | S2 | V2, semente `43000`, sem mudanças de escalação. Alterar o goleiro de um chute para um passador ativo criou três chutes consecutivos com goleiros `alfa-s0`, `alfa-s7`, `alfa-s0`. A leitura sem contexto aceitou a troca sem ato esportivo correspondente. |

O Astra executou `npm test -- backend/tests/unit/match-simulation --disableConsoleIntercept`, com 83 testes aprovados. Os quatro casos vieram de três sondas externas com `node --import tsx`, separadas dos testes existentes. Quatro saídas consecutivas por lado mantiveram sete ativos e o goleiro recomposto em V2. O replay V1 em memória coincidiu com a referência.

Nos controles do revisor, 256 sementes independentes por cenário deram 256 → 11 partidas de dois dígitos no teste 85 × 35. Real Madrid × Real Madrid Castilla passou de nove para zero. Os controles equilibrados, de mando e de estilos com formações diferentes mantiveram os totais entre versões. O revisor examinou a sensibilidade, a seleção local e o preparo agrupado por conta e save. A revisão focada desta rodada não repetiu o benchmark mundial, a recuperação dos recibos em PostgreSQL ou a bateria especializada da TASK-024.
