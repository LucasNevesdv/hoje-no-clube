# Sondas SQL da folha e da primeira escrita

As sondas foram executadas no PC T com Node 26.14.0 e PostgreSQL 18.7. O banco `gestor_futebol_test` do cluster QA 55458 foi verificado pelo identificador físico `7724723439810978440`, por porta, proprietário, marcador e papéis. A sonda de folha e de leitura de clubes usou conexão somente leitura. A sonda de escrita usou uma única conta descartável criada para o ensaio. Todos os lotes foram revertidos e a conta foi removida ao final.

## Projeção mensal da folha

A 0087 de `84e97d6` foi aplicada incrementalmente em 511 ms. Após o backfill, continuavam os mesmos 107 saves, 107 contas, 14 versões, 78.763 atletas e 3.409 clubes. O digest do inventário de datas e revisões dos saves permaneceu `ab04c78791bc0959871846e5b552faca`. O SHA-256 dos bytes LF da 0087 é `dea232647b2eb75b3727f85fa18cbc886509fca54d9f94aa61297da140b84f01`.

Os cinco pares alternaram a projeção mensal e a soma por ocorrência no mesmo snapshot do catálogo oficial. Ambos retornaram 3.325 grupos de folha e 3.310 clubes cobertos pelos lotes pré-agregáveis. O digest de clubes, ordem, contagens e centavos foi `6276315b4d2528258fdcc98e1e95ffa28746af8ea8da4928141e23506051a0a9` em todas as passagens.

| Par | Soma por ocorrência | Projeção mensal |
| --- | ---: | ---: |
| 1 | 130,55 ms | 12,78 ms |
| 2 | 105,48 ms | 19,27 ms |
| 3 | 109,20 ms | 16,83 ms |
| 4 | 112,33 ms | 14,47 ms |
| 5 | 158,81 ms | 15,15 ms |

Uma segunda sonda confirmou o ramo efetivo com uma coluna diagnóstica temporária e lista vazia de origens individuais. A projeção levou 12,01–14,51 ms. A soma por ocorrência levou 105,31–146,52 ms. O digest permaneceu igual. A integração em 55451 confirmou a invalidação após mudança salarial ou realocação na base, a recuperação da projeção pelo preparo e o isolamento em duas sessões. Um snapshot anterior à alteração salarial não tornou a época velha vigente. Os papéis de runtime tiveram somente leitura nas tabelas derivadas.

## Campos financeiros dos clubes

O recorte de `d9ab9b3` retornou os mesmos campos contratuais consumidos pela recorrência nos 3.326 clubes oficiais. Comparadas as cinco ordens alternadas, a carga completa levou 74,29–80,45 ms e o recorte levou 27,51–31,96 ms. O JSON serializado da amostra passou de 6.567.725 para 1.495.668 bytes. Os IDs, nomes, TV e patrocínios coincidiram no digest `2017b7bc90051ea0e604ac096b85689322c5aac24b93c7cc0c783e447b841702`. São tempos de consulta e leitura no driver, medidos antes de serializar para a auditoria.

## Primeira escrita de julho

A sonda usou os fatos canonizados do fechamento oficial C6. Cada transação tentou as 3.326 aberturas e 3.325 postagens como novas, com os papéis de runtime, bloqueio do save, evento válido, constraints e WAL ativos. `EXPLAIN (ANALYZE, BUFFERS, WAL)` forneceu os tempos PostgreSQL. A comparação preservou o valor inicial, a fonte e o JSON integral de referência em cada clube. O digest das aberturas foi `5bef1342061ee71e0d0554c47e8f7d1657d37b7a2ae6934c1b0f2b5e0e883fe3`. Após as oito reversões havia zero linhas de abertura ou postagem da conta da sonda.

| Par | Abertura vigente | Abertura com JSON calculado uma vez | Postagens sob a abertura vigente | Postagens sob o JSON calculado uma vez |
| --- | ---: | ---: | ---: | ---: |
| 1 | 79,02 ms | 61,38 ms | 153,82 ms | 138,96 ms |
| 2 | 68,90 ms | 61,05 ms | 137,41 ms | 150,03 ms |
| 3 | 68,64 ms | 64,68 ms | 146,68 ms | 138,38 ms |
| 4 | 98,01 ms | 59,62 ms | 203,92 ms | 141,11 ms |

As duas chaves estrangeiras das aberturas executaram 3.326 validações cada, somando 36,02–55,57 ms por transação. Nas postagens, três chaves executaram 3.325 validações cada e somaram 54,94–87,31 ms. O guard de inserção levou 6,76–15,02 ms por lote. As amostras emitiram 2.019.025–2.257.965 bytes de WAL nas aberturas e 2.168.647–2.470.979 nas postagens. Variação entre as colunas de postagens mede o mesmo SQL e serve para interpretar a dispersão do ensaio. O SQL alternativo das aberturas ficou em bancada.

O frio de julho em `a562e22` registrou 254,3 ms de SQL das aberturas, 260,7 ms das postagens e 74,1 ms de commit no clique de 1.669,3 ms. Em `45cd915`, o clique frio de 1.040,5 ms registrou 94,4 ms nas aberturas e 185,4 ms nas postagens. As sondas isoladas caracterizam as escritas, e o cronômetro de navegador continua sendo a referência do limite de 1.500 ms. [Clique `a562e22`](c8-julho-frio.json) · [Clique `45cd915`](45-julho-frio.json)

Os reprodutores locais são `C:/w/t029r4-runs/catalog-monthly-payroll-pilot.mts`, `catalog-club-finance-read-pilot.mts` e `finance-first-write-pilot.mts`. As amostras brutas sanitizadas estão em `catalog-monthly-payroll-branch-0087.json` e `finance-first-writing-0087.json` na mesma pasta. Os scripts de escrita exigem destino QA e verificam o cluster antes de criar a conta de teste.
