# TASK-024 — matriz adversarial de QA

**Atualização PC T, 22/12/2026:** o cluster usado nesta retomada é o QA isolado em 5434 (ID `7722108184948354668`), não os clusters QA do PC CASA. Catálogo oficial e migration 0050 foram verificados antes/depois; zero contas, saves, cópias e jobs no postflight. A prova de Chromium com dblclick, duas abas, reload, desconexão/reconexão e falha controlada/retry passou em [recovery-final](estrutural-pc-t-2026-12-21/qa-resilience-2026-12-22/recovery-final/) e seus oráculos de domínio em [2026-12-22T18-06-28-770Z-c2168921](estrutural-pc-t-2026-12-21/qa-resilience-2026-12-22/2026-12-22T18-06-28-770Z-c2168921/). HBA restaurado ao hash baseline e trust temporário ausente. As seis séries oficiais (três anual e três cruzadas, 60/63 avanços por série) estão referenciadas no relatório de avanço; máximo de cada série <=10 s. Os IDs abaixo são o inventário adversarial histórico; resultados limitados e não testados permanecem explicitados, sem ampliar cobertura por inferência.

**Estado em 16/12/2026:** rodadas operacionais independentes executadas sobre o draft local, baseline `02d8a0f401971aa5f56a55a99c15f13319285745`. As tabelas iniciais abaixo preservam o plano; seus campos `—` não significam aprovação. A seção **Resultado operacional por ID** registra 76 resultados correntes: 73 com prova, 2 parciais e 1 futuro. Falhas históricas e retestes estão separados nas evidências. Gates finais da TASK ainda pertencem ao coordenador.

## Porta de segurança e oráculos

Antes de qualquer escrita, medir `pg_control_system().system_identifier`, host/porta, banco, `current_user`, owner, marcador, migrations, contas, saves, cópias, sessões, processos e estado da base preparada. Exigir o cluster QA **5433**, ID `7719575185206327136`, e o banco `gestor_futebol_test`, owner `futebas_migrator`, marcador `futebas:task-004:test`, sem contas/saves/cópias preexistentes. **O banco QA test já contém o catálogo oficial preparado e não é inteiramente descartável.** `backend/scripts/reset-test-database.ts` termina conexões e executa `DROP DATABASE`; portanto, `db:reset-test` destruiria a base preparada e está proibido neste ambiente. Limpar somente contas/saves descartáveis criados pelo próprio ensaio, depois de registrar seus IDs, sem apagar catálogos ou bases compartilhadas. `gestor_futebol_dev` QA já tem uma carreira e é somente leitura. Os originais 5432 e as duas cópias de recuperação são preservados. Ler os efeitos dos scripts E2E antes de rodá-los e serializar testes pesados. Invocar comandos de banco apenas pelo wrapper QA verificador. Não expor credenciais nem dumps.

Oráculos: **UI** = texto/ação real no Chromium com login; **API** = resposta autenticada, status, datas e identidade; **DB** = linhas por `(account_id,save_id)`, data/revisão em `saves` e `save_worlds`, job/checkpoint, `events`, `command_receipts`, `event_outbox`; **FIN** = `save_finance_obligations`, `save_finance_transactions`, entradas e saldos conciliados; **CON** = datas efetivas do vínculo, estado, alertas e idade na data mundial. Nomes de tabelas novos só serão fixados após a migration final. Casos de partida exigem compromisso realmente existente no save QA ou fixture de integração **isolada e explicitamente identificada**, jamais calendário fabricado numa carreira oficial.

### A — relógio mundial

| ID | Estado inicial e ação | Esperado e oráculo | Encontrado | Evidência |
|---|---|---|---|---|
| A01 | Save pronto; avançar 1 dia pelo comando controlado | UI/API/DB confirmam exatamente +1 após efeitos, ambas as datas iguais | — | — |
| A02 | Save pronto; avançar 20 dias | Nenhum evento/alerta intermediário perdido; checkpoints e FIN reconciliados | — | — |
| A03 | 31/01; avançar a fevereiro | Data civil correta, sem arredondamento por 30 dias; DB | — | — |
| A04 | 31/12; avançar a janeiro | Ano correto, nenhuma competência omitida; DB/FIN | — | — |
| A05 | 28/02/2028; avançar | 29/02 e 01/03 tratados em ordem; DB | — | — |
| A06 | 28/02/2027; avançar | 01/03 sem 29/02 fictício; DB | — | — |
| A07 | Solicitar destino anterior/igual à data atual | 4xx; data/revisão/eventos inalterados; API/DB | — | — |
| A08 | Save oficial sem próximo compromisso disponível; Continuar | Estado vazio honesto, sem partida inventada e sem salto público arbitrário; UI/API/DB | — | — |
| A09 | Partida manual válida agendada em save QA | Para na data dela, sem resultado fictício; UI/API/DB | — | — |
| A10 | Repetir avanço na partida impeditiva | Não ultrapassa nem simula a partida; API/DB | — | — |
| A11 | Saves A/B em datas distintas; avançar A | B preserva data, revisão, FIN, eventos e alerta; DB | — | — |
| A12 | Reabrir em navegador com fuso diferente | Mesma data e contrato civil; UI/API/DB | — | — |

