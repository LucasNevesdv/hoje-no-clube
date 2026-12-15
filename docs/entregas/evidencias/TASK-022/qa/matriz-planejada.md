# TASK-022 — matriz independente de QA (plano antes da implementação)

Estado: **planejado, nenhum cenário executado**. Baseline de planejamento: `8498377d0d2ce848e1f4c1d16e2cd1b858803323`; o SHA de execução será registrado separadamente. Escopo: folha, TV e patrocínios iniciais; a interface detalhada pertence à TASK-023. Toda escrita exige o cluster QA 5433 validado por identidade, owner, marcador, migrações, contas/saves e processos, usando `qa-run.ps1`; os bancos 5432 e as cópias originais são somente leitura.

## Oráculos comuns

Em cada caso, registrar save/formato, clube, contrato ou termo, competência, data mundial, saldo inicial, obrigação (`source_type`, `source_id`, parcela, `origin_fingerprint`, vencimento e estado), evento/outbox, transação, partidas do ledger e saldo final. Comparar o cálculo **independente em centavos** ao PostgreSQL e à API quando houver consumidor. Verificar `sum(amount_cents)=0` por transação, `cash=opening+sum(cash entries)`, nenhum caixa negativo e nenhuma duplicação por identidade econômica. Valor a receber só altera caixa após vencimento. A prova de isolamento usa duas contas e dois saves descartáveis distintos.

## Matriz mínima

| ID | Risco e ação independente | Resultado e prova exigidos | Prioridade |
|---|---|---|---|
| Q22-01 | Salário devido com caixa acima do valor | Uma obrigação liquidada integralmente, débito exato e evento único | S1 |
| Q22-02 | Caixa exatamente igual ao salário | Saldo zero, quitação integral sem alerta | S1 |
| Q22-03 | Caixa um centavo abaixo | Nenhum débito parcial, atraso e alerta corretos | S1 |
| Q22-04 | Caixa zero | Dívida preservada, saldo zero, alerta com falta integral | S1 |
| Q22-05 | Creditar caixa após atraso e reprocessar | Uma quitação posterior, dívida e alerta conciliados, dias de atraso pela data mundial | S1 |
| Q22-06 | Dois salários vencidos, saldo para apenas um | Ordem alfabética D02 e parada no primeiro impagável, inclusive acentos | S1 |
| Q22-07 | Dois homônimos com IDs/ocorrências diferentes | Obrigações distintas e ordem estável por identidade | S1 |
| Q22-08 | Termo inicia no meio do mês | Pró-rata em dias reais, nada antes do ingresso | S1 |
| Q22-09 | Termo termina no meio do mês | Pró-rata até o dia de corte exclusivo, nenhuma folha futura | S1 |
| Q22-10 | Renovação com novo salário no mês | Duas faixas temporais sem sobreposição e soma exata | S1 |
| Q22-11 | Transferência entre dois clubes na data efetiva | Um pagador por dia, saída imediata/futura sem lacuna | S1 |
| Q22-12 | Transferir com dívida anterior | Dívida antiga mantém clube devedor e pode ser quitada depois | S1 |
| Q22-13 | Empréstimo e retorno representados em termos | Pagador muda no intervalo e retorna; sem duplicação | S1 |
| Q22-14 | Contrato master mensal ativo | Uma parcela mensal, valor e data contratados | S1 |
| Q22-15 | Contrato anual sintético válido | Uma parcela anual no vencimento; nenhum duodécimo extra | S1 |
| Q22-16 | Patrocínio expirado | Último vencimento válido; nenhum crédito novo após fim | S1 |
| Q22-17 | Clube sem contrato ativo | Zero obrigação e zero crédito fictício | S1 |
| Q22-18 | Master e comum simultâneos | Duas origens distintas, um de cada tipo, sem confusão com ofertas | S1 |
| Q22-19 | TV anual parcelada | Soma de parcelas igual ao valor anual, restos em centavos determinísticos | S1 |
| Q22-20 | TV vence amanhã, hoje e ontem | Caixa só muda no vencimento/processamento devido | S1 |
| Q22-21 | Clubes do mesmo país em divisões diferentes | Valores oficiais distintos conforme contrato; não usar valor uniforme | S2 |
| Q22-22 | Clubes em países de mercados diferentes | Valores oficiais distintos e origem do catálogo fixada | S2 |
| Q22-23 | Total anual não divisível por 12 | Partilhas exatas, sem centavo criado/perdido | S1 |
| Q22-24 | Passar 31/01→01/02 | Competências/vencimentos únicos, pró-rata por dias de cada mês | S1 |
| Q22-25 | Passar dezembro→janeiro | Novo ano sem repetir dezembro nem antecipar janeiro | S1 |
| Q22-26 | Fevereiro de 2028 | Divisor 29 e término correto, inclusive contrato no dia 29 | S1 |
| Q22-27 | Save de calendário anual | Entrada de janeiro limita cobrança ao início da carreira | S1 |
| Q22-28 | Save de calendário cruzado | Entrada de julho limita cobrança, mantendo contrato/temporada corretos | S1 |
| Q22-29 | Parar e reiniciar worker | Obrigações, liquidações e eventos permanecem únicos | S1 |
| Q22-30 | Dois workers sobre a mesma competência | Unicidade no banco, sem pagamentos/eventos duplicados | S1 |
| Q22-31 | Falha PostgreSQL entre obrigação/evento/ledger | Rollback completo ou retomada íntegra, sem estado órfão | S0 |
| Q22-32 | Criar e restaurar cópia de save QA | Termos, agenda, ledger e cursor recuperados sem duplicação | S0 |
| Q22-33 | Conta B consulta/processa conta A | Negado, sem dados ou lançamentos de A | S0 |
| Q22-34 | Save B na mesma conta | Processamento de A não altera B | S0 |
| Q22-35 | Reconciliar dinheiro e origem | Livro de partidas fecha em zero; caixa por clube bate e cada origem é rastreável | S0 |
| Q22-36 | `snapshot_v1` e `catalog_base_v2` | Mesmo contrato econômico efetivo produz o mesmo resultado | S1 |
| Q22-37 | Carreira legada anterior à migration | Abre sem alteração retroativa de saldo; primeira competência correta | S1 |

