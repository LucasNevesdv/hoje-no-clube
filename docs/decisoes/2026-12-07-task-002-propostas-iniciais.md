# Registro histórico — propostas iniciais D01–D12

Cópia do documento operativo antes da revisão final do usuário em 07/12/2026. As recomendações e pendências funcionais abaixo foram superadas pelo anexo docs/decisoes/2026-12-07-decisoes-finais-revisao-task-002.md; mantidas apenas para preservar a evidência da TASK-002 originalmente entregue.

---

# TASK-002 — Análise das decisões D01–D12

- **Estado:** recomendações para revisão; nenhuma proposta abaixo é aceite do usuário.
- **Data:** 2026-12-07.
- **Origem das decisões existentes:** escopo oficial, planejamento, aceite da TASK-001 em 2026-12-07-aceite-task-001.md e orientações reiteradas na solicitação da TASK-002.
- **Vocabulário:** **APROVADO** = regra expressamente aprovada pelo usuário/documento oficial; **PROPOSTO** = recomendação deste documento, sem força de requisito; **PENDENTE** = precisa de decisão funcional explícita. Uma decisão pode ter parte aprovada e parte pendente.

As recomendações dão opções revisáveis para as tarefas correspondentes. Devem ser confirmadas antes de virarem regras do jogo. Uma pendência não impede tarefas independentes que não dependam dela.

## Resumo

| ID | Aprovado | Situação aberta / proposta | Tarefas afetadas |
|---|---|---|---|
| D01 | Três amarelos ou um vermelho geram suspensão de uma partida na mesma competição. | **PENDENTE** combinação de dois amarelos na mesma partida, baixa/reset e troca de edição. | TASK-030, TASK-066 |
| D02 | Liberdade de caixa atual; não reservar automaticamente toda obrigação futura. | **PENDENTE** prioridade, pagamento parcial, folha e insuficiência. | TASK-021, TASK-022, TASK-059 |
| D03 | Dados iniciais ancorados no contexto aprovado; quota 4/4 só para liga estruturalmente fechada sem movimentação própria. | **PENDENTE** estado inicial de outras ligas, seleção em formatos especiais e reposição abaixo da última divisão. | TASK-012, TASK-027, TASK-063, TASK-066, DAT/CON aplicáveis |
| D04 | Até cinco saves independentes por conta; criar e carregar carreira. | **PENDENTE** persistência e ciclo de vida detalhado. | TASK-011–014 |
| D05 | Elenco de 16–50; convocação até 26; clube receptor paga 100% do salário em empréstimo. | **PENDENTE** contagem temporal, retorno e movimentos no mesmo dia. | TASK-039, TASK-040 |
| D06 | Venda imediata: jogador aceita; 80% apenas na janela; proposta normal é distinta; parcelas são possíveis. | **PENDENTE** base/acionamento de cláusula, bônus e transferência fora da janela. | TASK-037–041 |
| D07 | Fluxos de venda imediata e negociação normal têm critérios distintos. | **PENDENTE** cenário sem comprador elegível. | TASK-042 |
| D08 | Quatro funções de staff e avaliações por estrelas. | **PENDENTE** vagas, acumulação, contrato e rescisão. | TASK-046 |
| D09 | Relatório de observação mensal; usuário escolhe se age. | **PENDENTE** validade, persistência e renovação de candidatos. | TASK-048 |
| D10 | Capacidade de estádio, fechamento parcial e aluguel temporário durante obra. | **PENDENTE** propriedade, compartilhamento e disponibilidade. | TASK-027, TASK-058 |
| D11 | Patrocínio master e comum, três ofertas de cada; financiamento para infraestrutura com limite de capacidade. | **PENDENTE** renovação/cancelamento e inadimplência de financiamento. | TASK-059, TASK-061 |
| D12 | Após demissão, oportunidades de porte aproximadamente igual ou um pouco menor, com preferência pelo mesmo país; não há quota fixa de três. | **PENDENTE** quantidade, escassez e ritmo. | TASK-063 |

## D01 — Cartões, suspensão e reset

**APROVADO:** três amarelos acumulados ou um vermelho geram suspensão de uma partida na mesma competição. Isso não define o efeito de um vermelho por segundo amarelo nem quando a contagem zera.

**PENDENTE:** dois amarelos no mesmo jogo; se ambos contam também para o terceiro amarelo; se vermelho cancela suspensão por amarelos; reset após cumprir suspensão; transporte entre fases/edições; amarelos sem suspensão.