### B — eventos, concorrência e recuperação

| ID | Estado inicial e ação | Esperado e oráculo | Encontrado | Evidência |
|---|---|---|---|---|
| B01 | Duas ocorrências na mesma data | Identidades únicas e ordem estável; DB/eventos | — | — |
| B02 | Finança, vínculo, alerta e partida na mesma data | Precedência declarada, efeitos antes da parada manual; DB/FIN/CON | — | — |
| B03 | Inserção física fora de ordem cronológica em QA | Processamento ordenado por data/precedência/identidade, não por ID/inserção | — | — |
| B04 | Mesmo `Idempotency-Key` e payload após resposta perdida | Mesmo job/resultado, uma única mudança; API/DB | — | — |
| B05 | Dois workers disputam um job | Um efeito por identidade, sem dupla competência/crédito; DB/FIN | — | — |
| B06 | Encerrar worker antes do primeiro checkpoint | Retoma pedido original, sem data adiantada; API/DB | — | — |
| B07 | Encerrar após checkpoint intermediário | Retoma cursor e termina sem replay de efeitos; API/DB/FIN | — | — |
| B08 | Falha injetada dentro de transação QA | Efeito, data, revisão e checkpoint fazem rollback conjunto; DB | — | — |
| B09 | Reiniciar backend com job pendente | Estado persistido consultável; novo processo não cria job; API/DB | — | — |
| B10 | Reiniciar worker com job pendente | Lease/claim retomável; conclusão única; DB | — | — |
| B11 | Atualizar navegador durante processamento | UI recupera job e data confirmada; não mostra alvo antes do fim | — | — |
| B12 | Descartar resposta HTTP após aceitação; repetir | Recupera operação via chave, sem segundo avanço; API/DB | — | — |
| B13 | Reprocessar ocorrência confirmada | Nenhum segundo evento/lançamento/alerta; DB | — | — |
| B14 | Efeito gera ocorrência subsequente no mesmo dia | Ordem determinística e sem perda; DB | — | — |
| B15 | Criar ciclo de eventos por fault injection QA | Estado diagnóstico finito, nenhuma espera infinita; DB/API | — | — |
| B16 | Criar/recuperar cópia após avanço; legado sem job | Cópia independente, data/FIN coerentes e job original não transplantado | — | — |
| B17 | Outra conta consulta/aciona job ou alerta | 404/negação sem vazamento nem escrita; API/DB | — | — |

Complementos de concorrência: duas abas mesmo save/nova chave, duplo clique, chave igual com payload divergente, atualização de escalação concorrente e dois saves em workers diferentes. Registrar contagem de revisões, recibos e eventos antes/depois; `409` legítimo não pode corromper a escalação.

### C — finanças

Fixture QA identificada com caixa inicial, TV, patrocínio, salários, parcelas e vencimentos intermediários. Para cada caso: `caixa final = abertura + créditos efetivados − débitos efetivados`, em centavos inteiros; comparar livro, obrigações, extrato e data efetiva. Dívida futura não reserva caixa nem impede gasto presente. Falta de caixa gera inadimplência segundo a regra existente, sem bloquear o relógio indefinidamente.

| ID | Estado inicial e ação | Esperado e oráculo | Encontrado | Evidência |
|---|---|---|---|---|
| C01 | Caixa suficiente; avançar pelo vencimento | Liquidação integral e exata; FIN/API/UI | — | — |
| C02 | Caixa 1 centavo abaixo do necessário | Sem pagamento parcial indevido; estado de atraso correto; FIN | — | — |
| C03 | Caixa zero | Nenhum débito impossível; relógio processa inadimplência; FIN | — | — |
| C04 | Vários vencimentos no mesmo dia | Ordem de liquidação estável; uma ocorrência por obrigação; FIN | — | — |
| C05 | Vencimentos em dias distintos; salto | Cada lançamento na data devida, não na data final; FIN | — | — |
| C06 | Salto de múltiplos meses sem jogo impeditivo | Competências mensais distintas, salário/TV/patrocínio sem perda; FIN | — | — |
| C07 | Obrigação já materializada | Reutilizada, sem emissão duplicada; FIN | — | — |
| C08 | Obrigação já paga | Não debita de novo; FIN | — | — |
| C09 | Obrigação atrasada e crédito posterior | Política de atrasados preservada, datas corretas; FIN | — | — |
| C10 | Worker interrompido entre competências | Retoma cursor, sem crédito/debito duplicado; FIN/DB | — | — |
| C11 | Dois workers financeiros/temporais | Um lançamento por origem/competência; FIN/DB | — | — |
| C12 | Vários débitos, caixa insuficiente | Pagamentos integrais na ordem oficial; não pula primeiro impagável | — | — |
| C13 | Projeção antes/depois do avanço | Projeção não escreve; realizado coincide com extrato conforme hipótese | — | — |
| C14 | Repetir job e reabrir | Unicidade de lançamento, recibo e evento; FIN/DB | — | — |
| C15 | Dois saves/clubes, vencimentos iguais | Caixa, dívida e lançamentos isolados; FIN/DB | — | — |

### D — contratos e apresentação

