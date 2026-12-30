# Achados e pendências da TASK-030

Registro de 30/12/2026. A candidata inicial de produto é `a7b4b20`. As marcações abaixo distinguem os resultados observados dos gates ainda pendentes.

| ID | Origem | Achado | Estado |
| --- | --- | --- | --- |
| OP030-01 | Coordenador | Runner no checkout principal usou o banco de teste preservado em 5432 e aplicou migrations e fixtures. | Incidente publicado em `85b9a9c`. Após explicação, Lucas autorizou manter o estado atual e continuar no QA isolado. Exceção específica ao C22, sem aceite da TASK-030. |
| QA030-01 | QA | Revisão disciplinar máxima excedia a faixa suportada ao incrementar. | Corrigido na candidata inicial. Reexecução dos 37 oráculos passou. |
| QA030-02 | QA | Codec de cronologia aceitava exposição incompatível com entrada congelada e efeitos vazios perante lesão registrada. | Corrigido na candidata inicial. Passaram 34 casos verificáveis. Um caso sem entrada original tem limitação de informação documentada. |
| PERF030-01 | QA e engenharia | Lote isolado de 1.663 jogos gastava 1.309 ms e emitia 18,5 MB de JSON expandido. | Otimizado para 585 ms de cálculo e pacote de 3,14 MB. Mil partidas preservaram todos os acontecimentos. Qualificação do clique completo pendente. |
| DEV030-01 | Desenvolvedor | Codec agregado aceitava cartão de tipo `blue`. | Corrigido em `802fcff`, com validações de campos e relações. Sol executou 300 roundtrips independentes com entrada congelada, sem divergência. |
| SOL030-01 | GPT-6.1 Sol | Lesão natural retirava atleta antes de troca programada e provocava `TypeError` ao acessar seu slot. | Corrigido em `802fcff`. Revisor reproduziu novamente e confirmou `match_change_stale` nos dois modos, sem TypeError. |
| SOL030-02 | GPT-6.1 Sol | Sucesso de replay da origem sob nova chave K2 não vinculava K2 ao payload. Outro conteúdo podia usar K2 depois. | Corrigido em `802fcff`. Integração comprova recibo alias, conflito, concorrência e rollback; revisor confirmou a mudança por leitura, sem reexecutar PostgreSQL. |
| SOL030-03 | GPT-6.1 Sol | Lista disciplinar legada inválida ou pena com tipo inválido virava ausência de suspensão na elegibilidade. | Corrigido em `802fcff`. Revisor repetiu seus dois casos e confirmou `eligibility_unknown`. |
| QA030-03 | QA e revisão | Membership sem vigências pode consumir pena de atleta cujo contrato expirou, mas cujo `clubId` permanece preenchido. | Reprodução e integração corrigidas em `802fcff`: resolvedor contratual compartilhado, consultas em lote constantes para 1 e 128 jogos. |
| QA030-04 | Desenvolvimento e revisão | Sem partida resolvida, histórico de suspensão de edição encerrada pode continuar como pendência na interface. | Corrigido em `802fcff`: janela oficial, adiamentos, fases e conflitos determinam o contexto; histórico permanece intacto. |
| DEV030-02 | Desenvolvedor | Instrução injetada combinada com saídas naturais permitia terminar com seis em campo. | Família e primeiro caso preservados em `dev-assercoes-r2.md`. Corrigido em `802fcff`, com diagnóstico sem resultado final nos dois modos. |
| STAT030-01 | QA | Dezesseis de 80 mil tentativas tiveram equipe abaixo de sete atletas. | Diagnósticos previstos pela seção 6.3 do roteiro, com sementes e cronologias abortadas preservadas. Regra de resultado por abandono permanece em aberto. |
| CI030-01 | Coordenador | Primeiro script de baseline falhou no lint por globals Node sem import explícito. | Corrigido em `94499c0`. A CI final da tarefa permanece como gate. |
| CI030-02 | Coordenador | Primeira candidata acrescentou projeção derivada de saúde e o teste de DTO esperava igualdade com o JSON bruto. | Corrigido em `802fcff`: teste conserva prova do JSON persistido sem mutação e verifica separadamente os campos derivados. Suíte da CI corretiva passou. |
| CI030-03 | Coordenador e GPT-6.1 Sol | CI `802fcff` falhou no E2E de condição desconhecida: a fixture `{}` recebia a baseline canônica 100%; teste esperava condição não informada. | Sol confirmou regressão de produto e rejeitou trocar a fixture para ocultá-la. Corrigido em `8d34500`: ausência continua ausente na interface, baseline interna é `estimated_neutral`, valores legados explícitos e estado persistido têm proveniência distinta. O QA repetiu quatro casos em Chromium, ausência e null nos dois modelos e viewports, zero 5xx. O E2E anterior foi preservado. CI final permanece como gate. |
| C20030-01 | QA e engenharia | Após commit de consequências, a releitura de contratos acionava projeção de saúde retroativa no alvo QA separado. | Primeiro smoke de 500 não liberou worldReady; alvo preservado. Corrigido em `f9ce7fe`: getter contratual nominal compartilha os resolvedores, sem projetar saúde nem carregar atributos. Falha anterior reproduzida nos dois modelos e 32 integrações aprovadas após o patch. Nova medição completa pendente. |

## Parecer inicial do GPT-6.1 Sol

O revisor confirmou o modelo pelos metadados de execução e examinou a candidata publicada em checkout independente. Testou 1.200 sementes próprias, com equivalência de placar, autores, cartões, lesões e efeitos físicos entre detalhado e agregado. Conferiu seis combinações D01 e a composição de recuperação com fisioterapia. Reproduziu os achados SOL030-01 e SOL030-03 no domínio e demonstrou o SOL030-02 com um executor de memória. Não acessou bancos nem alterou o produto.

O parecer inicial bloqueia o encerramento pelos achados, pelos gates de validação ainda pendentes e pela condição operacional C22. A TASK-030 continua em andamento e o aceite pessoal permanece aberto.

Na rodada corretiva de `802fcff`, o mesmo revisor confirmou as três correções e não comprovou novo bloqueio de produto. Permanecem os gates de C20, confirmação estatística, navegador completo e CI final. Esse parecer parcial não é aprovação final.

[Modelo do revisor](revisao-sol/modelo-verificado.json) · [Incidente operacional](incidente5432/registro.md) · [Matriz pré-declarada](qa/matrix-preregistered.md) · [Diagnóstico de custo](qa/cost-diagnostic-postoptimization/comparacao.md) · [Amostra natural](qa/discovery-v4/resultado.md)