### Recuperação e legado: provas adicionais independentes

| ID | Preparação/ação em QA | Resultado exigido | Prioridade |
|---|---|---|---|
| Q22-38 | Criar cópia íntegra após gerar termos, cursor e obrigações recorrentes; restaurar em save QA | Diagnóstico válido, termos/cursor/agenda/ledger preservados, reprocessamento sem duplicar | S0 |
| Q22-39 | Adulterar uma **cópia QA descartável** em termo (valor/vigência/origem) e outra em cursor/progresso, deixando o original intacto | Diagnóstico rejeita ambas com erro específico; nenhuma restauração parcial ou mutação do save de origem | S0 |
| Q22-40 | Abrir save legado `catalog_base_v2` com override de contrato ativo sem datas, depois override liberado sem datas | Sem perda silenciosa de responsabilidade nem travamento geral do worker; resolução ou bloqueio localizado explícito com evidência | S1 |

## Ensaios adicionais

- Repetir geração e liquidação com a mesma data, com data já visitada e após resposta perdida depois do COMMIT. Repetir com outra chave de transporte e mesma origem econômica.
- Salário mensal de um centavo em competência parcial, vencimento no limite da vigência, remuneração acima de `bigint`, data inválida, contrato sem titular e patrocinador ausente. Rejeições devem ser atômicas.
- Evento de atraso: emitido na primeira transição, identifica pessoa/clube/competência/vencimento/valor/dias; avanço de data atualiza o estado sem repetir o mesmo fato. Consequências de moral/crise não são esperadas nesta task.
- Funcionários: verificar se existe **termo contratual efetivo**. Perfil editorial/salário projetado sem contrato não autoriza despesa. Se não houver contrato, testar o adaptador com termo de QA e registrar a limitação da base oficial.
- Recovery deve validar a semântica das novas tabelas, não apenas FK/PK ou presença de linhas. Comparar hash/quantidade/valores antes da cópia e após restauração; adulteração pode ser feita apenas em payload de cópia descartável no cluster QA.
- Concorrência com liquidação interclubes D02: crédito recebido no mesmo dia antes da ordem de pagamentos, sem alerta falso; dívida sem cobertura continua aberta.

## Progressão financeira de cinco anos

Criar carreiras QA reais em calendário anual e cruzado, com clubes representativos de continentes, divisões e portes distintos. Fixar origem e SHA de catálogo; avançar **60 competências consecutivas por carreira**, com datas mundiais, vencimentos e vigências efetivamente diferentes, invocando o produtor e o worker reais sobre PostgreSQL. O mecanismo controlado de avanço será limitado ao QA e documentado; esta prova é financeira, sem simular 60 temporadas esportivas. Para tornar a auditoria viável, manter uma trilha detalhada dos clubes selecionados e totais do save a cada mês. Em cada competência, salvar termos ativos/encerrados, obrigações por tipo/estado, total devido/pago/recebido, caixa, alertas e eventos. Calcular o esperado independentemente a partir dos contratos, inclusive expiração de patrocínio aos 24 meses e fim de vínculos. Repetir meses 1, 12, 24, 25, 48 e 60, reiniciar worker em uma fronteira e provar contagens/saldos idênticos. Assim, a prova não se reduz a 60 chamadas iguais com o mesmo estado.

**Carga separada:** medir um mês completo do catálogo oficial de **78.405 ocorrências de atletas e 3.326 clubes** em save QA isolado, com tempo, linhas geradas/liquidadas, p50/p95 dos lotes, consultas relevantes e tamanho do banco. Não extrapolar a partir da amostra de clubes para declarar desempenho global. Executar essa medição com uso exclusivo do cluster QA e sem outra suíte pesada concorrente.

## Navegador e gates

Executar `npm run dev` pelo wrapper QA com catálogo oficial no banco QA dev, após verificação de identidade. Inventariar rotas e ações disponíveis: login, slots, criação/carregamento, Central, Elenco, Ficha, Escalação/formações/escolhas técnicas, Financeiro, menu, troca de carreira, refresh e persistência. Validar Chromium desktop 1440×900 e telefone paisagem 844×390 com toque emulado, além de HTTP 500, console, carregamento e lentidão. Cruzar caixa exibido e API com SQL. A TASK-023 ainda não entrega a tela detalhada da agenda.

Depois do patch: lint, typecheck, arquitetura, Vitest com PostgreSQL QA, E2E Chromium com base QA recém-provisionada e reutilizada, build, `git diff --check`, snapshots de 5432 antes/depois e relatório de defeitos por ID/severidade/reprodução/evidência/correção/revalidação. Uma suíte serial que pula cenários por falha não satisfaz o gate.