Para `endsOn=01/07/2028`, exigir 12 meses em 01/07/2027, 11 em 01/08, 10 em 01/09, 9 em 01/10, 1 em 01/06/2028, 10 dias em 21/06/2028, 1 dia em 30/06 e vencido em 01/07. Vínculo ativo somente em `[startsOn,endsOn)`. O mesmo resultado deve aparecer em elenco, ficha, diretório e contrato API; prazo desconhecido explícito, sem data inventada.

| ID | Estado inicial e ação | Esperado e oráculo | Encontrado | Evidência |
|---|---|---|---|---|
| D01 | Inicial escolhido de 1 ano; avançar | Fim ancorado na origem imutável, duração decresce; CON/UI | — | — |
| D02 | Inicial escolhido de 2 anos; avançar | Mesmo fim, sem renovar implicitamente a cada avanço; CON | — | — |
| D03 | Outro clube, contrato inicial 3 anos | Fim e duração corretos; CON/API | — | — |
| D04 | Outro clube, contrato inicial 4 anos | Fim e duração corretos; CON/API | — | — |
| D05 | Legado com origem recuperável | Proveniência evento/recibo reproduz prazo correto; CON | — | — |
| D06 | Legado sem prova suficiente | `Prazo não informado`, sem derivação fictícia; CON/UI | — | — |
| D07 | Renovação com termo efetivo | Novo fim substitui prazo anterior; alerta antigo cessa; CON | — | — |
| D08 | Data mundial atinge fim exclusivo | `Contrato vencido`; sem salário pós-fim; CON/FIN | — | — |
| D09 | Um dia antes do fim | `1 dia restante`; CON/UI | — | — |
| D10 | Exatamente 6 meses civis | Indicador de proximidade correto; CON | — | — |
| D11 | Um dia além do limiar de 6 meses | Fora do alerta; CON | — | — |
| D12 | Um dia aquém do limiar | Dentro do alerta; CON | — | — |
| D13 | Fim em 31/01 | Meses civis e ajuste de fim de mês coerentes; CON | — | — |
| D14 | Fim em fevereiro, comum e bissexto | 28/29 dias corretos; CON | — | — |
| D15 | Origem 29/02 | Aniversário/ano subsequente definido sem overflow; CON | — | — |
| D16 | Mesmo atleta/data em três telas | Valor e estado iguais, backend é fonte única; UI/API | — | — |
| D17 | Reabrir a carreira | Prazo calculado da data confirmada, não do relógio PC; UI/API | — | — |
| D18 | Saves `snapshot_v1` e `catalog_base_v2` | Mesma semântica, sem erro/contrato estático; CON/API | — | — |

Pré-contrato temporal separado: 23 anos/6 meses = alerta e inelegível; 24 anos/6 meses = elegível temporalmente; 30 anos/7 meses, prazo desconhecido e vínculo vencido = inelegíveis para esta regra. Aniversário de 24 anos usa data mundial. Não exigir UI de negociação da TASK futura.

### E — alertas contratuais

| ID | Estado inicial e ação | Esperado e oráculo | Encontrado | Evidência |
|---|---|---|---|---|
| E01 | Avançar exatamente ao limiar de 6 meses | Alerta único com data do limiar; CON/DB/UI | — | — |
| E02 | Avançar 20 dias cruzando o limiar | Alerta não perdido, data efetiva correta; CON/DB | — | — |
| E03 | Atleta do clube de 19/23 anos | Alerta existe, sem confundir pré-contrato; CON | — | — |
| E04 | Atleta completa 24 anos | Alerta continua; elegibilidade temporal muda no aniversário; CON | — | — |
| E05 | Save começa já dentro dos 6 meses | Primeira etapa gera um único alerta; CON/DB | — | — |
| E06 | Recarregar página cinco vezes | Nenhuma escrita/duplicação na leitura; DB/UI | — | — |
| E07 | Reiniciar serviços | Mesmo alerta/identidade; DB/API | — | — |
| E08 | Renovar contrato | Alerta anterior não permanece ativo; CON/DB | — | — |
| E09 | Novo termo alcança o limiar | Novo alerta por identidade de vínculo; CON/DB | — | — |
| E10 | Homônimos no mesmo clube | Alertas separados por ocorrência/termo; CON/DB | — | — |
| E11 | Mesmo atleta em saves diferentes | Alertas isolados por save; CON/DB | — | — |
| E12 | Atleta de outro clube | Não aparece na central do gestor; CON/UI | — | — |
| E13 | Prazo desconhecido | Sem alerta fabricado; CON | — | — |
| E14 | Alerta e vencimento financeiro no dia | Precedência e unicidade corretas; CON/FIN/DB | — | — |

## Fluxo real no navegador e regressões

Chromium real: login → Meus jogos → carreira → data → elenco → ficha/prazo → financeiro/saldo/obrigações → central → Continuar → estado real do job → data confirmada → elenco/prazo → financeiro/lançamentos → alertas → refresh → logout/login → persistência. Em cada marco registrar UI, request/response autenticada e linha/identidade PostgreSQL correspondente. Exercitar desktop `1440×900`, toque paisagem `844×390` e `667×375`, foco/teclado, voltar pelo histórico, duplo clique, duas abas, duas carreiras, atualização durante job, falha de rede, retry e sessão expirada. Capturas reais com viewport e ação, console e HTTP inesperados; sem interceptação que substitua o fluxo principal.

