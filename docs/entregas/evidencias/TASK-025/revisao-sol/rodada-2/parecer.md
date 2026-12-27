# Parecer independente da TASK-025 — rodada 2

**APROVADA_TECNICAMENTE.** Os achados da primeira rodada foram corrigidos e revalidados. Nenhum bloqueio identificado no SHA de produto desta rodada.

Base `a16fd12fd6116a84f758d5724ebb4d0d4d094f84`. Revisão corretiva do produto `df0de65f805661829eb17d819887d630369c0e19`, conferido em origin/homologação. Execução pelo revisor designado GPT-6.2 Sol, modelo indicado pelo orquestrador `gpt-6.2-sol`. Checkouts destacados `C:\FS25` e `C:\FS25B`; ambos os diffs foram conferidos e o segundo não acusou whitespace incorreto.

## Revalidação adversarial

- Calendário legado sem leg entra diretamente com prepareSchedule → LeagueEngine, preserva IDs, ordem da lista e mandos oficiais. O turno ausente é recuperado pela ordem das rodadas para aquele par; exigência explícita de inversão rejeita mandos repetidos.
- Um grupo classificatório terminal com titleGroup nulo emite group-completed e phase-completed sem atribuir título nem emitir edição premiável. Uma final declarada em posição anterior à classificatória no array é encontrada pelo grafo de transições. Alterar a ordem de definição das fases e de recebimento dos jogos mantém os eventos, a fase que decidiu o título e a data efetiva.
- Os contraexemplos da primeira rodada estão reproduzidos em parecer-9eb48f5.md e oraculo-9eb48f5.txt; a rodada corretiva tem roteiro executável e saída em oraculo-df0de65.mts e oraculo-df0de65.txt.

## Cobertura de domínio

| Critério | Resultado | Evidência |
|---|---|---|
| Git, dependências e escopo | PASSOU | SHA remoto, diff e liberação técnica 024. Adaptador de calendário compartilha gerador sem novas rotas/migrations. |
| A e pontuação alternativa | PASSOU | Oráculo próprio por clube, a cada rodada. 3/1/0 dá C 7, A 4, B 3, D 2; 2/1/0 dá C 5, A 3, B 2, D 2. |
| B, cascata e regulamento incompleto | PASSOU | B/A/C por saldo e minitabela; confronto de dois muda a liderança no caso de quatro. Ambas políticas de confronto incompleto cobertas. |
| Placar inválido e efeitos parciais | PASSOU | Rejeições de gols nulos, negativos e fracionários, escopo divergente, data civil inválida, resultado repetido com divergência e novo ID na mesma partida. |
| Replay, concorrência por contrato, isolamento e IDs | PASSOU | Ordem reversa, mesmo agregado com duas chamadas na mesma partida e snapshots de eventos iguais. Sem armazenamento/consumo distribuído introduzido pela task. |
| Encerramento, datas e situações pendentes | PASSOU | Última partida adiada bloqueia o encerramento, inclusive até dezembro; final em junho e dezembro; fase do título definida por grafo. Ausência de cartões e empate continuam pendentes. |
| Grupos, vários turnos e paridade do calendário | PASSOU | Dois grupos com mesmo ID local de jogo e datas diferentes, além de 10/20/306/380 confrontos, mandos alternados no gerador, paridade de IDs e manutenção da lista oficial legada. |
| Custo de aplicação | PASSOU | 2,12 ms observados em 380 resultados em memória no oráculo, uma execução Node v24.16.0. Teste da candidata mantém 31 grupos vizinhos intactos. Sem meta adicional de milissegundos. |

Instalação limpa com npm ci. Comando local `npm test -- backend/tests/unit/league backend/tests/unit/pre-entry` passou com 71/71 em seis arquivos. Uma tentativa anterior com filtro amplo selecionou também o teste PostgreSQL e parou por ausência de TEST_DATABASE_URL. Essa integração é aferida no runner isolado. O oráculo independente foi executado com `.\node_modules\.bin\tsx.cmd C:\FS25-PROVAS\oraculo-df0de65.mts`.

O motor é de domínio e esta task não tem rota, simulação de partidas, camada de prêmios ou tela de classificação. O consumidor futuro é responsável pela persistência, recepção concorrente entre processos e efeitos deduplicados do evento. O revisor não acessou bancos ou saves locais, não alterou produto e não publicou commits.

## Gates do SHA

- [CI geral #101](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52053123338)
- [C5 oficial #14, acionado pelo revisor](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52053145994)
- [Integridade oficial #6, acionada pelo coordenador](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52053133409)

Os três workflows concluíram com sucesso. Na CI geral, lint, typecheck, arquitetura e build passaram, com 392 testes Vitest aprovados e um opt-in financeiro pulado, além de 18 testes Chromium aprovados e dois opt-in pulados. A integração pre-entry-alignment passou com PostgreSQL. O Vitest financeiro pulado foi executado na integridade #6. C5 #14 e integridade #6 executaram respectivamente os opt-in de navegador C5 e resiliência.

### Regressão oficial em navegador e PostgreSQL

C5 #14 concluiu com oito execuções Chromium, três anuais e três cruzadas, mais uma de cada após reinício dos serviços. Conferi o ZIP oficial e auditei as medições brutas com audit-c5.py. São 492 avanços, 476 comuns e 16 mensais, com zero violações nos tetos de 1.500 ms para dia comum e 5.000 ms para fechamento ou virada com processamento comprovado. Os oito avanços por toque no telefone 844×390 atingiram no máximo 643,2 ms. As 16 capturas de extrato documentam desktop e telefone em paisagem, com pagamentos renderizados e conciliação por conexão independente. Foram verificadas datas consecutivas, revisões, centavos, 19.950 grupos de contabilização e 39.900 lançamentos por série, além de ausência de contas, saves e jobs descartáveis ao final de cada execução.

| Calendário | Ações comuns | Máximo comum | Ações mensais | Máximo mensal |
|---|---:|---|---:|---|
| Anual | 232 | 767,9 ms, 01→02/01/2027 | 8 | 3.269,7 ms, 27→28/02/2027 |
| Cruzado | 244 | 651,7 ms, 13→14/08/2027 | 8 | 3.080,1 ms, 30→31/08/2027 |

A integridade #6 passou 30/30 focados com zero pulos, 1/1 oráculo oficial anual/cruzado e 1/1 resiliência Chromium. O artefato bruto confirmou recuperação de cópia em ambos os formatos após troca de clube, com 53.690.000 centavos reconciliados em cada prova. Pós-flight do PostgreSQL descartável com zero contas, saves, cópias, jobs, gatilhos e funções de QA. Catálogo oficial preservado com 96 países, 200 divisões, 3.326 clubes, 78.405 atletas e 8.232 partidas preparadas.

Artefatos sanitizados e auditoria em C:\FS25-PROVAS.
