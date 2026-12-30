# C20 — primeiro diagnóstico funcional completo com 500 jogos

**Resultado funcional confirmado; desempenho ainda não qualificado.** Uma execução isolada de 500 jogos na amostra 2 terminou com commit e releitura reconciliada. Não houve descarte, repetição ou troca de sementes. O alvo da amostra 1, cuja releitura havia falhado, permaneceu preservado.

Fonte publicada: `f9ce7fe9c45e3be9546d2e35111285e5725315fc`, checkout `C:/w/q30uf`, sem `.env`, dependências por junction. As fontes consumidas e o diff QA foram registrados antes e depois; os hashes coincidiram. Os JSON completos estão em `c20-smoke-500-sample2.json` e `c20-smoke-500-sample2.json.input.json`.

O PostgreSQL real 18.7 usa exclusivamente o cluster QA novo `127.0.0.1:55478`, identificador `7725132425213907052`; o guard confirmou papéis, owner, marcador, diretório e todas as 91 migrations LF. O catálogo oficial contém 3.326 clubes e 78.405 atletas. A massa desta execução usa 1.000 clubes e os IDs reais de ocorrência e pessoa, antes do congelamento. Os três escopos distintos são fonte esportiva somente leitura, carreira financeira e alvo QA dos efeitos. O alvo começou sem efeitos, na revisão 58, em 29/07; os efeitos são de 30/07. A origem contratual conserva sua referência própria em cada carreira, com datas, tipos e intervalos equivalentes.

Janela de CPU exclusiva concedida pelo coordenador, sem outra bateria pesada. Método: uma única medição, quatro workers do motor, blocos de 64, saída agregada para o mundo e política de detalhe do gestor preservada. O cálculo e toda leitura, aplicação, commit e releitura dos efeitos estão dentro do cronômetro do runner. Este diagnóstico **não inclui navegador, clique real ou avanço financeiro pela API**.

| Medida | Tempo |
|---|---:|
| Solicitação IPC até resultado | 5.763,42 ms |
| Criação do processo até resultado | 6.216,94 ms |
| Preparação da fonte | 921,71 ms |
| Leitura e validação inicial dos efeitos | 1.425,92 ms |
| Construção das consequências | 158,27 ms |
| Escrita dos efeitos até antes do commit | 1.414,89 ms |
| COMMIT dos efeitos | 2,53 ms |
| Releitura e reconciliação dos efeitos | 778,60 ms |
| Total do adapter de efeitos | 3.781,20 ms |

Os tempos das fases não devem ser somados como uma decomposição exata do relógio total: há preparação paralela dos workers e custos auxiliares explicitados no JSON. O total bruto inclui 90,50 ms medidos para contar bytes e 198,99 ms de validação inicial QA. Esses custos não foram subtraídos para declarar cumprimento de limite. A medida é uma observação, sem intervalo ou inferência de percentis.

| Fase SQL dos efeitos | Consultas | Linhas devolvidas | Bytes da resposta JSON | Tempo da chamada |
|---|---:|---:|---:|---:|
| Leitura inicial de fonte e alvo | 20 | 96.642 | 27.190.178 | 809,50 ms |
| Revisão antes da escrita | 1 | 1 | 19 | 0,69 ms |
| Escrita e validação transacional | 20 | 35.683 | 11.054.687 | 1.166,21 ms |
| COMMIT | 1 | 0 | 2 | 2,53 ms |
| Releitura | 11 | 60.781 | 16.186.149 | 542,23 ms |

São 53 chamadas SQL no adapter. Os bytes medidos são a serialização JSON dos argumentos e linhas pelo observador QA, **não bytes físicos do protocolo PostgreSQL**. O WAL da passagem inteira do runner foi de 12.440.672 bytes. Cada consulta tem fase, template sem valores, linhas, bytes e tempo no JSON.

Custos observados que exigem investigação: quatro consultas de contratos devolvem 23.639 linhas e 8.811.302 bytes cada, levando de 202,91 ms a 226,01 ms; o INSERT dos 11.000 estados físicos levou 454,78 ms. A fonte preparada e a validação sob lock ainda são integrais. Nenhuma otimização do harness ou do produto foi feita antes deste número; uma alteração posterior precisa preservar esses controles e comparar uma massa declarada equivalente.

Persistência confirmada: 11.000 estados físicos, 1.459 estados disciplinares, 500 lotes e um recibo; revisão 58 → 59. A releitura dos estados avaliados em 30/07, com data mundial ainda 29/07, passou após a correção do leitor contratual. `c20-smoke-500-sample2-inventory.json` registra os seis escopos conhecidos: fontes e financeiras mantiveram suas revisões e zero efeitos; os dois alvos consumidos ficaram preservados. A projeção auxiliar foi liberada, sem resíduos publicados.

Parecer: a falha de releitura foi corrigida e validada nesta massa real. C20 continua bloqueado para conclusão: faltam os relógios completos de navegador/API/financeiro, cinco repetições críticas, 1.663 jogos, frio/quente e transições de recuperação/suspensões devidas. Este diagnóstico não demonstra publicação ou atomicidade oficial da TASK-032 e não aprova os limites de 1.500 ms ou 5.000 ms.