Regressões: login/logout, criação e limite de cinco saves, carregamento/recuperação, central, elenco/ficha, escalação e revisão concorrente, técnico/três escolhas, suspensos/contundidos, extrato, projeção, pagamento por categoria e impacto. Separar comportamento já entregue de módulos futuros. Executar base oficial preparada em QA test para carreira anual janeiro/2027, cruzada julho/2027 e legado compatível; verificar contagens 96/200/3326/78405 antes do teste e não reimportar. Medir duração de solicitação, processamento, eventos/lotes/linhas afetadas, central, elenco e financeiro; inspecionar consultas repetidas/contenção se houver regressão. Comparar preservação dos originais 5432 e QA dev por metadados antes/depois. A obrigação de 15 carreiras/15 países por quatro temporadas permanece na TASK-075.

## Gate de conclusão desta matriz

Preencher cada resultado com `PASSOU`, `FALHOU`, `BLOQUEADO` ou `FUTURO` e link para evidência efetiva. Falhas S0/S1 da TASK-024 bloqueiam a entrega. Um `npm test` verde, HTTP 200 ou captura isolada não substitui as provas de estado. Registrar comandos, contagens exatas, falhas transitórias, casos pulados e riscos residuais. Nenhum cenário pode ser declarado aprovado por esta matriz de planejamento.

## Procedimento seguro para executar o harness existente

Inspeção estática confirmou: `playwright.config.ts` usa um worker E2E, backend e frontend reais. `frontend/tests/e2e/saves.spec.ts` roda migrations incrementais, cria contas temporárias e as remove por ID em `afterEach`; há um ensaio que **remove uma identidade do catálogo ativo**, invalida sua base e depois a recompõe, além de outro que zera temporariamente `player_count`. Esse ensaio só é seguro se o catálogo ativo for a fixture `54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c`, comprovada imediatamente antes de rodar; se o oficial estiver ativo, **bloquear** a suíte até isolar/corrigir o ensaio. `crest-scenario.ts` ativa temporariamente o catálogo oficial e restaura o ativo anterior em `finally`; `prepareCrestTestCatalog` reutiliza a base oficial quando corrente, mas requer verificação posterior. `E2E_RETAIN_TEST_ACCOUNTS=1` pula limpeza de contas; exigir variável ausente/desativada. Esses caminhos não fazem `DROP DATABASE`, porém falha abrupta pode impedir `afterEach`/`finally`, exigindo inspeção e reparo focal antes de nova tentativa.

Sequência proposta, **ainda não executada**:

1. Inspecionar diff final e scripts novos; confirmar que não adicionaram reset/`DROP`, alteração global de catálogo ou execução paralela. Parar API/worker/E2E concorrentes, sem matar conexões de banco preservado. Conferir novamente o preflight QA e `pg_stat_activity` usando `& 'C:\Users\user\AppData\Local\FUTEBAS\diagnostico-pool-pc1\qa-run.ps1' node docs/entregas/evidencias/TASK-024/preflight-qa.mjs`. Conferir catálogo fixture ativo, oficial completo/preparado, 27+ migrations esperadas, zero contas/saves/cópias QA test e ausência de jobs pendentes. Registrar contagens antes.
2. Aplicar apenas migrations incrementais da TASK-024 no QA test, após revisar SQL e confirmar o destino: `& 'C:\Users\user\AppData\Local\FUTEBAS\diagnostico-pool-pc1\qa-run.ps1' npm run db:migrate:test`. Repetir preflight; comparar catálogos, base preparada e contagens.
3. Rodar testes focados PostgreSQL pelo mesmo wrapper, com IDs de contas/versões isoladas e sem outra suíte pesada. Depois, E2E oficial via `& 'C:\Users\user\AppData\Local\FUTEBAS\diagnostico-pool-pc1\qa-run.ps1' npm run test:e2e`, **somente** após o gate do catálogo ativo e com `E2E_RETAIN_TEST_ACCOUNTS` desativado. Guardar reporter `test-results/e2e-lifecycle.ndjson`, capturas e contagem de testes efetivamente finalizados. `npm run test:e2e` carrega `.env`, mas as URLs QA injetadas pelo wrapper têm precedência.
4. Fazer postflight no mesmo cluster: zero contas/saves/cópias criadas pela suíte, nenhum trigger/função temporário, catálogo fixture reativado, catálogo oficial com SHA e contagens originais, versão de base e `is_current` preservados, ausência de jobs pendentes. Se contas descartáveis permanecerem por falha, conferir seus IDs registrados e remover **somente** essas contas/cópias após checar que não pertencem a outro ensaio. Se catálogo/base divergir, bloquear novas escritas e relatar o defeito; não reimportar ou recriar o banco cegamente.

`backend/scripts/reset-test-database.ts` é incompatível com a preservação da base preparada: ele termina conexões e faz `DROP DATABASE gestor_futebol_test`. Não o chamar direta ou indiretamente. O banco QA de desenvolvimento e ambos os originais 5432 permanecem somente leitura para QA.

## Resultado operacional por ID — checkpoint independente