**PROPOSTO:** dois amarelos na mesma partida produzem expulsão e uma suspensão; não uma segunda suspensão se também alcançarem o limite de três. Cumprida a suspensão por amarelos, zera-se a contagem que a causou. Vermelho direto não zera amarelos prévios. Contagem e suspensão pertencem à competição; nova edição começa sem saldo, salvo regra específica aprovada.

**Exemplo:** atleta tem dois amarelos acumulados e recebe dois na partida; é expulso e cumpre uma partida, sem outra suspensão pelo terceiro amarelo. A contagem reinicia depois do cumprimento, se a proposta for aceita.

**Alternativas:** segundo amarelo gera apenas suspensão e conserva o saldo; limpar cartões por fase; transportar parte do saldo para a edição seguinte.

**Origem:** regra aprovada no escopo oficial; detalhes permanecem pendentes. **Tarefas:** TASK-030 implementa comportamento; TASK-066 cobre calendário/limites entre edições.

## D02 — Vencimentos e caixa insuficiente

**APROVADO:** liberdade para gerir o caixa atual e não reservar automaticamente todos os valores futuros. Isso não define prioridade de credores, parcelamento automático ou consequências.

**PENDENTE:** ordem de pagamento, pagamento parcial, prioridade salarial, saldo negativo, momento do vencimento, encargos, consequências e rateio.

**PROPOSTO:** não permitir saldo negativo sem crédito explícito. Processar vencimentos em faixas: salários; obrigações contratuais vencidas; despesas discricionárias. Se faltar dinheiro numa faixa, ratear proporcionalmente em centavos, desempatar restos de forma estável e manter saldo não pago como vencido. Não criar multa, demissão ou bloqueio sem aprovação.

**Exemplo:** há 8.000 centavos para dois salários vencidos de 5.000. A recomendação paga 4.000 a cada atleta e registra 1.000 de cada como vencido. Alternativa FIFO pagaria 5.000 a um e 3.000 ao outro.

**Alternativas:** FIFO por vencimento; salário integral ou nada; usuário escolhe; crédito automático limitado.

**Origem:** orientação do usuário e escopo; a prioridade acima não foi aprovada. **Tarefas:** TASK-021 e TASK-022 tratam compromissos/despesas; TASK-059 trata caixa/finanças.

## D03 — Ligas não jogáveis, início do mundo e fronteira

**APROVADO:** contexto inicial do escopo (dados de 2026; calendário anual referenciado a janeiro de 2027 e calendário cruzado iniciado no mês correspondente de 2026) orienta a carreira. A base abrange 96 países. Para ligas estruturalmente sem acesso/rebaixamento e sem movimentação própria conhecida, a quota é quatro promovidos e quatro rebaixados por temporada. Essa quota não substitui movimentos reais documentados.

**PENDENTE:** estado inicial das demais ligas; seleção dos quatro em formatos especiais; adversários fora do catálogo jogável; origem/reposição abaixo da última divisão. Selecionar os quatro em formato especial não resolve a reposição na fronteira inferior: são problemas independentes.

**PROPOSTO:** criar snapshot por save da edição/estado inicial, sem inventar placares históricos para completar tabelas. Para formato especial, exigir participantes e regra pesquisados; se faltar fonte, registrar lacuna. Para fronteira inferior, avaliar pool persistente e auditável de clubes externos não jogáveis, sem reciclar identidade.

**Exemplo:** divisão mais baixa recebe quatro clubes rebaixados do nível acima. A proposta de pool externo exige quatro participantes identificados; escolha e evolução desse pool continuam por decidir.

**Alternativas:** começar outras ligas sem tabela; gerar posições iniciais; congelar ligas não pesquisadas; manter rebaixados na última divisão ou ampliar catálogo.

**Origem:** escopo, documento de regulamentos e orientação explícita do usuário. O MD de regulamentos tem regras e pendências, não é configuração integral validada. **Tarefas:** TASK-012, TASK-027, TASK-063, TASK-066 e DAT/CON aplicáveis.

## D04 — Criação, carregamento e persistência

**APROVADO:** até cinco saves independentes por conta e ações de criar/carregar carreira; mudanças de um save não se misturam com outro.

**PENDENTE:** salvamento automático/manual, nomes, exclusão e confirmação, slots durante inicialização, conflitos entre abas e rollback.

