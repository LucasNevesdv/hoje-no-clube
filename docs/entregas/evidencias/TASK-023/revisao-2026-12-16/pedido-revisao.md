
# FUTEBAS — REVISÃO E CORREÇÃO DA TASK-023

## 1. Identificação e autorização

Ambiente: PC 2, computador de casa.

Repositório: `LucasNevesdv/hoje-no-clube`

Branch: `homologação`

Baseline revisado diretamente pelo ChatGPT:

`a1fe9aaaad423e43c996768188002451843ed998`

A GitHub Actions #59 passou.

Entretanto, a revisão independente do código identificou problemas funcionais que não foram detectados pelos 126 testes Vitest e 18 testes E2E.

A TASK-023 não está aprovada.

Lucas autoriza corrigir os problemas descritos, executar testes, registrar evidências, commitar e publicar em homologação.

Não iniciar a TASK-024.

## 2. DELEGAÇÃO DESTA EXECUÇÃO

Estão autorizados os quatro agentes profissionais, em fases dependentes.

### engenheiro_software

Missão de leitura:

Analisar a diferença entre projeções financeiras calculadas com obrigações materializadas e projeções baseadas nos contratos efetivos.

Estudar os mecanismos da TASK-022 e definir uma solução reutilizável, sem duplicar regras nem gerar obrigações futuras indevidamente.

Analisar a integração da interface com o comando existente de pagamento por categoria.

Entregar plano por arquivos, contratos, fontes de dados, invariantes e testes necessários.

### desenvolvedor

Único editor de código de produto.

Implementar as correções aprovadas pelo coordenador, preservar os contratos existentes, acrescentar testes de regressão e garantir compatibilidade entre os módulos financeiros.

### revisor

Auditar independentemente as correções.

Buscar duplicações de receitas, omissões de salários, erros de cálculo, divergências entre os dois formatos de save, problemas de autorização, idempotência e concorrência.

### qa_tester

Executar QA adversarial financeiro e de navegador.

Não limitar a validação aos testes desenvolvidos pelo implementador.

Encontrar falhas, registrar casos reproduzíveis, comprovar a persistência PostgreSQL e revalidar as correções.

Nenhum agente pode iniciar uma tarefa adjacente ou registrar aceite em nome de Lucas.

## 3. Contexto obrigatório

Leia:

- AGENTS.md.
- docs/agentes-codex.md.
- Escopo oficial, especialmente seção 17.
- Fichas das TASK-020, TASK-021, TASK-022 e TASK-023.
- Decisões D02 e convenções de competências contratuais.
- Relatórios das três tarefas financeiras anteriores.
- Protocolo permanente de QA.
- Controle de achados QA.

Não reiniciar a implementação do financeiro.

A tarefa é corrigir e complementar a solução atual.

Preservar os bancos originais, as carreiras pessoais, as cópias de recuperação e os arquivos locais não rastreados.

Não presumir que o banco de testes é descartável.

Utilizar PostgreSQL QA separado e comprovadamente seguro.

## 4. ACHADO FIN-023-01 — PROJEÇÕES CONTRATUAIS INCOMPLETAS

Severidade: alta.

### Evidência da revisão estática

No arquivo:

`backend/src/modules/finance/application/query-finance-overview.ts`

A consulta utiliza `readOverviewData` e chama `projectFinance` com `data.commitments`.

Em:

`backend/src/modules/finance/infrastructure/postgres/postgres-finance-store.ts`

`readOverviewData` obtém os compromissos da tabela `save_finance_obligations`, filtrando os não liquidados.

Em:

`backend/src/modules/finance/domain/overview.ts`

`projectFinance` calcula o saldo contratado a partir do caixa atual, recebíveis e pagamentos presentes nessa lista.

Entretanto, em:

`backend/src/modules/finance/application/finance-recurring-worker.ts`

O processamento materializa obrigações conforme as competências são alcançadas.

Logo, contratos válidos para meses futuros podem não possuir todas as obrigações persistidas.

### Reprodução obrigatória

Criar no PostgreSQL QA uma carreira em 01/01/2027.

Estabelecer contratos efetivos com:

- Caixa de R$ 20.000.000.
- TV anual de R$ 30.000.000, paga mensalmente.
- Patrocínios anuais de R$ 18.000.000.
- Folha salarial de R$ 3.000.000 mensais.
- Contratos ativos durante todo o ano.

Não materializar artificialmente as 12 competências financeiras antes da consulta.