`PASSOU` significa que o oráculo específico foi observado nesta instalação; `NÃO TESTADO` conserva o critério original inteiro em aberto. Evidências e defeitos detalhados em [qa-operacional.md](qa-operacional.md). A matriz completa ainda **não** está aprovada. Casos parcialmente tocados continuam `NÃO TESTADO` quando faltou o oráculo exigido.

| ID | Resultado | Evidência ou limite |
|---|---|---|
| A01 | PASSOU NO BACKEND | [Dia isolado](qa-calendar-boundaries.json): 01→02/01/2027 confirmado uma vez via alvo controlado do harness; fluxo UI arbitrário de um dia não existe. |
| A02 | PASSOU | [20 dias](qa-adversarial.json), 20 eventos e data coerente. |
| A03 | PASSOU | [Dois meses](qa-finance-multimonth.json), 31/01→fevereiro. |
| A04 | PASSOU | [Calendário](qa-calendar-boundaries.json): 31/12/2027→01/01/2028 exatamente uma vez em evento/data; 425 dias únicos. |
| A05 | PASSOU | [Calendário](qa-calendar-boundaries.json): 28/02→29/02→01/03/2028, eventos/cursor corretos. |
| A06 | PASSOU | [Calendário](qa-calendar-boundaries.json): 28/02→01/03/2027, sem 29/02 fictício. |
| A07 | PASSOU NO BACKEND | [Alvo passado](qa-calendar-boundaries.json) foi rejeitado com data/revisão intactas; API pública não aceita alvo arbitrário. |
| A08 | PASSOU | [Agenda realmente vazia](qa-no-commitment.json): variante QA sem elenco/receita/partida/obrigações, `nextCommitment=null`; Continuar no-op sem job/data/revisão, replay da chave estável. |
| A09 | PASSOU | [Partida QA](qa-manual-match.json): job parou em 31/01 com `manualMatchId` exato, sem placar inventado. |
| A10 | PASSOU | [Mesma prova](qa-manual-match.json): pedido após jogo rejeitado sem efeito; segundo Continuar não passou da partida. |
| A11 | PASSOU | [Dois saves](qa-adversarial.json), B mantém data/revisão. |
| A12 | PASSOU | [Chromium](qa-browser.json), segundo dispositivo em fuso diferente. |
| B01 | PASSOU | [Ordem adversarial](qa-same-day-order.json): inserção física Carlos→Ana ID z→Ana ID a, mesmo dia; pagamento escolheu Ana ID a, parou em Ana ID z impagável e manteve Carlos pendente. [Dois saves](qa-finance-two-saves.json) confirmaram origens únicas. |
| B02 | PASSOU | [Tríplice data 31/01](qa-match-alert-order.json): salários liquidados, alerta criado e job parou na partida sem placar. |
| B03 | PASSOU | [Ordem física invertida](qa-match-alert-order.json): match 01/02 ID `a` inserido antes de 31/01 ID `z`; seleção seguiu data 31/01. |
| B04 | PASSOU | [Replay de chave](qa-adversarial.json), um job antes/depois. |
| B05 | PASSOU | [Dois runStep concorrentes](qa-adversarial.json), um avanço/sem duplicata. |
| B06 | PASSOU | [Processo SIGKILL antes do primeiro passo](qa-worker-restart.json): job/data/revisão intactos; outro processo retomou o pedido. |
| B07 | PASSOU | [Processo SIGKILL após checkpoint](qa-worker-restart.json): `processing_date=31/01`, data/cursor 30/01, salários já liquidados; novo processo concluiu mesmo job sem duplicar. |
| B08 | PASSOU | [Falha SQL filtrada pelo save QA](qa-rollback-day.json): rollback conjunto de data/revisão/evento/recibo; após remover trigger, mesmo job recoverable concluiu uma vez. Trigger/função remanescentes 0. |
| B09 | PASSOU | [Reinício real de backend](qa-backend-restart.json): mesmo cookie/job/revisão via HTTP após segundo processo; replay da chave e conclusão única. |
| B10 | PASSOU | [Três processos de worker](qa-worker-restart.json): dois encerrados por SIGKILL em pontos distintos, terceiro retomou mesmo job. |
| B11 | PASSOU | [Chromium refresh durante job aceito](qa-browser-refresh-job.json): data confirmada 01/01 e único job/pedido após reload; poll chegou a 31/01 após worker. |
| B12 | PASSOU | [Chromium job](qa-browser-retry.json) e [alerta corrente](qa-browser-alert-retry.json): resposta real abortada depois do commit; poll mudou revisão; mesma chave/revisão no replay, um efeito persistido. |
| B13 | PASSOU | [Replay pós-conclusão](qa-adversarial.json), mesma identidade/sem novo efeito. |
| B14 | PASSOU PARA CADEIA FINANCEIRA | [TV real](qa-revenue-liquidation.json): sem obrigação antes, worker materializou e liquidou parcela de 10.000c com vencimento/settlement 31/01, uma linha e caixa reconciliado. Ordem explícita de created_event e produtor recursivo genérico não foram exercitados. |
| B15 | FUTURO / NÃO TESTADO | Ciclo genérico de produtores de eventos não existe nesta task; fault injection arbitrária não teria consumer representativo. Risco residual: ainda não há prova de limite de ciclo por dia para futuros produtores. |
| B16 | PASSOU NO RETESTE DE CÓPIA | [Falha antes](qa-recovery-alerts-before.json); [depois 25/25](qa-recovery-alerts.json): cópia íntegra preservou alerta/finanças/data sem job, e `loadCopy` rejeitou owner adulterado. Restauração como save vivo não existe neste escopo. |
| B17 | PASSOU | [Chromium](qa-browser.json), outra conta autenticada recebe 404. |
| C01 | PASSOU | [Caixa/ledger](qa-finance-multimonth.json), salários liquidados integralmente. |
| C02 | PASSOU | [99c para obrigação 100c](qa-insufficient-cash.json): overdue, alerta, zero settlement/débito; relógio chegou a 02/01. |
| C03 | PASSOU | [Caixa zero](qa-insufficient-cash.json): mesmo oráculo, sem débito impossível nem travamento. |
| C04 | PASSOU PARA ORDEM DE PAGAMENTO | [Três vencimentos 01/01](qa-overdue-order.json): Ana→Bruno→Carlos, primeiro impagável interrompeu; pagamento automático de quatro salários também ocorreu em [partida](qa-manual-match.json). |
| C05 | PASSOU | [31/01 e 28/02](qa-finance-multimonth.json), datas efetivas distintas. |
| C06 | PASSOU | [Salários 60 dias](qa-finance-multimonth.json) e [TV mensal + patrocínio anual reais](qa-revenue-liquidation.json): 12 TV/1 patrocinador nas próprias datas, 360.000c reconciliados. |
| C07 | PASSOU | [Obrigações pré-materializadas](qa-overdue-order.json): três origens únicas antes do job, mesmo número e IDs após liquidação. |
| C08 | PASSOU | [Dia seguinte após pagar](qa-overdue-order.json): 04/01 sem nova transação/débito, quatro settlement IDs únicos. Pré-pagamento antes do vencimento não foi exercitado. |
| C09 | PASSOU | [Atraso e crédito posterior](qa-overdue-order.json): dívida vencida 01/01, crédito 100c em 03/01, pagamento final preservou datas. |
| C10 | PASSOU | [Processo morto após salários 31/01](qa-worker-restart.json): quatro settlements preservados no checkpoint e não duplicados na retomada. |
| C11 | PASSOU | [Dois processos worker simultâneos](qa-concurrent-workers.json): quatro salários/settlements únicos, caixa −800.000c, 30 recibos de dia. |
| C12 | PASSOU | [Caixa 100c, débitos 60/50/10](qa-overdue-order.json): pagou 60, parou no de 50 e não saltou para 10; após crédito pagou restantes. |
| C13 | PASSOU | [Dois clubes](qa-finance-two-saves.json): projeção sem obrigação materializada previu 4.200.000c/799.600.000c em 31/01; realizado igual, abertura+delta=caixa, leitura prévia sem transação. |
| C14 | PASSOU | [Dois meses](qa-finance-multimonth.json), zero origem econômica duplicada. |
| C15 | PASSOU | [Dois saves e clubes](qa-finance-two-saves.json): enquanto A avançou, B manteve data/caixa/obrigações/transações; depois B realizou seu próprio salário, com IDs de job e saldos separados. |
| D01 | PASSOU | [Contrato inicial](qa-initial-contracts.json): escolhido 1 ano ancorado em 01/01/2027; após avanço/reabertura em 02/01, fim preservado em 01/01/2028 e duração caiu. |
| D02 | PASSOU | [Elenco/ficha](qa-browser.json), mesmo atleta 2 anos→1 ano 11 meses 1 dia. |
| D03 | PASSOU | [Sorteio real](qa-initial-contracts.json): outro clube, 3 anos, início 01/01/2027 e fim 01/01/2030. |
| D04 | PASSOU | [Sorteio real](qa-initial-contracts.json): outro clube, 4 anos, início 01/01/2027 e fim 01/01/2031. |
| D05 | PASSOU COM LIMITE | [Origem imutável](qa-initial-contracts.json): evento de inicialização resolveu início 01/01/2027 e contrato de 1 ano permaneceu ancorado após reabertura. A conversão [snapshot_v1 sintética](qa-official-legacy.json) abriu/avançou, mas não é save histórico pessoal. |
| D06 | PASSOU NO RETESTE | Falha histórica [QA-024-12](qa-unknown-contract-before.json); [roster/ficha/diretório](qa-unknown-contract.json) 8/8 classificaram `unknown` sem pré-contrato; [alerta legado](qa-unknown-legacy-alert.json) 7/7 ficou invisível e foi inativado no checkpoint. |
| D07 | PASSOU COM FIXTURE | [Renovação simulada](qa-contract-identity.json): novo termo de 02/07 substituiu fim 01/07 e termKey antigo ficou inativo; writer jogável de renovação não existe nesta task. |
| D08 | PASSOU | [Vínculo e salário](qa-expired-salary.json): termo [01/01,15/01) 10.000c gerou 4.516c pró-rata liquidados em 31/01; worker até 01/03, zero obrigação fevereiro, perfil vencido e uma transação. Fixture inválida anterior preservada [aqui](qa-expired-salary-invalid-fixture.json). |
| D09 | PASSOU | [Unitário 10/10](qa-operacional.md), 1 dia restante. |
| D10 | PASSOU NO RETESTE | Falha histórica [QA-024-03](qa-operacional.md); [reteste civil](qa-contract-boundary-retest.json) confirmou 28/02/2027 e 29/02/2028 como seis meses e elegibilidade aos 24 anos. |
| D11 | PASSOU | [Limiar comum e bissexto](qa-endmonth-alert.json): véspera 27/02/2027 e 28/02/2028 fora de seis meses/sem alerta. |
| D12 | PASSOU | [Limiar comum e bissexto](qa-endmonth-alert.json): 01/03/2027 dentro do prazo, alerta único persistido; 29/02/2028 entrou no limiar. |
| D13 | PASSOU PARCIAL | [Fim 31/01](qa-endmonth-alert.json): em 30/01 resta um dia no domínio; save/API focal desta borda não executado. |
| D14 | PASSOU | [Domínio e worker](qa-endmonth-alert.json): 28/02/2027 e 29/02/2028 foram limiares corretos em API/DB/alertas. |
| D15 | PASSOU PARCIAL | [Origem 29/02/2028](qa-endmonth-alert.json) + 1 ano resultou 28/02/2029 no domínio; save iniciado nessa data não foi montado. |
| D16 | PASSOU | [Mesmo atleta](qa-initial-contracts.json) teve prazo igual em elenco/ficha/diretório; [origem desconhecida](qa-unknown-contract.json) igual nas três leituras. |
| D17 | PASSOU | [Reload e login](qa-browser.json), prazo atualizado persistiu. |
| D18 | PASSOU COM LIMITE | [Base v2](qa-initial-contracts.json) e [snapshot_v1 sintético oficial](qa-official-legacy.json) abriram, avançaram um dia e mantiveram prazo coerente; snapshot é conversão controlada com contratos placeholder, não save histórico real. |
| E01 | PASSOU NO RETESTE INTEGRADO | Falha histórica [QA-024-03](qa-operacional.md); [QA independente](qa-endmonth-alert.json) gravou alerta único em 28/02/2027 e 29/02/2028, metadata exata e sem duplicata no dia seguinte. |
| E02 | PASSOU | [20/06→10/07](qa-alert-cross.json), alerta em 01/07. |
| E03 | PASSOU | [Homônimos](qa-contract-identity.json): atleta de 23 anos recebeu alerta, sem elegibilidade de pré-contrato; outro de 24 era elegível. |
| E04 | PASSOU | [Aniversário](qa-contract-identity.json): atleta completou 24 em 02/01, permaneceu alertado e tornou-se elegível temporalmente. |
| E05 | PASSOU NO RETESTE | [Falha histórica](qa-initial-alert-before.json); [3 meses](qa-initial-alert.json), [1 dia](qa-initial-alert-one-day.json) e [origem anterior](qa-initial-alert-legacy-origin.json) passaram 12/12 cada: alerta persistido sem avançar dia, replay/isolamento. |
| E06 | PASSOU NO BACKEND | [Cinco leituras após reinício](qa-contract-identity.json): contagens de eventos/recibos e alertas estáveis; reload visual específico ainda não executado. |
| E07 | PASSOU | [Nova composição/backend](qa-contract-identity.json) releu dois alertas vigentes sem mudar identidade ou persistência. |
| E08 | PASSOU COM FIXTURE | [Renovação simulada](qa-contract-identity.json): alerta do termo antigo inativado; writer de renovação é futuro. |
| E09 | PASSOU COM FIXTURE | [Novo termo](qa-contract-identity.json): limiar 02/01/2027 gerou exatamente uma linha ativa com novo termKey, data de criação igual ao limiar. |
| E10 | PASSOU | [Dois Alex no mesmo clube](qa-contract-identity.json): alertas ativos separados por ocorrência e termKey. |
| E11 | PASSOU | [Dois saves](qa-contract-identity.json): mesmo atleta em ambos; só primeiro gerou alertas, revisões/eventos/recibos do segundo intactos. |
| E12 | PASSOU | [Outro clube](qa-contract-identity.json): atleta do Lakeside com termo no limiar não surgiu nos alertas do gestor Northvale. |
| E13 | PASSOU NO RETESTE | Falha histórica [QA-024-12](qa-unknown-contract-before.json); [API/DB](qa-unknown-contract.json) não ofereceu/gravou alerta, e [linha legada](qa-unknown-legacy-alert.json) foi ocultada e inativada. |
| E14 | PASSOU | [31/01 combinado](qa-match-alert-order.json): finança liquidada, alerta de seis meses criado e partida manual bloqueou ao fim do dia. |