**PROPOSTO:** cada mutação confirmada persiste automaticamente; leitura não cria cópia. Criar, carregar, renomear e excluir são operações auditáveis distintas. Excluir exige confirmação e não reutiliza identidade/revisão. Criação incompleta usa operação idempotente. Toda mutação usa revisão; conflito não sobrescreve silenciosamente.

**Exemplo:** timeout após contratação confirmada; repetir o mesmo comando retorna o recibo sem criar segundo contrato. Contratação nova recebe novo comando.

**Alternativas:** checkpoints manuais; slots fixos; exclusão lógica recuperável.

**Origem:** escopo e direção técnica. **Tarefas:** TASK-011–014. Idempotência é contrato técnico da ADR; detalhes de experiência e exclusão continuam pendentes.

## D05 — Limite de elenco e empréstimo

**APROVADO:** elenco mínimo 16, máximo 50, lista de partida até 26; clube receptor paga 100% do salário durante o empréstimo.

**PENDENTE:** quando transferência/retorno ocupa vaga, reserva da vaga futura, movimentos no mesmo dia e excedente após retorno.

**PROPOSTO:** validar o elenco efetivo após sequência de movimentos do dia. Retorno ocupa vaga na data de retorno e fica visível como obrigação futura. Operação que leva acima de 50 falha inteira ou requer saída confirmada; nenhum atleta é removido automaticamente.

**Exemplo:** elenco com 50 empresta um atleta e contrata outro para a mesma data. Ordem efetiva precisa ser definida; estado final com 51 não é permitido.

**Alternativas:** contar empréstimos só na origem; reservar vaga para retorno; aceitar excedente transitório por prazo limitado.

**Origem:** escopo oficial. **Tarefas:** TASK-039 e TASK-040.

## D06 — Cláusulas, bônus e janelas

**APROVADO:** venda imediata exige aceitação do jogador; regra de 80% só vale na janela definida; proposta normal é negociação distinta; parcelas são possíveis. Limites de cláusulas não fecham sua base e contabilização.

**PENDENTE:** base bruta ou lucro; vencimento integral ou por parcela; bônus entram na base; evitar duplicidade de gatilho; acordos e registro fora da janela.

**PROPOSTO:** calcular percentual de revenda sobre taxa principal bruta efetivamente recebida, excluir bônus condicionais e pagar proporcionalmente a cada recebimento, com origem identificada para evitar duplicação. Bônus de aparição dispara uma vez por partida oficial elegível. Fora da janela, no máximo acordo pendente de registro, sem mudar elenco antes da abertura.

**Exemplo:** taxa de 100.000 em duas parcelas de 50.000; cláusula de 10% gera 5.000 por parcela recebida. Bônus condicional de 20.000 não entra na base nesta proposta.

**Alternativas:** percentual sobre lucro; dívida integral ao assinar; incluir bônus; proibir qualquer acordo fora da janela.

**Origem:** escopo/direção técnica para pontos aprovados; restante proposto. **Tarefas:** TASK-037–041.

## D07 — Venda imediata sem comprador elegível

**APROVADO:** venda imediata e negociação normal são fluxos distintos; nenhum fluxo deve ignorar aceitação ou elegibilidade.

**PENDENTE:** resultado quando a busca não acha comprador elegível ou todos recusam.

**PROPOSTO:** encerrar sem transferência, explicar o motivo e preservar atleta, caixa e limite de negociações. Não criar comprador, crédito ou exceção fictícia.

**Exemplo:** nenhum clube pode cumprir as condições; responder sem_comprador_elegivel, sem lançamento financeiro ou mudança contratual.

**Alternativas:** manter lista e tentar mais tarde; abrir negociação normal como ação separada; aguardar janela.

**Origem:** separação dos fluxos no escopo; cenário não definido. **Tarefa:** TASK-042.

## D08 — Quantidade e contrato de staff

**APROVADO:** quatro funções de staff e avaliações por estrelas conforme o escopo.

**PENDENTE:** limite por função, acumulação de funções, faixas de estrelas, duração/renovação e rescisão/compensação.

**PROPOSTO:** uma vaga ativa por função; cada função tem no máximo um contrato ativo. Considerar duração de uma a cinco temporadas como alternativa concreta, não regra. Rescisão só no vencimento ou ação explícita; não cobrar valor até definir fórmula.

**Exemplo:** se já há funcionário ativo numa função, contratar outro exige confirmar a substituição e suas condições.

**Alternativas:** várias pessoas por função com efeito decrescente; contrato indeterminado; rescisão sem compensação.

