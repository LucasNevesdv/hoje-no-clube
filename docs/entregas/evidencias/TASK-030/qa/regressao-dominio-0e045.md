# Regressão independente de domínio — 0e045dd

Fonte congelada `0e045dd4a6d09d958a949e40c62be5563903a5a5`, checkout `C:/w/q30uf`, sem alterações de produto. Node v26.14.0. Quatro comandos concluíram com saída 0 em aproximadamente 4,46 s de parede, sem conexão PostgreSQL e sem estimar desempenho de C20.

| Prova | Resultado |
|---|---|
| Históricos V1/V2/V3 | 192 partidas; replay, codecs, agregado e lote exatos. SHA JSON original `885815ea59c7bafed52de0650121a4d82386e33ffd3380571834a9741bf1d6f2` |
| Relógio e participação | 262 verificações passaram, zero falhas ou pulos |
| Adulteração de timeline/efeitos | 34 passaram, zero falhas, um bloqueio epistemológico conhecido: um codec sem input não pode provar a associação externa pessoa/ocorrência |
| Replay da captura anterior à otimização | 1.000 eventos/fatos completos normalizados passaram, sem falha ou diagnóstico; inclui copas e retirada do goleiro |

Os comandos foram os harness já autorizados `task030-baseline.mjs ... verify`, `task030-adversarial.mjs`, `task030-participation.mjs` e `task030-optimization-baseline.mjs verify`. As entradas, famílias de sementes, tolerâncias e normalização admitida foram mantidas. Nenhum placar ou evento foi escolhido para substituir uma falha.

Evidências: `legacy-baseline-0e045.json`, `adversarial-0e045.json`, `participation-0e045.json` e a nova verificação em `preoptimization-v4/`, com árvore de fontes `736927fad78a6e7457b30f207d4bd2cb0d8d74155a544e05575f9414e88dcfbb`. O diff dos módulos consumidos estava vazio. Os arquivos antigos de captura e seus resultados permaneceram intactos.

Estas provas ancoram os invariantes de domínio no SHA atual. Não substituem persistência, navegador, qualificação estatística ou os limites de latência ainda pendentes em C20.