Caso adicional **QA-024-04 PASSOU NO RETESTE**: [falha histórica](qa-expired-alert.json) deixou alerta ativo após o fim; [nova prova PostgreSQL](qa-expired-alert-retest.json) encontrou `active=false` em 02/01/2028, 16 verificações passaram e o cleanup preservou o catálogo.

**QA-024-05 PASSOU NO RETESTE DE SELEÇÃO**: [falha histórica](qa-revenue-agenda-before.json) com TV mensal real de 10.000 centavos em 31/01/2027, salário positivo zero e nenhuma obrigação materializada retornava contrato em 01/07; [mesmo cenário após patch](qa-revenue-agenda.json) retornou finanças 31/01 e job com esse alvo. [Cleanup da variante histórica](qa-revenue-cleanup.json) e cleanup do reteste passaram. Liquidação e reconciliação da TV mensal permanecem não testadas nesta prova.

**QA-024-06 PASSOU NO RETESTE API/DB**: [falha histórica](qa-future-contract-api-before.json) com vigência 01/07–01/08 e mundo em março classificava ativo/elegível e alertava antes do início; [reteste 10/10](qa-future-contract-api.json) retornou `future`, inelegível, sem alerta; linha prematura legada própria inativou e reativou única em 01/07, com limiar efetivo em 01/07.