Abrir a tela e consultar a projeção.

Resultado esperado em 31/12/2027, desconsiderando outras operações:

R$ 32.000.000.

Comprovar qual resultado a implementação atual apresenta.

Gerar regressão que falhe antes da correção e passe depois.

### Implementação exigida

Criar uma fonte de projeção contratual que combine:

1. Caixa efetivamente disponível.
2. Obrigações persistidas e ainda abertas.
3. Compromissos contratuais recorrentes que ainda não foram materializados.
4. Valores já liquidados, que não podem ser contabilizados novamente.
5. Estimativas não contratadas, sempre separadas.

Utilizar os contratos efetivos da carreira.

Não utilizar indiscriminadamente os valores originais do catálogo quando houver alteração contratual no save.

Não antecipar uma receita efetiva no ledger simplesmente para conseguir exibi-la na projeção.

### Reutilização das regras

Estudar e reaproveitar:

- `recurring-contracts.ts`.
- `finance-recurring-worker.ts`.
- Resolvedores de datas e vínculos efetivos.
- Termos salariais e cortes.
- Identidade econômica das obrigações existentes.

Preferir extrair a geração pura de compromissos recorrentes para uma estrutura que possa ser consumida pelo worker e pelo serviço de projeção.

Evitar copiar fórmulas em dois módulos diferentes.

O worker continuará responsável pela materialização e liquidação.

O serviço de projeção será exclusivamente de leitura.

### Deduplicação

Um salário futuro já materializado não pode aparecer duas vezes na projeção.

Uma parcela de TV já recebida não pode aparecer como receita futura.

Utilizar as identidades econômicas existentes ou representação equivalente comprovadamente estável:

- Tipo de origem.
- Identidade do contrato.
- Clube.
- Competência.
- Parcela.

Não deduplicar pelo valor ou nome do beneficiário.

Dois jogadores homônimos com salários iguais continuam sendo duas obrigações distintas.

### Contratos expirados

Respeitar:

- Encerramento.
- Renovação.
- Transferência.
- Empréstimo.
- Liberação.
- Responsabilidade salarial efetiva.
- Proporcionalidade.
- Vencimentos reais.
- Vigência de patrocínios.
- Vigência da distribuição televisiva já contratada.

Não fabricar renovações futuras de patrocínios ou TV.

Valores ainda não contratados devem ser classificados como estimativas, quando existir base válida para estimar.

### Cenários temporais

Comprovar:

- Projeção em janeiro.
- Projeção no meio do mês.
- Projeção em dezembro.
- Carreira iniciada em julho.
- Fevereiro de ano bissexto.
- Contrato encerrado antes de dezembro.
- Patrocínio pago anualmente.
- Parcela mensal já liquidada.
- Parcela futura materializada.
- Salários vencidos ainda não pagos.
- Mudança de clube durante o mês.
- Ausência de contrato.
- Reprocessamento do worker.

A projeção não deve variar incorretamente apenas porque o worker materializou um compromisso que já era conhecido.

Se nenhuma nova decisão econômica ocorreu, a materialização de uma obrigação prevista não deve alterar seu valor total projetado.

## 5. ACHADO FIN-023-02 — PAGAMENTO POR CATEGORIA AUSENTE NO FRONTEND

Severidade: alta.

### Evidência

Em:

`frontend/src/features/finance/finance-api.ts`

Não existe cliente HTTP para execução do pagamento por categoria.

Em:

`frontend/src/features/finance/finance-screen.tsx`

A agenda apresenta obrigações, mas não oferece ação de quitação.

A infraestrutura de backend já existe:

`POST /saves/:saveId/finance/clubs/:clubId/obligations/pay-category`

Localizada em:

`backend/src/presentation/http/finance-routes.ts`

O caso de uso está em:

`backend/src/modules/finance/application/finance-obligations-application.ts`

Não criar outro comando financeiro.

### Implementação visual e funcional

Adicionar uma seção de obrigações em atraso.

Agrupar as dívidas pelas categorias reais existentes.

Exibir para cada categoria:

- Nome compreensível ao jogador.
- Quantidade de obrigações vencidas.
- Total devido.
- Caixa disponível.
- Ação para pagar a categoria.

Não apresentar categorias inexistentes ou botões para dívidas que o clube não possui.

Exemplos de categorias possíveis:

- Salários dos jogadores.
- Salários dos funcionários.
- Transferências.
- Empréstimos.
- Obras.

