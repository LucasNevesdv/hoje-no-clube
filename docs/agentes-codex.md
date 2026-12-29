# Agentes especializados do Codex no FUTEBAS

## Configuração e autoridade

Há quatro papéis em `.codex/agents/`. `.codex/config.toml` habilita subagentes e limita a três threads filhas simultâneas; isso é um **teto, não uma meta**. Modelo e esforço são herdados do coordenador, sem fixar um modelo que talvez não esteja disponível. A [documentação oficial de subagentes](https://learn.chatgpt.com/docs/agent-configuration/subagents) descreve esses arquivos e informa que as permissões da sessão principal são herdadas.

**ChatGPT determina quem será chamado por meio da seção `DELEGAÇÃO DESTA EXECUÇÃO` do prompt enviado por Lucas.** Sem nome de agente, o coordenador trabalha sozinho. Nomear apenas `revisor` autoriza somente o revisor. Esta configuração não inicia agentes automaticamente. Os agentes não decidem convocar colegas; se surgir necessidade nova, o coordenador explica e pede orientação, salvo autorização prévia no próprio prompt. Não usar quatro por rotina ou medir qualidade pela quantidade de agentes.

| Papel | Quando usar | Produto e dados |
| --- | --- | --- |
| `engenheiro_software` | Diagnóstico sistêmico e decisão técnica com alternativas, riscos e provas. | Leitura, sem mutações. |
| `desenvolvedor` | Implementação/correção autorizada com arquivos e critérios atribuídos. | Único editor de produto da execução. |
| `revisor` | Auditoria independente de patch ou de risco delimitado. | Leitura, sem mutações. |
| `qa_tester` | Prova funcional e exploração adversarial com oráculos reais. | Testes/evidências só se autorizados; sem editar produto. |

## Contratos e fluxo

O coordenador envia uma missão curta: **objetivo; escopo permitido/proibido; baseline/commit; caminhos e regras pertinentes; premissas; critérios de sucesso; artefato esperado; orçamento relativo; condição de parada**. Não manda o repositório inteiro nem longos relatórios repetidos. Cada agente lê apenas o contexto necessário em `AGENTS.md`, plano/escopo oficiais, decisões, `STATUS.md` e QA. Sem informação decisiva, retorna `BLOQUEADO` em vez de inventar uma regra.

O retorno de missão curta cabe em até uma página: resultado, arquivos/funções/linhas, evidência, riscos, testes feitos e não feitos, status (`CONFIRMADO/REPRODUZIDO`, `HIPÓTESE`, `NÃO TESTADO`, `BLOQUEADO`) e decisão recomendada. Achados recebem ID, severidade, impacto e reprodução; logs extensos ficam em evidências. O coordenador verifica a prova antes de consolidar e não registra aceite por Lucas.

Gate de qualidade: requisito entregue precisa de oráculo e evidência verificável. Falha comprovada, achado BLOCKER/HIGH do escopo ou teste crítico não executado mantém a task aberta para correção ou diagnóstico; uma execução verde isolada não encerra incidente intermitente sem causa demonstrada. A recomendação do agente não substitui a decisão do coordenador nem o aceite humano.

| Agentes designados no prompt | Exemplo de seleção e ordem |
| --- | --- |
| 0 | Consulta simples sobre um documento: coordenador lê e responde sem `spawn_agent`. |
| 1 | `revisor` examina um diff de segurança delimitado; coordenador confere o achado. |
| 2 | `engenheiro_software` mapeia um fluxo e, depois, `desenvolvedor` implementa o plano autorizado. |
| 3 | `engenheiro_software` analisa; `desenvolvedor` edita; `revisor` audita o patch. |
| 4 | Em trabalho amplo autorizado: engenheiro planeja, desenvolvedor implementa, revisor audita e QA testa; etapas dependentes são sequenciais, com correção e reverificação quando necessário. |

Exemplo de missão curta para `revisor`: “Na TASK-ID autorizada, compare o diff entre os SHAs informados apenas em `backend/src/modules/finance/`; procure falhas de autorização e rollback; devolva achados com linha, reprodução e status em até uma página; somente leitura; pare após o relatório.” Exemplo para `qa_tester`: “Na TASK-ID autorizada, confira o fluxo da rota indicada no Chromium e na API, usando apenas banco de QA previamente verificado; registre dois casos negativos, oráculos e evidências; não altere produto; pare após a matriz.” O coordenador substitui `TASK-ID` e os caminhos por um escopo real antes de convocar.

Paralelizar apenas investigações independentes de leitura quando houver ganho real de prazo ou qualidade. Manter um editor de produto e um processo pesado de teste por PostgreSQL de cada vez. Preferir zero agentes para saudação, configuração simples, consulta ou edição localizada sem ganho independente. O coordenador pode escolher um conjunto menor do que o teto configurado, mas nunca ampliar além dos nomes autorizados.

## Proteção e limites

Instruções TOML são regras de conduta, **não sandboxes separados**. Filhos herdam permissões, ferramentas e MCP da sessão principal. Ninguém lê ou publica `.env`, senhas, cookies, tokens ou dumps pessoais. `gestor_futebol_dev` e saves pessoais são preservados. Mesmo `gestor_futebol_test` pode conter dados restaurados, como ocorreu no PC 2: nome, owner, marcador, estado e necessidade de preservação devem ser verificados antes de escrever; reset ou outra operação destrutiva requer autorização e prova de descartabilidade. Use banco de QA isolado quando essa prova não existir.

Uma task por execução, sem aceite em nome de Lucas. O QA pode criar cenários em arquivos atribuídos somente com autorização explícita; o revisor e o engenheiro permanecem em leitura. O protocolo completo de QA está em `docs/decisoes/2026-12-13-protocolo-qa-por-task-e-60-temporadas.md`.

## Validação anterior

No commit `abcc1e354c0f36bf67eae18ccc37502bd1d6fa5a`, `codex-cli 0.178.0-alpha.5` carregou a configuração com `--strict-config` e delegou uma leitura ao `engenheiro_software`. Os outros três nomes apareceram no esquema, mas não tinham prova operacional. Uma tentativa `--ephemeral` falhou por ausência de rollout da thread filha e não foi contada. O painel visual do VS Code não foi verificado; o executável CLI pertence à extensão instalada.

## Validação da revisão de 15/12/2026

Foram usados `codex-cli 0.178.0-alpha.5`, `codex exec --strict-config --sandbox read-only --json` e missões curtas, em sequência. Nos registros locais de cada thread, a chamada `spawn_agent` contém o `agent_type` indicado abaixo e o subagente concluiu antes do teste seguinte. Nenhuma missão autorizou edição, teste de produto, navegador ou consulta ao banco.

| Seleção | Thread principal | Prova observada |
| --- | --- | --- |
| Nenhum agente | `01a27a7c-0259-7152-a52e-4f547bf48f60` | Respondeu `max_concurrent_threads_per_session = 3`; **zero** chamadas `spawn_agent`. |
| `engenheiro_software` | `01a27a7c-6662-71d2-9b3c-254cf7d75059` | `agent_type=engenheiro_software`; confirmou que o `COMMIT` segue a operação e que há tentativa de `ROLLBACK` em erro; marcou como hipótese a validação de `isolationLevel`. Leu `postgres-unit-of-work.ts`. |
| `desenvolvedor` | `01a27a7c-f62b-7361-9eb9-6daebfe7dd52` | `agent_type=desenvolvedor`; localizou `planCategoryPayments` em `obligations.ts` e o teste unitário `finance-obligations.test.ts` para uma correção hipotética; declarou testes e execução não realizados. |
| `revisor` | `01a27a7e-2892-7543-8c17-9cecad84f593` | `agent_type=revisor`; propôs contraexemplo **hipotético** para as linhas 190–200 de `obligations.ts` e afirmou que o trecho não comprova bug. |
| `qa_tester` | `01a27a7e-acec-7e82-b54a-32cf2124f58d` | `agent_type=qa_tester`; descreveu dois casos negativos textuais para `planCategoryPayments`: saldo `-1` e parada no primeiro pagamento que não cabe. Não executou testes. |

A primeira tentativa com `revisor` (thread `01a27a7d-9a7c-7d92-abd6-fb7e3489bfa7`) recebeu resposta do coordenador sem `spawn_agent`; foi descartada como prova operacional. A repetição explícita acima concluiu. Os quatro papéis estão, assim, **operacionalmente validados na CLI**. O painel visual do VS Code continua **NÃO TESTADO**; a CLI usada é o executável incluído na extensão Codex instalada.

Após aprofundar os quatro arquivos TOML com seções de mandato, entrada, método, gates, entrega e limites, repetimos a prova sobre a **versão final**. A thread principal `01a27a83-723b-7360-8e9b-ce851d747d34` executou `spawn_agent` com `agent_type=engenheiro_software`, `desenvolvedor`, `revisor` e `qa_tester`, nessa ordem, sempre com `wait_agent` antes da convocação seguinte. Os quatro concluíram: o engenheiro identificou COMMIT/ROLLBACK; o desenvolvedor localizou `planCategoryPayments` e seu teste; o revisor propôs um contraexemplo hipotético sem confirmar defeito; o QA propôs dois casos negativos sem executá-los. A execução usou `--strict-config --sandbox read-only`, terminou com código 0 e não editou arquivos nem consultou banco. A evidência está no rollout local dessa thread; a prova operacional anterior inclui o controle sem agente.

`git diff --check` passou; só os sete arquivos de configuração/documentação previstos mudaram. Antes e depois das provas, ambos os bancos mantiveram 24 migrations, zero contas e zero saves; o catálogo ativo de desenvolvimento permaneceu no SHA oficial. `npm test` e E2E de produto não foram executados, pois a revisão altera apenas a configuração dos agentes. Nenhum aceite de task foi registrado.

Nas revisões de motor, o revisor segue o [protocolo permanente de realismo](qa/realismo-e-variabilidade-do-motor.md), refaz os indicadores no SHA publicado e verifica a experiência do jogador com sementes independentes.
