# Preparação oficial — observação de engenharia

Diagnóstico somente leitura, durante a preparação única no cluster QA5435. Não é medição de uso do financeiro nem conclusão causal sobre lentidão.

O `INSERT … SELECT` de `postgres-world-base-preparation.ts` usa Hash Join sobre aproximadamente78mil ocorrências. A migration0015 define dois índices de destino e três FKs; jogadores/clubes são referenciados por chaves primárias compostas, e a FK da versão é inicialmente diferida. O diagnóstico registra apenas triggers internos `RI_FKey_check_*`. Os triggers de invalidação da0022 pertencem às entradas e não são disparados por esse INSERT.

O plano do SELECT omite a manutenção dos índices e as verificações de FK por linha. Esse trabalho existe, mas os arquivos/planos não demonstram O(n²). Plano interno ruim das verificações, armazenamento/WAL e pressão de CPU continuam hipóteses. Ausência de wait em amostras não identifica qual custo domina.

O crescimento físico de heap/índices entre coletas comprova progresso, não percentual, linhas restantes ou prazo. Estatísticas acumuladas durante uma transação ainda aberta não fornecem contador confiável do INSERT. Não foi encontrada evidência para editar triggers/índices, abortar ou reiniciar a preparação nesta revisão. O engenheiro não acessou banco ou alterou produto; a observação usa os artefatos coletados pelo QA, e o coordenador transcreveu a síntese.

Artefatos: `qa-preparation-select-plan.json`, `qa-preparation-stat-counters.json` e demais observações QA. O custo final, quando concluído, deve ser registrado separadamente das consultas oficiais e excluído dos tempos de abertura/financeiro.
