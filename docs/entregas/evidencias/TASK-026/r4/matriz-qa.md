# TASK-026 R4 — matriz de QA

Base `81e31c30512f58e7decc53bf889424b2c3f951e8`, PC T em worktree isolado, Node `26.14.0`, npm `11.21.3` e Vitest `5.1.0`. O agente `qa_tester` conferiu os contratos e as expectativas do pacote antes de ver o patch, importou os três arquivos novos e reforçou os oráculos dentro dos mesmos 13 casos. Os testes executam o domínio em memória.

| Prova no PC T, antes do patch | Arquivos | Passaram | Falharam | Pulados |
| --- | ---: | ---: | ---: | ---: |
| Suíte esportiva publicada | 9 | 109 | 0 | 0 |
| Suíte ampliada, com os 13 casos finais | 12 | 116 | 6 | 0 |

[Log da suíte publicada](baseline-publicado.txt) · [Log integral da reprodução](reproducao-antes.txt). A suíte ampliada contém a primeira, sem soma entre elas. Os logs do ZIP são evidência externa.

| ID | Prova e oráculo | Antes |
| --- | --- | --- |
| QA-026-01 / R4-01 | Ida A 2×1 B e volta B 1×0 A; com gol fora habilitado, ordem ausente e prorrogação B 0×1 A, esperar `CUP_AWAY_GOALS_STAGE_PENDING` e ida preservada. | Campeão A indevido, retorno confirmado e eventos adicionais no `CupEngine`. |
| QA-026-01 / R4-01 | Edição composta e grafo com fase dependente; comparar partidas, eventos, campeão e abertura antes/depois da rejeição e de retries com e sem prorrogação. | Aceitou o resultado ambíguo. O teste demonstrou a falta da rejeição na composição. |
| QA-026-01 / R4-01 | Enumerar regulamentos para 28 pares de placares 0 a 3 com agregado empatado e vantagem visitante desigual, em duas direções de prorrogação. | 56 tentativas sem a exceção esperada. |
| QA-026-01 / R4-01 | Política antes da prorrogação rejeita prorrogação indevida e aceita a mesma chave sem o período extra; política depois permite gol extra, título único e 100 reenvios vazios. | Cenários de controle passaram. |
| QA-026-01 / R4-01 | Agregado inequívoco, gol fora desativado, gols visitantes iguais com prorrogação decisiva e pênaltis com política expressa. | Controles executados na matriz e no teste da edição composta. |
| QA-026-02 / R4-02 | Duas ocorrências de `semifinalist` na rota, dois fatos válidos, ambas as ordens. Esperar os dois IDs uma vez em `entrantClubIds` e `routeClubIds`. | Recusa por `CUP_DUPLICATE_CLUB_IN_ROUTE` e `CUP_ROUTE_SLOT_COUNT_MISMATCH`. |
| QA-026-02 / R4-02 | Campeão, finalista e par de semifinalistas nas 24 ordens dos fatos; consumir rota de dois na edição dependente, em jogos de ida e volta, com mandos invertidos e título único. | 24 permutações recusadas; chave da edição dependente não abriu. |
| QA-026-02 / R4-02 | Fatos insuficientes, repetidos, excedentes, de origem errada, clube desconhecido, vaga repetida e seleção ambígua. | Cenários negativos passaram. |

## Escopo das verificações

As regressões publicadas incluem fase de título explícita, finais de ouro e bronze, datas materializadas, jogos novos, reordenação de campos, conflitos de recibo, isolamento de save, folgas e fases com predecessoras paralelas. A CI geral complementa o domínio com a regressão padrão em runner efêmero. Os workflows especializados da TASK-024 ficam dispensados por escopo e não executados. [Decisão](../../../../decisoes/2026-12-28-task026-testes-por-impacto.md)

## Depois da correção

O `desenvolvedor` executou os 13 testes da R4 em três arquivos, todos verdes. O `qa_tester` conferiu que os três arquivos de teste mantiveram os mesmos hashes da reprodução vermelha e executou `node node_modules/vitest/vitest.mjs run cup league pre-entry-sport --no-color --reporter=verbose`: **122 passaram em 12 arquivos, zero pulos, saída 0**. Os oito grupos de casos da matriz acima ficaram verdes. [Log integral](revalidacao-depois.txt)

- Com ouro em 10/06 e bronze em 11/06, o campeão A recebeu um título após o bronze, com data efetiva de 10/06.
- O recibo de grupo reordenado retornou vazio antes e depois do encerramento. Alterar um cartão na mesma chave produziu conflito e preservou tabela, eventos e fases.
- Duas semifinais preservaram 01/06 apesar da mudança do calendário durante replay. A final ainda não criada recebeu 25/06. O calendário foi consultado três vezes ao todo.

[Prova complementar da R3](regressao-r3-complementar.txt). Sem bloqueio de QA. `npm run typecheck`, `npm run lint`, `npm run verify:architecture` e `npm run build` passaram no worktree isolado.

O GPT-6.2 Sol repetiu os 122 testes no SHA publicado `4500e72` e conferiu duas variantes independentes. A CI geral confirmou 443 Vitest e 18 E2E. Os três cenários opcionais da TASK-024 permaneceram pulados. [Parecer R4](../revisao-sol/sol-r4.md) · [Actions #110](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52309581421)