Utilizar os códigos de categoria persistidos e um mapeamento de apresentação em português.

### Pagamento

A ação deve utilizar o endpoint existente.

Enviar:

- Identidade da categoria.
- `expectedRevision` atual.
- Chave idempotente.

A chave deve permanecer consistente durante retries da mesma tentativa.

Impedir envio acidental concorrente enquanto uma solicitação está em andamento.

Não confiar na prevenção visual para garantir idempotência: a autoridade continua sendo o backend.

A resposta deve informar:

- Saldo anterior.
- Saldo restante.
- Quantidade e valor efetivamente quitados.
- Obrigações pendentes.
- Primeiro beneficiário que não pôde ser pago.
- Categorias que continuam com atraso.

Após a confirmação, atualizar caixa, extrato, agenda, alertas, projeções e prévia da central.

### Regra D02

Reproduzir no PostgreSQL real:

- Ana: R$ 60.
- Bruno: R$ 50.
- Carlos: R$ 10.
- Saldo disponível: R$ 100.
- Todos com obrigações vencidas da mesma categoria.

Resultado:

- Ana recebe integralmente R$ 60.
- Bruno permanece sem receber.
- Carlos permanece sem receber.
- Saldo final R$ 40.

Não pagar Carlos simplesmente porque seu salário cabe no saldo final.

Não pagar Bruno parcialmente.

Testar saldo zero, saldo exato e saldo suficiente para todos.

Testar outra categoria simultânea e comprovar que ela não é paga pelo comando escolhido.

### Estados de interface

Cobrir:

- Nenhuma dívida.
- Dívidas existentes.
- Confirmação de pagamento.
- Pagamento integral da categoria.
- Pagamento de apenas parte das obrigações, conforme D02.
- Nenhuma obrigação paga por insuficiência.
- Falha de rede.
- Resposta perdida após commit.
- Retry.
- Conflito de revisão.
- Quitação concorrente em outra aba.
- Troca de carreira durante requisição.
- Sessão expirada.
- Retorno à central.

Não exibir mensagens genéricas de sucesso quando nenhuma obrigação foi quitada.

Não enviar pagamento para outro save por causa de respostas atrasadas.

Não permitir pagamento individual ou parcial contrário à regra aprovada.

## 6. ACHADO FIN-023-03 — SIMULADOR SALARIAL INCONSISTENTE

Severidade: média.

Em:

`frontend/src/features/finance/impact.ts`

A função `impactAt` considera uma folha integral no último dia do mês.

A TASK-022 considera remuneração proporcional aos dias efetivos do vínculo.

Isso gera divergência entre a previsão de contratação e a obrigação futura.

### Correção

O simulador deve utilizar a mesma convenção de competência da folha real.

Caso o jogador seja contratado no meio do mês, o impacto deve refletir os dias efetivos de responsabilidade.

Não criar uma fórmula concorrente no frontend.

Avaliar um caso de uso de simulação exclusivamente informativo no backend, ou reaproveitamento seguro da regra pura comum ao domínio.

A decisão arquitetural cabe ao engenheiro, preservando a autoridade financeira do backend.

O simulador deve continuar sem registrar contratos, transferências, empréstimos ou obras.

### Testes

- Contratação no primeiro dia.
- Contratação no meio do mês.
- Contratação no último dia.
- Encerramento no meio do mês.
- Fevereiro de 28 dias.
- Fevereiro de 29 dias.
- Salário proporcional com arredondamento.
- Parcelas no mesmo dia.
- Parcelas após o horizonte projetado.

Comparar o resultado do simulador com a obrigação que seria produzida pelo mecanismo real de folha nas mesmas condições.

Exigir igualdade em centavos.

## 7. ACHADO FIN-023-04 — COMPOSIÇÃO DO RESULTADO FINANCEIRO

Severidade: média.

Atualmente, a tela apresenta caixa, líquido do período, receita operacional, despesa e um extrato paginado.

É necessário complementar a apresentação com os totais por categoria.

### Requisitos

Exibir, para o período selecionado:

- Receitas por categoria.
- Despesas por categoria.
- Total de receitas.
- Total de despesas.
- Resultado operacional.
- Movimentações financeiras não operacionais.
- Variação líquida de caixa.

Separar financiamento bancário de receita operacional.

Identificar receitas de venda de jogadores, quando sua origem estiver efetivamente disponível.