**QA-024-07 PASSOU NO RETESTE DE SELEÇÃO**: [falha histórica](qa-revenue-annual-before.json) sem atletas/salários/partidas: primeira parcela de 240.000 centavos liquidada em 31/12/2027, mas segunda válida em 31/12/2028 sumia. [Mesmo cenário após patch](qa-revenue-annual.json) passou 9/9 checks e criou segundo job para 31/12/2028; a liquidação dessa segunda parcela não foi rodada pelo QA.

**QA-024-08 PASSOU NO RETESTE DE SELEÇÃO**: [falha histórica](qa-staff-agenda-before.json) de staff vigente com vencimento 31/01 e `Continuar` no-op; [mesmo cenário após patch](qa-staff-agenda.json) apontou 31/01, e [termo que começa em abril](qa-future-salary.json) apontou 30/04. Ambos 7/7, sem obrigação prévia; liquidação não foi exercitada por este QA.

**QA-024-09 PASSOU NO RETESTE**: [falha histórica](qa-premature-alert-get-before.json) expôs linha prematura legada no GET; [mesmo cenário após patch](qa-premature-alert-get.json) ocultou atleta, 7/7 checks e cleanup completo. E07/E09 foram depois exercitados com [reinício e novo termo](qa-contract-identity.json).

**QA-024-10 PASSOU NO RETESTE**: [falha histórica](qa-initial-alert-before.json) de save recém-criado já dentro de seis meses, sem outro compromisso; [três cenários](qa-initial-alert.json) passaram com alerta corrente síncrono, revisão/evento/recibo, sem job/data, replay da chave e outro save intacto.

