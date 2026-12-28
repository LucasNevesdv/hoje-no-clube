# Seleção de testes por impacto na TASK-026

Em 28/12/2026, Lucas dispensou os workflows especializados da TASK-024 para a revisão corretiva da TASK-026. A correção atua no cálculo de confrontos de copa e na seleção de participantes em memória. A validação exigida inclui regressões esportivas, CI geral e revisão independente do código publicado.

O benchmark e as provas especializadas de integridade e recuperação da TASK-024 ficam **dispensados por escopo e não executados** nesta revisão. Os três cenários opcionais da TASK-024 podem permanecer desativados na CI geral. O resultado desta entrega não mede latência do relógio, integridade financeira ou recuperação de saves.

Para próximas alterações, avaliar benchmark e integridade quando o avanço diário ou o processamento financeiro puderem ser afetados. Quando a alteração atingir recuperação de saves, avaliar a prova de integridade e recuperação. Os critérios e os workflows existentes continuam válidos para os trabalhos a que se aplicam.
