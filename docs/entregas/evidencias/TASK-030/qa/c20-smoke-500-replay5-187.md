# C20 — smoke 500, caso 5, mesma seedSample 2

**Concluiu funcionalmente, mas o limite permanece bloqueado:** execute→done **3.560,475 ms**, frente a 1.500 ms. Saída0. Este é diagnóstico sintético IPC com persistência real de saúde/disciplina em alvo QA separado; não é clique de navegador/API/financeiro nem publicação oficial da TASK-032.

Fonte congelada `1871dc16a1d27f05793ca915de245f847691d427`, checkout LF `C:/w/q30uf-93`, sem `.env`, Node 26.14.0/PostgreSQL 18.7. `Confirm-Targets` aprovou QA 55478, system identifier 7725132425213907052 e 93 migrations. O SHA/diff/fontes consumidas foram iguais antes/depois; diff vazio. CPU reservada para uma medição deste caso, sem build/suite concorrente informado. Não há cinco repetições nem prova estatística de ganho/regressão de latência.

## Corpus e integridade

O caso 5 criou somente um novo destino QA. Conservou source 2 e finance 2, data inicial 29/07/2027, revisão58, mesmos IDs de fixtures/attempts, seedSample 2 e 500 confrontos. O preflight registrou 78.405 identidades e contratos/saúde/disciplinas compatíveis, origens próprias e nove escopos na allowlist. Nenhum destino consumido foi reutilizado; nenhuma seed foi descartada/trocada.

Fatos, bytes e estados finais coincidiram exatamente com a baseline2: digest esportivo `8fc7740abe6afb45be6d1a3cbde6a63967c2d3f56d58e01b1b079516f9a6906b`, 1.342.823 bytes. Saúde11.000, disciplina 1.459 e 500 origens conservaram os três hashes da referência. Antes de done, o harness conferiu COMMIT/releitura essencial de saúde/disciplinas, revisão58→59,500 origens/eventos/outbox e um recibo. Auditoria integral passou antes de release, com500 payloads e verificação dos estados não afetados. As oito carreiras anteriores permaneceram idênticas no inventário; fonte e finanças não receberam efeitos.

## Tempos e custo observado

| Parcela | Tempo |
| --- | ---: |
| Spawn até done | 4.080,971 ms |
| Execute até done | 3.560,475 ms |
| Preparação da fonte, 17 consultas | 748,589 ms |
| Efeitos: leitura/conversão | 193,982 ms |
| Efeitos: construção | 99,766 ms |
| Efeitos: escrita, sem COMMIT | 1.115,772 ms |
| COMMIT | 82,681 ms |
| Releitura essencial | 165,201 ms |
| Total do adapter de efeitos | 1.747,029 ms |
| Auditoria após mark de usabilidade | 244,852 ms |

O adapter registrou 31 consultas,27,407 ms de instrumentação de bytes e 100,426 ms de validação prévia. A normalização canônica levou 93,366 ms. Os 135,924 ms de hashes QA do snapshot preparado ficaram na auditoria após o mark, conforme política prospectiva autorizada; nenhuma leitura essencial, validação sob lock, escrita ou COMMIT foi retirada do relógio. A auditoria ainda invalida o ensaio se falhar.

No caminho real93, o INSERT de saúde levou 327,048 ms; a leitura de identidades 204,819 ms; a leitura contratual 176,212 ms; a escrita das origens 124,568 ms. Tempos SQL são elapsed de cliente, com serialização/parse/transporte, não tempos exclusivos de CPU do servidor. O COMMIT 82,681 ms foi preservado, sem rerun para substituí-lo. WAL 12.319.096 bytes; pico RSS 648.445.952 bytes. Nove blocos tiveram witness; zero fallback/replay.

O replay 4 anterior marcou 3.332,120 ms. Este ensaio único marcou 3.560,475 ms; portanto não demonstrou melhora do tempo total. A queda isolada do INSERT de saúde frente ao replay 4 não autoriza transferir o ganho TEMP ou ignorar as demais fases. É necessária investigação/qualificação do caminho completo antes de ampliar a matriz C20.

## Evidências

- [Resultado completo](c20-smoke-500-replay5-187.json), [proveniência/entrada](c20-smoke-500-replay5-187.json.input.json) e [comando/saída](c20-smoke-500-replay5-187-command.json).
- [Preflight](c20-replay5-preflight.json), [nove escopos antes](c20-replay5-before.json) e [depois](c20-replay5-after.json).
- [Aplicação93 e preservação](migration0093/README.md).

Não foram executados neste passo: novo alvo 6, repetição deste alvo consumido, 1.663 jogos, frio/quente, matriz de cinco repetições, browser/API ou suítes024. Credenciais e logs completos permanecem privados. Sem aceite 030.