**Origem:** escopo oficial; proposta não aprovada. **Tarefa:** TASK-046; efeitos financeiros também dependem de D02.

## D09 — Validade de candidatos observados

**APROVADO:** relatório mensal; usuário escolhe se realiza a ação sugerida; relatório não contrata atleta automaticamente.

**PENDENTE:** validade do relatório/candidato, reaparecimento, persistência entre meses e eventos que retiram elegibilidade.

**PROPOSTO:** snapshot imutável por save e mês. Reabrir não sorteia lista. Candidato fica acionável até o relatório seguinte; depois é arquivado sem assinatura automática. Identidade estável permite comparar histórico.

**Exemplo:** abrir três vezes relatório de abril mostra a mesma lista; em maio há outro snapshot, e abril continua consultável sem novas ações.

**Alternativas:** manter candidatos até ação/transferência; carregá-los por vários meses; expiração individual.

**Origem:** escopo oficial. **Tarefa:** TASK-048.

## D10 — Estádio compartilhado e obra

**APROVADO:** capacidade importa; obra pode fechar parte do estádio; clube pode alugar campo temporário.

**PENDENTE:** propriedade, compartilhamento, agenda, custos/receita em estádio alheio e falta de campo para partida durante obras.

**PROPOSTO:** estádio separado do clube, com acordo de uso por clube/estádio/período. Fechamento reduz capacidade na data efetiva; aluguel temporário deve cobrir a partida e não colidir com reserva incompatível. Propriedade não se confunde com direito de uso.

**Exemplo:** dois clubes usam estádio; partida só é confirmada com direito de uso, data livre e capacidade aplicável.

**Alternativas:** campo exclusivo por clube; agenda compartilhada com prioridade; bloquear obras durante calendário.

**Origem:** escopo oficial. **Tarefas:** TASK-027, TASK-058.

## D11 — Patrocínio e inadimplência

**APROVADO:** um patrocínio master e um comum, três ofertas de cada; financiamento para infraestrutura, limitado pela capacidade definida.

**PENDENTE:** renovação automática, rescisão, metas, atraso/default, juros/multas e consequências sobre obra/ativo.

**PROPOSTO:** não renovar patrocínio automaticamente; no vencimento disponibilizar novas ofertas. Obrigações vencidas sobrevivem à rescisão no livro financeiro. Financiamento atrasado conserva principal e contrato; cobrar somente encargos expressos em contrato aprovado. Sem confisco ou bloqueio inventado.

**Exemplo:** fim de patrocínio não apaga parcela vencida; atraso em financiamento não cria multa ou confisco ausentes do contrato.

**Alternativas:** renovação com consentimento e multa conhecida; renegociação explícita; inadimplência informativa ou consequências contratuais.

**Origem:** escopo oficial. **Tarefas:** TASK-059 e TASK-061; prioridade de caixa cruza D02.

## D12 — Ofertas de emprego após demissão

**APROVADO:** considerar clubes de porte aproximadamente igual ou um pouco menor e favorecer o mesmo país. Não há número fixo de três ofertas aprovado.

**PENDENTE:** número, definição de porte, ampliação geográfica/nível em escassez, repetição de busca e carreira sem oferta.

**PROPOSTO:** mostrar no máximo três oportunidades elegíveis e apenas as existentes; se não houver, informar isso. Não criar vaga nem enfraquecer filtros automaticamente. Nova busca pode ocorrer após uma semana de jogo transcorrida, sem avançar o calendário para gerar oferta.

**Exemplo:** existem duas vagas elegíveis; exibir duas, sem preencher uma terceira com clube muito maior ou de outro país sem consentimento.

**Alternativas:** ampliar critérios gradualmente com confirmação; busca manual a qualquer tempo; prazo de espera definido.

**Origem:** escopo/decisão funcional registrada. **Tarefa:** TASK-063.

## Orientações relacionadas confirmadas

- Atributos estimados são aceitos como **estimativas**, não biografias confirmadas.
- Nomes iguais, isoladamente, não justificam unificar nem excluir atletas; identidade exige evidência e trilha própria.
- O documento de regulamentos dos 96 países contém regras aprovadas e lacunas, não configuração integralmente validada.
- Em ligas sem movimentação própria, quota aprovada é quatro promovidos e quatro rebaixados por temporada. Não altera ligas com movimentação documentada. Escolha em formatos especiais e reposição abaixo da última divisão são pendências distintas.
- As propostas não alteram JSONs nem implementam comportamento.
