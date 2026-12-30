# TASK-029 R4 — Qualificação do gravador em 3ed9200

No PC T, o commit `3ed9200adbc0c3209fab4365c010afdfee93d9f6` completou 69 cliques de qualificação no Chromium, com zero HTTP 5xx. O relógio começou no clique e terminou com data, caixa e comando disponíveis, incluindo commit e releitura da projeção esportiva nos cenários combinados. Os avanços usaram o fluxo normal da carreira. A agenda esportiva oficial foi lida em modo somente leitura e os resultados paralelos foram publicados no PostgreSQL isolado de QA. As carreiras de teste eram novas, a projeção salarial estava atual e as três estatísticas da 0088 haviam sido verificadas na mesma 55458. [Prova da época e das estatísticas](../0088-qa/epoch-rebuild-55458.json)

## Relógios do mesmo commit

| Cenário | Mínimo / mediana / máximo em ms | Acima do teto |
| --- | ---: | ---: |
| Fechamento e dez jogos oficiais da IA, série 2+3 | 990,1 / 1.163,2 / 1.275,3 | 0/5 acima de 1.500 |
| Dia comum com 500 partidas sintéticas | 331,1 / 390,0 / 721,9 | 0/5 acima de 1.500 |
| Fechamento e 500 partidas sintéticas | 1.150,5 / 1.171,7 / 1.298,5 | 0/5 acima de 1.500 |
| Dia frio com 1.663 partidas sintéticas | 1.380,5 | 0/1 acima de 1.500 |
| Fechamento anual sem jogos | 867,1 / 943,1 / 1.094,9 | 0/5 acima de 5.000 |
| Fechamento cruzado sem jogos | 874,4 / 989,7 / 1.277,4 | 0/5 acima de 5.000 |
| Fechamento de agosto sem jogos, com julho já liquidado | 1.523,3 | 0/1 acima de 5.000 |

Os dois primeiros fechamentos frios de julho iniciaram processos esportivos independentes durante os cliques e levaram 1.164,8 e 1.144,8 ms. A margem mínima na série de julho foi de 224,7 ms. Nos 1.663 jogos, a releitura confirmou o mesmo digest das provas anteriores e a margem até 1.500 ms foi de 119,5 ms.

[Julho 2+3 e tempos de rede](julho-2mais3.json) · [Dia frio de 1.663](frio1663.json) · [Estresse de 500](pop500.json) · [Anual](anual.json) · [Cruzado isolado](cruzado.json) · [Agosto A+B](agosto-ab.json)

## Escrita, diagnóstico e integridade

No primeiro fechamento frio de julho com a mesma semente, o SQL dos lançamentos da IA levou 437,6 ms em `b786833` e 183,2 ms em `3ed9200`. Os totais do clique foram 1.548,3 e 1.164,8 ms. O segundo frio da candidata levou 165,3 ms nessa escrita. O maior valor de SQL dos lançamentos na série atual foi 290,3 ms em uma passagem aquecida. A comparação preserva as medidas por passagem, incluindo as que subiram, e a preparação quente ou fria de cada processo.

O Chromium leu o Resource Timing depois do relógio. Nos cinco fechamentos, o POST `/world-time/continue` durou de 19,9 a 22,1 ms. Houve de nove a onze GET `/world-time` por clique, com respostas de 13,2 a 27,0 ms. O artefato retém o começo relativo ao clique e a duração em milissegundos. O diagnóstico separado em `b786833` usou o profiler e ficou com 1.334,9 ms, leitura de contratos de 24,5 ms e pré-agregação de 74,0 ms. [Tempos por fase e rede](julho-2mais3.json) · [Diagnóstico com profiler](diagnostico-b786-profiler.json)

As cinco carreiras de julho tinham fatos financeiros, conteúdo e ordem de 637 recibos, 497 eventos e 3.326 aberturas iguais aos controles. Anual, cruzado isolado e estresse de 500 conferiram os oráculos contra as capturas já realizadas em R3 e f145. O estresse avançou também o dia intermediário e manteve a carga de 500 nas duas datas avaliadas com as mesmas sementes. Os resultados esportivos dessas datas coincidiram com f145. A recarga após virar o mês manteve os dados visíveis nas coortes.

No controle de agosto, duas carreiras equivalentes foram preparadas com julho já materializado. A leitura inicial confirmou 40 obrigações, 3.325 lançamentos agregados, 637 recibos e saldos iguais. O fechamento isolado levou 1.508,2 ms em `b786833` e 1.523,3 ms em `3ed9200`. Os estados finais coincidiram em 80 obrigações, 6.650 lançamentos, 1.274 recibos, 994 eventos e 3.326 aberturas. Os seis cliques do par A+B tiveram zero HTTP 5xx. [Oráculos e relógios de agosto](agosto-ab.json)

## Reprodução

Use o checkout limpo `3ed9200adbc0c3209fab4365c010afdfee93d9f6`, com Node 26.14.0, dependências instaladas e Chromium. As provas de relógio dependem da QA 55458 com época e estatísticas verificadas, da projeção QA 55450 e da fonte oficial de agenda no manifesto privado do R4. O controle de agosto também usa o checkout exato `b786833` para o braço A. Copie os arquivos de reprodução para a pasta privada `C:/w/t029r4-runs` sem o sufixo `.txt`, preservando as credenciais e manifestos no contexto local. Reserve a CPU durante a série.

```powershell
$qa = 'C:/w/t029r4-runs'
$tree = 'C:/w/r4p3ed'
$sha = '3ed9200adbc0c3209fab4365c010afdfee93d9f6'
& "$qa/payroll-two-cold-comparison.ps1" -Tree $tree -Sha $sha -ResourceTiming
& "$qa/payroll-3ed-frio1663.ps1"
& "$qa/payroll-advanced-control.ps1"
& "$qa/payroll-3ed-final-controls.ps1"
```

Os quatro comandos geram os respectivos JSONs sanitizados no diretório privado e deixam apenas carreiras e projeções sintéticas nos clusters QA. O resumo dos dois processos frios é produzido por `payroll-two-cold-summary.mjs`, executado a partir do checkout que contém a evidência de referência da 0088. Ele confere as sementes, os digests e os oráculos antes de escrever o comparativo.

[Runner 2+3](payroll-two-cold-comparison.ps1.txt) · [Captura de rede](payroll-postings-network-overlay.mjs.txt) · [Resumo 2+3](payroll-two-cold-summary.mjs.txt) · [Frio de 1.663](payroll-3ed-frio1663.ps1.txt) · [Controle de agosto](payroll-advanced-control.ps1.txt) · [Fixture de agosto](payroll-advanced-fixture.mjs.txt) · [Anual, cruzado e estresse](payroll-3ed-final-controls.ps1.txt)