Identificar despesas de contratação, folha, TV, patrocinadores e demais origens conforme o contrato financeiro real.

Não inventar classificações para movimentações sem origem conhecida.

Não inventar receitas de funcionalidades futuras.

### Conciliação

Os valores por categoria devem resultar do livro financeiro completo do período, antes da paginação.

Não totalizar apenas os movimentos da página visível.

Estornos precisam produzir os efeitos corretos sobre os totais, de acordo com a natureza contábil original.

Comparar os resultados com as contas contábeis existentes:

- cash.
- operational_revenue.
- operational_expense.
- infrastructure_debt.

Evitar tratar toda movimentação positiva como receita operacional ou toda movimentação negativa como despesa operacional.

Preservar categorias desconhecidas como Outros, sem perder a conciliação de caixa.

### Linguagem de interface

Não mostrar UUIDs como descrições de transações.

Em caso de estorno, apresentar descrição da operação original, sua natureza e data quando disponíveis.

Identificadores técnicos podem continuar presentes no contrato HTTP para rastreabilidade, mas não devem constituir o conteúdo principal apresentado ao jogador.

## 8. Performance e arquitetura

A projeção do clube do usuário não deve percorrer os 78.405 atletas do mundo.

Consultar exclusivamente os contratos pertinentes ao clube e suas contrapartidas econômicas.

Manter o caminho `view=summary` leve e apropriado para a central.

Não executar a projeção anual completa quando o usuário solicitar apenas a prévia compacta.

Preservar a leitura consistente por transação `REPEATABLE READ READ ONLY`, quando pertinente.

Não persistir aberturas financeiras, obrigações, eventos ou registros de simulação durante consultas.

Medir o desempenho da central e da página financeira no catálogo oficial.

Não criar milhares de obrigações futuras apenas para facilitar a consulta.

## 9. QA independente

Construir matriz que incorpore os quatro achados.

Executar testes:

- Unitários.
- Integração PostgreSQL.
- HTTP autenticado.
- Dois formatos de save.
- Concorrência.
- Idempotência.
- Recuperação.
- Regressão.
- Navegador Chromium.

O QA deve testar diretamente a versão anterior à correção quando isso for seguro, confirmando ou refutando os achados estáticos.

Em seguida, executar os mesmos cenários depois do patch.

Não apresentar um teste novo como regressão comprovada se ele não demonstrou a falha anterior.

### Prova fundamental

Comparar a previsão exibida em janeiro com:

1. A soma independente dos contratos.
2. As obrigações geradas ao longo das competências seguintes.
3. O saldo real após o processamento dessas competências.

Controlar outras operações para garantir que a comparação seja válida.

Confirmar a previsibilidade financeira sem duplicar receitas nem omitir despesas.

### Navegador

Executar todos os caminhos financeiros disponíveis, incluindo:

- Abertura pela central.
- Consulta mensal.
- Consulta anual.
- Categorias.
- Paginação.
- Agenda.
- Pagamentos.
- Cenários.
- Simulação de contratação.
- Simulação de obra.
- Simulação de financiamento.
- Cancelamento.
- Refresh.
- Retry.
- Troca de carreira.
- Duas abas.
- Sessão expirada.
- Retorno à central.

Utilizar desktop e celular em paisagem.

Confirmar estado persistido depois das operações reais de pagamento.

Confirmar ausência de efeitos persistidos depois das simulações.

Executar também regressão das funcionalidades previamente entregues.

## 10. Critérios de entrega

Executar:

- npm run lint.
- npm run typecheck.
- npm run verify:architecture.
- npm test.
- npm run test:e2e.
- npm run build.
- git diff --check.

Preservar as evidências anteriores.

Atualizar o relatório da TASK-023 com:

- Resultado de reprodução dos quatro achados.
- Correções por arquivo.
- Comparações financeiras antes e depois.
- Evidências PostgreSQL.
- Evidências de navegador.
- Matriz de testes.
- Performance.
- Relatório do revisor.
- Proteção dos bancos originais.
- Limitações reais.

Publicar em origin/homologação e conferir o GitHub Actions correspondente ao commit final.

Manter:

- TASK-022: APROVADA.
- TASK-023: PRONTA_PARA_REVISAO somente se os bloqueadores forem resolvidos.
- TASK-024: NAO_INICIADA.

Aceite da TASK-023 em aberto.

Não alterar o aceite visual geral.

Pare após a correção da TASK-023.
