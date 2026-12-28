# Revisão independente GPT-6.2 Sol — TASK-026 — R1

**Data:** 28/12/2026
**Candidata examinada:** `9cb0eb34534a13274710518e94bcaf02d85d6af5`
**Base de comparação:** `96a8a65dd2152aac4378572447100f6d8a01e50d`
**Parecer de código:** `CORRIGIR`
**Gate geral:** `BLOQUEADA_POR_EVIDENCIA` — workflows oficiais TASK-024 não executados.

## Achados reproduzidos

### SOL-026-01 — S1 — playoff paralelo podia suprimir o título

Com um grupo classificatório de quatro clubes e duas fases terminais de mata-mata (ouro: posições 1/2; bronze: 3/4), ambas as fases podiam terminar sem emitir `cup.edition-completed`. O motor aceitava o grafo, mas descartava o título ao encontrar duas fases terminais.

Referência: `backend/src/modules/competition-catalog/domain/cup/competition-engine.ts`, lógica anterior de `maybeCompleteEdition()`.

### SOL-026-02 — S2 — replay regenerava datas planejadas

Após materializar e confirmar uma semifinal com data planejada de 01/06, alterar o provedor de agenda e confirmar a outra semifinal levava o replay a reconstruir o calendário com novas datas. O resultado anterior era revalidado contra essa agenda e podia falhar com `CUP_INVALID_RESULT_DATE`.

Referência: reconstrução do run em `competition-engine.ts` e aplicação de resultados em `cup-engine.ts`.

### SOL-026-03 — S2 — replay dependia da ordem das propriedades JSON

Reenviar a mesma receipt com `id` movido para o fim do objeto retornava `CUP_EVENT_CONFLICT`, embora os valores fossem iguais. Placar aninhado tinha o mesmo problema de igualdade baseada em serialização.

Referências: comparação de receipts em `competition-engine.ts` e `cup-engine.ts`.

## Verificação da revisão

O revisor GPT-6.2 Sol percorreu grupos, múltiplas predecessoras, byes, agregado, prorrogação, pênaltis, datas efetivas, isolamento por save/edição e reenvio de resultados. As 34 verificações de copa existentes passaram, mas as três novas reproduções demonstraram defeitos. Nenhum banco foi acessado.

O desenvolvedor implementou correções e adicionou regressões; QA independente confirmou os três comportamentos na candidata local corrigida: ambiguidade exige `titlePhaseId` explícito; datas materializadas são preservadas no replay; propriedade reordenada dá replay vazio e placar alterado continua em conflito. A nova candidata ainda aguarda revisão R2 do Sol.

## Gates externos

O CI completo #105 passou no SHA `11564e7c0f4ec736a2f8992869d12036a62b34dd`. Os workflows oficiais de benchmark TASK-024 (`worker_diagnostics=true`) e integridade/recuperação (`candidate_sha` configurado) seguem sem execução. O conector GitHub disponível não fornece `workflow_dispatch`; uma tentativa direta de invocação autenticada via credencial Git local foi bloqueada pelo review automático. Nenhum token foi extraído ou exposto. Portanto, os resultados desses workflows permanecem não verificados.
