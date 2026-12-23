# TASK-024 C5 — validação final de desempenho no PC T

**Data:** 23/12/2026
**Estado técnico:** `PRONTA_PARA_REVISAO`; sem aceite de Lucas.
**QA usado:** PostgreSQL isolado `127.0.0.1:5434`, cluster `7722108184948354668`, banco `gestor_futebol_test`, owner `futebas_migrator`, marcador `futebas:task-004:test`.

## Resultado medido

Cada avanço foi acionado pelo navegador e medido desde o clique até o dia utilizável na interface, com o worker persistindo o job e os efeitos duráveis. O gate é **até 10.000 ms por avanço**. A soma mensal abaixo soma os avanços diários separados e acrescenta a virada; ela não mede um único comando mensal.

| Série | Avanços | Maior dia | Dias até fim do mês 1 | Virada 1 | Mês 1 + virada | Dias até fim do mês 2 | Virada 2 | Mês 2 + virada |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Anual 1 | 60 | 7,578 s | 98,319 s | 4,654 s | 102,972 s | 46,048 s | 3,820 s | 49,868 s |
| Anual 2 | 60 | 5,856 s | 94,354 s | 4,674 s | 99,028 s | 46,454 s | 4,668 s | 51,122 s |
| Anual 3 | 60 | 7,603 s | 95,302 s | 4,677 s | 99,978 s | 45,914 s | 3,036 s | 48,950 s |
| Cruzado 1 | 63 | 7,725 s | 104,546 s | 4,655 s | 109,201 s | 52,414 s | 3,065 s | 55,479 s |
| Cruzado 2 | 63 | 6,208 s | 100,373 s | 3,052 s | 103,425 s | 51,059 s | 2,837 s | 53,896 s |
| Cruzado 3 | 63 | 6,191 s | 98,816 s | 4,648 s | 103,465 s | 51,343 s | 4,678 s | 56,021 s |
| Cruzado 4 (trace) | 63 | 9,265 s | 105,035 s | 4,684 s | 109,720 s | 50,880 s | 3,060 s | 53,940 s |

**Resultado:** seis séries principais mediram 369 avanços; uma série adicional instrumentada mediu mais 63. Total: **432 avanços**, nenhum acima de 10 s. A soma de cada período mensal usa os tempos click-to-usable das 31 datas e adiciona o clique de virada. Não inclui o tempo de pensamento/navegação entre comandos, inicialização do jogo ou pausas externas.

## Correção de concorrência incluída

O primeiro `crossed-1` após a limpeza reproduziu `HTTP 409 career_changed`, com `world_date=2027-07-01`, revisão persistida `51` e nenhum job. A rota mapeia conflito de revisão ou de idempotência para esse erro; como a requisição usava uma chave nova, revisão obsoleta é a explicação mais provável, sem captura do `expectedRevision` naquele registro para provar a causa exata. Evidência em `e2-normal-flow/2026-12-23T11-24-39-880Z-90162ead/continue-assertion-failure.json`.

O cliente agora relê o estado após esse conflito. Se a data mudou ou outro job está ativo, adota o estado atual sem novo POST. Se o mesmo dia continua pronto e só a revisão mudou, envia uma única nova tentativa com revisão e chave de idempotência novas. Sete testes unitários cobrem retry único, adoção sem segundo POST, revisão sem mudança e jobs ativo/concluído/interrompido. A revisão independente não encontrou bloqueio. Depois da correção, três séries cruzadas e a série de trace passaram pelo fluxo normal. O artefato `e2-normal-flow/2026-12-23T11-42-55-339Z-662a4952/continue-http-trace.json` registra **62 POSTs desktop**, todos HTTP 202 com revisão esperada e chave única. São 62 posts porque o 63º avanço medido foi um toque em uma página mobile separada; seu tempo e estado foram validados, mas o listener HTTP está ligado somente à página desktop. Essa série não reproduziu novamente o conflito, portanto a tentativa de retry continua provada pelos testes unitários, não pelo trace deste E2E.

## Extrato, ledger e QA

Nas séries cruzadas, o Playwright conferiu o extrato após o avanço, salário liquidado, partida contábil igual ao valor devido, transação balanceada e evento/outbox/recibo persistidos. Foram guardadas capturas desktop e telefone em paisagem. O worker foi observado pelo log C5 de estágios. Cada pós-flight confirmou zero contas, saves, cópias e clientes; migrations 53 (`0053_recovery_chunk_limit`); catálogo oficial 96 países, 200 divisões, 3.326 clubes, 78.405 jogadores e 8.232 partidas; SHA256 do HBA restaurado ao baseline `31D448B0A1AC990CEFCEDAF037BACE7EF9ADD9A3A57B5442A0F0FE3241621647`.

O build de backend/frontend, `npm run verify:architecture`, `npm run typecheck` e o ESLint integral (`npm run lint`) passaram. No GitHub Actions [run #85](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/51333695303), commit `54128d1340bdd2f4386b8706806a34bd83557e90`, passaram os 54 arquivos e 278 testes de unidade/integração, Browser E2E (18 passaram; 2 pulados), limpeza da base E2E e build. Os dois E2E pulados precisam do catálogo oficial no runner; os fluxos C5 foram executados no QA 5434 e estão nas evidências desta pasta. A rodada também repetiu localmente os arquivos de integração alterados, com guards de identidade e limpeza pre/pós-flight.

## Evidências

- Séries anual: `e2-normal-flow/e2e-five-series-2026-12-22/`, `e2-normal-flow/e2e-final-four-series-2026-12-22/` e `e2-normal-flow/e2e-annual2-diagnostic-2026-12-22/`.
- Séries cruzadas: `e2-normal-flow/e2e-final-crossed-revision-fix-2026-12-23/`; cada pasta contém preflight, resultado, pós-flight, logs C5 e artefatos visuais/financeiros.
- Falha reproduzida antes da correção: `e2-normal-flow/2026-12-23T11-24-39-880Z-90162ead/continue-assertion-failure.json`.
- Unit tests da recuperação de revisão: `frontend/tests/unit/world-time-stale-revision.test.ts`.
- Checkpoint de decisões e implementação: `c5-checkpoint.md`.

**Publicação:** implementação e correções publicadas em `origin/homologação`; HEAD `54128d1340bdd2f4386b8706806a34bd83557e90`, confirmado pelo run #85 verde. TASK-024 permanece `PRONTA_PARA_REVISAO`, sem aceite de Lucas. TASK-025 continua `NAO_INICIADA`.