**QA-024-11 PASSOU NO RETESTE**: [falha histórica](qa-recovery-alerts-before.json) aceitava alerta com owner adulterado; [nova prova 25/25](qa-recovery-alerts.json) rejeitou a cópia QA adulterada e preservou a cópia íntegra com 1 alerta/48 lançamentos. Limite: restauração viva de cópia não é uma operação entregue nesta TASK.

**QA-024-02 PASSOU NO CHROMIUM**: [22/22 checks](qa-browser.json) validaram datas civis em desktop e dois telefones, com UI/API/DB e cleanup. **T24-REV-005 PASSOU EM DUAS ROTAS**: [job](qa-browser-retry.json) e [alerta corrente sem job](qa-browser-alert-retry.json) recuperaram resposta perdida após poll, sem duplicar efeito. **T24-REV-006 PASSOU NO RETESTE**: [falha original](qa-browser-loading-before.json) de agenda vazia prematura; [reteste 5/5](qa-browser-loading.json) mostrou carregamento explícito até o GET.

## Complemento de QA — avanço civil e barra — 22/12/2026

| Caso | Estado | Evidência/limite |
|---|---|---|
| Um job mira exatamente o próximo dia; fechamento e virada em jobs separados | Implementado localmente; prova histórica do autor não independente | [AVANCO-DIARIO-E-VIRADA.md](estrutural-pc-t-2026-12-21/AVANCO-DIARIO-E-VIRADA.md); faltam três séries por calendário medidas de clique até tela. |
| Barra indeterminada, data-alvo, aria-busy, estado terminal | Implementado localmente; teste E2E ainda não executado nesta revisão | E2E focal atualizado; falta Chromium real em desktop e telefone paisagem e conferência visual de resultado. |
| Retry idempotente do mesmo job recuperável, escopo por save, diagnóstico recusado | Unitário 5/5; PostgreSQL/HTTP/navegador pendentes | `backend/tests/unit/world-advance-retry.test.ts`; corrida real com worker ainda não provada. |
| Cluster QA oficial com migrations até 0049, dados próprios vazios e catálogo fixado | Bloqueado no primeiro preflight; novo cluster 5434 autorizado e em preparação | URL anterior apontava ao cluster protegido 5432 e não foi usada para escrita. A prova do novo cluster será anexada após identidade e preflight. |
| Saldo insuficiente, salários, TV, patrocínio, créditos entre clubes, alertas e ledger comparados por obrigação/clube | Não testado nesta retomada | A prova anterior annual reporta 3.326 clubes; ainda faltam as séries atuais, snapshots `snapshot_v1`/`catalog_base_v2` e extração completa por data. |
| Lint, typecheck, arquitetura, suíte, build e E2E | Parcial | Lint, typecheck, arquitetura, build e unit retry 5/5 passaram. Suíte completa, E2E e QA de DB aguardam QA 5434. |
