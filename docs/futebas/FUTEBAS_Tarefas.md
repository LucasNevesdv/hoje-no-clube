# FUTEBAS — Documento único de tarefas: TASK, DAT e CON

**Data:** 7 de dezembro de 2026.  
**Autor das decisões de produto:** Lucas Marcelino Neves.  
**Situação do documento:** planejamento e fichas de referência; o progresso vigente fica em docs/futebas/controle/STATUS.md e tasks.json.  
**Abrangência:** 76 tasks principais numeradas de 001 a 076, as intermediárias TASK-017.1 e TASK-018.1, 96 tasks de dados nacionais e 7 tasks continentais/intercontinentais. São 181 unidades de trabalho. A TASK-076 é opcional e depende de autorização de publicação.
**Objetivo:** reconstruir o jogo do zero com uma entrega verificável por execução, preservando todo o escopo funcional.

## 1. Como usar este plano

Entregue FUTEBAS_Arquivos_Para_Codex.zip ao Codex e use o prompt de TASK-001 que acompanha esta entrega. O pacote já contém este documento e todos os insumos; não é necessário reunir arquivos antigos. O prompt autoriza somente TASK-001. Para continuar, peça explicitamente uma task identificada; corrigir uma task não autoriza começar a próxima.

O documento reúne o protocolo, decisões técnicas propostas, pendências, mapa de cobertura, fichas das tasks principais e o escopo funcional integral no anexo. Todas as fichas TASK, DAT e CON estão integralmente neste único Markdown. O JSON enriquecido está em data/source/futebas_base_completa.json dentro do pacote; não precisa ser colado no chat.

A ordem numérica das TASK é uma ordem recomendada. As dependências de cada ficha definem o mínimo real. As DAT e CON podem ser executadas individualmente após TASK-007 e devem estar concluídas antes da consolidação TASK-068. Não se deve iniciar as 103 tarefas de dados num único pedido. Para adiantar trabalho independente, Lucas pode indicar outra task cujas dependências estejam cumpridas.

**“Continue” dentro de uma task ainda incompleta significa continuar essa mesma task.** Se ela já foi entregue, o Codex informa a próxima disponível e aguarda a identificação/autorização do próximo trabalho. “Faça tudo”, se algum dia vier explicitamente de Lucas, é uma mudança de modo e não deve ser inferido de mensagens curtas.

Lucas informou que já apagou a implementação anterior. A reconstrução começa na pasta nova escolhida por ele. TASK-001 não deve procurar, recuperar ou preservar código antigo. Deve organizar os documentos e insumos atuais. Se a pasta ou os arquivos necessários não estiverem acessíveis, registrar o bloqueio real sem inventar arquivos, branch ou resultado.

## 2. Contrato obrigatório de execução

1. Ler AGENTS.md, este plano, o escopo integral, a seção da tarefa selecionada neste documento, decisões aplicáveis e entregas das dependências. Não confiar somente na memória do chat.
2. Informar em poucas linhas o objetivo, o que entra e o que fica fora. Inspecionar o código existente antes de editar.
3. Trabalhar somente na task indicada. Uma pequena correção em dependência é permitida se indispensável ao aceite atual, documentada e sem introduzir uma funcionalidade nova. Uma mudança ampla exige registrar nova pendência e apresentar sua separação; não executar tarefas extras.
4. Não implementar telas, endpoints ou regras futuras “aproveitando o embalo”. Contratos tipados e interfaces de extensão são permitidos quando necessários, com status de não implementados. Não preencher serviço futuro com retorno falso de sucesso.
5. Não substituir persistência por localStorage, dados de produção por mocks, nem código funcional por telas estáticas para declarar conclusão.
6. Testar o comportamento relevante: domínio, integração PostgreSQL quando houver estado e navegador quando houver UI. Usar amostras determinísticas em testes, sem eliminar aleatoriedade das partidas novas.
7. Entregar evidências, arquivos alterados, comandos/resultados, limitações e roteiro para Lucas conferir. Dizer claramente o que não pôde ser executado. Para toda task que alterar interface, conferir a tela renderizada em desktop e telefone em paisagem, testar a interação principal e apresentar capturas reais para revisão. Este critério não se aplica a tasks exclusivamente de backend. Seguir [`docs/design/guia-visual.md`](../design/guia-visual.md).
8. Atualizar status e relatório da task. Encerrar o turno. Não executar a próxima task, abrir PR, fazer push ou publicar sem instrução correspondente. Commit local por task pode ser feito quando o repositório e a instrução de trabalho o autorizarem; registrar hash se existir.
9. Não marcar APROVADA em nome de Lucas. A entrega técnica passa a PRONTA_PARA_REVISAO. O pedido explícito para iniciar a próxima pode registrar o aceite anterior, desde que não haja bloqueio escondido.
10. Se uma task não couber em uma execução, produzir checkpoint e manter EM_ANDAMENTO. Não considerar tempo gasto, tela bonita, build ou quantidade de arquivos como prova de aceite.

### Estados e evidências

Estados: NAO_INICIADA → EM_ANDAMENTO → PRONTA_PARA_REVISAO → APROVADA. BLOQUEADA identifica impedimento com causa, decisão necessária e trabalho independente possível. AJUSTES_SOLICITADOS retorna à mesma task.

Uma task é tecnicamente pronta quando todos os seus critérios foram demonstrados, regressões pertinentes passaram e sua mudança pode ser reproduzida. Se um teste não rodou, registrar “não executado” e a causa, nunca “passou”. Dados pesquisados precisam de evidência de fonte; UI precisa de uso real no navegador; regras transacionais precisam de teste real no banco. Não exigir cobertura percentual arbitrária nem escrever testes que apenas repitam a implementação.

Cada relatório fica em docs/entregas/ID.md e contém: resultado; mudanças; fora do escopo respeitado; decisões utilizadas; testes com comandos e evidências; demonstração passo a passo; limitações; mudanças de schema/dados; referência de commit, se houver. O quadro global contém IDs e estados, não cópias divergentes das regras.

## 3. O jogo que o Codex precisa construir

Jogo de gestão de clubes no navegador, uso pessoal, login/senha e até cinco saves independentes. O usuário decide elenco, formação, tática, mercado, funcionários, base, infraestrutura, patrocínios e gastos. Não controla jogadores em campo. A tela principal é um catálogo vertical de painéis, sem sidebar.

A partida tem um único modo, minuto a minuto, aproximadamente dez segundos, até o fim; o treinador substitui. Qualidade e contexto alteram probabilidades, sem garantir vitória nem forçar placares inéditos. Eventos e estatísticas precisam concordar. As demais ligas e todos os clubes têm vida esportiva, financeira e gerencial.

### 3.1. Contrato das prévias da central

Todos os 13 painéis antecipam dados reais do save antes do clique, abrem o módulo no mesmo contexto da carreira e refletem mudanças confirmadas quando o gestor volta. Cartões não têm rolagem interna; a central usa rolagem vertical e funciona por toque no telefone em paisagem. Conteúdo e task responsável estão na matriz vinculante da [seção 4.1 do Escopo Oficial](referencias/Jogo_Futebol_Escopo_Oficial.md#41-pr%C3%A9via-compacta-na-central). As tasks do módulo entregam e verificam sua própria prévia; TASK-015 estabelece o padrão visual compartilhado.

O fluxo de partida é comparar os 11 titulares de cada lado, confirmar **Simular partida**, acompanhar a simulação minuto a minuto, conferir os resultados da rodada, ver classificação ou chave atualizada e voltar à central.

São 96 países. Os elencos são os de 2026 fornecidos; calendário anual começa em janeiro de 2027 com divisões correspondentes; cruzado começa em 2026 na temporada 2026/27. Atualizar divisão não troca elenco automaticamente. O estado temporal das outras ligas deve ser definido expressamente.

Profissional: 16–50; relacionados: até 26; juniores: 0–30 e sem campeonatos. Abaixo de 16, promover jovens aleatórios, gerando só a quantidade faltante. Aos 20 sem promoção, sair dos juniores. Potencial é intervalo dinâmico e treinamento é relatório, não comando de exercícios.

Os outros clubes começam com contratos sorteados de 2/3/4 anos. O clube inicialmente escolhido divide o elenco aleatoriamente entre 1 e 2 anos; no ímpar, sortear o grupo excedente. Novos vínculos/renovações: 1–5 anos. Pré-contrato: >=24 anos e <=6 meses restantes, sem taxa, com chegada no vencimento e destino futuro único. Livres de qualquer idade podem assinar e atuar fora da janela. Avisar seis meses sem renovar automaticamente.

Venda imediata: somente janela aberta, 80% do valor, crédito/saída imediatos e aceite obrigatório do atleta. Transferência normal exige aceite separado do clube e jogador, pode parcelar e agendar saída. Empréstimo transfere 100% do salário ao destino. Cláusulas aprovadas incluem venda futura, bônus por partidas e opção de compra.

Dinheiro futuro não fica bloqueado: com 20 milhões e 15 a vencer na semana seguinte, gastar os 20 é permitido. Dívida/atraso gera crise contextual e possível demissão. Economia prudente deve permitir poupar e investir. TV considera clube/divisão/país; liga premia no encerramento; copa por vitória e avanço; financiamento é de infraestrutura, limitado pela capacidade.

Moral, torcida, direção, imprensa e relações têm estados e respostas próprias. Derrota sem importância poupando jogadores não recebe a punição automática de uma final. Promessas só existem se assumidas. Notícias descrevem o save, sem inventar fatos. Treinador é funcionário; nenhum outro cargo assume gestão manual.

Estádio tem capacidade real fornecida, público probabilístico, sensibilidade a preço/conforto e obras com consequências. Há alternativas de interdição parcial e aluguel. Patrocínios: um master e um comum, três ofertas de cada categoria, pelo menos 50 empresas reais em cada catálogo.

Todas as ligas/divisões, copas nacionais abertas aos clubes cadastrados, supercopas, estaduais brasileiros, continentais principais/secundárias e intercontinentais aplicáveis devem funcionar. Não presumir a mesma pirâmide continental em toda região. Categoria sem equivalente real precisa de decisão de adaptação, não invenção silenciosa.

Suspensão: três amarelos ou um vermelho geram um jogo na mesma competição. Demissão por contexto ou automática ao cair para divisão não jogável; novas ofertas de nível semelhante/pouco inferior, preferência nacional. Sem fim predeterminado do save: gerações substituem aposentados. Galerias reais e simuladas, estatísticas e memória valem também para clubes IA.

As 40 sugestões aprovadas e todos os exemplos completos estão no anexo. Este resumo não substitui aquelas regras.

## 4. O que os dados atuais comprovam — e o que não comprovam

Base recebida: 96 países, 200 registros de divisões/grupos, 3.326 clubes e 78.405 ocorrências de atletas; após liberar 57 excedentes, 78.348 vinculados. Há 3.326 perfis de treinador. A entrada de atletas é composta de objetos na versão v2, não strings.

14.895 registros receberam referência FC 26 de um conjunto comunitário com fotografia de 19/09/2025; 89 estimativa editorial individual; 63.421 estimativa contextual. Não são todos atributos oficiais, atuais ou pesquisados individualmente. IDs de ocorrência não provam identidade única. A auditoria aponta 7.255 grupos de nomes repetidos e 2.264 referências FC reutilizadas; nem todo grupo é erro, nem todo nome igual é a mesma pessoa.

O limite de 50 já foi tratado com proteção editorial/esportiva. Não refazer corte por posição da lista: Kane, Neymar ou outro nome relevante na posição 55 continua protegido. Menor prioridade estimada não equivale a minutos reais verificados. Reconciliação futura que mudar quantidade precisa de relatório, preservando fonte e decisões.

As finanças da base são parâmetros de jogo e projeções iniciais. A margem estática positiva não prova equilíbrio após dez temporadas de mercado, evolução, promoção e rebaixamento. As 60 projeções mensais anteriores não substituem TASK-070.

Formatos completos de copas/continentais, históricos, regras de classificação e identidade ainda precisam de fechamento. Não importar a base como mundo definitivo só porque o JSON é sintaticamente válido. Também não apagar o trabalho existente: reaproveitar dados, fontes e auditoria, enriquecendo por versões.

## 5. Direção técnica proposta para a reconstrução

Esta é uma proposta de implementação deste plano, não uma declaração de decisão anterior de Lucas. TASK-002 registra a decisão técnica e verifica compatibilidade; versões exatas ficam fixadas no lockfile. Mudança de biblioteca por motivo técnico deve ser justificada sem alterar a experiência do produto.

| Camada | Direção |
|---|---|
| Linguagem | TypeScript com modo estrito; dinheiro e datas como tipos explícitos |
| Runtime | Node.js 24 LTS ou outra linha LTS suportada justificada na TASK-002; não usar versão sem suporte |
| Frontend | React, Vite, roteamento e cache de consultas; CSS com tokens e componentes acessíveis |
| API | Fastify, validação de schema e DTOs; endpoints por módulo |
| Banco | PostgreSQL 18 ou major suportada já disponível; migrations SQL e driver pg |
| Organização | Monólito modular, domínio/aplicação/adaptadores; sem framework dentro das regras puras |
| Processamento | Worker separado para CPU e jobs duráveis no PostgreSQL; sem Redis obrigatório inicialmente |
| Testes | Vitest para domínio, integração PostgreSQL real e Playwright para fluxos no navegador |
| Ambiente inicial | Desenvolvimento local; Windows com PostgreSQL local compatível; Docker opcional |
| Operação | Logs estruturados, configuração por ambiente, backup e restore; deploy só na task autorizada |

**Pastas propostas:** apps/web; apps/api; apps/worker; packages/domain; packages/application; packages/simulation; packages/ai; packages/contracts; packages/persistence; tools/data; data; migrations; docs; tests.

Cada módulo tem dono de estado. Módulo externo chama caso de uso ou consome evento; não altera tabela de outro módulo diretamente. Não criar uma classe central com todas as regras nem uma store frontend que simula o mundo.

### Contratos técnicos transversais

- Toda operação mutável exige identidade da conta, save, revisão esperada e chave idempotente. API valida autorização no servidor. Cliente não é fonte de saldo, placar ou vínculo.
- Dinheiro em centavos inteiros no banco ou decimal exato; se BigInt, serializar como string no DTO. Converter BRL_JOGO da entrada uma única vez. Não usar ponto flutuante para parcelas/juros acumulados.
- Data do jogo difere de timestamp de auditoria. Contrato usa data efetiva; idade usa nascimento e data mundial. Definir precedência para eventos no mesmo dia. Cálculos não dependem do fuso do computador.
- Catálogo imutável versionado separado de estados por save. Novo catálogo não altera silenciosamente uma carreira já iniciada. Migração de save exige versão, ensaio e recuperação.
- Transação atômica por comando ou lote consistente, com bloqueio/revisão. Eventos e obrigações têm chave de origem única. Worker persiste progresso; não faz uma transação gigante durante toda a temporada.
- Uma nova tentativa legítima de simulação recebe aleatoriedade nova; retry/reconexão da mesma tentativa retoma a semente registrada. Partida oficial confirmada não recebe segundo resultado. Testes podem reproduzir sementes sem criar modo extra para o usuário.
- Transferência tem atleta, contrato econômico, inscrição e responsabilidade salarial separados. Propriedade de atleta emprestado não significa salário ou vaga ativa na origem, conforme decisão D05.
- Estatísticas, tabela, notícia e receita derivam de eventos reais. Projeção é leitura; não credita dinheiro. Reações de moral têm ID causal, limite e recuperação para evitar feedback infinito.
- Mundo IA usa os mesmos invariantes e comandos que o usuário. O que pode mudar é a política de decisão e cadência, nunca autorização para criar dinheiro ou exceder limites.
- UI recebe consultas paginadas e projeções pequenas. Nunca enviar o arquivo inteiro de 138 MB nem usar localStorage como banco de saves.
- Sem serviço externo pago obrigatório para notícias, IA de clubes ou motor. “Inteligência” significa decisões contextuais reproduzíveis e probabilidades, não exigência de um LLM.

Fontes técnicas oficiais consultadas para orientar a proposta, a verificar novamente ao fixar versões:
https://nodejs.org/en/about/previous-releases
https://react.dev/versions
https://vite.dev/guide/
https://fastify.dev/docs/latest/Reference/TypeScript/
https://node-postgres.com/features/transactions
https://www.postgresql.org/support/versioning/

## 6. Decisões que não podem ser inventadas durante uma task

As decisões funcionais D01–D12 foram aprovadas por Lucas em 07/12/2026. O documento integral é docs/decisoes/2026-12-07-decisoes-finais-revisao-task-002.md e o mapa operativo atualizado é docs/decisoes/TASK-002-D01-D12.md. A tabela abaixo substitui as recomendações provisórias anteriores. Pesquisa/cadastro, calibração delegada e implementação são trabalho restante, não perguntas funcionais em aberto. Não reabrir essas regras nem usar lacunas de dados para alterá-las.

| ID | Decisão funcional aprovada | Trabalho restante sem reabrir a regra | Tasks afetadas |
|---|---|---|---|
| D01 | Cartões, expulsão por dois amarelos, contagem e reset de saldo/suspensões na nova edição conforme adendo final. | Implementar e testar nas regras por competição/edição. | 030, 066 |
| D02 | Pagamento automático; em insuficiência, usuário escolhe categoria; pagamento integral em ordem alfabética até primeira obrigação que não caiba, sem parcial/salto/crédito. Dívida permanece; demissão só no fim da temporada. | Implementar ledger, ações idempotentes e calibrar efeitos. | 021, 022, 059, 061 |
| D03 | Data mundial por save; andamento coerente de outras ligas; clubes externos persistentes aprovados; 4/4 apenas na interface fechada, com seleção por formato; política para incerteza de copas nacionais e continentais reais aprovada. | Pesquisar/cadastrar edições, clubes, vagas e regulamentos; implementar simulação. | 012, 027, 063, 066; DAT/CON |
| D04 | Até cinco saves, autosave de ação confirmada, criar/carregar/renomear/excluir com confirmação e retry sem duplicar. | Implementar isolamento, concorrência e recuperação. | 011–014 |
| D05 | Elenco 16–50, relação até 26, empréstimo ativo no destino e salário integral pago pelo destino; retornos e movimentos validados por data; reposição mínima aprovada. | Implementar vínculos e validação temporal. | 039, 040 |
| D06 | Transferência normal assinada fora da janela pode sair/registrar em data futura; livres de qualquer idade atuam fora; pré-contrato >23 e até 6 meses; revenda sobre bruto ou lucro e repasses no recebimento. | Implementar registro, eventos e cálculo auditável sem duplicidade. | 037–041 |
| D07 | Venda imediata elegível na janela é garantida: 80%, clube existente apto sorteado, crédito e saída imediatos, atleta aceita. | Gerar destinos aptos pelo mundo e verificar a conservação financeira. | 042 |
| D08 | Uma vaga por treinador, treinador de goleiros, fisioterapeuta e diretor; 1–5 estrelas, contrato 1–5 anos e indenização informada; sem olheiro contratável. | Calibrar custos/efeitos e implementar gestão. | 046 |
| D09 | Relatório mensal persistido; candidatos até o próximo; históricos antigos somente leitura. | Implementar identidade, disponibilidade e expiração. | 048 |
| D10 | Estádio inicial sem aluguel; estádio compartilhado tem identidade/capacidade únicas; obra integral/parcial e aluguel temporário; garantia de dívida só alcança direito do devedor. | Pesquisar direitos/agenda e implementar obras, uso e garantia. | 027, 058, 061 |
| D11 | Patrocínio não renova sem usuário; rescisão com multa apresentada. Financiamento de infraestrutura pode confiscar estádio após X atrasos contratuais, com aluguel posterior e conciliação sem cobrança dupla. | Calibrar valores e X (delegado); implementar contratos/garantias. | 059, 061 |
| D12 | Demissão somente no encerramento; três ofertas após demissão, duas para gestor ainda empregado; continuidade garantida e preferência/faixa aprovadas. | Calibrar métricas e implementar fluxos distintos. | 063 |

Os valores e a quantidade contratual de atrasos X para confisco foram delegados ao assistente para calibração. As lacunas de regulamentos são pesquisa; para copa/supercopa nacional de existência incerta a adaptação do jogo está aprovada e deve ser identificada, enquanto competições continentais só podem ser as existentes, incluindo as secundárias e vias regionais. As propostas provisórias anteriores foram preservadas em docs/decisoes/2026-12-07-task-002-propostas-iniciais.md como histórico, não como instruções operativas.

## 7. Marcos de demonstração

| Marco | Demonstração | Não confundir com |
|---|---|---|
| M1 — até TASK-008 | Projeto isolado, catálogo inicial importado e fixtures de teste | Jogo jogável |
| M2 — até TASK-019 | Login, saves e elenco/tática reais no ambiente de desenvolvimento | Mundo definitivo de 96 países |
| M3 — até TASK-035 | Agenda, economia inicial e partida completa com estatísticas | Motor já equilibrado por décadas |
| M4 — até TASK-047 | Contratos, mercado e comissão funcionando | IA gerindo todas as áreas |
| M5 — até TASK-067 | Base, evolução, ambiente, infraestrutura, patrocínio, carreira e continuidade | Catálogo mundial validado |
| M6 — TASK-068/069 | Todas as DAT/CON integradas e 96 países ativos | Homologação final |
| M7 — TASK-070/075 | Equilíbrio, desempenho, recuperação e escopo demonstrados | Publicação autorizada |

Os marcos são conferências, não comandos que autorizam rodar um bloco inteiro de tasks. Componentes podem ser testados com fixtures enquanto DAT/CON avançam; fixtures nunca se tornam o mundo final por conveniência.

## 8. Dados nacionais e continentais: execução em lotes identificados

Cada DAT tem um país exato, seus grupos/divisões e contagens extraídas da entrada. Seu escopo é dados: catálogo nacional, calendários, janelas, critérios de acesso/descenso, copa com todos os clubes cadastrados, supercopa, estádios, identidades e histórico anterior ao save. Não desenvolve telas nem motor.

Para países grandes, a própria ficha possui pontos de parada por divisão/grupo e por lote de até 40 clubes. Não é necessário terminar toda a pesquisa em uma resposta: registrar checkpoint e continuar a mesma DAT. Não disparar a próxima DAT automaticamente. Se a complexidade pedir subdivisão adicional, registrar a proposta e manter o país aberto; não declarar o país concluído por amostra.

Cada CON cobre uma confederação ou bloco intercontinental, todas as suas competições de clubes pertinentes, inclusive secundárias/terciárias existentes e etapas regionais de acesso. Países ausentes entre os 96, equipes de fronteira e torneios sem equivalente exigem tratamento explícito compatível com D03 e decisão de Lucas, sem ampliar a cobertura silenciosamente.

Todos os registros precisam de fonte, edição, data consultada, campos verificados, campos estimados e decisão de adaptação. Para formatos e participantes, preferir organizadores, federações e clubes. Não usar uma página atual para afirmar sem conferência uma composição histórica de 2026/27 ou 2027. Não refazer automaticamente os elencos fornecidos com transferências posteriores.

### Critérios de conclusão de dados

Schema válido; todos os registros do país inventariados; conflitos de identidade tratados com evidência ou explicitamente bloqueantes; nenhuma ausência ocultada; participantes e continuidade referenciáveis; aprovação das adaptações necessárias; relatório por divisão e clube. Histórico individual realmente indisponível recebe null/motivo, nunca carreira inventada. Estatística indisponível não é zero.

A exigência de títulos reais é preservada: manter cobertura por clube e fonte, contabilizar pendências e não marcar a galeria mundial completa com títulos estimados. Datas e temporadas de corte evitam repetir na simulação um título já contado como pré-save.


## 9. Índice das tasks principais

| ID | Entrega | Dependências |
|---|---|---|
| TASK-001 | Preparação do projeto novo e instalação do contexto | — |
| TASK-002 | Arquitetura e decisões de fronteira | TASK-001 |
| TASK-003 | Estrutura executável e verificações básicas | TASK-002 |
| TASK-004 | Persistência, transações e contexto de save | TASK-003 |
| TASK-005 | Importação do catálogo JSON para PostgreSQL e consultas básicas | TASK-001, TASK-002, TASK-003, TASK-004 |
| TASK-006 | Ferramenta de reconciliação de identidades | TASK-005 |
| TASK-007 | Contrato do catálogo esportivo e histórico | TASK-002, TASK-005 |
| TASK-008 | Fixtures de desenvolvimento do catálogo | TASK-005, TASK-007 |
| TASK-009 | Autenticação e autorização no servidor | TASK-004 |
| TASK-010 | Tela de login e sessão | TASK-009 |
| TASK-011 | Registro de saves e limite de cinco | TASK-004, TASK-009 |
| TASK-012 | Inicialização do mundo e contratos por save | TASK-005, TASK-011 |
| TASK-013 | Retomada consistente e recuperação de save | TASK-011, TASK-012 |
| TASK-014 | Painel de saves e criação de carreira | TASK-010, TASK-012, TASK-013 |
| TASK-015 | Sistema visual e menu em catálogo | TASK-014 |
| TASK-016 | Consultas de clubes e jogadores | TASK-005, TASK-009, TASK-012 |
| TASK-017 | Elenco e perfil do atleta | TASK-015, TASK-016 |
| TASK-017.1 | Escudos reais dos clubes por identidade estável | TASK-005, TASK-016 |
| TASK-018 | Formações, posicionamento e elegibilidade | TASK-012, TASK-016, TASK-017.1 |
| TASK-018.1 | Rostos dos jogadores e overall no elenco | TASK-017, TASK-018 |
| TASK-019 | Campo tático com arraste e alternativas acessíveis | TASK-017, TASK-018 |
| TASK-020 | Livro financeiro e movimentos atômicos | TASK-004, TASK-012 |
| TASK-021 | Obrigações, vencimentos e inadimplência | TASK-020 |
| TASK-022 | Folha, TV e receitas contratuais iniciais | TASK-021 |
| TASK-023 | Extrato e projeções financeiras | TASK-015, TASK-021, TASK-022 |
| TASK-024 | Relógio mundial e processamento de eventos | TASK-013, TASK-021, TASK-022 |
| TASK-025 | Motor de ligas e classificação | TASK-007, TASK-024 |
| TASK-026 | Motor de copas e fases combinadas | TASK-007, TASK-025 |
| TASK-027 | Calendário integrado nacional e internacional | TASK-024, TASK-025, TASK-026 |
| TASK-028 | Calendário e navegação de competições | TASK-015, TASK-027 |
| TASK-029 | Núcleo probabilístico da partida | TASK-018, TASK-025, TASK-026 |
| TASK-030 | Condição física, lesões e disciplina | TASK-024, TASK-029 |
| TASK-031 | Substituições automáticas do treinador | TASK-018, TASK-030 |
| TASK-032 | Confirmação de partida e efeitos esportivos/financeiros | TASK-020, TASK-024, TASK-025, TASK-026, TASK-031 |
| TASK-033 | Próxima partida e acompanhamento de cerca de dez segundos | TASK-019, TASK-028, TASK-032 |
| TASK-034 | Estatísticas, troféus e memória da carreira | TASK-016, TASK-032 |
| TASK-035 | Calibração estatística do motor | TASK-029, TASK-030, TASK-031, TASK-032 |
| TASK-036 | Modelo de contratos e compromissos de atleta | TASK-012, TASK-021, TASK-024 |
| TASK-037 | Negociação com clube vendedor | TASK-036 |
| TASK-038 | Condições pessoais, renovação, livres e pré-contratos | TASK-016, TASK-036 |
| TASK-039 | Execução de movimentos e limites futuros | TASK-024, TASK-036, TASK-037, TASK-038 |
| TASK-040 | Empréstimos e retorno | TASK-039 |
| TASK-041 | Cláusulas, bônus e percentuais futuros | TASK-032, TASK-040 |
| TASK-042 | Venda imediata por 80% | TASK-039, TASK-041 |
| TASK-043 | Busca e listas de transferências na interface | TASK-017, TASK-037, TASK-038, TASK-040, TASK-042 |
| TASK-044 | Interface de negociação e acompanhamento | TASK-023, TASK-041, TASK-042, TASK-043 |
| TASK-045 | Decisões de mercado dos demais clubes | TASK-039, TASK-040, TASK-041, TASK-042 |
| TASK-046 | Funcionários: contratação, contratos e efeitos | TASK-022, TASK-031, TASK-038 |
| TASK-047 | Tela de funcionários | TASK-015, TASK-046 |
| TASK-048 | Peneiras e relatório mensal de base | TASK-024, TASK-046 |
| TASK-049 | Juniores, promoção e saída aos 20 | TASK-039, TASK-048 |
| TASK-050 | Subtelas de base e ficha do jovem | TASK-015, TASK-049 |
| TASK-051 | Evolução, regressão e potencial dinâmico | TASK-030, TASK-046, TASK-049 |
| TASK-052 | Relatórios de treinamento e investimento em atletas | TASK-017, TASK-050, TASK-051 |
| TASK-053 | Moral, torcida, direção e expectativas | TASK-032, TASK-045, TASK-051 |
| TASK-054 | Relações, hierarquia e promessas | TASK-038, TASK-053 |
| TASK-055 | Notícias e repercussão baseadas em eventos | TASK-034, TASK-053, TASK-054 |
| TASK-056 | Painel de notícias e ambiente do clube | TASK-015, TASK-055 |
| TASK-057 | Público e bilheteria por partida | TASK-020, TASK-027, TASK-032, TASK-053 |
| TASK-058 | Obras, capacidade e estádio temporário | TASK-024, TASK-049, TASK-057 |
| TASK-059 | Financiamento de infraestrutura | TASK-021, TASK-058 |
| TASK-060 | Estádio, obras e financiamento na interface | TASK-023, TASK-033, TASK-058, TASK-059 |
| TASK-061 | Negociação e ciclo de patrocinadores | TASK-022, TASK-053 |
| TASK-062 | Tela de patrocínios | TASK-023, TASK-061 |
| TASK-063 | Avaliação do gestor, demissão e ofertas | TASK-024, TASK-053, TASK-054 |
| TASK-064 | Interface de carreira e propostas de emprego | TASK-014, TASK-056, TASK-063 |
| TASK-065 | Gestão completa dos clubes controlados pelo jogo | TASK-045, TASK-046, TASK-049, TASK-058, TASK-059, TASK-061 |
| TASK-066 | Encerramento de temporadas e continuidade competitiva | TASK-025, TASK-026, TASK-027, TASK-034, TASK-063, TASK-065 |
| TASK-067 | Aposentadorias e renovação de gerações | TASK-049, TASK-051, TASK-065, TASK-066 |
| TASK-068 | Consolidação de dados reais e históricos | TASK-005, TASK-006, TASK-007, DAT-001…DAT-096, CON-001…CON-007 |
| TASK-069 | Mundo completo dos 96 países | TASK-013, TASK-033, TASK-040, TASK-041, TASK-046, TASK-050, TASK-052, TASK-056, TASK-060, TASK-062, TASK-064, TASK-065, TASK-066, TASK-067, TASK-068 |
| TASK-070 | Equilíbrio econômico em várias temporadas | TASK-069 |
| TASK-071 | Desempenho e volume real | TASK-069 |
| TASK-072 | Falhas, concorrência e segurança de ponta a ponta | TASK-069, TASK-070, TASK-071 |
| TASK-073 | Revisão visual e acessibilidade de todos os fluxos | TASK-069 |
| TASK-074 | Instalação local, backup e operação | TASK-072 |
| TASK-075 | Homologação integrada e versão candidata | TASK-070, TASK-071, TASK-072, TASK-073, TASK-074 |
| TASK-076 | Publicação opcional após solicitação | TASK-075 |

## 10. Índice dos dados nacionais

| Task | País | Divisões/grupos | Clubes |
|---|---|---:|---:|
| DAT-001 | Albânia | 2 | 22 |
| DAT-002 | Alemanha | 3 | 56 |
| DAT-003 | Armênia | 2 | 26 |
| DAT-004 | Áustria | 2 | 28 |
| DAT-005 | Azerbaijão | 2 | 22 |
| DAT-006 | Bélgica | 2 | 33 |
| DAT-007 | Bielorrússia | 2 | 34 |
| DAT-008 | Bolivia | 1 | 16 |
| DAT-009 | Bósnia e Herzegovina | 3 | 40 |
| DAT-010 | Brasil | 4 | 160 |
| DAT-011 | Bulgária | 2 | 32 |
| DAT-012 | Angola | 2 | 41 |
| DAT-013 | Argélia | 2 | 48 |
| DAT-014 | Argentina | 4 | 125 |
| DAT-015 | Austrália | 2 | 28 |
| DAT-016 | Camarões | 2 | 26 |
| DAT-017 | Catar | 2 | 24 |
| DAT-018 | China | 2 | 32 |
| DAT-019 | Costa Rica | 2 | 25 |
| DAT-020 | Egito | 2 | 40 |
| DAT-021 | Emirados Árabes Unidos | 2 | 29 |
| DAT-022 | Estados Unidos | 2 | 55 |
| DAT-023 | Filipinas | 1 | 10 |
| DAT-024 | País de Gales | 1 | 16 |
| DAT-025 | Gana | 1 | 18 |
| DAT-026 | Índia | 2 | 23 |
| DAT-027 | Indonésia | 2 | 38 |
| DAT-028 | Inglaterra | 7 | 164 |
| DAT-029 | Irã | 2 | 34 |
| DAT-030 | Iraque | 2 | 40 |
| DAT-031 | Itália | 5 | 100 |
| DAT-032 | Japão | 2 | 40 |
| DAT-033 | Jordânia | 2 | 22 |
| DAT-034 | Kuwait | 2 | 19 |
| DAT-035 | Líbano | 2 | 24 |
| DAT-036 | Lituânia | 2 | 26 |
| DAT-037 | Costa do Marfim | 2 | 44 |
| DAT-038 | Marrocos | 2 | 32 |
| DAT-039 | Nigéria | 2 | 54 |
| DAT-040 | Arábia Saudita | 2 | 36 |
| DAT-041 | Senegal | 1 | 16 |
| DAT-042 | Sérvia | 2 | 30 |
| DAT-043 | Síria | 2 | 51 |
| DAT-044 | Suécia | 2 | 32 |
| DAT-045 | Suíça | 2 | 22 |
| DAT-046 | África do Sul | 2 | 32 |
| DAT-047 | Coreia do Sul | 2 | 29 |
| DAT-048 | Tailândia | 2 | 34 |
| DAT-049 | Tunísia | 2 | 44 |
| DAT-050 | Turquia | 2 | 38 |
| DAT-051 | Ucrânia | 2 | 32 |
| DAT-052 | Uzbequistão | 2 | 30 |
| DAT-053 | Cazaquistão | 2 | 30 |
| DAT-054 | Chile | 2 | 32 |
| DAT-055 | Chipre | 2 | 30 |
| DAT-056 | Colômbia | 2 | 36 |
| DAT-057 | Croácia | 2 | 26 |
| DAT-058 | Dinamarca | 2 | 24 |
| DAT-059 | El Salvador | 1 | 12 |
| DAT-060 | Equador | 2 | 28 |
| DAT-061 | Escócia | 2 | 22 |
| DAT-062 | Eslováquia | 2 | 28 |
| DAT-063 | Eslovênia | 2 | 26 |
| DAT-064 | Espanha | 4 | 82 |
| DAT-065 | Estônia | 2 | 20 |
| DAT-066 | Finlândia | 2 | 22 |
| DAT-067 | França | 3 | 54 |
| DAT-068 | Geórgia | 2 | 20 |
| DAT-069 | Grécia | 2 | 30 |
| DAT-070 | Haiti | 1 | 12 |
| DAT-071 | Holanda (Países Baixos) | 2 | 38 |
| DAT-072 | Hungria | 2 | 28 |
| DAT-073 | Ilhas Faroé | 2 | 20 |
| DAT-074 | Irlanda | 2 | 20 |
| DAT-075 | Irlanda do Norte | 2 | 28 |
| DAT-076 | Islândia | 2 | 24 |
| DAT-077 | Israel | 2 | 30 |
| DAT-078 | Kosovo | 2 | 28 |
| DAT-079 | Letônia | 2 | 24 |
| DAT-080 | Luxemburgo | 2 | 32 |
| DAT-081 | Macedônia do Norte | 2 | 24 |
| DAT-082 | Malta | 2 | 28 |
| DAT-083 | México | 2 | 34 |
| DAT-084 | Moldávia | 2 | 19 |
| DAT-085 | Montenegro | 2 | 20 |
| DAT-086 | Noruega | 2 | 32 |
| DAT-087 | Nova Zelândia | 1 | 12 |
| DAT-088 | Panamá | 1 | 12 |
| DAT-089 | Paraguai | 2 | 28 |
| DAT-090 | Peru | 2 | 36 |
| DAT-091 | Polônia | 2 | 36 |
| DAT-092 | Portugal | 2 | 36 |
| DAT-093 | República Tcheca | 2 | 32 |
| DAT-094 | Romênia | 2 | 38 |
| DAT-095 | Uruguai | 2 | 30 |
| DAT-096 | Venezuela | 2 | 31 |

## 11. Índice continental e intercontinental

| Task | Bloco |
|---|---|
| CON-001 | UEFA |
| CON-002 | CONMEBOL |
| CON-003 | CONCACAF |
| CON-004 | CAF |
| CON-005 | AFC |
| CON-006 | OFC |
| CON-007 | INTERCONTINENTAL |

## 12. Matriz de cobertura do escopo

| Seção do escopo integral | Tasks responsáveis |
|---|---|
| 1 | 001, 002 |
| 2 | 002, 065, 075 |
| 3 | 009–014, 072 |
| 4 | 015, 017, 019, 023, 028, 033, 043, 044, 047, 050, 052, 056, 060, 062, 064, 073 |
| 5 | 018, 019, 031, 046 |
| 6 | 005–008, 012, 024, 027, 065–069; DAT/CON |
| 7 | 029–035 |
| 8 | 017–019, 039, 049 |
| 9 | 051, 052 |
| 10 | 036–045 |
| 11 | 046, 047 |
| 12 | 053, 054, 056 |
| 13 | 055, 056 |
| 14 | 057, 058, 060 |
| 15 | 048–050, 058, 060 |
| 16 | 059, 060 |
| 17 | 020–023, 057, 059, 070 |
| 18 | 061, 062 |
| 19 | 007, 025–028, 032, 066, 068, 069; DAT/CON |
| 20 | 030, 066 |
| 21 | 034, 068; DAT |
| 22 | 063, 064, 066 |
| 23 | 048, 051, 067 |
| 24 | matriz das 40 sugestões |
| 25 | 002, 068, 070–076 |
| 26 | testes específicos de cada task e TASK-075 |
| 27 | 001, 075 |
| 28 | 005–008, 068, 069 |

### As 40 sugestões aprovadas

| Sugestão nº | Tasks |
|---|---|
| 1 | 051, 052 |
| 2 | 012, 051 |
| 3 | 046, 049, 051 |
| 4 | 051 |
| 5 | 017, 051, 053 |
| 6 | 016, 034, 043 |
| 7 | 018, 051 |
| 8 | 029, 032 |
| 9 | 018, 029, 035 |
| 10 | 029, 053 |
| 11 | 031, 033 |
| 12 | 033, 034 |
| 13 | 029, 035 |
| 14 | 053, 056 |
| 15 | 053 |
| 16 | 054 |
| 17 | 054 |
| 18 | 038, 054 |
| 19 | 055 |
| 20 | 053, 055 |
| 21 | 045 |
| 22 | 037, 038 |
| 23 | 037, 044 |
| 24 | 037, 044 |
| 25 | 041 |
| 26 | 042 |
| 27 | 045, 065, 070 |
| 28 | 021, 023, 063 |
| 29 | 023, 044, 060 |
| 30 | 023 |
| 31 | 061, 062 |
| 32 | 057 |
| 33 | 058, 060 |
| 34 | 059 |
| 35 | 048, 058 |
| 36 | 051, 052 |
| 37 | 049, 067 |
| 38 | 067, 070 |
| 39 | 034, 064 |
| 40 | 019, 031, 039, 065 |

O texto e as correções de cada sugestão permanecem integralmente no anexo, seção 24. A matriz não autoriza ressuscitar delegação gerencial rejeitada, modo extra de partida ou reserva obrigatória de caixa.

## 13. Fichas completas das tasks principais

Cada ficha herda o protocolo; a lista de dependências não é autorização para executá-las.

## TASK-001 — Preparação do projeto novo e instalação do contexto

**Estado inicial:** NAO_INICIADA.  
**Depende de:** nenhuma; começar por esta task.  
**Referência funcional:** seções 1, 25, 27, 28 do Escopo Oficial.  
**Área autorizada:** README.md, docs/, data/source/, AGENTS.md e testes diretamente relacionados.  

**Resultado esperado:** Organizar um projeto vazio com o contexto completo e os dados fornecidos.

### Fazer nesta task

- Inspecionar a pasta atual e os insumos disponíveis; a implementação anterior já foi apagada pelo usuário
- Usar a pasta vazia escolhida pelo usuário; copiar documentação e manifestos sem criar checkouts ou procurar a implementação apagada
- Inventariar insumos, tamanho e hash; identificar a versão enriquecida v2
- Instalar o protocolo de uma task por execução e o quadro de status; registrar o local do projeto novo

### Critérios de aceite verificáveis

- A organização do projeto novo preserva os insumos e eventuais arquivos atuais do usuário
- Todos os documentos referenciados são acessíveis por caminhos relativos
- Nenhum componente de jogo, autenticação ou banco foi implementado
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-001.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Recuperar a implementação apagada, procurar backup antigo, instalar o jogo ou executar TASK-002.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

### TASK-019.1 — Escalação no campo, escolha do técnico e três escolhas salvas

**Estado atual:** PRONTA_PARA_REVISAO; aceite de Lucas em aberto. O registro das correções, testes e capturas está em [docs/entregas/TASK-019.1.md](../entregas/TASK-019.1.md). A escalação troca jogadores por seleção de dois nomes em sequência (campo↔campo, campo↔banco e banco↔banco), sem setas; ajuste de posição, troca de função e arraste são ações separadas.

Correção complementar da TASK-019, solicitada por Lucas em 13/12/2026. O roteiro completo e versionado está em [TASK-019.1-roteiro.md](../decisoes/TASK-019.1-roteiro.md), com a entrega e capturas em [TASK-019.1.md](../entregas/TASK-019.1.md). Abrange 24 formações, escalação determinística do técnico e Desfazer, ordem integral da relação, três escolhas salvas por save/clube, prévia de OVR, revalidação de lesões e suspensões por competição no backend e frontend, recuperação de escolhas com vaga pendente e provas em `snapshot_v1` e `catalog_base_v2`, API/PostgreSQL e Chromium desktop/telefone em paisagem.

O aceite de Lucas permanece em aberto. Esta correção não inicia a TASK-021.

Em 13/12/2026, a revisão QA reabriu esta entrega. O protocolo permanente e o registro dos 43 achados estão em [controle QA](controle/QA-757b3dc.md); o lote desta execução cobre QA-01 a QA-14, QA-20, QA-30 a QA-34 e QA-43. A exploração do save pessoal do Novorizontino foi somente leitura; a falha inicial não se reproduziu nesta instalação e permanece sem causa confirmada. O aceite visual da TASK-015 segue aguardando Lucas.

---

## TASK-002 — Arquitetura e decisões de fronteira

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-001.  
**Referência funcional:** seções 3, 6, 20, 22, 25 do Escopo Oficial.  
**Área autorizada:** docs/adr/, docs/decisoes/ e testes diretamente relacionados.  

**Resultado esperado:** Fechar contratos técnicos e explicitar as decisões de produto ainda abertas.

### Fazer nesta task

- Documentar monólito modular, fronteiras e stack proposta neste plano; fixar versões suportadas após consulta oficial
- Definir contrato de comandos, eventos, dinheiro em centavos, datas de jogo e isolamento por save
- Transformar D01–D12 do plano em decisões: resolver escolhas técnicas; apresentar alternativas concretas somente para regras funcionais pendentes
- Registrar quais tasks cada pendência bloqueia; não tornar uma sugestão requisito aprovado

### Critérios de aceite verificáveis

- Existe diagrama de dependências sem domínio importando HTTP ou banco
- Há uma tabela de decisões com aprovado/proposto/pendente e origem
- Nenhuma pendência é resolvida silenciosamente nem impede trabalho independente
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-002.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Implementar módulos; reabrir decisões D01–D12 aprovadas; inventar regras que excedam o adendo final.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-003 — Estrutura executável e verificações básicas

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-002.  
**Referência funcional:** seções 25 e 25.2 do Escopo Oficial.  
**Área autorizada:** apps/web/, apps/api/, apps/worker/, packages/, configuração CI e testes diretamente relacionados.  

**Resultado esperado:** Subir uma aplicação vazia e verificável.

### Fazer nesta task

- Criar workspace TypeScript com web, API e worker; dependências mínimas e lockfile
- Criar scripts de desenvolvimento, lint, tipos, testes e build; CI apenas desses comandos
- Configurar variáveis de ambiente por exemplo sem segredos; healthcheck e conexão de desenvolvimento documentados
- Tela inicial neutra e acessível com o nome Gestor de Futebol, sem catálogo fictício de funcionalidades prontas

### Critérios de aceite verificáveis

- Instalação limpa, lint, tipos e builds passam
- API responde healthcheck e web abre
- Domínio pode ser importado por teste sem iniciar servidor
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-003.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Autenticação, saves, lógica futebolística, migrations de todos os módulos futuros.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-004 — Persistência, transações e contexto de save

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-003.  
**Referência funcional:** seções 3, 25.1 do Escopo Oficial.  
**Área autorizada:** packages/persistence/, apps/api/src/shared/, migrations/ e testes diretamente relacionados.  

**Resultado esperado:** Estabelecer a unidade transacional reutilizada pelas próximas etapas.

### Fazer nesta task

- Migrations versionadas e banco exclusivo de desenvolvimento/testes
- Implementar UnitOfWork usando a mesma conexão da transação, revisão otimista e bloqueio por save
- Estruturar contas, saves e registro de comandos/eventos sem criar tabelas de funcionalidades futuras
- Utilitários de isolamento e erros padronizados; save_id em chaves e consultas mutáveis

### Critérios de aceite verificáveis

- Duas mutações concorrentes não sobrescrevem estado
- Rollback remove todas as escritas de um comando
- Consulta com save de outra conta falha; teste usa PostgreSQL real
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-004.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Persistir mundo completo, implantar event sourcing integral ou microserviços.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-005 — Importação do catálogo JSON para PostgreSQL e consultas básicas

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-001, TASK-002, TASK-003, TASK-004.  
**Referência funcional:** seções 6.3, 8.1, 28 do Escopo Oficial; formato descrito em LEIA_ME_DADOS.md.  
**Área autorizada:** backend/src/modules/catalog/, backend/migrations/, backend/tests/, backend/scripts/ e docs/entregas/. O JSON em data/source/ é somente leitura.

**Resultado esperado:** validar a integridade estrutural do JSON oficial v2, armazenar integralmente o catálogo inicial em tabelas relacionais PostgreSQL e disponibilizar consultas de aplicação sobre a versão ativa.

### Escopo incorporado da TASK-008

Esta task absorve a validação necessária da antiga TASK-005 e a importação inicial versionada originalmente prevista na TASK-008. Inclui hash do arquivo, staging por versão, importação repetível em lotes, publicação somente após conferência de contagens e amostras de importação para testes. A TASK-008 fica restrita às fixtures de desenvolvimento ainda necessárias; isso não conclui TASK-006, TASK-007 nem o restante da TASK-008.

### Fazer nesta task

- Ler sem modificar `data/source/futebas_base_completa.json`, formato `futebas-paises-enriquecidos-v2`, conferir hash e reaproveitar `futebas_auditoria_enriquecimento.json` e as auditorias já fornecidas.
- Validar durante a importação apenas tipos, campos obrigatórios, IDs e referências; reportar país, divisão, clube, atleta e campo em qualquer erro impeditivo. Não refazer revisão editorial, atributos estimados ou identidade por nome.
- Criar migrations aditivas para catálogo versionado, países, divisões/grupos, clubes, estádios, treinadores, ocorrências de jogadores vinculados/livres, posições e vínculos; preservar campos recebidos e documentar o mapeamento.
- Manter o catálogo estático fora de tabelas de carreira/save. Não criar saves nem estado mutável de carreira.
- Importar em lotes identificados pelo SHA-256. Repetir o mesmo hash não duplica registros. Versão incompleta permanece não publicada e consultas usam somente a versão ativa completa.
- Importar a base completa no banco `gestor_futebol_dev`; preservar o arquivo e os identificadores. Homônimos e ocorrências repetidas continuam separados.
- Disponibilizar consultas de aplicação/persistência para países e divisões, clubes por país/divisão, perfil de clube com estádio/treinador/elenco, livres e busca paginada de atletas com filtros suportados pelos dados.
- Testar amostra representativa, referências, homônimos, repetição e falha de publicação em `gestor_futebol_test`, sem limpar ou recriar bancos.

### Critérios de aceite verificáveis

- A entrada oficial permanece com o mesmo hash antes e depois da importação.
- Banco de desenvolvimento contém 96 países, 200 divisões/grupos, 3.326 clubes e 78.405 ocorrências: 78.348 vinculadas e 57 livres; cada divergência deve ser explicada sem descartar linhas.
- Estádios/capacidades, treinadores/atributos, campos financeiros e demais campos do JSON têm mapeamento documentado e estão persistidos.
- Reimportação do mesmo arquivo é idempotente; interrupção/falha não publica catálogo incompleto nem substitui a versão ativa anterior.
- Consultas leem PostgreSQL, retornam dados paginados e distinguem ocorrências pelo ID recebido, mesmo quando nomes são iguais.
- Testes de integração PostgreSQL em `gestor_futebol_test`, lint, tipos e build passam; relatório informa comandos e resultados reais.

### Não fazer nesta task

Pesquisar ou corrigir dados de atletas/competições; fundir ou excluir jogadores; recalibrar atributos estimados; desenvolver autenticação, saves, telas de negócio, transferências ou simulação; marcar TASK-006, TASK-007 ou TASK-008 como concluídas integralmente.

**Regra de encerramento:** marcar PRONTA_PARA_REVISAO somente após importação real e critérios aprovados; registrar evidências e parar.

---

## TASK-006 — Reconciliação de identidades

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-005.  
**Referência funcional:** seções 6.3, 23, 28 do Escopo Oficial e orientação explícita de Lucas em 2026-12-09.  
**Área autorizada:** backend/src/modules/identity-reconciliation/, backend/migrations/, backend/tests/, backend/scripts/ e docs/entregas/.  

**Resultado esperado:** Detectar candidatos e persistir decisões auditáveis entre occurrence_id e person_id no catálogo PostgreSQL, preservando as ocorrências, vínculos e JSON de origem.

### Fazer nesta task

- Diferenciar occurrence_id (registro de origem) de person_id (identidade reconciliada); toda ocorrência inicia separada e mantém seu vínculo original.
- Gerar candidatos por nome normalizado e apresentar evidências adicionais disponíveis como indícios; nome, atributos estimados, posição ou idade aproximada não confirmam identidade.
- Disponibilizar comandos para gerar/listar candidatos com filtros de país e clube, consultar um caso, registrar/corrigir uma decisão e consultar pessoas reconciliadas com suas ocorrências de origem.
- Persistir decisões `same_person`, `different_people`, `incorrect_reference` e `pending_evidence`, com justificativa, evidência e data; repetição é idempotente e correções preservam o histórico.
- Se a união envolver vínculos de clube conflitantes, exigir a escolha explícita do occurrence/vínculo válido na referência temporal do catálogo. Não inferir pelo JSON, porte do clube ou data atual.
- Aplicar person_id reconciliado somente à projeção de identidade; expor vínculos originais e decisões de vínculo sem editar nem liberar atletas no catálogo.
- Executar a detecção no catálogo de desenvolvimento e deixar candidatos sem evidência suficiente na fila pendente.

### Critérios de aceite verificáveis

- Homônimos podem ser marcados como pessoas diferentes e continuam com person_id distintos.
- Evidência conclusiva pode reconciliar ocorrências distintas sob o mesmo person_id, mantendo todos os occurrence_id.
- Conflito de vínculo é bloqueado até uma decisão explícita com referência temporal.
- Reaplicar decisão não cria duplicata; corrigir decisão acrescenta histórico e atualiza a projeção de forma transacional.
- JSON e linhas de origem do catálogo permanecem inalterados.
- Testes em PostgreSQL real, lint, tipos, verificação de arquitetura e build passam; o relatório `docs/entregas/TASK-006.md` registra evidências e limitações.

### Não fazer nesta task

Confirmar automaticamente pessoas por semelhança; reconciliar manualmente toda a fila; alterar atributos, finanças, vínculos ou arquivo-fonte do catálogo; liberar ou remover jogadores; implementar competições ou iniciar TASK-007/DAT/CON.

**Regra de encerramento:** entregar a ferramenta executável, os resultados da detecção e a fila que permanece pendente. Marcar PRONTA_PARA_REVISAO somente se todos os critérios passarem e parar.

---

## TASK-007 — Contrato do catálogo esportivo e histórico

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-002, TASK-005.  
**Referência funcional:** seções 6, 19, 20, 21 do Escopo Oficial.  
**Área autorizada:** backend/src/modules/competition-catalog/ (domain, application e infrastructure/postgres), backend/scripts/sports-catalog-cli.ts, backend/tests/unit/ e testes de integração diretamente relacionados, data/catalog/schema/ e docs/dados/. Os contratos ficam no módulo do monólito para seguir a Clean Architecture já aprovada; não criar persistência ou motor nesta task.  

**Resultado esperado:** Definir o formato em que as tarefas DAT e CON entregarão dados pesquisados.

### Fazer nesta task

- Schema de competição, edição, fases, grupo, nível, participantes, desempate, classificação e datas
- Campos para janela, mando, prorrogação, pênaltis, substituições, premiação e passagem de temporada
- Schema de histórico pré-save e fonte com URL, edição, data consultada e confiança; desconhecido difere de zero
- Inventário de 96 países e 200 divisões/grupos; mapear confederação por associação, não só geografia

### Critérios de aceite verificáveis

- Validador aceita grupos paralelos sem inventar nível adicional
- Copa nacional contém todos os clubes cadastrados do país; continental usa elegibilidade própria
- Catálogo declara lacuna em vez de inventar torneio real
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-007.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Pesquisar os 96 países de uma vez; motor de competições.

**Condição adicional:** Libera execução individual das DAT-001 a DAT-096 e CON-001 a CON-007. Nenhuma é executada automaticamente.

**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-008 — Fixtures de desenvolvimento do catálogo

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-005, TASK-007.  
**Referência funcional:** seções 6.3, 19, 20, 21 e 28 do Escopo Oficial.  
**Área autorizada:** backend/tests/fixtures/catalog/ e testes diretamente relacionados.

**Resultado esperado:** fornecer fixtures pequenas, claramente identificadas como teste, para provar cenários de tarefas posteriores sem confundi-las com o catálogo inicial de 96 países.

### Trabalho restante após a incorporação na TASK-005

A validação necessária do JSON e a importação inicial versionada para PostgreSQL foram absorvidas pela TASK-005. Esta task permanece aberta apenas para fixtures de desenvolvimento que dependem dos contratos esportivos definidos na TASK-007.

### Fazer nesta task

- Criar fixtures reproduzíveis para calendário anual e cruzado, clubes de portes financeiros distintos e limites de elenco/inscrição necessários a testes futuros.
- Marcar inequivocamente cada fixture como dado de teste; impedir que seja selecionada como catálogo completo ou mundo inicial dos 96 países.
- Documentar origem sintética e campos intencionalmente omitidos, sem apresentar os registros como dados reais.

### Critérios de aceite verificáveis

- Fixtures passam pelos contratos da TASK-007 e cobrem os cenários previstos sem substituir o JSON oficial.
- Testes demonstram que fixtures não podem ser publicadas como versão completa do catálogo.
- O relatório da TASK-008 informa fixtures, usos, verificações e limitações.

### Não fazer nesta task

Reimplementar validação ou importação do arquivo oficial; gerar ou corrigir dados reais; iniciar competições, saves, motor ou telas.

**Regra de encerramento:** concluir somente as fixtures autorizadas e parar.

---

## TASK-009 — Autenticação e autorização no servidor

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-004.  
**Referência funcional:** seções 3 do Escopo Oficial.  
**Área autorizada:** backend/src/modules/auth/, backend/src/presentation/http/auth-routes.ts, backend/migrations/ e testes diretamente relacionados.

**Resultado esperado:** Proteger contas e todos os acessos a saves.

### Fazer nesta task

- Conta inicial por comando local seguro e autenticação por senha com hash resistente; cadastro público não está presumido
- Sessão de servidor com cookie HttpOnly, Secure em HTTPS, expiração e logout
- Proteções de requisições mutáveis, origem/CSRF e limitação de tentativas conforme mecanismo escolhido
- Autorização central: usuário autenticado só lê e altera seus saves; logs sem credenciais

### Critérios de aceite verificáveis

- Senha incorreta não revela existência da conta
- Logout invalida sessão; expiração exige novo login
- Trocar IDs na URL não acessa conta/save alheio
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-009.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Recuperação por e-mail, OAuth social, cobrança, tela de login.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-010 — Tela de login e sessão

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-009.  
**Referência funcional:** seções 3, 4 do Escopo Oficial.  
**Área autorizada:** frontend/src/api/, frontend/src/features/auth/, frontend/src/features/saves/, frontend/src/app.tsx, frontend/src/main.tsx, frontend/src/styles.css, frontend/vite.config.ts, frontend/tests/e2e/ e infraestrutura de teste diretamente relacionada.

**Resultado esperado:** Entrar e sair com interface real conectada.

### Fazer nesta task

- Formulário acessível, erros e estado de envio
- Manter sessão após recarregar e redirecionar para painel de saves
- Tratar expiração durante navegação sem perder contexto já persistido
- Remover acesso a rotas protegidas sem autenticação

### Critérios de aceite verificáveis

- Login válido abre painel; inválido mantém formulário com erro
- Sessão expirada não mostra dados privados em cache
- Fluxo funciona por teclado e em tela estreita
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-010.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Painel completo de jogo, cadastro público não aprovado, autenticação fictícia em localStorage.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-011 — Registro de saves e limite de cinco

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-004, TASK-009.  
**Referência funcional:** seções 3 do Escopo Oficial.  
  **Área autorizada:** backend/src/modules/save-context/, backend/src/presentation/http/, backend/migrations/ e testes diretamente relacionados.

**Resultado esperado:** Controlar vagas de carreira de forma transacional.

### Fazer nesta task

- Criar estados inicializando, pronto, falhou e arquivado/excluído somente conforme D04
- Contar reserva de vaga em inicializações concorrentes; máximo cinco por conta
- Metadados: nome, clube atual, data mundial, versão da base, revisão e última persistência
- Listar, criar e carregar com autorização; recuperação/liberação de vaga após falha definida

### Critérios de aceite verificáveis

- Com quatro saves, duas criações simultâneas não geram seis
- Um save de outra conta não pode ser carregado
- Falha de criação não deixa vaga fantasma irrecuperável
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-011.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Inicializar todos os sistemas do mundo nesta task; excluir arquivos antigos.

**Condição adicional:** Depende da decisão D04 sobre ações e salvamento.

**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-012 — Inicialização do mundo e contratos por save

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-005, TASK-011.  
**Referência funcional:** seções 3, 6, 10.9, 28 do Escopo Oficial.  
**Área autorizada:** apps/worker/src/world-init/, packages/domain/world/ e testes diretamente relacionados.  

**Resultado esperado:** Materializar um mundo isolado a partir de uma versão do catálogo.

### Fazer nesta task

- Escolha de clube e calendário: anual janeiro/2027; cruzado mês informado em 2027, ou julho por convenção identificada, conforme decisão de Lucas de 11/12/2026.
- Aplicar D03 para estado temporal de outras ligas e registrar data única do mundo
- Sortear contratos 2/3/4 nos outros clubes e metade 1/metade 2 no clube escolhido, ímpar sorteado
- Criar livres sem vínculo; copiar estados mutáveis; sementes independentes por save; job retomável com progresso

### Critérios de aceite verificáveis

- Dois saves não compartilham dinheiro, contratos ou evolução
- Idades derivam da data; não reutilizar idade_base_2026 como idade eterna
- Carregar ou mudar de clube não reinicializa contratos; falha não publica mundo parcial
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-012.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Simular temporadas completas; maquiar conflitos de dados; frontend.

**Condição adicional:** Usar fixtures para provar componente; inicialização pública dos 96 países só é liberada em TASK-069. D03 precisa estar definida.

**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-013 — Retomada consistente e recuperação de save

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-011, TASK-012.  
**Referência funcional:** seções 3, 25.1 do Escopo Oficial.  
**Área autorizada:** packages/persistence/saves/, apps/api/src/saves/ e testes diretamente relacionados.  

**Resultado esperado:** Recuperar exatamente o último estado confirmado.

### Fazer nesta task

- Persistência após comandos e checkpoints de jobs; versão de schema do save
- Chaves idempotentes, revisão do estado e proteção de duas abas
- Separar evento confirmado, projeção reconstituível e tarefa em andamento
- Procedimento de migração/recuperação em cópia, sem apagar save incompatível

### Critérios de aceite verificáveis

- Fechar navegador após confirmação conserva operação
- Queda entre gravações não deixa metade da transferência ou do resultado
- Repetir mesma requisição devolve mesma operação sem novo efeito
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-013.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Exportação pública, nuvem externa, botão de rerrolar partida.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-014 — Painel de saves e criação de carreira

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-010, TASK-012, TASK-013.  
**Referência funcional:** seções 3, 6 do Escopo Oficial.  
**Área autorizada:** `frontend/src/features/saves/`, `frontend/src/api/`, `frontend/src/app.tsx`, `frontend/src/features/auth/use-auth-session.ts`, `frontend/src/styles.css`, `frontend/tests/e2e/`; exposição HTTP de leitura do catálogo e etapa do save em `backend/src/modules/catalog/`, `backend/src/modules/save-context/`, `backend/src/presentation/http/` e composição/worker diretamente relacionados. Sem migration nesta task.

**Resultado esperado:** Entregar novo jogo e carregar jogo conectados ao servidor.

### Fazer nesta task

- Cinco espaços com estado real; escolher país, divisão e clube com busca paginada
- Mostrar início da carreira, progresso e falha recuperável de inicialização
- Carregar carreira existente e refletir dados persistidos
- Ações adicionais somente conforme D04; confirmação para exclusão autorizada pelo produto

### Critérios de aceite verificáveis

- Sexta vaga indisponível também no servidor
- Navegar para trás e retornar não duplica job
- Dados pendentes não aparecem como mundo validado
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-014.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Menu inteiro, modos extras de simulação, importar base pelo navegador.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-015 — Sistema visual e menu em catálogo

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-014.  
**Referência funcional:** seções 4 do Escopo Oficial.  
**Área autorizada:** frontend/src/features/home/, frontend/src/features/orientation/, frontend/src/app.tsx, frontend/src/styles.css, frontend/src/assets/fonts/, frontend/tests/e2e/ e documentação da diretriz visual, do status e da entrega.

**Resultado esperado:** Fixar navegação e padrões visuais antes de multiplicar telas.

### Fazer nesta task

- Tokens de cor, tipografia, espaçamento, tabelas, cartões, formulários e avisos
- Página rolável com os 13 painéis do escopo; sem sidebar lateral
- Cabeçalho de clube, data, caixa e navegação de retorno
- Áreas ainda indisponíveis identificadas com honestidade; dados fictícios apenas em ambiente de desenvolvimento

### Critérios de aceite verificáveis

- A decisão das 13 prévias compactas, o fluxo de partida e os vínculos com as tasks dos módulos estão registrados no Escopo Oficial e no guia visual; esta task fixa o padrão compartilhado e não declara módulos futuros implementados.
- Tela conferida em desktop 1440 × 900 e telefone em paisagem 844 × 390 e 667 × 375, sem rolagem horizontal e com a primeira ação principal visível
- Telefone em retrato 390 × 844 mostra a orientação; girar preserva login, formulário, seleções e rota, sem envio duplicado; desktop estreito não recebe o bloqueio
- Interação principal testada com teclado e toque; foco, alvos de toque, redução de movimento e nomes acessíveis conferidos
- Capturas reais da primeira dobra e página inteira em desktop, primeira dobra em paisagem, orientação em retrato e resposta do mouse no mesmo cartão
- Catálogo rolável em larguras pequenas, médias e desktop, mantendo os 13 painéis em ordem
- Nenhum cartão promete funcionalidade implementada sem endpoint real
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-015.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Recriar identidade de EA/FIFA; telas futuras; polimento escondendo falhas funcionais.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-016 — Consultas de clubes e jogadores

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-005, TASK-009, TASK-012.  
**Referência funcional:** seções 8, 9, 10.1, 21 do Escopo Oficial.  
**Área autorizada:** backend/src/modules/world-initialization/application/world-state-reader.ts, backend/src/modules/world-initialization/infrastructure/postgres/postgres-world-state-reader.ts, backend/src/presentation/http/world-state-routes.ts e testes diretamente relacionados.

**Resultado esperado:** Expor consultas eficientes e isoladas para os módulos visuais.

### Fazer nesta task

- Paginação e filtros por país, clube, nome, posição, overall, idade e situação de mercado
- Perfil com atributos, posições, intervalo/confiança de potencial e contrato
- Histórico pré-save separado do simulado e ausência de dado explícita
- DTOs próprios sem enviar JSON de 138 MB nem estados internos privados ao navegador
- Consultas e perfis autorizados pela conta, com data mundial e catálogo/projeção fixados em cada carreira
- Compatibilidade de leitura para snapshot_v1 e catalog_base_v2, incluindo overrides esparsos por save

### Critérios de aceite verificáveis

- Filtros combinados não vazam outro save
- Consulta de livre não exige clube atual
- Posição secundária, homônimos, limites inclusivos, aniversário na data mundial, paginação estável e lista explícita de mercado são verificados
- Histórico desconhecido não vira zero partidas fictício
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-016.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Criar estatísticas históricas inventadas, alterar atributos ou negociar.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-017 — Elenco e perfil do atleta

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-015, TASK-016.  
**Referência funcional:** seções 8, 10.1, 21 do Escopo Oficial.  
**Área autorizada:** frontend/src/features/squad/, integração em frontend/src/features/home/career-home.tsx, frontend/src/features/saves/saves-screen.tsx, frontend/src/api/saves-api.ts e testes diretamente relacionados (autorização de Lucas em 11/12/2026).

**Resultado esperado:** Permitir avaliar os jogadores reais do save.

### Fazer nesta task

- Lista profissional com 16–50 atletas, contrato, estado físico e função
- Ficha com atributos, potencial em intervalo, salário e histórico disponível
- Filtros/ordenação mantidos ao voltar da ficha; estado vazio e erro
- Distinguir qualidade, forma, moral e condição sem misturar overall base com efeito temporário

### Critérios de aceite verificáveis

- A prévia Elenco e táticas mostra o total real de profissionais e abre esse mesmo elenco; alterações confirmadas aparecem ao voltar. Disponibilidade e formação só entram quando houver fonte efetiva de elegibilidade e formação, nas tasks responsáveis (diretriz de Lucas em 11/12/2026).
- Atleta lesionado continua contando no elenco
- Perfil de goleiro apresenta atributos próprios
- Recarregar conserva filtros pertinentes e dados do servidor
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-017.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Arraste tático, configuração de treino ou alteração manual de atributo.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-017.1 — Escudos reais dos clubes por identidade estável

**Estado inicial** `NAO_INICIADA`. **Dependências** TASK-005, TASK-016. **Ordem de produto** após a entrega da TASK-017 e antes de iniciar a TASK-018.

Cada clube do catálogo exibe o escudo real correto por uma associação persistente que funciona nos saves existentes e nos novos.

### Implementação

Diretriz posterior de 12/12/2026: integrar o pacote fornecido; a pesquisa prevista abaixo fica dispensada para os 21 adiados. Preservar bytes e procedência do manifesto.

- Inventariar os 3.326 clubes do catálogo oficial por ID e versão e manter um manifesto de associações, ativos e fontes verificáveis. Resolver identidade por país/federação, nome/aliases e evidência complementar quando houver ambiguidade.
- Pesquisar por país, divisão e clube em lotes retomáveis. Usar fontes primárias para confirmar a identidade e mídia com condições de uso compatíveis. Registrar página de referência, origem do arquivo, atribuição quando aplicável e hash dos bytes aprovados.
- Versionar o ativo por conteúdo e ligar o clube a ele fora do JSON original. Reutilizar o mesmo vínculo na API e em um componente visual comum. Servir arquivos do próprio jogo com cache, preservando proporção, transparência e legibilidade.
- Integrar os escudos nas superfícies de clubes já entregues (escolha de clube, vagas ocupadas, central e elenco onde a identidade é mostrada). Preparar a referência leve para classificação e próximo adversário nas respectivas tasks.
- Auditar cobertura e correspondências ambíguas. Um problema de obtenção, origem, uso ou identidade fica pendente com evidências e próximo passo. Retomar do checkpoint sem revisar novamente associações já confirmadas e inalteradas.

### Critérios de aceite

- Critério vigente de Lucas (12/12/2026): integrar os 3.305 escudos fornecidos e registrar as 21 pendências adiadas em [escudos-pendentes.md](../dados/escudos-pendentes.md). As listas devem cobrir exatamente os 3.326 IDs oficiais em 96 países. Conferir bytes, formato, dimensões e hashes; monogramas não contam como escudos. Investigar divergências adicionais.
- Troca de save, reinício, rotação da tela, mudança de divisão e reordenação da tabela conservam o escudo pelo ID. Homônimos e equipes B são desambiguados; duas equipes só compartilham o mesmo ativo quando há evidência de que o usam.
- A consulta de uma página de clubes ou de classificação resolve as referências em lote. O navegador baixa os escudos visíveis e reutiliza o cache; abrir a carreira não baixa o acervo inteiro. Uma imagem indisponível não quebra a tela.
- PostgreSQL e navegador reais comprovam clube, nome e escudo corretos, inclusive Novorizontino e um clube estrangeiro, em carreira antiga e nova. Relatório de cobertura, pendências, testes e capturas desktop/paisagem acompanham a entrega.

**Fora do escopo** Redesenho geral do frontend, criação de escudos fictícios, reimportação destrutiva do catálogo, implementação antecipada das telas das TASK-018, TASK-028, TASK-033 ou TASK-043.

[Decisão de produto e instruções de execução](../decisoes/TASK-017.1-escudos-e-revisao-visual.md)

---

## TASK-018 — Formações, posicionamento e elegibilidade

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-012, TASK-016, TASK-017.1.  
**Referência funcional:** seções 5, 8, 20 do Escopo Oficial.  
**Área autorizada:** backend/src/modules/tactics/, backend/src/presentation/http/, integração mínima da prévia em frontend/src/features/squad/ e testes diretamente relacionados (caminhos atuais conforme roteiro autorizado em 12/12/2026).

**Resultado esperado:** Validar escalação e tática no servidor.

### Fazer nesta task

- Formações com setores e coordenadas normalizadas; 4-3-3 tem exatamente três meias
- Eleger 11 titulares e até 26 relacionados, sem jogador repetido
- Adaptabilidade por posição, atributos relevantes e compatibilidade treinador/elenco
- Persistir estilo, postura e ritmo em dimensões coerentes; verificar elegibilidade por competição e data

### Critérios de aceite verificáveis

- Conforme roteiro de 12/12/2026, a integração mínima da prévia preserva contagem, escudo e navegação e mostra a formação confirmada ao retornar. A API entrega disponibilidade por confronto/data para o editor da TASK-019; sem confronto, sinaliza a pendência explicitamente.
- Não transformar 4-3-3 em cinco meias por arraste
- Jogador suspenso na liga pode ser elegível na copa
- Atacante no gol sofre perda coerente sem alterar permanentemente o atributo-base
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-018.md informa os testes realmente executados e um roteiro de conferência.
- Provar por HTTP e PostgreSQL os dois formatos de save, 50 atletas sem corte, 11/26 relacionados válidos e 27 inválidos, homônimos, lesão, suspensão liga/copa, integridade dos atributos, outra conta, saves independentes, retry e revisão concorrente. Contrato detalhado em docs/entregas/TASK-018.md.

### Não fazer nesta task

Motor de partidas, escalação automática gerencial do usuário.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-018.1 — Rostos dos jogadores e overall no elenco

**Estado inicial** `NAO_INICIADA`. **Dependências** TASK-017, TASK-018. Autorização explícita de Lucas em 13/12/2026 após o aceite técnico da revisão da TASK-018. **Caminhos:** `frontend/src/features/squad/`, `frontend/src/features/player-portrait/`, `frontend/public/player-portraits/`, testes e documentação.

### Implementação

- Criar e empacotar 25 retratos originais de jogadores fictícios em estilo de boneco ilustrado, com enquadramento/iluminação/acabamento comuns, camisa neutra e variações distinguíveis. Inspecionar todos juntos e manter os arquivos locais leves.
- Componente único para elenco e ficha; mapear `occurrenceId` deterministicamente para 25 IDs fixos, sem depender de nome, ordem, clube ou save. Um único registro para futuras fotos individuais, que têm prioridade e voltam ao avatar habitual em caso de falha, sem loop.
- Rosto à esquerda; nome, posição e idade legíveis; selo próprio de alto contraste `OVR` com valor técnico real, na mesma coluna. Retirar “Função não informada”; preservar condição, lesão, desconhecidos, salário e vínculo.
- Mesma imagem e OVR na ficha; manter busca, filtros, ordenação, foco e retorno. Reservar dimensões antes do carregamento; toque/teclado, imagem decorativa junto ao nome e OVR acessível. Sem consultas individuais de perfil ao abrir o elenco nem gravações no mundo.

### Critérios de aceite

- 25 arquivos válidos e distintos; testes por ID, homônimos, foto prioritária e foto indisponível somente em fixture.
- Chromium pelo caminho central → Elenco e táticas → ficha: lista completa de 50, ordenar/filtrar/reabrir/recarregar, mesmo rosto carregado e OVR; lesionado; teclado/toque; rede sem N consultas de perfil.
- `npm run dev`: leitura do Novorizontino, capturas do mesmo atleta no elenco e ficha em desktop e paisagem 844 × 390 (também conferir 667 × 375 conforme guia); save, catálogo e escudos preservados.
- Lint, tipos, arquitetura, testes, build e E2E; relatório `docs/entregas/TASK-018.1.md` com evidências, roteiro e hash remoto conferido. Entrega `PRONTA_PARA_REVISAO`, sem registrar aceite da 018.1 ou do visual geral.

**Fora do escopo:** backend, persistência de retrato por atleta, relógio, transferências e editor de campo/arraste da TASK-019. [Decisão e aceite da dependência](../decisoes/2026-12-13-aceite-task-018-e-retratos.md).

---

## TASK-019 — Campo tático com arraste e alternativas acessíveis

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-017, TASK-018.  
**Referência funcional:** seções 4, 5, 8 do Escopo Oficial.  
**Área autorizada:** `frontend/src/features/tactics/`, navegação de elenco, cliente HTTP e testes; extensão mínima de `tactics/summary` e consulta em lote de nomes efetivos para a prévia da central, conforme autorização explícita de 13/12/2026.

**Resultado esperado:** Dar controle manual sobre formação e posicionamento.

### Fazer nesta task

- Campo, titulares, banco e relacionados conectados a TASK-018
- Arraste limitado por setor e alternativa por toque/teclado
- Mostrar perda por improvisação e compatibilidade de estilo
- Sugestão do treinador só aplica se o usuário escolher; salvar e tratar revisão conflitante

**Roteiro vigente de Lucas (13/12/2026):** [especificação integral e provas](../decisoes/TASK-019-roteiro.md). Time-base via `?base=true` e `matchId:null`; cinco formações, seis estilos independentes de postura/ritmo; arraste com mouse/dedo, toque e teclado; preservar rascunho em 422/falha de rede, retry com mesma chave/corpo, comparação explícita em conflito. Prévia leve com os onze confirmados e coordenadas. Prova de escrita pela UI em carreiras descartáveis dos dois modelos e leitura do Novorizontino; desktop, 844 × 390 e 667 × 375. Aceites das dependências em [decisão](../decisoes/2026-12-13-aceites-task-017-task-018.1-e-task-019.md).

### Critérios de aceite verificáveis

- A prévia Elenco e táticas apresenta a formação e os titulares salvos; a navegação ao campo tático mantém o mesmo contexto da carreira.
- Arraste inválido reverte com explicação
- Onze titulares e banco sobrevivem a recarga
- Mudar sugestão não substitui silenciosamente decisão manual
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-019.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Interferência durante a partida, drag sem validação de servidor.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-020 — Livro financeiro e movimentos atômicos

**Estado inicial:** NAO_INICIADA. **Estado atual:** PRONTA_PARA_REVISAO, aceite de Lucas em aberto.
**Depende de:** TASK-004, TASK-012.  
**Referência funcional:** seções 17 do Escopo Oficial.  
**Área autorizada:** backend/src/modules/finance/, backend/src/presentation/http/finance-routes.ts, backend/migrations/, backend/tests/integration/ e docs/entregas/.

**Resultado esperado:** Ter uma única origem confiável do caixa.

### Fazer nesta task

- Lançamentos em centavos, origem, data de jogo, clube, evento e contrapartida
- Saldo inicial e transferências entre dois clubes do mesmo save em transação
- Movimentos imutáveis com estorno vinculado, nunca edição silenciosa do passado
- Identificar financiamento como caixa com dívida, separado de receita operacional

### Critérios de aceite verificáveis

- Receber parcela duas vezes não duplica caixa
- Débito e crédito entre clubes fecham o mesmo valor
- Reconciliar saldo inicial mais movimentos com saldo corrente
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-020.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Reservar dinheiro para contas futuras; dashboard; inventar novo tipo de receita.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-021 — Obrigações, vencimentos e inadimplência

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-020.  
**Referência funcional:** seções 10, 16, 17 do Escopo Oficial.  
**Área autorizada:** packages/domain/finance/obligations/, apps/worker/src/finance/ e testes diretamente relacionados.  

**Resultado esperado:** Separar dinheiro disponível de compromissos futuros.

### Fazer nesta task

- Agenda de contas a pagar e receber com parcela, credor, origem, vencimento e situação
- Processar pagamentos conforme D02; registrar vencido e responsabilidade sem criar dinheiro
- Previsão de compromissos futuros e alertas sem bloquear gasto por reserva fictícia
- Cada obrigação liquida no máximo uma vez, inclusive após reinício

### Critérios de aceite verificáveis

- Com 20 milhões e 15 a vencer depois, gastar 20 é permitido
- No vencimento sem caixa surge dívida/atraso segundo D02
- Pagar dívida reduz passivo e caixa uma vez; retomar não quita novamente
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-021.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Demissão, cobrança bancária punitiva não aprovada ou proteção automática contra risco.

**Condição adicional:** D02 precisa estar definida; os valores econômicos podem ser calibrados pelo assistente.

**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-022 — Folha, TV e receitas contratuais iniciais

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-021.  
**Referência funcional:** seções 10.9, 11, 17.8, 18 do Escopo Oficial.  
**Área autorizada:** apps/worker/src/finance-recurring/, packages/domain/finance/ e testes diretamente relacionados.  

**Resultado esperado:** Executar contratos existentes na data correta.

### Fazer nesta task

- Folha de jogadores/funcionários com responsabilidade efetiva e proporcionalidade definida
- Cota televisiva diferenciada por porte, divisão e país; agenda de crédito
- Patrocínios iniciais com vencimentos mensais/anuais; evitar receita duplicada por projeção
- Eventos de salário em atraso para consumidores futuros, sem motor de moral aqui

### Critérios de aceite verificáveis

- Fim de vínculo interrompe a folha no corte correto
- Cinco anos não repetem crédito de mesmo vencimento
- Receita anual informativa não é paga além das parcelas
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-022.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Negociar novos patrocínios, empréstimos de atleta ou gerar crise completa.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-023 — Extrato e projeções financeiras

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-015, TASK-021, TASK-022.  
**Referência funcional:** seções 17 do Escopo Oficial.  
**Área autorizada:** backend/src/modules/finance/application/ e infrastructure/postgres/, backend/src/presentation/http/finance-routes.ts, frontend/src/features/finance/ e testes diretamente relacionados. Rotas e card financeiro integrados aos caminhos existentes de saves/home/auth; atualização explícita de Lucas na TASK-023 para a estrutura ativa backend/src e frontend/src.

**Resultado esperado:** Mostrar passado, situação atual e consequências futuras.

### Fazer nesta task

- Caixa, despesas e receitas categorizadas, contas vencidas e futuras
- Médias com janela explícita; mês e ano do calendário do clube
- Cenários conservador/provável/otimista separando contratado e estimado
- Componente reutilizável de impacto de contratação/obra/financiamento, informativo

### Critérios de aceite verificáveis

- A prévia Financeiro mostra caixa, movimento líquido do mês e próxima obrigação ou atraso do mesmo save; ao voltar, reflete lançamentos confirmados.
- Extrato totaliza exatamente o livro financeiro
- Venda parcelada não mostra total como dinheiro já recebido
- Cenários exibem hipóteses e alerta não vira bloqueio de gasto
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-023.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Criar lançamentos só para a tela; prometer lucro garantido.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-024 — Relógio mundial e processamento de eventos

Cada avanço comum, inclusive o primeiro clique, tem teto de 1.500 ms. Cada fechamento ou virada com trabalho mensal demonstrado tem teto de 5.000 ms. Medir o clique ou toque até o estado durável e a central utilizável, com os 3.326 clubes do catálogo oficial. [Decisão de Lucas de 27/12](../decisoes/2026-12-27-task024-fechamento-5000ms.md)

**Estado em 27/12/2026.** PRONTA_PARA_REVISAO. Os dois runners mediram 984 avanços, com zero violações nos 952 dias comuns e 32 fechamentos. O pior dia comum foi 736,4 ms e o pior fechamento foi 3.647,0 ms. Aceite pessoal em aberto. [Relatório e parecer](../entregas/TASK-024.md)

**Histórico do PC T, 23/12/2026:** validação local concluída. Três séries anuais e quatro cruzadas mediram 432 avanços individuais; nenhum excedeu 10 s e o máximo foi 9,265 s. Quatro séries cruzadas passaram após a reprodução e correção do conflito `career_changed`; extrato, ledger, UI mobile e pós-flight do QA 5434 foram conferidos. Build, typecheck, lint integral e arquitetura passaram. Resultados, soma mensal de ações diárias + virada e limitações estão em `docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/c5-performance-final-2026-12-23.md`. Publicação/CI deste fechamento pendentes; sem aceite de Lucas. TASK-025 segue `NAO_INICIADA`.

**Diretriz adicional de Lucas (12/12/2026), documentada na TASK-018:**

- Derivar vencimento e meses/dias restantes da data final do vínculo e da data mundial. Compatibilizar contratos iniciais/legados ancorando duração na data de origem; propagar a leitura para elenco, perfil e mercado.
- Alertar ao cruzar seis meses para todos do clube do gestor, inclusive menores de 24 anos; idempotência por vínculo, saltos de dias e reabertura. Renovação atualiza prazo/alerta.
- Até 01/07/2028: mostrar 12 meses em 01/07/2027, 11 em 01/08, 10 em 01/09 e 9 em 01/10; abaixo de um mês, dias. Definir o próprio dia final, cobrir fevereiro e fim do mês sem dividir dias por 30.
- Cobrir duas carreiras em datas diferentes, salto de dias, reabertura e renovação; pré-contrato mantém 24 anos completos e até seis meses, separado do alerta universal.


**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-013, TASK-021, TASK-022.  
**Referência funcional:** seções 6, 25.1 do Escopo Oficial.  
**Área autorizada:** packages/domain/world-time/, apps/worker/src/world-time/ e testes diretamente relacionados.  

**Resultado esperado:** Avançar o mundo sem pular vencimentos ou duplicar acontecimentos.

### Fazer nesta task

- Relógio de jogo separado do relógio do computador
- Agenda ordenada por instante e precedência explícita: vencimentos, entradas/saídas, elegibilidade, partida e efeitos
- Jobs por save com retomada por lotes; evento único e outbox transacional quando necessário
- Cada comando normal avança exatamente um dia civil em um job próprio; o fechamento e a virada de mês são processados por seus dias correspondentes. Parar diante de decisão manual impeditiva; avisos por cruzamento de limiar.

### Critérios de aceite verificáveis

- Avançar 20 dias não perde alerta de contrato a seis meses
- Reinício no meio do dia retoma sem crédito duplicado
- Duas abas não avançam o mesmo save duas vezes; sem ciclo de eventos infinito
- Cada avanço individual, medido do clique até o dia utilizável no navegador com seus efeitos duráveis, leva até 10 segundos; o indicador de processamento corresponde ao job real. A soma mensal pode superar 10 segundos.
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-024.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Autogerenciar o clube do usuário; manter mundo correndo em tempo real fora do save.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-025 — Motor de ligas e classificação

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-007, TASK-024.  
**Referência funcional:** seções 19, 21 do Escopo Oficial.  
**Área autorizada:** packages/domain/competitions/league/ e testes diretamente relacionados.  

**Resultado esperado:** Processar ligas a partir de regras declaradas.

### Fazer nesta task

- Participantes, turnos e partidas, pontuação e critérios de desempate configurados
- Resultados válidos atualizam classificação por eventos
- Classificação final e evento de encerramento, sem ainda virar temporada
- Separar grupos paralelos, fase e edição; não hardcodar todos como Brasileirão

### Critérios de aceite verificáveis

- Vitória/empate/derrota produzem tabela conciliada com jogos
- Desempates em cascata seguem catálogo
- Último resultado encerra liga uma vez; junho é tão válido quanto dezembro
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-025.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Copas, catálogo de todos os países, sorteio de campeão sem partidas.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-026 — Motor de copas e fases combinadas

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-007, TASK-025.  
**Referência funcional:** seções 19 do Escopo Oficial.  
**Área autorizada:** packages/domain/competitions/cup/ e testes diretamente relacionados.  

**Resultado esperado:** Representar formatos reais sem impor chave única ao mundo.

### Fazer nesta task

- Eliminação simples/ida e volta, grupos, playoffs, byes e distribuição de classificados
- Agregado, prorrogação e pênaltis parametrizados conforme edição
- Copa nacional com todos os clubes cadastrados; supercopa usa participantes próprios
- Eventos distintos de vitória, avanço e título para premiação e história

### Critérios de aceite verificáveis

- Número ímpar de participantes não gera clube fantasma
- Empate decisivo resolve vencedor conforme regra
- Participante não joga duas vagas na mesma fase; fase seguinte só abre após predecessoras
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-026.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Inventar regra do gol fora universal; simular partidas ou cadastrar torneios sem fonte.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-027 — Calendário integrado nacional e internacional

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-024, TASK-025, TASK-026.  
**Referência funcional:** seções 6, 19 do Escopo Oficial.  
**Área autorizada:** packages/domain/calendar/, apps/worker/src/scheduler/ e testes diretamente relacionados.  

**Resultado esperado:** Construir datas coerentes para clubes em várias competições.

A revisão R4 autorizada inclui a agenda persistente por save, concorrência e recuperação, os HTTP 500 financeiros e os 16 IDs históricos delimitados na decisão. O avanço do relógio deve preservar o desempenho do PC T no caminho padrão, com comparação direta ao código anterior e proteção do fechamento financeiro. O jogador continua a usar as telas já entregues. [Escopo e evidências da revisão](../decisoes/2026-12-28-task027-r4-escopo.md)

### Fazer nesta task

- Calendário anual da UI e temporada cruzada do domínio
- Restrições de datas, descanso, mandos, estádios compartilhados e janelas de competição
- Reagendar com rastreabilidade; conflito insolúvel retorna diagnóstico
- Calendários parciais publicados só quando consistentes; integrar prioridades do catálogo

### Critérios de aceite verificáveis

- Clube e estádio não têm duas partidas incompatíveis no mesmo horário
- Calendário anual/cruzado e copa continental coexistem
- Fase adiada não inventa resultado para liberar agenda
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-027.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Resolver todos os conflitos com maratona artificial; partidas de seleções ou de juniores.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-028 — Calendário e navegação de competições

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-015, TASK-027.  
**Referência funcional:** seções 4, 6, 19 do Escopo Oficial.  
**Área autorizada:** `frontend/src/features/calendar/`, `frontend/src/features/competitions/`, testes diretamente relacionados e integração transversal mínima de consulta autenticada, central e navegação. [Equivalência e decisão de escopo](../decisoes/2026-12-28-task028-escopo-consulta.md)

**Resultado esperado:** Consultar agenda, tabelas e torneios existentes.

### Fazer nesta task

- Calendário anual com jogos passados/futuros e ligação para relatório
- País, divisão/grupo, edição e competição; classificação, fases e resultados
- Acesso separado a continentais/intercontinentais e fases secundárias
- Filtros, paginação, loading/erro e continuidade de navegação

### Critérios de aceite verificáveis

- A linha da classificação e sua prévia mostram o escudo ligado ao mesmo clubId do nome e dos pontos do save. A ordem da tabela pode mudar sem trocar as imagens entre os clubes.
- A prévia Calendário mostra data mundial e próximo compromisso; a prévia Competições mostra tabela ou chave real com o clube do gestor destacado, ambas no mesmo save.
- Torneio continental secundário não some do menu
- Liga cruzada aparece nos dois anos civis corretos
- Tabela vista no navegador corresponde aos resultados persistidos
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-028.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Apresentar competição apenas pelo nome como se estivesse implementada.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-029 — Núcleo probabilístico da partida

Executar a matriz de realismo do núcleo e reconciliar os autores entre cronologia e agregado. [Protocolo permanente](../qa/realismo-e-variabilidade-do-motor.md)

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-018, TASK-025, TASK-026.  
**Referência funcional:** seções 7, 8 do Escopo Oficial.  
**Área autorizada:** packages/simulation/match/, packages/domain/match/ e testes diretamente relacionados.  

**Resultado esperado:** Gerar acontecimentos de futebol coerentes, ainda sem apresentação visual.

### Fazer nesta task

- Medir o núcleo único em lotes de 1, 10, 50, 100, 250, 500, 1.000 e 1.663 partidas com perfis representativos do catálogo. Separar geração, consolidação, serialização e transporte na avaliação.
- Executar uma partida ou um lote pelo mesmo núcleo. Cada item recebe sua entrada e semente, sem consulta ao banco no laço de jogo ou atraso de apresentação.
- Entrada imutável com escalações, atributos, táticas, mando e contexto
- Gerador aleatório injetável e independente por partida; semente da tentativa nova persistida para retomar os mesmos eventos. Resultados anteriores não alteram o sorteio de outra partida.
- Sequência minuto a minuto de posse, chances, finalizações, gols e assistências elegíveis
- Escalação efetiva, força por setor, encaixe de estilos, treinador, mando e contexto modelado alteram a criação e a consequência das jogadas. Durante a partida, gol, expulsão, lesão e demais ocorrências atualizam o cenário restante.
- Estatísticas e placar derivados dos acontecimentos. Placares repetidos são legítimos; não há cota de placares, percentual obrigatório de surpresa ou alternância para aparentar variedade.
- Moral, crise, rivalidade, importância, sequência de jogos, viagem e desgaste entram quando os módulos fornecerem estados verificáveis, com caminho causal identificável até a chance ou sua consequência.

### Critérios de aceite verificáveis

- Comprovar a capacidade isolada de cálculo para a janela mundial preferencial de oito segundos e a equivalência dos fatos esportivos na saída compacta. Os alvos de experiência dependem da validação integrada nas TASK-032 e TASK-033.
- A amostra de 1, 100, 500, 1.000 e 1.663 partidas mede duração, memória e vazão. Partida individual, em lote e em ordem invertida reproduz os mesmos fatos esportivos.
- Com a mesma semente de teste e o mesmo contexto, os eventos são reproduzidos; sementes novas são independentes e podem produzir o mesmo placar
- Goleador está em campo; gols nunca excedem finalizações correspondentes
- Força, mando e contexto produzem diferenças observáveis em jogadas e oportunidades; o favorito vence mais em amostras sem vitória garantida
- Um gol cedo ou uma ocorrência que altere a escalação muda o contexto das jogadas seguintes da mesma partida
- Nenhum resultado anterior é consultado para compensar frequências nem forçar placar ou variedade na partida seguinte
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-029.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Cartões/lesões completos, modo interativo, placar independente das ações, ajustes secretos para favorecer usuário.

**Integrações futuras:** TASK-053 fornece moral, crise e expectativas como estados contextuais; TASK-054 fornece relações, hierarquia e promessas apenas quando assumidas; TASK-055 noticia acontecimentos persistidos e suas repercussões sem inventar fatos nem retroalimentar o motor para compensar resultados. As três tasks mantêm seu estado atual.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-030 — Condição física, lesões e disciplina

A primeira candidata com cartões, expulsões e lesões naturais ativa as métricas e os controles negativos de exposição, disciplina por competição, recuperação e consequências. [Protocolo permanente](../qa/realismo-e-variabilidade-do-motor.md)

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-024, TASK-029.  
**Referência funcional:** seções 7, 20 do Escopo Oficial.  
**Área autorizada:** packages/simulation/physical/, packages/domain/discipline/ e testes diretamente relacionados.  

**Resultado esperado:** Integrar desgaste e punições sem misturar competições.

### Fazer nesta task

- Desgaste por minutos, recuperação por tempo de jogo e risco contextual de lesão
- Faltas, amarelos e vermelhos dentro da sequência da partida; expulsão retira atleta
- Três amarelos ou um vermelho: um jogo na mesma competição; aplicar D01 para contagem e zeramentos
- Lesão com início, diagnóstico simulado e previsão; fisioterapia influencia recuperação por contrato

### Critérios de aceite verificáveis

- Dois amarelos na X e um na Y não suspendem
- Suspenso na liga atua na copa e segue suspenso na liga
- Atleta expulso/lesionado retirado não marca depois; sobrecarga aumenta risco em amostra
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-030.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Punições reais diferentes da regra do usuário; cartão sem evento; antecipar a UI de funcionários.

**Condição adicional:** D01 precisa estar aprovada. Quantidade de substituições vem de regra esportiva aplicável, não do limite de 26 relacionados.

**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-031 — Substituições automáticas do treinador

Conferir exposição e elegibilidade dos atletas após substituições. [Protocolo permanente](../qa/realismo-e-variabilidade-do-motor.md)

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-018, TASK-030.  
**Referência funcional:** seções 5, 7, 11 do Escopo Oficial.  
**Área autorizada:** packages/simulation/coach/ e testes diretamente relacionados.  

**Resultado esperado:** Fazer o treinador gerir somente a partida em andamento.

### Fazer nesta task

- Selecionar substituições conforme banco, lesão, desgaste, placar, função e estilo
- Respeitar janelas/quantidades de substituição da competição
- Reorganizar campo após expulsão sem inventar jogador adicional
- Prorrogação e contingência de goleiro conforme regras; usuário acompanha até o fim

### Critérios de aceite verificáveis

- Reserva não relacionado jamais entra
- Lesão sem substituições disponíveis não gera atleta novo
- Substituto tem minutos e estatísticas coerentes; não alterar tática manual salva para futuras partidas sem consentimento
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-031.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Delegar contratações ou gestão diária ao treinador; botão de trocar atleta durante a partida.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-032 — Confirmação de partida e efeitos esportivos/financeiros

Revalidar replay, ordem e equivalência da simulação integrada ao mundo. [Protocolo permanente](../qa/realismo-e-variabilidade-do-motor.md)

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-020, TASK-024, TASK-025, TASK-026, TASK-031.  
**Referência funcional:** seções 7, 17, 19, 21 do Escopo Oficial.  
**Área autorizada:** apps/api/src/matches/, apps/worker/src/matches/ e testes diretamente relacionados.  

**Resultado esperado:** Transformar uma partida simulada em resultado oficial uma única vez.

### Fazer nesta task

- Iniciar o processamento mundial elegível junto com a partida do gestor. Validar data efetiva e dependências, persistir por lotes idempotentes, conciliar efeitos e publicar uma versão durável consistente da rodada e classificação.
- Preparar contextos em conjunto e usar o núcleo da TASK-029 individualmente ou em lote. Processar os demais clubes em segundo plano e confirmar resultados e efeitos em grupos idempotentes, com transações curtas.
- Preparar contexto e congelar escalações; executar motor fora da transação longa
- Confirmar resultado, tabela, estatísticas, disciplina e obrigações em transação curta com revisão
- Prêmios de vitória/avanço e liga encerrada por evento único; liga paga no encerramento
- Persistir tentativa antes de execução; retry e reconexão retomam a mesma; eventos para moral/notícias posteriores

### Critérios de aceite verificáveis

- Contar o mesmo relógio a partir do clique em Jogar. O mundo elegível tem objetivo interno de 8.000 ms e a partida deve terminar com mundo confirmado e disponível em até 10.000 ms. Visões de rodada concluída vêm de uma revisão completa. Desconexão, falha e clique duplo reaproveitam a mesma tentativa e preservam a última visão íntegra.
- A ordem de execução ou de retry preserva o mesmo resultado e as mesmas consequências. Avançar sem jogo do gestor confirma data, caixa, jogos e central em até 1.500 ms completos. Meça também o teto histórico de 5.000 ms no fechamento financeiro. Se o fechamento incluir jogos da IA sem partida do gestor, a ação combinada tem teto de 1.500 ms. Registre os dois resultados e meça a virada civil separadamente.
- Duplo clique confirma um resultado e um conjunto de prêmios
- Queda após resultado não perde nem repete salário/prêmio
- Cancelar resposta HTTP não permite rerrolar a mesma partida oficial
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-032.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Modalidade de ressimular resultado confirmado; bilheteria duplicada; longas transações durante animação.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-033 — Próxima partida e acompanhamento de cerca de dez segundos

Reconciliar a apresentação com os fatos esportivos confirmados. [Protocolo permanente](../qa/realismo-e-variabilidade-do-motor.md)

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-019, TASK-028, TASK-032.  
**Referência funcional:** seções 4, 7 do Escopo Oficial.  
**Área autorizada:** apps/web/src/features/match/ e testes diretamente relacionados.  

**Resultado esperado:** Entregar o único modo de simulação pedido.

### Fazer nesta task

- Enquanto o gestor acompanha sua partida nos cerca de 10 segundos reais, o backend processa as demais partidas elegíveis. Separar a cadência visual do cálculo e respeitar no servidor o limite de revelação dos acontecimentos.
- Reservar a apresentação minuto a minuto de cerca de 10 segundos reais às partidas do clube controlado. As partidas da IA usam o mesmo motor em segundo plano, sem animação, espera artificial ou intervenção do usuário.
- Pré-jogo com adversário, contexto, escalação/elegibilidade e leitura do preço-base quando mandante; edição por competição/jogo será integrada nas TASK-057 e TASK-060
- Um botão inicia; linha do tempo minuto a minuto até o fim, aproximadamente dez segundos
- Separar cálculo do motor, transmissão de eventos e apresentação; informar eventual processamento real
- Relatório pós-jogo com estatísticas e explicação sustentada nos eventos; recarga retoma mesmo resultado

### Critérios de aceite verificáveis

- Pelo clique em Jogar no Chromium, a partida correta começa em até 1.000 ms com a cronologia real. A apresentação termina até 9.800 ms na transição automática e a rodada fica interativa até 200 ms após o apito final ou a saída imediata, dentro dos 10.000 ms do clique inicial. Classificação e rodada refletem a mesma revisão confirmada. Teste também a saída antecipada, quando disponível, e a retomada por recarga sem antecipar dados da partida.
- Os atrasos da apresentação pertencem ao cliente da partida do clube do gestor. O cálculo do motor e os resultados dos demais clubes continuam disponíveis sem esperar a animação.
- A prévia do próximo jogo e o pré-jogo resolvem os escudos dos dois clubes pelos IDs reais de mandante e visitante, usando o componente e o acervo da TASK-017.1.
- A prévia Próxima partida usa confronto e escudos válidos, mando, posições na liga e forças reais de defesa, meio-campo e ataque do save.
- Não há modo rápido separado nem pausa para tática
- Gol, substituição, expulsão e lesão aparecem na ordem do log
- Reconectar não reinicia cronômetro como uma nova partida nem duplica efeitos
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-033.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Fingir processamento concluído; esconder erro; sacrificar prorrogação/pênaltis para caber em dez segundos.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-034 — Estatísticas, troféus e memória da carreira

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-016, TASK-032.  
**Referência funcional:** seções 21 do Escopo Oficial.  
**Área autorizada:** packages/domain/history/, apps/web/src/features/statistics/ e testes diretamente relacionados.  

**Resultado esperado:** Consultar o que de fato aconteceu para todos os clubes.

### Fazer nesta task

- Agregações de partidas, vitórias/empates/derrotas e gols pró/contra
- Jogadores: partidas, minutos, gols, assistências, cartões, lesões e temporadas
- Galeria pré-save separada de títulos simulados, com deduplicação de período
- Recordes, maiores vendas e história da carreira derivados de eventos; reconstrução de projeções

### Critérios de aceite verificáveis

- A prévia Estatísticas do clube mostra campanha, gols, recordes e títulos do mesmo save; ausência de histórico aparece como indisponível, não como zero.
- Campeão controlado pela IA também ganha troféu
- Totals individuais reconciliam com eventos de partidas
- Histórico real ausente aparece como indisponível, não como zero nem conquista inventada
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-034.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Pesquisar todo o histórico mundial nesta task; misturar assistências de clube ao indicador solicitado.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-035 — Calibração estatística do motor

Calibrar por temporadas, repetindo também a matriz completa de lesões e disciplina. [Protocolo permanente](../qa/realismo-e-variabilidade-do-motor.md)

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-029, TASK-030, TASK-031, TASK-032.  
**Referência funcional:** seções 7, 8, 20 do Escopo Oficial.  
**Área autorizada:** tests/simulation/, tools/bench/, config/balance/match/ e testes diretamente relacionados.  

**Resultado esperado:** Medir qualidade e variedade antes de ampliar os sistemas humanos.

### Fazer nesta task

- Bateria offline de ao menos 10 mil jogos, com sementes registradas e cenários comparáveis de força, mando, tática e desgaste; variar um fator por vez e depois avaliar interações
- Estabelecer faixas de diagnóstico antes de olhar resultados para gols, empates, vitórias do favorito, cartões e lesões; as faixas descrevem e detectam desvios, não impõem resultados
- Comparar frequências observadas, amostras e intervalos de confiança; medir a sensibilidade causal de cada fator e interações
- Documentar desvios e corrigir apenas parâmetros ou defeitos do motor dentro da task
- Reproduzir um cenário com a mesma semente e contexto. Registrar placares repetidos como resultados válidos; não consultar frequências passadas para alterar a próxima partida nem forçar variedade

### Critérios de aceite verificáveis

- Favorito tem vantagem estatística explicável por jogadas e oportunidades, sem determinismo ou obrigação de vencer
- Mudar isoladamente força, mando ou contexto muda os eventos de modo observável, conforme o fator modelado
- Frequências e intervalos são diagnósticos; nenhum ajuste compensa resultados anteriores para atingir cota de placares ou aparência de variedade
- Mesma semente e contexto reproduzem eventos; uma semente nova pode repetir legitimamente um placar
- Cartões/lesões não explodem; mudanças de semente e retomada atendem funções distintas
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-035.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Ajustar testes para aprovar qualquer distribuição; alegar realismo universal por poucos exemplos.

**Integrações futuras:** usar os estados de moral e crise da TASK-053, relações e promessas da TASK-054 e repercussões de fatos persistidos da TASK-055 como fontes contextuais quando implementadas. Nenhuma delas fornece cota de resultados nem altera o estado atual dessas tasks.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-036 — Modelo de contratos e compromissos de atleta

**Diretriz adicional de Lucas (12/12/2026), documentada na TASK-018:**

- Persistir datas acordadas de início e fim do vínculo, compatíveis com contratos iniciais/legados e sua data de origem. Expor vencimento e tempo restante pelo relógio mundial para elenco, perfil e mercado.
- Conservar prazo ao recarregar e avançar: fevereiro, fim do mês, data final e menos de um mês em dias; nunca reancorar duração no dia da consulta.


**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-012, TASK-021, TASK-024.  
**Referência funcional:** seções 10 do Escopo Oficial.  
**Área autorizada:** packages/domain/contracts/, migrations/contracts/ e testes diretamente relacionados.  

**Resultado esperado:** Definir estados e invariantes compartilhados por todo o mercado.

### Fazer nesta task

- Contrato vigente, proposta, aceite, assinatura, vigência e encerramento com datas explícitas
- Duração futura 1–5 anos; salário, papel e promessas opcionais
- Um único destino futuro firmado por pessoa; restrições de operações concorrentes
- Calendário de responsabilidade salarial, janelas e serviços de validação compartilhados

### Critérios de aceite verificáveis

- Dois compradores concorrentes não assinam o mesmo atleta
- Contrato futuro não torna atleta imediatamente elegível
- Fim do vínculo não prorroga à força para manter 16
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-036.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Compras completas, interfaces e renovação automática do usuário.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-037 — Negociação com clube vendedor

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-036.  
**Referência funcional:** seções 10.3–10.5, 10.8 do Escopo Oficial.  
**Área autorizada:** packages/domain/transfers/club-negotiation/, apps/api/src/transfers/ e testes diretamente relacionados.  

**Resultado esperado:** Negociar taxa e datas considerando o conjunto da oferta.

### Fazer nesta task

- Listar/não listar; proposta por atleta vinculado com janela conforme regra definida
- Entrada, parcelas, vencimentos e data de saída como valores explícitos
- Avaliar necessidade, caixa, orçamento, posição, importância e custo de reposição
- Contrapropostas com motivo; aceite do clube segue aguardando acordo com jogador

### Critérios de aceite verificáveis

- Clube sem caixa pode preferir parcelamento plausível
- Oferta nominal maior pode ser pior por recebimento tardio
- Aceite entre clubes sozinho não move atleta nem credita toda receita
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-037.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Concluir contrato pessoal automaticamente; comprador com caixa infinito.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-038 — Condições pessoais, renovação, livres e pré-contratos

**Diretriz adicional de Lucas (12/12/2026), documentada na TASK-018:**

- Renovações propagam datas acordadas de vigência/vencimento para elenco, perfil e mercado. Alerta de seis meses é para todos os atletas do gestor e único por vínculo; salto temporal/reabertura não perde nem duplica; renovação atualiza o ciclo.
- Separar alerta de elegibilidade ao pré-contrato (24 anos completos e até seis meses). Testar duas carreiras em datas distintas, renovação, fevereiro/fim de mês, avanço e reabertura.


**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-016, TASK-036.  
**Referência funcional:** seções 10.4, 10.9–10.12 do Escopo Oficial.  
**Área autorizada:** packages/domain/contracts/negotiation/, apps/api/src/contracts/ e testes diretamente relacionados.  

**Resultado esperado:** Negociar com o atleta e respeitar idade, prazo e modalidade.

### Fazer nesta task

- Aceite contextual por salário, duração, papel, reputação, espaço, adaptação e contatos
- Renovar 1–5 anos e contratar livres de qualquer idade fora da janela
- Pré-contrato apenas idade completa >=24 e até seis meses restantes; chegada no término sem taxa
- Alerta ao cruzar seis meses para todos do usuário, inclusive inelegíveis por idade; sem renovação automática

### Critérios de aceite verificáveis

- 23 anos e 364 dias não satisfaz >=24
- Livre de 21 anos pode assinar e atuar fora da janela
- Assinar pré-contrato bloqueia segundo destino e renovação incompatível; alerta não é perdido por salto de dias
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-038.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Aceite pessoal obrigatório fora da venda imediata; pagamento antecipado de salário de vínculo futuro.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-039 — Execução de movimentos e limites futuros

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-024, TASK-036, TASK-037, TASK-038.  
**Referência funcional:** seções 8.1, 10.5, 10.10 do Escopo Oficial.  
**Área autorizada:** packages/domain/transfers/execution/, apps/worker/src/transfers/ e testes diretamente relacionados.  

**Resultado esperado:** Aplicar entradas e saídas na data correta sem corromper elencos.

### Fazer nesta task

- Processar operações futuras ordenadas; contar vagas por data incluindo compromissos
- Efetivar vínculo, elegibilidade, folha e parcelas sem cobrança dupla
- Se clube cair abaixo de 16, promover jovens aleatórios; se insuficientes, gerar só os necessários
- Promover emergencialmente com vínculo/salário coerente; usar serviço mínimo reutilizado depois pela base

### Critérios de aceite verificáveis

- 50 atletas e chegada futura sem saída compatível é rejeitada
- Saída e chegada no mesmo dia respeitam a ordem aprovada
- Clube com 14 e base com um gera apenas um jovem extra; regra vale para IA e usuário
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-039.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Completar todos até 50; usar ausência temporária por lesão/suspensão para gerar atletas.

**Condição adicional:** D05 sobre contagem e precedência de movimentos precisa estar definida.

**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-040 — Empréstimos e retorno

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-039.  
**Referência funcional:** seções 10.6 do Escopo Oficial.  
**Área autorizada:** packages/domain/transfers/loans/, apps/api/src/loans/ e testes diretamente relacionados.  

**Resultado esperado:** Emprestar com 100% do salário no destino.

### Fazer nesta task

- Proposta, duração, datas e eventual taxa; titularidade separada da inscrição no elenco
- Destino paga 100% durante vigência; origem cessa pagamento no corte exato
- Retorno com reserva de vaga futura e tratamento aprovado de teto
- Integrar compromissos, lesões, disciplina e possível opção de compra futura

### Critérios de aceite verificáveis

- Não existe divisão salarial 50/50 ou campo equivalente
- No mês de ida/volta não há salário duplicado
- Retorno contratado não cria 51 atletas silenciosamente
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-040.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Opção de compra exercida sem decisão; remoção de histórico do atleta.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-041 — Cláusulas, bônus e percentuais futuros

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-032, TASK-040.  
**Referência funcional:** seções 10.7, 17 do Escopo Oficial.  
**Área autorizada:** packages/domain/contracts/clauses/ e testes diretamente relacionados.  

**Resultado esperado:** Executar cláusulas opcionais sem duplicidade.

### Fazer nesta task

- Percentual de venda futura com base de cálculo explícita aprovada em D06
- Bônus por partidas e outras cláusulas previstas acionados por evento
- Opção de compra de empréstimo exercida manualmente no clube do usuário
- Criar obrigações com origem rastreável; impedir ciclos e cálculo duplicado

### Critérios de aceite verificáveis

- Venda subsequente dispara percentual uma vez para credor correto
- Retry de partida não paga bônus de novo
- Opção vencida não vira compra obrigatória
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-041.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Impostos, agentes, luvas obrigatórias ou regras contratuais novas não aprovadas.

**Condição adicional:** D06 define semântica econômica de cláusulas; não perguntar ao usuário cada valor numérico.

**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-042 — Venda imediata por 80%

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-039, TASK-041.  
**Referência funcional:** seções 10.2, 8.1 do Escopo Oficial.  
**Área autorizada:** packages/domain/transfers/immediate/, apps/api/src/transfers/ e testes diretamente relacionados.  

**Resultado esperado:** Entregar a conveniência aprovada mantendo consistência do mundo.

### Fazer nesta task

- Somente janela aberta e operação elegível; comprador escolhido pelo jogo
- Crédito/debito instantâneos de 80% do valor de mercado e saída imediata
- Aceite pessoal obrigatório exclusivamente nesta modalidade
- Selecionar comprador com vaga e capacidade; aplicar D07 caso nenhum seja elegível; preservar destino já firmado

### Critérios de aceite verificáveis

- Janela fechada rejeita sem efeitos
- Atleta não recusa a proposta pessoal nessa modalidade
- Uma execução muda vínculo e caixa uma vez; limites e pré-contrato existente continuam válidos
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-042.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Criar comprador fictício infinito ou leilão; abrir exceção à janela sem aprovação.

**Condição adicional:** D07 deve conciliar garantia de conveniência com mundo financeiramente limitado.

**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-043 — Busca e listas de transferências na interface

**Diretriz adicional de Lucas (12/12/2026), documentada na TASK-018:**

- Entregar coluna Valor de mercado em reais e ordenação no elenco, valor e salário mensal separados no perfil e o mesmo valor efetivo nas consultas do mercado. Não confundir valor com preço negociado: livre pode ter valor positivo e taxa zero.
- Filtros independentes e opcionais: nome, nacionalidade do atleta, overall, idade, valor de mercado, posição e situação. Aplicar combinações no servidor antes de contar/paginar; faixas inclusivas aceitam só piso, só teto e zero; faixa invertida informa erro; sem filtros retorna página. Preservar filtros/página ao voltar da ficha.
- Lacuna: fonte de 78.405 ocorrências tem valor de mercado, mas não nacionalidade própria. Enriquecer por identidade confirmada pessoa/ocorrência, fonte e cobertura versionadas; desambiguar homônimos. Nunca derivar nacionalidade do país do clube. Desconhecidos continuam nas consultas sem nacionalidade.
- Testar cada filtro sozinho, apenas teto de R$ 5 milhões, apenas piso, nenhum filtro, combinação com resultado conhecido, nacionalidade igual em clubes de dois países, nacionalidade desconhecida, limites exatos/zero e paginação estável.
- Conferir unidades do catálogo e centavos; exemplo inicial Airton/Novorizontino: valor R$ 7.754.000, salário R$ 488.050 por mês. Mercado, elenco e perfil usam o mesmo valor efetivo do save.


**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-017, TASK-037, TASK-038, TASK-040, TASK-042.  
**Referência funcional:** seções 10.1 do Escopo Oficial.  
**Área autorizada:** apps/web/src/features/market/ e testes diretamente relacionados.  

**Resultado esperado:** Permitir encontrar e analisar atletas antes de negociar.

### Fazer nesta task

- Filtros combinados posição/overall/idade/status: transferência, empréstimo, não listado e livre
- Busca com paginação; ficha e histórico de temporadas anteriores
- Ações de colocar/retirar atleta próprio das listas, observando contrato futuro
- Exibir salário, valor estimado, situação contratual e indisponibilidade justificada

### Critérios de aceite verificáveis

- Abrir a ficha completa pelo occurrenceId a partir da compra e da venda, com os dados efetivos do save. Atletas rivais e livres podem ser analisados na compra; na venda, os atletas do próprio clube. Reutilizar o conteúdo do perfil e devolver o gestor ao contexto e filtros de origem.
- A prévia Transferências mostra janela, negociações abertas e atletas acompanhados do save; retornar do módulo reflete mudanças confirmadas.
- Não listado continua consultável e negociável quando elegível
- Livre não exibe taxa de transferência exigida
- Lista usa fonte do save; filtros não baixam todos os 78 mil perfis
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-043.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Implementar negociação inteira na tabela; criar filtro enganoso de jogador importante.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-044 — Interface de negociação e acompanhamento

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-023, TASK-041, TASK-042, TASK-043.  
**Referência funcional:** seções 10, 17.6 do Escopo Oficial.  
**Área autorizada:** apps/web/src/features/negotiations/ e testes diretamente relacionados.  

**Resultado esperado:** Concluir compras/vendas/empréstimos com termos compreensíveis.

### Fazer nesta task

- Etapas distintas clube/atleta; modalidade livre/renovação/pré-contrato/empréstimo/imediata
- Termos editáveis, contraproposta, motivos, vigência e chegada/saída
- Impacto em caixa, folha, parcelas e vagas futuras antes de confirmar
- Inbox de propostas recebidas, contratos firmados e operações agendadas; alertas de vencimento

### Critérios de aceite verificáveis

- A prévia Transferências reflete proposta, contraproposta e contratação confirmadas no mesmo save.
- Parcelamento soma exatamente o total e mostra datas
- Oferta recusada não cria dívida nem vínculo
- Usuário escolhe promessas; confirmação duplicada é idempotente
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-044.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Assinar automaticamente porque usuário abriu proposta; veto por reserva de caixa futura.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-045 — Decisões de mercado dos demais clubes

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-039, TASK-040, TASK-041, TASK-042.  
**Referência funcional:** seções 6.2, 10.8 do Escopo Oficial.  
**Área autorizada:** packages/ai/market/, apps/worker/src/ai/ e testes diretamente relacionados.  

**Resultado esperado:** Dar necessidades e orçamento aos clubes do mundo.

### Fazer nesta task

- Detectar carências e riscos de vencimento; procurar reforços, renovar e vender por critérios explícitos
- Usar os mesmos comandos de mercado/contratos e limites do usuário
- Aceite e contraproposta consideram caixa imediato e obrigações futuras sem dinheiro criado
- Agendar decisões em cadência controlada e distribuir busca para desempenho

### Critérios de aceite verificáveis

- IA pode contratar por pré-contrato e perder atleta por não renovar
- IA não cria 51 inscritos nem duas destinações
- Clube sem necessidade rejeita contratação mesmo com overall alto; registrar razão
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-045.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Autogerenciar o clube atual do usuário; equilibrar com créditos secretos.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-046 — Funcionários: contratação, contratos e efeitos

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-022, TASK-031, TASK-038.  
**Referência funcional:** seções 5, 11 do Escopo Oficial.  
**Área autorizada:** packages/domain/staff/, apps/api/src/staff/ e testes diretamente relacionados.  

**Resultado esperado:** Contratar os quatro cargos aprovados com efeitos mensuráveis.

### Fazer nesta task

- Treinador, treinador de goleiros, fisioterapeuta e diretor de futebol, 1–5 estrelas
- Salário, vigência e limite por cargo conforme D08; candidatos e negociação
- Contatos do diretor por rede/afinidade, não bônus universal para qualquer atleta
- Efeitos em tática, goleiros e recuperação por serviços; substituições continuam do treinador

### Critérios de aceite verificáveis

- Melhor profissional custa mais em distribuição e melhora efeito sem garanti-lo
- Duas contratações concorrentes respeitam limite do cargo
- Trocar treinador altera compatibilidade sem apagar tática manual
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-046.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Olheiro contratável separado; staff com efeito só cosmético.

**Condição adicional:** D08 precisa resolver quantidades e termos funcionais; valores são calibráveis.

**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-047 — Tela de funcionários

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-015, TASK-046.  
**Referência funcional:** seções 4, 11 do Escopo Oficial.  
**Área autorizada:** apps/web/src/features/staff/ e testes diretamente relacionados.  

**Resultado esperado:** Comparar, contratar e acompanhar comissão.

### Fazer nesta task

- Lista atual e mercado de profissionais; estrelas, salário, estilo e efeito esperado
- Treinador com sugestão de formação que usuário pode aceitar ou ignorar
- Negociação e substituição conforme contrato; impacto financeiro antes do aceite
- Erros de limite/vigência legíveis e dados persistidos

### Critérios de aceite verificáveis

- A prévia Funcionários mostra os quatro cargos, sua ocupação e o contrato mais próximo do vencimento.
- Contratação aparece na folha e no serviço de efeito correto
- Sugestão não muda escalação sem aceite
- Não aparece opção de contratar olheiro separado
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-047.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Delegação geral, clube gerido pelo treinador.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-048 — Peneiras e relatório mensal de base

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-024, TASK-046.  
**Referência funcional:** seções 15.1, 23 do Escopo Oficial.  
**Área autorizada:** packages/domain/youth/scouting/, apps/worker/src/youth/ e testes diretamente relacionados.  

**Resultado esperado:** Gerar candidatos variados no começo de cada mês.

### Fazer nesta task

- Relatório único por clube/mês com idade, atributos, overall e intervalo de potencial
- Candidatos não integram automaticamente o elenco júnior
- Qualidade/estrutura influencia distribuição sem garantir craques
- IDs duráveis e semente por evento; política de expiração do relatório em D09

### Critérios de aceite verificáveis

- Recarregar o relatório não sorteia novos talentos
- Aceitar candidato não cobra taxa de transferência
- Clube pequeno pode revelar talento raro; estrutura cara não garante
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-048.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Olheiro separado, torneio sub-20 ou incorporação automática do usuário.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-049 — Juniores, promoção e saída aos 20

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-039, TASK-048.  
**Referência funcional:** seções 8.1, 15 do Escopo Oficial.  
**Área autorizada:** packages/domain/youth/roster/, apps/api/src/youth/ e testes diretamente relacionados.  

**Resultado esperado:** Manter base de 0–30 e transição para profissional.

### Fazer nesta task

- Entrada gratuita de candidato respeitando 30; promoção voluntária negocia contrato/salário
- Ao completar 20 sem promoção sai dos juniores, preservando identidade/história
- Reutilizar reposição emergencial de TASK-039; integrar candidatos e base ao mesmo ciclo
- Não apagar dispensados: continuar no mercado conforme elegibilidade

### Critérios de aceite verificáveis

- Base vazia é válida; 31º candidato rejeitado
- Promoção com profissional cheio respeita vagas futuras
- Aniversário de 20 anos ocorre pela data e não só pela virada do ano
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-049.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Competições de base, taxa de contratação de candidato ou promoção de todos automaticamente.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-050 — Subtelas de base e ficha do jovem

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-015, TASK-049.  
**Referência funcional:** seções 4, 15 do Escopo Oficial.  
**Área autorizada:** apps/web/src/features/youth/ e testes diretamente relacionados.  

**Resultado esperado:** Separar candidatos observados dos juniores já contratados.

### Fazer nesta task

- Subtela comissão com relatórios mensais e aceite de candidatos
- Subtela juniores com lista, evolução e opção de promoção
- Negociação profissional com impacto na folha e limite
- Exibir saídas, datas e trajetória de jovem dispensado quando consultável

### Critérios de aceite verificáveis

- A prévia Categorias de base mostra nível da estrutura, próximo relatório e candidatos aguardando decisão.
- Candidato rejeitado não conta entre os 30
- Promovido aparece no profissional e sai da lista júnior
- Nenhum botão leva a calendário de juniores inexistente
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-050.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Criar tarefas de treino ou torneios da base.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-051 — Evolução, regressão e potencial dinâmico

**Diretriz adicional de Lucas (12/12/2026), documentada na TASK-018:**

- Reavaliar o valor de mercado efetivo ao longo da carreira; as consultas da TASK-043, elenco e ficha compartilham esse valor, sem confundir salário mensal, preço negociado ou taxa zero de livre.


**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-030, TASK-046, TASK-049.  
**Referência funcional:** seções 8.4, 9, 23 do Escopo Oficial.  
**Área autorizada:** packages/domain/development/, apps/worker/src/development/ e testes diretamente relacionados.  

**Resultado esperado:** Fazer atributos e estimativas mudarem de forma plausível.

### Fazer nesta task

- Ciclos de evolução por idade, uso, comissão, condição, lesões, estabilidade e perfil
- Atributos evoluem diferentemente; adaptação gradual por posição dentro de características
- Intervalo de potencial revisável e confiança; trajetórias diversas por save
- Snapshots mensais e na contratação; reavaliar valor de mercado por critérios econômicos

### Critérios de aceite verificáveis

- Alto potencial pode estagnar e estimativa modesta pode surpreender
- Veterano pode perder velocidade sem perder todo passe
- Base evolui sem minutos de competição inexistente; mesma pessoa não muda atributos em outro save
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-051.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Escolher treinos manualmente; usar potencial como teto fixo ou crescimento garantido.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-052 — Relatórios de treinamento e investimento em atletas

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-017, TASK-050, TASK-051.  
**Referência funcional:** seções 9 do Escopo Oficial.  
**Área autorizada:** apps/web/src/features/development/ e testes diretamente relacionados.  

**Resultado esperado:** Ajudar a avaliar contratação e evolução sem comandar treino.

### Fazer nesta task

- Profissional/base com atributos atuais e delta mensal
- Histórico de 3/6/12 meses, qualidade na chegada, evolução e valor
- Potencial em intervalo e confiança, sem precisão artificial
- Separar falta de histórico de evolução zero; filtros por idade/função

### Critérios de aceite verificáveis

- A prévia Treinamento e evolução mostra nível atual e o registro mais recente de evolução de um atleta do save.
- Zero crescimento em um mês não é rotulado automaticamente como fracasso
- Comparação usa snapshots persistidos
- Não existe formulário de exercícios, intensidade ou rotina de treino
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-052.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Novo simulador de treinamento ou campeonato de juniores.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-053 — Moral, torcida, direção e expectativas

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-032, TASK-045, TASK-051.  
**Referência funcional:** seções 12 do Escopo Oficial.  
**Área autorizada:** packages/domain/morale/, config/balance/morale/ e testes diretamente relacionados.  

**Resultado esperado:** Calcular reações por contexto e destinatário.

### Fazer nesta task

- Estados separados de moral, satisfação, forma, ambiente, apoio e confiança
- Expectativas pré-jogo, objetivos cumpridos, rivalidade, escalação alternativa e importância
- Impacto limitado, decaimento/recuperação e deduplicação por evento causal
- Crise salarial produz eventos proporcionais à persistência; integrar como fator limitado ao desempenho

### Critérios de aceite verificáveis

- Campeão perde 3–0 poupando antes da Libertadores sem punição automática grande
- Lanterna valoriza vitória conforme luta contra queda
- Mesmo resultado não provoca loop de notícia/moral/notícia
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-053.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Demissão automática por toda derrota; reputação como vitória garantida.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-054 — Relações, hierarquia e promessas

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-038, TASK-053.  
**Referência funcional:** seções 12.3, 10.7 do Escopo Oficial.  
**Área autorizada:** packages/domain/relationships/, apps/api/src/relationships/ e testes diretamente relacionados.  

**Resultado esperado:** Representar vínculos humanos sem reações universais.

### Fazer nesta task

- Capitão, líderes, recém-chegados, mentoria e relações registradas
- Venda de líder, disputa por espaço e contratação do rival geram avaliações individuais
- Promessas apenas voluntárias com condição, prazo e evidência de cumprimento
- Conflitos podem surgir por eventos e gerar consequências limitadas; sem biografia ofensiva inventada como real

### Critérios de aceite verificáveis

- Contratar rival pode agradar uns e desagradar outros
- Promessa não aceita não gera cobrança
- Vender capitão registra evento uma vez e não derruba todos igualmente
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-054.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Brigas reais atribuídas a atletas fora do save; simulador social separado.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-055 — Notícias e repercussão baseadas em eventos

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-034, TASK-053, TASK-054.  
**Referência funcional:** seções 13, 12.4 do Escopo Oficial.  
**Área autorizada:** packages/domain/news/, apps/worker/src/news/ e testes diretamente relacionados.  

**Resultado esperado:** Gerar matérias coerentes com o mundo persistido.

### Fazer nesta task

- Templates variados para rodada, jogador, treinador, mercado, crise, revelação e recorde
- Toda afirmação factual aponta para evento/estado; rumor identificado e sem efeito factual inventado
- Relevância, alcance, cobertura e reações da torcida com efeito causal limitado
- Textos em português e referência ao universo fictício da carreira; não exigir API de IA paga

### Critérios de aceite verificáveis

- Notícia não anuncia lesão ou dívida inexistente
- Reprocessamento não publica mesma matéria infinitamente
- Repercussão não duplica integralmente a punição do acontecimento original
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-055.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Chat social com pessoas reais, publicação externa ou uso obrigatório de LLM.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-056 — Painel de notícias e ambiente do clube

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-015, TASK-055.  
**Referência funcional:** seções 4, 12, 13 do Escopo Oficial.  
**Área autorizada:** apps/web/src/features/news/, apps/web/src/features/club-context/ e testes diretamente relacionados.  

**Resultado esperado:** Mostrar contexto e causas sem transformar gestão em planilha opaca.

### Fazer nesta task

- Feed com matérias, rodada, rumores e reações da torcida
- Indicadores distintos de elenco, torcida e direção com motivos recentes
- Consulta de hierarquia, capitão e promessas aceitas; ações manuais previstas
- Links para jogador, partida, contrato e financeiro causadores

### Critérios de aceite verificáveis

- A prévia Redes sociais e notícias mostra o evento mais recente e a situação da torcida do save; rumor permanece identificado como rumor.
- Texto e indicador referenciam o mesmo acontecimento
- Rumor aparece como rumor
- Usuário entende por que pressão mudou e qual obrigação está pendente
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-056.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Botões de resolver crise automaticamente; conteúdo real sobre vida privada.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-057 — Público e bilheteria por partida

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-020, TASK-027, TASK-032, TASK-053.  
**Referência funcional:** seções 14.1–14.3, 17 do Escopo Oficial.  
**Área autorizada:** packages/domain/stadium/attendance/, apps/api/src/tickets/ e testes diretamente relacionados.  

**Resultado esperado:** Gerar pagantes e arrecadação conforme preço e contexto.

### Fazer nesta task

- Preço padrão por competição e override específico de jogo em casa
- Demanda contextual com capacidade/conforto, torcida, fase, adversário e importância
- Sorteio limitado à capacidade disponível; ingresso multiplicado pelos pagantes
- Receita única no evento da partida; separar custos; explicar estimativa sem prometer público exato

### Critérios de aceite verificáveis

- Elevar muito o preço em estádio desconfortável reduz demanda esperada
- Final ou visita de clube grande aumenta interesse em amostra comparável
- Público nunca excede capacidade; visitante não recebe bilheteria como mandante
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-057.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Bilheteria fixa em todo jogo; receita garantida antes de disputar.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-058 — Obras, capacidade e estádio temporário

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-024, TASK-049, TASK-057.  
**Referência funcional:** seções 14.4, 15.1 do Escopo Oficial.  
**Área autorizada:** packages/domain/infrastructure/, apps/api/src/infrastructure/ e testes diretamente relacionados.  

**Resultado esperado:** Executar obras com custo, prazo e consequências reais.

### Fazer nesta task

- Projetos de ampliação/conforto do estádio e melhorias da estrutura de base
- Fechamento total, interdição parcial e aluguel temporário com capacidade/custo e calendário
- Cronograma, custo e conclusão por evento; impedir sobreposição incompatível
- Tratar estádio compartilhado e posse conforme D10; manter configuração original antes de concluir

### Critérios de aceite verificáveis

- Fechamento total sem alternativa gera zero bilheteria no estádio fechado
- Obra não libera capacidade futura no dia da contratação
- Conclusão não cobra tudo de novo; custo de aluguel aparece separado
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-058.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Aumentar estádio instantaneamente; financiamento genérico ou invasão de estádio alheio.

**Condição adicional:** D10 precisa definir uso compartilhado e alternativas sem transformar nomes iguais em estádio único automaticamente.

**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-059 — Financiamento de infraestrutura

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-021, TASK-058.  
**Referência funcional:** seções 16, 17 do Escopo Oficial.  
**Área autorizada:** packages/domain/finance/loans/, apps/api/src/financing/ e testes diretamente relacionados.  

**Resultado esperado:** Financiar projetos com condições claras e capacidade limitada.

### Fazer nesta task

- Oferta vinculada à obra, principal, taxa, prazo, custo total e vencimentos
- Parâmetros da base como ponto inicial; prazo maior com juros mais onerosos
- Agenda de amortização/juros conciliada, dívida e caixa registrados separadamente
- Limite por projeto/capacidade de pagamento; inadimplência conforme D02/D11

### Critérios de aceite verificáveis

- Soma das amortizações quita principal com ajuste de centavos final
- Receber crédito aumenta caixa e dívida, não receita operacional
- Clube não recebe empréstimo ilimitado nem reserva obrigatória do caixa existente
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-059.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Crédito pessoal livre para contratar atleta; punições inéditas por inadimplência.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-060 — Estádio, obras e financiamento na interface

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-023, TASK-033, TASK-058, TASK-059.  
**Referência funcional:** seções 4, 14, 16 do Escopo Oficial.  
**Área autorizada:** apps/web/src/features/stadium/, apps/web/src/features/infrastructure/ e testes diretamente relacionados.  

**Resultado esperado:** Permitir comparar decisões de infraestrutura antes de contratar.

### Fazer nesta task

- Capacidade/conforto atuais, ingressos por competição e estimativas de público
- Opções de projeto, fechamento, aluguel, prazo e efeito previsto de receita
- Simular condições financeiras sem assinar; confirmação com custo total
- Progresso de obras e obrigações efetivas; entrada também pela área de base

### Critérios de aceite verificáveis

- A prévia Estádio mostra capacidade disponível, público recente e obras do mesmo save.
- Simulação de proposta não credita dinheiro
- Prazo/capacidade da interface correspondem ao servidor
- Em jogo em casa, preço específico prevalece claramente sobre padrão
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-060.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Checkout externo, financiamento sem contrato ou obras decorativas.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-061 — Negociação e ciclo de patrocinadores

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-022, TASK-053.  
**Referência funcional:** seções 18, 17 do Escopo Oficial.  
**Área autorizada:** packages/domain/sponsorship/, apps/api/src/sponsorship/ e testes diretamente relacionados.  

**Resultado esperado:** Gerar ofertas comerciais coerentes e contratos executáveis.

### Fazer nesta task

- Catálogos de pelo menos 50 empresas por categoria; um master e um comum ativos
- Três ofertas por categoria em oportunidade de negociação, variação por reputação/fase/títulos/elenco/moral
- Negociar valor, anos, mensal/anual e bônus; contraproposta e recusa
- Renovação, vencimento e eventual substituição/rescisão conforme D11; receitas por contrato

### Critérios de aceite verificáveis

- Quarta assinatura concorrente não cria dois masters ativos
- Oferta não assinada não vira receita certa
- Bônus depende do evento e não é pago duas vezes
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-061.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Parcerias reais alegadas, receitas sem contrato ou patrocínio ilimitado.

**Condição adicional:** D11 define rescisão e cláusulas funcionais; cifras continuam delegadas.

**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-062 — Tela de patrocínios

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-023, TASK-061.  
**Referência funcional:** seções 4, 18 do Escopo Oficial.  
**Área autorizada:** apps/web/src/features/sponsorship/ e testes diretamente relacionados.  

**Resultado esperado:** Comparar propostas, negociar e acompanhar vigência.

### Fazer nesta task

- Contratos atuais master/comum com termos, pagamentos e vencimentos
- Três alternativas por categoria quando ofertadas e comparação de fixo/bônus/prazo
- Fluxo de proposta, contraproposta, recusa e assinatura
- Impacto financeiro antes de aceitar e estado sem patrocinador

### Critérios de aceite verificáveis

- A prévia Patrocínios mostra contratos ativos, próxima parcela e prazo para renovação do mesmo save.
- Maior número nominal não esconde prazo ou bônus condicionais
- Assinatura aparece na agenda financeira
- Categoria com contrato ativo respeita regra de substituição aprovada
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-062.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Assinar automaticamente proposta mais alta; mostrar empresa fictícia como real.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-063 — Avaliação do gestor, demissão e ofertas

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-024, TASK-053, TASK-054.  
**Referência funcional:** seções 22, 12, 17 do Escopo Oficial.  
**Área autorizada:** packages/domain/career/, apps/worker/src/career/ e testes diretamente relacionados.  

**Resultado esperado:** Continuar a carreira no mesmo mundo após demissão contextual.

### Fazer nesta task

- Risco por resultados, crise financeira e rejeição/pressão com expectativas e persistência
- Demissão automática ao cair para divisão não jogável, nunca só por estar na última
- Gerar propostas de faixa semelhante ou pouco inferior, preferência mesmo país e possibilidade externa
- Aceite muda clube controlado, preservando mundo, contratos, história e IA do antigo clube

### Critérios de aceite verificáveis

- Demissão do Barcelona não produz oferta arbitrária de clube muito inferior
- Troca de clube não reseta contratos para metade um/metade dois
- Não há game over sem continuidade; tratar falta de candidatos conforme D12
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-063.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Pedir demissão ou procurar emprego voluntariamente; três propostas fixas sem aprovação.

**Condição adicional:** D12 fixa quantidade/faixa de propostas e D03/borda define destino fora das divisões jogáveis.

**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-064 — Interface de carreira e propostas de emprego

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-014, TASK-056, TASK-063.  
**Referência funcional:** seções 4, 22 do Escopo Oficial.  
**Área autorizada:** apps/web/src/features/career/ e testes diretamente relacionados.  

**Resultado esperado:** Explicar demissão e permitir retomar a gestão.

### Fazer nesta task

- Histórico do gestor e avaliação/objetivos disponíveis
- Demissão com motivos sustentados por eventos
- Comparação dos clubes ofertantes e confirmação de escolha
- Transição atualiza cabeçalho, próximos jogos, permissões e dados do clube

### Critérios de aceite verificáveis

- Antigo clube permanece no mundo com seu histórico
- Usuário não continua editando clube anterior após aceitar oferta
- Nova equipe mantém seus contratos e restrições vigentes
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-064.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Ofertas de emprego reais; reiniciar save para esconder problemas.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-065 — Gestão completa dos clubes controlados pelo jogo

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-045, TASK-046, TASK-049, TASK-058, TASK-059, TASK-061.  
**Referência funcional:** seções 6.2, 11, 14–18 do Escopo Oficial.  
**Área autorizada:** packages/ai/management/, apps/worker/src/ai/ e testes diretamente relacionados.  

**Resultado esperado:** Completar a vida dos demais clubes além do mercado.

### Fazer nesta task

- Usar o mesmo motor probabilístico com a mesma fidelidade para toda a IA. Preparar as entradas e processar os lotes elegíveis para a data em paralelo à apresentação do gestor, sem ritmo artificial.
- Usar escalações, atributos e táticas efetivos dos clubes da IA no mesmo núcleo da TASK-029. Preparar os dados agrupados e processar partidas e consequências em segundo plano, sem espera artificial.
- Políticas de escalação/tática, comissão, ingressos, patrocínio, obras, financiamento e base
- Usar comandos dos mesmos domínios, com recursos e limites reais
- Cadências diárias/mensais/sazonais e orçamento computacional por clube
- Clube do usuário excluído dessas decisões, exceto substituições e reposição emergencial

### Critérios de aceite verificáveis

- Os clubes devolvem resultados e fatos no prazo da rodada pertinente. Partidas futuras, adiadas e com dependências pendentes conservam seu agendamento.
- A execução da IA preserva as regras e os acontecimentos esportivos da execução individual. Carregamento, cálculo e gravação respeitam o orçamento do avanço mundial verificado na TASK-071.
- Clube IA sem patrocinador busca oferta e mantém folha coerente
- IA pode ter crise, mas não ignora vencimentos nem cria caixa
- Retomar decisão em job não assina duas obras ou dois contratos
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-065.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Motor simplificado que só calcula resultados para o resto do mundo; gestores do usuário automáticos.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-066 — Encerramento de temporadas e continuidade competitiva

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-025, TASK-026, TASK-027, TASK-034, TASK-063, TASK-065.  
**Referência funcional:** seções 6, 19, 20, 22 do Escopo Oficial.  
**Área autorizada:** packages/domain/seasons/, apps/worker/src/seasons/ e testes diretamente relacionados.  

**Resultado esperado:** Virar competições sem reiniciar o mundo.

### Fazer nesta task

- Premiar liga no encerramento, arquivar classificação e registrar títulos
- Acesso/rebaixamento, vagas continentais, supercopas e desempates conforme catálogo
- Participantes da próxima edição pelo save; nunca reimportar classificados reais todo ano
- Atualizar calendários, TV futura e disciplina conforme política; fronteira não jogável de D03

### Critérios de aceite verificáveis

- Liga encerrada em maio paga em maio e não novamente em dezembro
- Participantes continuam únicos; duas ligas podem encerrar em meses diferentes
- Rebaixamento fora do mundo dispara demissão do usuário e reposição de clubes conforme regra
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-066.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Reset anual de salários, elencos ou campeões; geração de liga fictícia não aprovada.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-067 — Aposentadorias e renovação de gerações

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-049, TASK-051, TASK-065, TASK-066.  
**Referência funcional:** seções 23, 9, 15 do Escopo Oficial.  
**Área autorizada:** packages/domain/generation/, apps/worker/src/generation/ e testes diretamente relacionados.  

**Resultado esperado:** Manter jogadores e treinadores suficientes ao longo das décadas.

### Fazer nesta task

- Aposentadoria contextual por idade/perfil, encerrando vínculos e obrigações corretamente
- Gerar novos jogadores/treinadores com identidade, nacionalidade e distribuições por função/qualidade
- Integrar peneiras, livres, reposição mínima e IA sem injeção descontrolada de craques
- Monitorar equilíbrio populacional e raridade de talentos históricos; arquivos históricos preservados

### Critérios de aceite verificáveis

- Mundo não termina após aposentadoria dos atletas reais
- Goleiros e treinadores não desaparecem após décadas
- Emergência gera somente o necessário; lendas permanecem raras e possíveis
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-067.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Reutilizar identidade do aposentado como clone; apagar histórias antigas para economizar espaço.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-068 — Consolidação de dados reais e históricos

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-005, TASK-006, TASK-007, DAT-001…DAT-096, CON-001…CON-007.  
**Referência funcional:** seções 6.3, 19, 21, 28 do Escopo Oficial.  
**Área autorizada:** tools/data/consolidate/, data/release/ e testes diretamente relacionados.  

**Resultado esperado:** Preparar a versão definitiva dos dados usando as entregas DAT/CON.

### Fazer nesta task

- Conferir matriz dos 96 países, todas divisões/grupos e modalidades exigidas
- Aplicar reconciliação de identidades e histórico com fontes; manter versão original auditável
- Consolidar títulos reais pré-save, estatísticas disponíveis e fronteiras temporais
- Validar referências entre países/continentes, classificações e catálogo de clubes fronteiriços aprovado

### Critérios de aceite verificáveis

- Nenhum país desaparece; zero conflito bloqueante de identidade ou inscrição
- Nenhuma competição exigida consta apenas como nome sem regras
- Lacunas históricas sem fonte ficam explícitas e não viram números inventados
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-068.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Pesquisar 96 países dentro desta task; reduzir países para fazer teste passar.

**Condição adicional:** Requer todas as DAT e CON concluídas ou lacunas funcionais formalmente decididas por Lucas. Ausência de dado histórico não bloqueante deve ser documentada; títulos prometidos continuam na matriz de cobertura.

**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-069 — Mundo completo dos 96 países

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-013, TASK-033, TASK-040, TASK-041, TASK-046, TASK-050, TASK-052, TASK-056, TASK-060, TASK-062, TASK-064, TASK-065, TASK-066, TASK-067, TASK-068.  
**Referência funcional:** seções 3, 6, 19, 28 do Escopo Oficial.  
**Área autorizada:** apps/worker/src/world-init/, tests/world-integration/ e testes diretamente relacionados.  

**Resultado esperado:** Integrar a base definitiva sem deixar a cobertura só no catálogo.

### Fazer nesta task

- Exercitar competições habilitadas nos 96 países no processamento mundial simultâneo, respeitando data, disponibilidade, regulamento e dependências de edição e fase.
- Criar saves completos anual e cruzado usando versão consolidada
- Exercitar importação, cronograma inicial, clubes, contratos, receitas e competições regionais
- Verificar cada divisão/grupo, torneio principal/secundário e liga/copa/supercopa aplicável
- Resolver apenas incompatibilidades de integração e ligar seleção pública da base validada

### Critérios de aceite verificáveis

- Provar que a publicação de rodadas e tabelas é coerente entre competições nacionais e internacionais, com preservação do calendário e sem esperar o navegador para processar a IA.
- 96 países continuam presentes e funcionalmente ativos
- Criar save não deixa referências sem clube/fase/temporada
- Carreira no Brasil e na Europa inicia na data correta e resto do mundo tem estado coerente
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-069.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Afirmar cobertura completa testando só Brasil/Inglaterra; substituir torneios secundários por texto.

**Condição adicional:** Requer TASK-068 e todos os sistemas anteriores. Validar contagens pós-reconciliação pelo manifesto, sem exigir contagem original de pessoas únicas.

**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-070 — Equilíbrio econômico em várias temporadas

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-069.  
**Referência funcional:** seções 17.7–17.9, 23 do Escopo Oficial.  
**Área autorizada:** tools/bench/economy/, config/balance/, reports/balance/ e testes diretamente relacionados.  

**Resultado esperado:** Demonstrar que boa gestão pode poupar e investir no mundo integrado.

### Fazer nesta task

- Matriz de portes, divisões e confederações; ao menos 30 clubes representativos, 10 sementes, 10 temporadas em execução sem UI
- Gestor prudente e gastador com decisões reproduzíveis; usar todos os fluxos econômicos, não só projeção estática
- Medir caixa por vencimento, atrasos, reservas, investimentos, preços, salários e distribuição de crises
- Fixar metas e tolerâncias antes da rodada final; recalibrar números com evidência e versionar

### Critérios de aceite verificáveis

- Gestão prudente permite trajetória sustentável sem exigir títulos/vendas salvadoras sistemáticos
- Gastador enfrenta risco real; não existe resgate secreto
- Inflação, enriquecimento automático e falência generalizada são detectados por relatório
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-070.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Garantir lucro em todos os meses; considerar projeção anterior de 60 meses prova definitiva.

**Condição adicional:** Teste longo pode ser retomado por checkpoint; não reduzir silenciosamente amostra se custar tempo.

**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-071 — Desempenho e volume real

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-069.  
**Referência funcional:** seções 3, 6, 7, 25 do Escopo Oficial.  
**Área autorizada:** tools/bench/performance/, apps/worker/, índices/ e testes diretamente relacionados.  

**Resultado esperado:** Medir custo do mundo completo e preservar a experiência.

### Fazer nesta task

- Medir a jornada real sob escala mundial, incluindo preparação, CPU, transporte, persistência, commit, publicação de classificações e resposta no navegador.
- Medir a rodada mundial com carga equivalente, decompondo leitura, cálculo, gravação e commit. Medir separadamente o tempo até a central utilizável e a apresentação do clube controlado.
- Registrar hardware de referência, RAM, banco e tamanho de cinco saves
- Medir inicialização, consultas, um dia normal, rodada mundial, fechamento mensal e virada de temporada
- P95 de consulta e fluidez da apresentação; meta inicial consulta <=500 ms local e partida visível ~10 s, sujeitas ao hardware documentado
- Otimizar consultas/lotes/índices e execução CPU fora do loop HTTP; preservar eventos e fidelidade em todos os países

### Critérios de aceite verificáveis

- Dia comum até 1.500 ms, fechamento financeiro até 5.000 ms, processamento mundial preferencialmente até 8 s durante a apresentação e transição de resultados com objetivo de até 200 ms depois do fim visual. Registrar exceções e hardware.
- Dia comum até 1.500 ms e fechamento financeiro até 5.000 ms no hardware de referência. Apresentação do clube controlado em cerca de 10 segundos reais. Partidas da IA seguem em segundo plano sem espera artificial.
- UI não baixa JSON completo; páginas paginadas
- CPU de simulação não congela login e consultas
- Comparação antes/depois preserva resultado com seed fixa e não desativa países
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-071.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Atalho de congelar ligas distantes; prometer metas sem medição; trocar arquitetura inteira.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-072 — Falhas, concorrência e segurança de ponta a ponta

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-069, TASK-070, TASK-071.  
**Referência funcional:** seções 3, 10, 17, 25.1 do Escopo Oficial.  
**Área autorizada:** tests/integration/, tests/e2e/, reports/reliability/ e testes diretamente relacionados.  

**Resultado esperado:** Provar continuidade sob interrupções e requisições simultâneas.

### Fazer nesta task

- Injetar falhas na confirmação de partida, assinatura, vencimento, obra e virada de temporada
- Concorrência de quinto save, dupla compra, teto 50 e duas abas
- Revisar autenticação, isolamento, validação de entrada, SQL parametrizado e segredos
- Verificar restauração de backup em banco separado e migração de save

### Critérios de aceite verificáveis

- Nenhuma partida ou parcela duplica após retry
- Conta A não consulta nenhum recurso mutável de B
- Restauração retoma com saldos, contratos e eventos conciliados
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-072.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Testes só com mocks; apagar banco do usuário; auditoria de segurança fictícia.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-073 — Revisão visual e acessibilidade de todos os fluxos

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-069.  
**Referência funcional:** seções 4 do Escopo Oficial.  
**Área autorizada:** apps/web/, tests/e2e/visual/, reports/ui/ e testes diretamente relacionados.  

**Resultado esperado:** Entregar uma interface consistente, sem telas apenas parcialmente funcionais.

### Fazer nesta task

- Revisar todos os 13 painéis, formulários e estados vazios/loading/erro
- Verificar teclado, foco, contraste, toque, tabela extensa e arraste alternativo
- Capturas e teste real em 390/768/1440 px; corrigir cortes/rolagem acidental
- Confirmar textos financeiros e futebolísticos claros sem detalhes técnicos desnecessários

### Critérios de aceite verificáveis

- Não há sidebar, botões sem ação ou números de demonstração em produção
- Ação importante apresenta sucesso/erro real
- Fluxo entre salvar, simular, negociar e consultar mantém orientação do usuário
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-073.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Redesenhar regras do produto; cosmética sem corrigir usabilidade.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-074 — Instalação local, backup e operação

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-072.  
**Referência funcional:** seções 3, 25 do Escopo Oficial.  
**Área autorizada:** docs/operacao/, scripts/, configuração/ e testes diretamente relacionados.  

**Resultado esperado:** Permitir Lucas instalar e manter o projeto novo.

### Fazer nesta task

- Guia Windows com Node LTS e PostgreSQL local; Docker opcional, não obrigatório
- Instalar dependências, configurar ambiente, migrar, importar base e criar conta com comandos exatos
- Rotina de backup/restore e localização dos dados; atualizações sem resetar saves
- Scripts de desenvolvimento/produção local e diagnóstico de erro sem segredos

### Critérios de aceite verificáveis

- Instalação limpa em ambiente compatível segue o guia sem passos implícitos
- Backup é restaurado e um save carregado
- Banco de testes separado e nenhum comando destrutivo como solução padrão
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-074.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Publicar na internet, criar serviços pagos ou alterar computador antigo sem solicitação.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-075 — Homologação integrada e versão candidata

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-070, TASK-071, TASK-072, TASK-073, TASK-074.  
**Referência funcional:** seções Todas do Escopo Oficial.  
**Área autorizada:** reports/homologacao/, controle/, docs/ e testes diretamente relacionados.  

**Resultado esperado:** Conferir o escopo inteiro com evidências de funcionamento.

### Fazer nesta task

- Nas temporadas completas, incluir partidas do clube controlado com mundo simultâneo, fechamento durável, retorno à central e confirmação de resultados nacionais e internacionais.
- Percorrer matriz de requisitos, 40 sugestões e exemplos da seção 26
- Roteiro real: conta, save, tática, partida, finanças, mercado, base, obras, patrocinador, crise e demissão
- Auditar países/torneios, longevidade, dados e limitações aceitas; classificar defeitos bloqueantes
- Preparar versão candidata, inventário de arquivos e instruções para Lucas avaliar; sem publicação automática

### Critérios de aceite verificáveis

- Nas jornadas normais, validar ausência de espera adicional ao terminar a apresentação. Validar retomada, clique duplo e caminho excepcional sem inventar ou duplicar resultados.
- Cada requisito tem task, evidência e situação, sem caixa marcada apenas por código existente
- Zero falha bloqueante em integridade, acesso ou funcionalidades obrigatórias
- Relatório distingue pronto para avaliação de aprovado por Lucas
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-075.md informa os testes realmente executados e um roteiro de conferência.
- O aceite exige pelo menos 15 carreiras independentes em 15 países distintos. Cada clube precisa completar quatro temporadas consecutivas e abrir a quinta, totalizando ao menos 60 temporadas-clube completas. Em cada carreira, reconciliar os resultados do clube e a continuidade do save antes de iniciar a quinta temporada.
- Para cada carreira, reconciliar partidas, classificação e desempates, datas de calendário, caixa e movimentos financeiros, pagamentos, e títulos entre o início e o encerramento de cada temporada. A tabela final contém uma linha auditável por clube-temporada, com fontes e evidências.

### Não fazer nesta task

Declarar produto concluído com mocks/países incompletos; aprovar em nome do usuário.



**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.

---

## TASK-076 — Publicação opcional após solicitação

**Estado inicial:** NAO_INICIADA.  
**Depende de:** TASK-075.  
**Referência funcional:** seções 25 do Escopo Oficial.  
**Área autorizada:** deploy/, docs/operacao/ e testes diretamente relacionados.  

**Resultado esperado:** Preparar e executar publicação somente quando Lucas pedir essa etapa.

### Fazer nesta task

- Antes de custos, produzir configuração concreta do host, banco, HTTPS, variáveis e backup
- Separar ambiente público e local; migração ensaiada com cópia
- Publicar apenas no destino autorizado, com healthcheck e rollback definido
- Verificar login, save, operação transacional e política de recuperação no destino

### Critérios de aceite verificáveis

- Sem solicitação de deploy esta task permanece não autorizada
- Segredos não entram no cliente nem no git
- Falha de publicação permite rollback sem perder save confirmado
- As regras transversais de persistência, autorização, datas, dinheiro e idempotência aplicáveis foram verificadas.
- O relatório docs/entregas/TASK-076.md informa os testes realmente executados e um roteiro de conferência.

### Não fazer nesta task

Comprar domínio/plano, publicar ou migrar dados do usuário por iniciativa automática.

**Condição adicional:** TASK-075 deve estar aprovada. A autorização deste plano não é autorização de publicação.

**Regra de encerramento:** entregar evidências, atualizar status para PRONTA_PARA_REVISAO se todos os critérios passarem e parar. Não iniciar outra task. Se faltou algo, manter EM_ANDAMENTO ou BLOQUEADA e identificar exatamente o que falta.



# 14. Fichas completas DAT — dados nacionais

Cada seção abaixo é uma task independente. Não executar vários países sem pedido explícito.

---

# DAT-001 — Dados nacionais: Albânia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 22 clubes e 464 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/albania.json; data/identity/albania.json; data/history/albania.json; docs/entregas/DAT-001.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- kategoria_superiore: 10 clubes; temporada informada: 2026/27.
- kategoria_e_pare: 12 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- kategoria_superiore — lote 1: dinamo city; kf egnatia; af elbasani; kf laci; fk partizani; kf skenderbeu; kf teuta; kf tirana; kf vllaznia; kf vora.
- kategoria_e_pare — lote 1: ks besa; ks beselidhja; ks burreli; kf bylis; flamurtari; kf iliria; kastrioti; ks korabi; fk kukesi; kf oriku; ks pogradeci; kf sopoti.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-001: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-002 — Dados nacionais: Alemanha

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 3 divisões/grupos, 56 clubes e 1215 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/alemanha.json; data/identity/alemanha.json; data/history/alemanha.json; docs/entregas/DAT-002.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- bundesliga: 18 clubes; temporada informada: 2026/27.
- 2_bundesliga: 18 clubes; temporada informada: 2026/27.
- 3_liga: 20 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- bundesliga — lote 1: FC Augsburg; 1. FC Union Berlin; SV Werder Bremen; Borussia Dortmund; SV Elversberg; Eintracht Frankfurt; SC Freiburg; Hamburger SV; TSG 1899 Hoffenheim; 1. FC Köln; RB Leipzig; Bayer 04 Leverkusen; 1. FSV Mainz 05; Borussia Mönchengladbach; FC Bayern München; SC Paderborn 07; FC Schalke 04; VfB Stuttgart.
- 2_bundesliga — lote 1: Hertha BSC; Arminia Bielefeld; VfL Bochum; Eintracht Braunschweig; FC Energie Cottbus; SV Darmstadt 98; SG Dynamo Dresden; SpVgg Greuther Fürth; Hannover 96; 1. FC Heidenheim; 1. FC Kaiserslautern; Karlsruher SC; Holstein Kiel; 1. FC Magdeburg; 1. FC Nürnberg; VfL Osnabrück; FC St. Pauli; VfL Wolfsburg.
- 3_liga — lote 1: Alemannia Aachen; MSV Duisburg; Fortuna Düsseldorf; Rot-Weiss Essen; SG Sonnenhof Großaspach; TSV Havelse; TSG 1899 Hoffenheim II; FC Ingolstadt 04; SC Fortuna Köln; FC Viktoria Köln; SV Waldhof Mannheim; SV Meppen; SC Preußen Münster; SSV Jahn Regensburg; FC Hansa Rostock; 1. FC Saarbrücken; VfB Stuttgart II; SC Verl; SV Wehen Wiesbaden; Würzburger Kickers.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-002: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-003 — Dados nacionais: Armênia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 26 clubes e 493 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/armenia.json; data/identity/armenia.json; data/history/armenia.json; docs/entregas/DAT-003.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- premier_league_1_divisao: 12 clubes; temporada informada: 2026/27.
- first_league_2_divisao: 14 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- premier_league_1_divisao — lote 1: FC Noah; FC Pyunik; FC Ararat-Armenia; Alashkert FC; FC Sardarapat; Shirak SC; FC Urartu; FC Syunik; BKMA Yerevan; FC Ararat Yerevan; FC Van; FC Gandzasar Kapan.
- first_league_2_divisao — lote 1: Olympia Yerevan; FC Bentonit Ijevan; FC Andranik; BKMA Yerevan 2; SC Mika Yerevan; FC Avshar Ararat; Lernayin Artsakh FC; Sardarapat FC II; Pyunik-2 (Pyunik Academy); FC Noah II; FC Urartu Yerevan 2; Ararat-2; Shirak-2; FC Ararat-Armenia-2.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-003: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-004 — Dados nacionais: Áustria

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 28 clubes e 560 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/austria.json; data/identity/austria.json; data/history/austria.json; docs/entregas/DAT-004.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- bundesliga: 12 clubes; temporada informada: 2026/27.
- 2_liga: 16 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- bundesliga — lote 1: FK Austria Wien; FC Red Bull Salzburg; Grazer AK; LASK; SC Austria Lustenau; SC Rheindorf Altach; SK Rapid Wien; SK Sturm Graz; SV Ried; TSV Hartberg; Wolfsberger AC; WSG Tirol.
- 2_liga — lote 1: Admira Wacker; ASK Voitsberg; FC Blau-Weiß Linz; FC Hertha Wels; FC Liefering; FC Wacker Innsbruck; First Vienna FC; Floridsdorfer AC; Kapfenberger SV; Schwarz-Weiß Bregenz; SK Rapid Wien II; SK Sturm Graz II; SKN St. Pölten; SKU Amstetten; SV Austria Salzburg; Young Violets Austria Wien.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-004: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-005 — Dados nacionais: Azerbaijão

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 22 clubes e 400 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/azerbaijao.json; data/identity/azerbaijao.json; data/history/azerbaijao.json; docs/entregas/DAT-005.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- Premyer Liqa (1ª Divisão): 12 clubes; temporada informada: 2026/27.
- Birinci Liqa (2ª Divisão): 10 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- Premyer Liqa (1ª Divisão) — lote 1: Qarabağ FK; Sabah FK; Neftçi PFK; Zira FK; Turan Tovuz IK; Sumqayit PFK; FK Gabala; FC Imishli; Araz-Nakhchivan PFK; Kapaz PFK; Shafa Baku FK; Shamakhi FK.
- Birinci Liqa (2ª Divisão) — lote 1: Səbail FK; Karvan İK; MOIK Baku; Baku Sporting; Zaqatala PFK; FK Şahdağ Qusar; Mingəçevir FK; Gəncəbasar FK; Xankəndi FK; Şimal FK.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-005: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-006 — Dados nacionais: Bélgica

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 33 clubes e 593 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/belgica.json; data/identity/belgica.json; data/history/belgica.json; docs/entregas/DAT-006.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- primeira_divisao: 18 clubes; temporada informada: 2026/27.
- segunda_divisao: 15 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- primeira_divisao — lote 1: RSC Anderlecht; Club Brugge KV; Royale Union Saint-Gilloise; KRC Genk; Royal Antwerp FC; KAA Gent; Standard de Liège; KV Mechelen; Cercle Brugge KSV; Royal Charleroi SC; KVC Westerlo; Sint-Truidense VV; Oud-Heverlee Leuven; SV Zulte Waregem; KV Kortrijk; SK Beveren; Lommel SK; RAAL La Louvière.
- segunda_divisao — lote 1: Beerschot VA; Patro Eisden Maasmechelen; RFC Liège; Lierse Kempenzonen; KSC Lokeren-Temse; Francs Borains; RFC Seraing; Club NXT (Club Brugge II); Jong Genk (KRC Genk II); RSCA Futures (Anderlecht II); FCV Dender EH; KAS Eupen; Sporting Hasselt; Royal Excelsior Virton; Jong KAA Gent.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-006: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-007 — Dados nacionais: Bielorrússia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 34 clubes e 610 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/bielorrussia.json; data/identity/bielorrussia.json; data/history/bielorrussia.json; docs/entregas/DAT-007.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- Vysshaya Liha (1ª Divisão): 16 clubes; temporada informada: 2026.
- Pershaya Liha (2ª Divisão): 18 clubes; temporada informada: 2026.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- Vysshaya Liha (1ª Divisão) — lote 1: Maxline Vitebsk; Dinamo Minsk; Isloch Minsk Raion; Dinamo Brest; Neman Grodno; FC Gomel; FC Vitebsk; Torpedo-BelAZ Zhodino; FC Minsk; Slavia Mozyr; FC Baranovichi; Dnepr Mogilev; Belshina Bobruisk; Arsenal Dzerzhinsk; BATE Borisov; Naftan Novopolotsk.
- Pershaya Liha (2ª Divisão) — lote 1: Niva Dolbizno; FK Lida; FK Slutsk; SKA-1938 Minsk; FK Slonim 2017; FC Molodechno; FK Volna Pinsk; Bumprom Gomel; FK Ostrovets; FK Orsha; FC Smorgon; FK Osipovichi; Uni X Labs Minsk; Dinamo-BGUFK Minsk; BATE-2 Borisov; FC Gomel-2; FK Soligorsk; FC Minsk 2.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-007: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-008 — Dados nacionais: Bolivia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 1 divisões/grupos, 16 clubes e 399 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/bolivia.json; data/identity/bolivia.json; data/history/bolivia.json; docs/entregas/DAT-008.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- Division Profesional (Serie A): 16 clubes; temporada informada: 2026.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- Division Profesional (Serie A) — lote 1: ABB (Academia del Balompie Boliviano); Always Ready; Aurora; Blooming; Bolivar; Guabira; GV San Jose; Independiente Petrolero; Nacional Potosi; Oriente Petrolero; Real Potosi; Real Tomayapo; San Antonio Bulo Bulo; The Strongest; Totora Real Oruro; Universitario de Vinto.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-008: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-009 — Dados nacionais: Bósnia e Herzegovina

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 3 divisões/grupos, 40 clubes e 660 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/bosnia-e-herzegovina.json; data/identity/bosnia-e-herzegovina.json; data/history/bosnia-e-herzegovina.json; docs/entregas/DAT-009.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- WWin Liga BiH (1a Divisao): 10 clubes; temporada informada: 2026/27.
- Prva Liga FBiH (2a Divisao - Federacao): 16 clubes; temporada informada: 2026/27.
- Prva Liga RS (2a Divisao - Republika Srpska): 14 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- WWin Liga BiH (1a Divisao) — lote 1: FK Borac Banja Luka; FK BSK Banja Luka; NK Čelik Zenica; FK Radnik Bijeljina; FK Sarajevo; FK Sloga Doboj; NK Široki Brijeg; FK Velež Mostar; HŠK Zrinjski Mostar; FK Željezničar Sarajevo.
- Prva Liga FBiH (2a Divisao - Federacao) — lote 1: FK Budućnost Banovići; NK GOŠK Gabela; HNK Čapljina; FK Igman Konjic; NK Jedinstvo Bihać; NK Bratstvo Gračanica; HŠK Posušje; FK Radnik Hadžići; FK Rudar Kakanj; FK Sloboda Tuzla; NK Stupčanica Olovo; HNK Tomislav; NK TOŠK Tešanj; NK Travnik; NK Vitez; NK Zvijezda Gradačac.
- Prva Liga RS (2a Divisao - Republika Srpska) — lote 1: FK Drina Zvornik; FK Omarska; FK Famos Vojkovići; FK Kozara Gradiška; FK Laktaši; FK Leotar Trebinje; FK Majevica Lopare; FK Potkozarje Aleksandrovac; FK Romanija Pale; FK Rudar Prijedor; FK Slavija Istočno Sarajevo; FK Sutjeska Foča; FK Zvijezda 09; FK Velež Nevesinje.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-009: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-010 — Dados nacionais: Brasil

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 4 divisões/grupos, 160 clubes e 3459 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/brasil.json; data/identity/brasil.json; data/history/brasil.json; docs/entregas/DAT-010.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- serie_a: 20 clubes; temporada informada: 2027.
- serie_b: 20 clubes; temporada informada: 2027.
- serie_c: 24 clubes; temporada informada: 2027.
- serie_d: 96 clubes; temporada informada: 2027.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- serie_a — lote 1: Athletico Paranaense; Atlético Mineiro; Bahia; Corinthians; Coritiba; Cruzeiro; Flamengo; Fluminense; Fortaleza; Grêmio; Juventude; Mirassol; Novorizontino; Palmeiras; Red Bull Bragantino; Santos; São Paulo; Vasco da Gama; Vila Nova; Vitória.
- serie_b — lote 1: Atlético Goianiense; Athletic; Botafogo; Botafogo-SP; Ceará; Chapecoense; CRB; Criciúma; Cuiabá; Ferroviária; Goiás; Internacional; Inter de Limeira; Maringá; Náutico; Operário-PR; Remo; Santa Cruz; São Bernardo; Sport.
- serie_c — lote 1: ABC; América Mineiro; Anápolis; Amazonas; ASA; Avaí; Barra-SC; Botafogo-PB; Brusque; Caxias; Figueirense; Floresta; Gama; Guarani; Goiatuba; Ituano; Londrina; Maranhão; Nacional-AM; Paysandu; Ponte Preta; Uberlândia; Volta Redonda; Ypiranga-RS.
- serie_d — lote 1: Rio Branco-AC; Santa Cruz-AC; Humaitá; São José-AP; Santos-AP; Trem; Manaus; Manauara; Tuna Luso; Cametá; Águia de Marabá; Castanhal; Rondoniense; Guaporé; Gazin Porto Velho; Baré; GAS; Tocantinópolis; União-TO; CSA; Murici; Juazeirense; Jequié; Jacuipense; Horizonte; Ferroviário; Iguatu; Maracanã-CE; IAPE; Moto Club; Sampaio Corrêa; Imperatriz; Campinense; Sousa; Serra Branca; Treze; Retrô; Decisão; Maguary; Atlético Piauiense.
- serie_d — lote 2: Piauí; Fluminense-PI; Altos; América de Natal; Potiguar de Mossoró; Confiança; Itabaiana; Sergipe; Desportiva Aracaju; Ceilândia; Sobradinho; Brasiliense; Capital-DF; Anapolina; Aparecidense; Agro EC; CRAC; Jataiense; Mixto; Luverdense; Operário-MS; Bataguassu; Ivinhema; Porto Vitória; Rio Branco VN; Pouso Alegre; URT; North; Betim Futebol; Tombense; Madureira; Bangu; Boavista; Portuguesa-RJ; Nova Iguaçu; Capivariano; Primavera-SP; Portuguesa; São José-SP; Velo Clube.
- serie_d — lote 3: XV de Piracicaba; São Joseense; Azuriz; Cianorte; Foz do Iguaçu; FC Cascavel; Camboriú; Santa Catarina; Marcílio Dias; Joinville; Guarany de Bagé; Brasil de Pelotas; São Luiz; São José-RS; Novo Hamburgo; Gramadense.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-010: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-011 — Dados nacionais: Bulgária

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 32 clubes e 596 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/bulgaria.json; data/identity/bulgaria.json; data/history/bulgaria.json; docs/entregas/DAT-011.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- primeira_divisao: 14 clubes; temporada informada: 2026/27.
- segunda_divisao: 18 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- primeira_divisao — lote 1: Arda Kardzhali; Botev Plovdiv; Botev Vratsa; Cherno More Varna; CSKA 1948; CSKA Sofia; Dunav Ruse; Levski Sofia; Lokomotiv Plovdiv; Lokomotiv Sofia; Ludogorets Razgrad; Septemvri Sofia; Slavia Sofia; Spartak Varna.
- segunda_divisao — lote 1: PFK Beroe; Chernomorets 1919 Burgas; CSKA Sofia II; Dobrudzha Dobrich; Etar Veliko Tarnovo; Fratria Varna; Hebar Pazardzhik; Lokomotiv Gorna Oryahovitsa; Ludogorets Razgrad II; Marek Dupnitsa; Montana; OFC Nesebar; Pirin Blagoevgrad; Rilski Sportist; Spartak Pleven; Sportist Svoge; Vihren Sandanski; Yantra Gabrovo.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-011: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-012 — Dados nacionais: Angola

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 41 clubes e 825 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/angola.json; data/identity/angola.json; data/history/angola.json; docs/entregas/DAT-012.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- girabola: 16 clubes; temporada informada: 2026/27.
- segundona: 25 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- girabola — lote 1: 1º de Agosto; 1º de Maio de Benguela; Académica do Lobito; Bravos do Maquis; Desportivo da Huíla; Desportivo da Lunda Sul; FC de Cabinda; FC de Luanda; Interclube; Kabuscorp do Palanca; Petro de Luanda; Recreativo da Caála; Recreativo do Libolo; Sagrada Esperança; São Salvador do Kongo; Wiliete de Benguela.
- segundona — lote 1: Ambaca FC; Atlético Estrela de Luanda; Atlético Sport Aviação; Dimbwela Atlético de Catete; Estrela do Património SC; FC Rio de Janeiro do Huambo; Ferrovia do Huambo; GD 17 de Maio de Benguela; GD Escolinha Isaac do Cunene; GD HCB da Baía Farta; Guelson FC; Kiala FC; Kimbacom FC; Marítimo de Benguela; Nacional de Benguela; Nambuangongo FC; Nedji Academia FC; Norberto de Castro; Nzaji FC do Cazengo; Recreativo do Quela; Santa Rita de Cássia; SC Cuanhama; Sporting de Benguela; Sporting de Cabinda; Sporting de Luanda.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-012: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-013 — Dados nacionais: Argélia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 48 clubes e 1335 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/argelia.json; data/identity/argelia.json; data/history/argelia.json; docs/entregas/DAT-013.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- ligue_1: 16 clubes; temporada informada: 2026/27.
- ligue_2: 32 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- ligue_1 — lote 1: ASO Chlef; CR Belouizdad; CR Témouchent; CS Constantine; ES Ben Aknoun; ES Sétif; JS El Biar; JS Kabylie; JS Saoura; MB Rouissat; MC Alger; MC Oran; Olympique Akbou; US Biskra; USM Alger; USM Khenchela.
- ligue_2 — lote 1: AS Khroub; ASM Oran; CA Batna; CR Beni Thour; ES Mostaganem; ESM Koléa; GC Mascara; IRB Nezla; IRB Sidi M'Hamed Benali; JRB Taghit; JS Azazga; JS Djidjel; JSM Skikda; JSM Tiaret; MC El Bayadh; MC Saïda; MO Béjaïa; MO Constantine; MSP Batna; NA Hussein Dey; NC Magra; NRB Beni Oulbane; NRB Teleghma; Paradou AC; RC Arbaâ; RC Kouba; US Chaouia; USM Annaba; USM Blida; USM El Harrach; WA Mostaganem; WA Tlemcen.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-013: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-014 — Dados nacionais: Argentina

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 4 divisões/grupos, 125 clubes e 2021 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/argentina.json; data/identity/argentina.json; data/history/argentina.json; docs/entregas/DAT-014.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- primera_division: 30 clubes; temporada informada: 2026.
- primera_nacional: 36 clubes; temporada informada: 2026.
- primera_b_metropolitana: 22 clubes; temporada informada: 2026.
- torneo_federal_a: 37 clubes; temporada informada: 2026.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- primera_division — lote 1: Aldosivi; Argentinos Juniors; Atletico Tucuman; Banfield; Barracas Central; Belgrano; Boca Juniors; Central Cordoba; Defensa y Justicia; Deportivo Riestra; Estudiantes de la Plata; Estudiantes de Rio Cuarto; Gimnasia y Esgrima la Plata; Gimnasia y Esgrima de Mendoza; Huracan; Independiente; Independiente Rivadavia; Instituto; Lanus; Newells Old Boys; Platense; Racing Club; River Plate; Rosario Central; San Lorenzo; Sarmiento; Talleres; Tigre; Union de Santa Fe; Velez Sarsfield.
- primera_nacional — lote 1: Acassuso; Agropecuario; All Boys; Almagro; Almirante Brown; Atlanta; Atletico de Rafaela; Central Norte; Chacarita Juniors; Chaco For Ever; Ciudad de Bolivar; Colegiales; Colon; Defensores de Belgrano; Deportivo Madryn; Deportivo Maipu; Deportivo Moron; Estudiantes de Caseros; Ferro Carril Oeste; Ferrocarril Midland; Gimnasia y Esgrima de Jujuy; Gimnasia y Tiro de Salta; Godoy Cruz; Guemes de Santiago del Estero; Los Andes; Mitre de Santiago del Estero; Nueva Chicago; Patronato; Quilmes; Racing de Cordoba; San Martin de San Juan; San Martin de Tucuman; San Miguel; San Telmo; Temperley; Tristan Suarez.
- primera_b_metropolitana — lote 1: Argentino de Merlo; Argentino de Quilmes; Arsenal de Sarandi; Brown de Adrogue; Comunicaciones; Defensores Unidos; Deportivo Armenio; Deportivo Camioneros; Deportivo Laferrere; Deportivo Merlo; Dock Sud; Excursionistas; Flandria; Ituzaingo; Liniers; Real Pilar; San Martin de Burzaco; Sportivo Italiano; Talleres de Remedios de Escalada; UAI Urquiza; Villa Dalmine; Villa San Carlos.
- torneo_federal_a — lote 1: 9 de Julio (Rafaela); Argentino (Monte Maiz); Atenas (Rio Cuarto); Atletico Club San Martin (Mendoza); Boca Unidos; Cipolletti; Circulo Deportivo; Defensores de Belgrano (Villa Ramallo); Deportivo Rincon; Douglas Haig; El Linqueno; FADEP (Mendoza); Germinal (Rawson); Gimnasia y Esgrima (Chivilcoy); Gimnasia y Esgrima (Concepcion del Uruguay); Guillermo Brown (Puerto Madryn); Huracan Las Heras; Independiente (Chivilcoy); Juventud Antoniana; Juventud Unida Universitario; Kimberley (Mar del Plata); Olimpo; Ramon Santamarina; San Martin (Formosa); Sarmiento (la Banda); Sarmiento (Resistencia); Sol de America (Formosa); Sol de Mayo; Sportivo Belgrano; Sportivo Las Parejas; Tucuman Central; Villa Mitre; Alvarado; Costa Brava (General Pico); Defensores de Puerto Vilelas; Bartolomé Mitre (Posadas); Atlético Escobar.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-014: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-015 — Dados nacionais: Austrália

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 28 clubes e 671 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/australia.json; data/identity/australia.json; data/history/australia.json; docs/entregas/DAT-015.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- a_league_men: 12 clubes; temporada informada: 2026/27.
- australian_championship: 16 clubes; temporada informada: 2026.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- a_league_men — lote 1: Adelaide United; Auckland FC; Brisbane Roar; Central Coast Mariners; Macarthur FC; Melbourne City; Melbourne Victory; Newcastle Jets; Perth Glory; Sydney FC; Wellington Phoenix; Western Sydney Wanderers.
- australian_championship — lote 1: Adelaide City; Avondale FC; Bayswater City; Broadmeadow Magic; Canberra Croatia; Lions FC; Marconi Stallions; Oakleigh Cannons; Preston Lions; South Hobart; South Melbourne; Sutherland Sharks; Sydney Olympic; Sydney United 58; Wests APIA; Wollongong Wolves.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-015: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-016 — Dados nacionais: Camarões

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 26 clubes e 697 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/camaroes.json; data/identity/camaroes.json; data/history/camaroes.json; docs/entregas/DAT-016.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- elite_one: 14 clubes; temporada informada: 2026/27.
- elite_two: 12 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- elite_one — lote 1: Aigle Royal de la Menoua; Aigle Royal du Moungo; APEJES de Mfou; Canon de Yaoundé; Colombe Sportive du Dja et Lobo; Coton Sport de Garoua; Dynamo de Douala; Gazelle FA de Garoua; Panthère Sportive du Ndé; PWD de Bamenda; Stade Renard de Melong; Union Sportive d’Abong-Mbang; Unisport du Haut-Nkam; Victoria United.
- elite_two — lote 1: Fauve Azur Elite; AS FAP de Yaoundé; Atlantic Sport Academy de Kribi; Avion Academy de Douala; Bamboutos FC de Mbouda; Kumba City FC; Les Astres de Douala; Sable FC de Batié; Tonnerre Kalara Club; Elecsport FSA; Mintack FC de la Haute Sanaga; AS Fortuna de Mfou.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-016: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-017 — Dados nacionais: Catar

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 24 clubes e 631 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/catar.json; data/identity/catar.json; data/history/catar.json; docs/entregas/DAT-017.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- qatar_stars_league: 12 clubes; temporada informada: 2026/27.
- qatar_stars_league_2: 12 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- qatar_stars_league — lote 1: Al-Sadd; Al-Rayyan; Al-Duhail SC; Al-Arabi; Al-Gharafa; Al-Shamal; Lusail SC; Al-Wakrah; Al-Ahli; Qatar SC; Al-Shahaniya; Al-Sailiya.
- qatar_stars_league_2 — lote 1: Al-Khor; Umm Salal; Al-Markhiya; Al-Kharaitiyat; Al Bidda; Muaither SC; Al Waab; Mesaimeer; Al Rayyan NextGen; Etihad Al Gharafa; Al Shamal Future; Qatar U23.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-017: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-018 — Dados nacionais: China

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 32 clubes e 1040 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/china.json; data/identity/china.json; data/history/china.json; docs/entregas/DAT-018.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- chinese_super_league: 16 clubes; temporada informada: 2027.
- china_league_one: 16 clubes; temporada informada: 2027.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- chinese_super_league — lote 1: Dalian Yingbo; Chengdu Rongcheng; Beijing Guoan; Shandong Taishan; Shanghai Port; Yunnan Yukun; Shanghai Shenhua; Qingdao West Coast; Zhejiang; Chongqing Tonglianglong; Shenzhen Peng City; Tianjin Jinmen Tiger; Liaoning Tieren; Henan; Guangdong GZ-Power; Nantong Zhiyun.
- china_league_one — lote 1: Wuhan Three Towns; Qingdao Hainiu; Shaanxi Union; Guangxi Hengchen; Shenzhen Juniors; Yanbian Longding; Wuxi Wugo; Shijiazhuang Gongfu; Changchun Yatai; Ningbo; Dalian K'un City; Nanjing City; Suzhou Dongwu; Dalian Kewei; Shandong Taishan B; Guizhou Guiyang Athletic.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-018: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-019 — Dados nacionais: Costa Rica

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 25 clubes e 694 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/costa-rica.json; data/identity/costa-rica.json; data/history/costa-rica.json; docs/entregas/DAT-019.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- primera_division: 10 clubes; temporada informada: 2026/27.
- liga_de_ascenso: 15 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- primera_division — lote 1: Alajuelense; Saprissa; Herediano; Cartaginés; Sporting FC; San Carlos; Escorpiones de Belén; Pérez Zeledón; Puntarenas FC; Inter de San Carlos.
- liga_de_ascenso — lote 1: Municipal Grecia; Guadalupe FC; Santa Ana FC; CS Uruguay de Coronado; AD Carmelita; Pitbulls Santa Bárbara; Quepos FC; Santa Cruz PFA; Fútbol Consultants Moravia; Aserrí FC; AD Sarchí; AD Cariari Pococí; Jicaral Sercoba; AD Rosario; COFUTPA Palmares.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-019: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-020 — Dados nacionais: Egito

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 40 clubes e 1111 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/egito.json; data/identity/egito.json; data/history/egito.json; docs/entregas/DAT-020.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- premier_league: 20 clubes; temporada informada: 2026/27.
- second_division_a: 20 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- premier_league — lote 1: Al Ahly; Zamalek; Pyramids FC; Al Masry; Ittihad Alexandria; El Qanah; Ceramica Cleopatra; Petrojet; Modern Sport; National Bank of Egypt; Asyut Petroleum; Smouha; Tala'ea El Gaish; Wadi Degla; Ghazl El Mahalla; ZED FC; El Gouna; El Mokawloon; ENPPI; Abou Qir Fertilizers.
- second_division_a — lote 1: Delta United; Haras El Hodood; FC Masar; Kahrabaa Ismailia; Tersana; Pharco; La Viena FC; Al Nasr Cairo; Baladiyat El Mahalla; Dayrout SC; Tanta SC; El Dakhleya; Team FC Cairo; El Entag El Harby; El Mansoura; Proxy SC; Maleyet Kafr El Zayat; WE SC; El Sekka El Hadid; Ismaily.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-020: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-021 — Dados nacionais: Emirados Árabes Unidos

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 29 clubes e 976 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/emirados-arabes-unidos.json; data/identity/emirados-arabes-unidos.json; data/history/emirados-arabes-unidos.json; docs/entregas/DAT-021.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- uae_pro_league: 14 clubes; temporada informada: 2026/27.
- uae_first_division_league: 15 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- uae_pro_league — lote 1: Al Ain; Al Jazira; Al Wasl; Al Wahda; Shabab Al Ahli; Sharjah; Al Nasr; Ajman; Khor Fakkan; United FC; Kalba; Al Dhafra; Baniyas; Hatta.
- uae_first_division_league — lote 1: Emirates Club; Al Arabi; Dibba Al Hisn; Al Orooba; Al Bataeh; Dibba Al Fujairah; Forte Virtus; Palm City FC; Al Ittifaq; Al Jazira Al Hamra; Al Hamriyah; Al Dhaid; Gulf United; Dubai City; Fujairah FC.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-021: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-022 — Dados nacionais: Estados Unidos

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 55 clubes e 1602 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/estados-unidos.json; data/identity/estados-unidos.json; data/history/estados-unidos.json; docs/entregas/DAT-022.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- mls: 30 clubes; temporada informada: 2026.
- usl_championship: 25 clubes; temporada informada: 2027.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- mls — lote 1: Atlanta United FC; Austin FC; CF Montréal; Charlotte FC; Chicago Fire FC; Colorado Rapids; Columbus Crew; D.C. United; FC Cincinnati; FC Dallas; Houston Dynamo FC; Inter Miami CF; LA Galaxy; LAFC; Minnesota United FC; Nashville SC; New England Revolution; New York City FC; Orlando City SC; Philadelphia Union; Portland Timbers; Real Salt Lake; Red Bull New York; San Diego FC; San Jose Earthquakes; Seattle Sounders FC; Sporting Kansas City; St. Louis CITY SC; Toronto FC; Vancouver Whitecaps.
- usl_championship — lote 1: Birmingham Legion FC; Charleston Battery; Colorado Springs Switchbacks FC; Detroit City FC; El Paso Locomotive FC; FC Tulsa; Hartford Athletic; Indy Eleven; Las Vegas Lights FC; Lexington SC; Loudoun United FC; Louisville City FC; Miami FC; Monterey Bay FC; New Mexico United; Orange County SC; Phoenix Rising FC; Pittsburgh Riverhounds SC; Rhode Island FC; Sacramento Republic FC; San Antonio FC; Sporting JAX; Tampa Bay Rowdies; Athletic Club Boise; Atlético Dallas.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-022: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-023 — Dados nacionais: Filipinas

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 1 divisões/grupos, 10 clubes e 270 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/filipinas.json; data/identity/filipinas.json; data/history/filipinas.json; docs/entregas/DAT-023.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- philippines_football_league: 10 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- philippines_football_league — lote 1: Manila Digger FC; Kaya FC-Iloilo; Aguilas-UMak FC; Maharlika FC; Dynamic Herb Cebu FC; Mendiola FC 1991; Stallion Laguna FC; Azkals Development Club; Tuloy FC; Philippine Army FC.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-023: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-024 — Dados nacionais: País de Gales

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 1 divisões/grupos, 16 clubes e 390 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/pais-de-gales.json; data/identity/pais-de-gales.json; data/history/pais-de-gales.json; docs/entregas/DAT-024.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- cymru_premier: 16 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- cymru_premier — lote 1: Airbus UK Broughton; Ammanford; Barry Town United; Briton Ferry Llansawel; Caernarfon Town; Cambrian United; Cardiff Met; Colwyn Bay; Connah's Quay Nomads; Flint Town United; Haverfordwest County; Holywell Town; Llandudno; Penybont; The New Saints; Trefelin BGC.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-024: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-025 — Dados nacionais: Gana

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 1 divisões/grupos, 18 clubes e 669 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/gana.json; data/identity/gana.json; data/history/gana.json; docs/entregas/DAT-025.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- premier_league: 18 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- premier_league — lote 1: Aduana Stars; Asante Kotoko; Basake Holy Stars; Bechem United; Berekum Chelsea; Bibiani Gold Stars; Debibi United; Dreams FC; FC AshantiGold 04; Heart of Lions; Hearts of Oak; Karela United; Medeama SC; Port City FC; Samartex FC; Swedru All Blacks; Vision FC; Young Apostles.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-025: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-026 — Dados nacionais: Índia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 23 clubes e 571 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/india.json; data/identity/india.json; data/history/india.json; docs/entregas/DAT-026.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- indian_super_league: 13 clubes; temporada informada: 2026/27.
- indian_football_league: 10 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- indian_super_league — lote 1: Bengaluru FC; Chennaiyin FC; Churchill Brothers FC; East Bengal FC; FC Goa; Inter Kashi FC; Kerala Blasters FC; Mohun Bagan Super Giant; Mumbai City FC; NorthEast United FC; Odisha FC; Punjab FC; Sporting Club Delhi.
- indian_football_league — lote 1: Chanmari FC; Dempo SC; FC Bengaluru United; Gokulam Kerala FC; Nagaland United SC; Rajasthan United FC; Real Kashmir FC; Samaleswari Sporting; Shillong Lajong FC; Sreenidi Deccan FC.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-026: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-027 — Dados nacionais: Indonésia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 38 clubes e 969 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/indonesia.json; data/identity/indonesia.json; data/history/indonesia.json; docs/entregas/DAT-027.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- super_league: 18 clubes; temporada informada: 2026/27.
- championship: 20 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- super_league — lote 1: Arema FC; Bali United; Bhayangkara Lampung FC; Borneo FC Samarinda; Dewa United Banten FC; Garudayaksa FC; Isenmulang Kalteng FC; Java United FC; Madura United; Persebaya Surabaya; Persib Bandung; Persija Jakarta; Persijap Jepara; Persik Kediri; Persita Tangerang; PSIM Yogyakarta; PSM Makassar; PSS Sleman.
- championship — lote 1: Adhyaksa FC Bekasi; Barito Putera; De Red FC; Deltras FC; Kendal Tornado FC; Persela Lamongan; Persiba Balikpapan; Persikad Depok; Persiku Kudus; Persipura Jayapura; Persiraja Banda Aceh; Persis Solo; PSBS Biak; PSGC Ciamis; PSIS Semarang; PSMS Medan; PSPS Pekanbaru; RANS Nusantara FC; Semen Padang FC; Sumsel United.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-027: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-028 — Dados nacionais: Inglaterra

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 7 divisões/grupos, 164 clubes e 4163 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/inglaterra.json; data/identity/inglaterra.json; data/history/inglaterra.json; docs/entregas/DAT-028.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- premier_league: 20 clubes; temporada informada: 2026/27.
- championship: 24 clubes; temporada informada: 2026/27.
- league_one: 24 clubes; temporada informada: 2026/27.
- league_two: 24 clubes; temporada informada: 2026/27.
- national_league: 24 clubes; temporada informada: 2026/27.
- sexta_divisao/national_league_north: 24 clubes; temporada informada: 2026/27.
- sexta_divisao/national_league_south: 24 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- premier_league — lote 1: AFC Bournemouth; Arsenal; Aston Villa; Brentford; Brighton & Hove Albion; Chelsea; Coventry City; Crystal Palace; Everton; Fulham; Hull City; Ipswich Town; Leeds United; Liverpool; Manchester City; Manchester United; Newcastle United; Nottingham Forest; Sunderland; Tottenham Hotspur.
- championship — lote 1: Birmingham City; Blackburn Rovers; Bolton Wanderers; Bristol City; Burnley; Cardiff City; Charlton Athletic; Derby County; Lincoln City; Middlesbrough; Millwall; Norwich City; Portsmouth; Preston North End; Queens Park Rangers; Sheffield United; Southampton; Stoke City; Swansea City; Watford; West Bromwich Albion; West Ham United; Wolverhampton Wanderers; Wrexham.
- league_one — lote 1: AFC Wimbledon; Barnsley; Blackpool; Bradford City; Bromley; Burton Albion; Cambridge United; Doncaster Rovers; Huddersfield Town; Leicester City; Leyton Orient; Luton Town; Mansfield Town; Milton Keynes Dons; Notts County; Oxford United; Peterborough United; Plymouth Argyle; Reading; Sheffield Wednesday; Stevenage; Stockport County; Wigan Athletic; Wycombe Wanderers.
- league_two — lote 1: Accrington Stanley; Bristol Rovers; Cheltenham Town; Chesterfield; Colchester United; Crawley Town; Crewe Alexandra; Exeter City; Fleetwood Town; Gillingham; Grimsby Town; Newport County; Northampton Town; Oldham Athletic; Port Vale; Rotherham United; Salford City; Shrewsbury Town; Swindon Town; Tranmere Rovers; Walsall; Barnet; Rochdale; York City.
- national_league — lote 1: AFC Fylde; AFC Hornchurch; Aldershot Town; Altrincham; Barrow; Boreham Wood; Boston United; Carlisle United; Eastleigh; FC Halifax Town; Forest Green Rovers; Gateshead; Harrogate Town; Hartlepool United; Kidderminster Harriers; Scunthorpe United; Solihull Moors; Southend United; Sutton United; Tamworth; Wealdstone; Woking; Worthing; Yeovil Town.
- sexta_divisao/national_league_north — lote 1: AFC Telford United; Bedford Town; Brackley Town; Buxton; Chester; Chorley; Darlington; Harborough Town; Hebburn Town; Hednesford Town; Hereford; King's Lynn Town; Macclesfield; Marine; Merthyr Town; Morecambe; Oxford City; Radcliffe; Scarborough Athletic; South Shields; Southport; Spalding United; Spennymoor Town; Worksop Town.
- sexta_divisao/national_league_south — lote 1: AFC Totton; Billericay Town; Braintree Town; Chelmsford City; Chesham United; Dagenham & Redbridge; Dorking Wanderers; Dover Athletic; Ebbsfleet United; Farnborough; Farnham Town; Folkestone Invicta; Hampton & Richmond Borough; Hemel Hempstead Town; Horsham; Maidenhead United; Maidstone United; Salisbury; Slough Town; Tonbridge Angels; Torquay United; Truro City; Walton & Hersham; Weston-Super-Mare.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-028: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-029 — Dados nacionais: Irã

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 34 clubes e 866 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/ira.json; data/identity/ira.json; data/history/ira.json; docs/entregas/DAT-029.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- persian_gulf_pro_league: 18 clubes; temporada informada: 2026/27.
- azadegan_league: 16 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- persian_gulf_pro_league — lote 1: Aluminium Arak FC; Chadormalou Ardakan SC; Esteghlal FC; Esteghlal Khuzestan; Fajr Sepasi; Foolad FC; Gol Gohar Sirjan; Kheybar Khorramabad; Malavan Bandar Anzali; Mes Shahr-e Babak; Nassaji Mazandaran; Paykan FC; Persepolis FC; Sanat Naft Abadan; Sepahan FC; Shams Azar Qazvin; Tractor FC; Zob Ahan.
- azadegan_league — lote 1: Ario Eslamshahr; Be'sat Kermanshah; Fard Alborz; Foolad Novin Khuzestan; Havadar SC; Kara Gostar Shabestar; Mes Kerman; Mes Rafsanjan; Naft Gachsaran; Naft Masjed Soleyman; Niroye Zamini; Palayesh Naft Bandar Abbas; Pars Jonoubi Jam; Qeshm Island CSC; Saipa FC; Shahin Bandar Ameri.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-029: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-030 — Dados nacionais: Iraque

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 40 clubes e 894 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/iraque.json; data/identity/iraque.json; data/history/iraque.json; docs/entregas/DAT-030.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- iraq_stars_league: 20 clubes; temporada informada: 2026/27.
- iraqi_premier_division_league: 20 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- iraq_stars_league — lote 1: Al-Quwa Al-Jawiya; Al-Zawraa; Al-Shorta; Al-Talaba; Duhok; Mosul; Zakho; Erbil; Newroz; Ghaz Al-Shamal SC; Al-Gharraf; Al-Mina'a; Naft Maysan; Al-Karma; Al-Kahrabaa; Karbala; Al-Jolan; Al-Naft; Al-Karkh; Diyala.
- iraqi_premier_division_league — lote 1: Al-Etisalat; Al-Fahad; Al-Hashd Al-Shaabi; Al-Hudood; Al-Hussein; Al-Jaish; Al-Kadhimiya; Al-Najaf; Al-Nasiriya; Al-Qasim; Al-Ramadi; Al-Shatra; Amanat Baghdad; Masafi Al-Junoob; Masafi Al-Shamal; Masafi Al-Wasat; Maysan; Naft Al-Basra; Naft Al-Wasat; Peshmerga Sulaymaniya.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-030: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-031 — Dados nacionais: Itália

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 5 divisões/grupos, 100 clubes e 3119 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/italia.json; data/identity/italia.json; data/history/italia.json; docs/entregas/DAT-031.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- serie_a: 20 clubes; temporada informada: 2026/27.
- serie_b: 20 clubes; temporada informada: 2026/27.
- serie_c/girone_a: 20 clubes; temporada informada: 2026/27.
- serie_c/girone_b: 20 clubes; temporada informada: 2026/27.
- serie_c/girone_c: 20 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- serie_a — lote 1: Atalanta; Bologna; Cagliari; Como; Fiorentina; Frosinone; Genoa; Inter; Juventus; Lazio; Lecce; Milan; Monza; Napoli; Parma; Roma; Sassuolo; Torino; Udinese; Venezia.
- serie_b — lote 1: Arezzo; Ascoli; Avellino; Benevento; Carrarese; Catanzaro; Cesena; Cremonese; Empoli; Hellas Verona; Juve Stabia; Mantova; Modena; Padova; Palermo; Pisa; Sampdoria; Südtirol; Vicenza; Virtus Entella.
- serie_c/girone_a — lote 1: AlbinoLeffe; Alcione Milano; Arzignano Valchiampo; Carpi; Cittadella; Desenzano; Dolomiti Bellunesi; Folgore Caratese; Giana Erminio; Juventus Next Gen; Lecco; Lumezzane; Novara; Ospitaletto Franciacorta; Pergolettese; Pro Vercelli; Renate; Trento; Treviso; Union Brescia.
- serie_c/girone_b — lote 1: Atalanta U23; Campobasso; Forlì; Grosseto; Gubbio; Guidonia Montecelio; Latina; Livorno; Ostiamare; Perugia; Pescara; Pianese; Pineto; Ravenna; Reggiana; Sambenedettese; Spezia; Torres; Vado; Vis Pesaro.
- serie_c/girone_c — lote 1: Altamura; Audace Cerignola; Bari; Barletta; Casarano; Casertana; Catania; Cavese; Cosenza; Crotone; Foggia; Giugliano; Inter U23; Monopoli; Picerno; Potenza; Salernitana; Savoia; Scafatese; Sorrento.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-031: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-032 — Dados nacionais: Japão

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 40 clubes e 998 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/japao.json; data/identity/japao.json; data/history/japao.json; docs/entregas/DAT-032.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- j1_league: 20 clubes; temporada informada: 2026/27.
- j2_league: 20 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- j1_league — lote 1: Kashima Antlers; Mito Hollyhock; Urawa Red Diamonds; JEF United Chiba; Kashiwa Reysol; FC Tokyo; Tokyo Verdy; Machida Zelvia; Kawasaki Frontale; Yokohama F. Marinos; Shimizu S-Pulse; Nagoya Grampus; Kyoto Sanga; Gamba Osaka; Cerezo Osaka; Vissel Kobe; Fagiano Okayama; Sanfrecce Hiroshima; Avispa Fukuoka; V-Varen Nagasaki.
- j2_league — lote 1: Hokkaido Consadole Sapporo; Vanraure Hachinohe; Vegalta Sendai; Blaublitz Akita; Montedio Yamagata; Iwaki FC; Tochigi City; RB Omiya Ardija; Yokohama FC; Shonan Bellmare; Ventforet Kofu; Albirex Niigata; Kataller Toyama; Jubilo Iwata; Fujieda MYFC; Tokushima Vortis; FC Imabari; Sagan Tosu; Oita Trinita; Tegevajaro Miyazaki.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-032: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-033 — Dados nacionais: Jordânia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 22 clubes e 551 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/jordania.json; data/identity/jordania.json; data/history/jordania.json; docs/entregas/DAT-033.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- jordanian_pro_league: 10 clubes; temporada informada: 2026/27.
- jordanian_first_division_league: 12 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- jordanian_pro_league — lote 1: Al-Faisaly SC; Al-Hussein Irbid; Al-Wehdat SC; Al-Ramtha SC; Al-Jazeera SC; Al-Salt SC; Al-Baqa'a SC; Al-Arabi Irbid; Doqara SC; Shabab Al-Ordon SC.
- jordanian_first_division_league — lote 1: Jerash SC; Al-Yarmouk SC; Amman FC; Ittihad Al-Ramtha SC; Sahl Horan SC; Al-Sarhan SC; Ma'an SC; Al-Hashemiya SC; Al-Sareeh SC; Al-Ahli Amman; Hay Al-Amir Hassan; Shabab Al-Aqaba SC.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-033: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-034 — Dados nacionais: Kuwait

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 19 clubes e 461 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/kuwait.json; data/identity/kuwait.json; data/history/kuwait.json; docs/entregas/DAT-034.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- kuwaiti_premier_league: 12 clubes; temporada informada: 2026/27.
- kuwaiti_division_one: 7 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- kuwaiti_premier_league — lote 1: Kuwait SC; Al-Arabi SC; Qadsia SC; Kazma SC; Al Fahaheel SC; Al Jahra SC; Al Nasr SC; Al Sahel SC; Sulaibikhat SC; Al Salmiya SC; Al Shabab SC; Al Tadamon SC.
- kuwaiti_division_one — lote 1: Burgan SC; Ittihad Al-Shorta SC; Al-Jazeera FC; Khaitan SC; Al-Shamiya FC; Sporty FC; Al-Yarmouk SC.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-034: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-035 — Dados nacionais: Líbano

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 24 clubes e 561 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/libano.json; data/identity/libano.json; data/history/libano.json; docs/entregas/DAT-035.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- lebanese_premier_league: 12 clubes; temporada informada: 2026/27.
- lebanese_second_division: 12 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- lebanese_premier_league — lote 1: Al Ansar FC; Nejmeh SC; Al Ahed FC; Jwaya SC; Safa SC; Sagesse SC; Shabab Al Sahel FC; Al Riyadi Al Abbasiyah; Tadamon Sour SC; Al Mabarra Club; Akhaa Ahli Aley FC; AC Tripoli.
- lebanese_second_division — lote 1: Racing Club Beirut; Bourj FC; Al Rissala SC Toura; Ghad Al Afdal Club; Hilal Al Nasr Club; Salam Zgharta FC; Al Ittihad Haret Al Naameh; Al Irshad SC Chhim; Al Ijtimaii SC; Al Ahly Nabatieh; Chabab Ghazieh SC; Shabab Baalbek SC.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-035: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-036 — Dados nacionais: Lituânia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 26 clubes e 579 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/lituania.json; data/identity/lituania.json; data/history/lituania.json; docs/entregas/DAT-036.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- a_lyga: 10 clubes; temporada informada: 2027.
- i_lyga: 16 clubes; temporada informada: 2027.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- a_lyga — lote 1: FA Šiauliai; FC Džiugas Telšiai; FC Hegelmann; FK Babrungas; FK Banga Gargždai; FK Kauno Žalgiris; FK Panevėžys; FK Sūduva; FK TransINVEST; FK Žalgiris Vilnius.
- i_lyga — lote 1: DFK Dainava; FC Hegelmann B; FC Neptūnas; FK Atmosfera; FK Be1; FK Garliava; FK Jonava; FK Kauno Žalgiris B; FK Minija; FK Nevėžis; FK Sūduva B; FK Tauras; FK TransINVEST B; FK Žalgiris B; Vilniaus BFA; Vilnius Football Academy.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-036: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-037 — Dados nacionais: Costa do Marfim

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 44 clubes e 857 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/costa-do-marfim.json; data/identity/costa-do-marfim.json; data/history/costa-do-marfim.json; docs/entregas/DAT-037.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- ligue_1: 16 clubes; temporada informada: 2026/27.
- ligue_2: 28 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- ligue_1 — lote 1: AFAD Plateau; ASEC Mimosas; Olympique FC Adiaké; Bouaké FC; ES Agboville; Inova SCA; CO Korhogo; FC Mouna; SO Armée; SOL FC; FC San Pedro; Stade d'Abidjan; Stella Club d'Adjamé; US Tchologo; Yamoussoukro FC; Zoman FC.
- ligue_2 — lote 1: FC OSA Abobo; AS Athletic Adjamé; Leader Foot Académie; AS Denguélé; Africa Sports d'Abidjan; SC Gagnoa; AS Tanda; AS Divo; CO Bouaflé; Leader SC Marcory; JAC Angré; Lanfiara Sport Attécoubé; Sirocco FC San Pedro; Don Koff FC Attiégouakro; Racing Club d'Abidjan; JAC Zuénoula; Siguilolo FC Odienné; ES Bingerville; Séwé Sport de San Pedro; Williamsville AC; Issia Wazi; LYS Sassandra; AGIR FC Guibéroua; Atlantis FC Dimbokro; 2 Plateaux FC; ES Issia; Renaissance FC Aboisso; Nour FC San Pedro.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-037: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-038 — Dados nacionais: Marrocos

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 32 clubes e 890 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/marrocos.json; data/identity/marrocos.json; data/history/marrocos.json; docs/entregas/DAT-038.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- botola_pro: 16 clubes; temporada informada: 2026/27.
- botola_pro_2: 16 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- botola_pro — lote 1: AS FAR Rabat; CODM Meknès; Difaâ El Jadida; FUS Rabat; Hassania Agadir; Ittihad Tanger; Kawkab Marrakech; Maghreb Fès; Moghreb Tétouan; Raja Casablanca; Renaissance Zemamra; RS Berkane; US Amal Tiznit; Union Touarga; Widad Témara; Wydad Casablanca.
- botola_pro_2 — lote 1: Chabab Atlas Khénifra; Chabab Ben Guerir; Ittihad Zemmouri Khémisset; JS Massira; JS Soualem; Kénitra AC; Mouloudia Oujda; Olympique Khouribga; Olympique Safi; Olympique Dcheira; Stade Marocain; SC Chabab Mohammédia; US Boujaâd; USM Oujda; US Yacoub El Mansour; Wydad Fès.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-038: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-039 — Dados nacionais: Nigéria

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 54 clubes e 1350 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/nigeria.json; data/identity/nigeria.json; data/history/nigeria.json; docs/entregas/DAT-039.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- nigeria_premier_football_league: 20 clubes; temporada informada: 2026/27.
- nigeria_national_league: 34 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- nigeria_premier_football_league — lote 1: Abia Warriors; Barau FC; Bendel Insurance; Doma United; Enugu Rangers; Enyimba; Ikorodu City; Inter Lagos; Kano Pillars; Katsina United; Kun Khalifat FC; Kwara United; Nasarawa United; Niger Tornadoes; Plateau United; Ranchers Bees; Rivers United; Shooting Stars; Sporting Lagos; Warri Wolves.
- nigeria_national_league — lote 1: Calabar Rovers; Sunshine Stars; Remo Stars; Heartland; Crown FC; Godswill Akpabio FC; Eko United; Edel FC; Stormers SC; Akwa United; Abakaliki FC; Bayelsa United; Beyond Limits; Ekiti United; Dokkal Khairu; Abia Comets; Akubudike FC; Smart City; Adamawa United; Neurospark FC; FC Basira; Kebbi United; El-Kanemi Warriors; Gombe United; Jigawa Golden Stars; Daurama FA; ABS FC; Kada Warriors; Bichi First; Sokoto United; Lobi Stars; Wikki Tourists; Yobe Desert Stars; Mighty Jets.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-039: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-040 — Dados nacionais: Arábia Saudita

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 36 clubes e 1084 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/arabia-saudita.json; data/identity/arabia-saudita.json; data/history/arabia-saudita.json; docs/entregas/DAT-040.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- saudi_pro_league: 18 clubes; temporada informada: 2026/27.
- yelo_league: 18 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- saudi_pro_league — lote 1: Al-Hilal; Al-Qadsiah; Al-Ahli; Al-Nassr; Al-Ittihad; Al-Diriyah; NEOM; Al-Ettifaq; Al-Shabab; Al-Fateh; Al-Kholood; Al-Khaleej; Al-Taawoun; Al-Fayha; Al-Hazem; Abha; Al-Riyadh; Al-Faisaly.
- yelo_league — lote 1: Al-Jabalain; Al-Ula; Damac; Al-Najma; Al-Tai; Al-Adalah; Al-Zulfi; Al-Akhdoud; Al-Orobah; Al-Saqer; Al-Bukayriyah; Al-Raed; Al-Wehda; Al-Jandal; Al-Anwar; Jeddah; Al-Jeel; Hajer.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-040: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-041 — Dados nacionais: Senegal

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 1 divisões/grupos, 16 clubes e 400 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/senegal.json; data/identity/senegal.json; data/history/senegal.json; docs/entregas/DAT-041.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- ligue_1: 16 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- ligue_1 — lote 1: AJEL Rufisque; Teungueth FC; Génération Foot; US Gorée; Wally Daan FC; US Ouakam; ASC Jaraaf; Casa Sports; AS Pikine; Stade de Mbour; ASC HLM Dakar; AS Dakar Sacré-Cœur; Guédiawaye FC; ASC La Linguère; Diambars FC; Essamaye FC.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-041: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-042 — Dados nacionais: Sérvia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 30 clubes e 900 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/servia.json; data/identity/servia.json; data/history/servia.json; docs/entregas/DAT-042.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- superliga: 14 clubes; temporada informada: 2026/27.
- prva_liga: 16 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- superliga — lote 1: Crvena Zvezda; Čukarički; IMT Beograd; Mačva Šabac; Mladost Lučani; Novi Pazar; OFK Beograd; Partizan; Radnički 1923; Radnički Niš; Radnik Surdulica; Vojvodina; Zemun; Železničar Pančevo.
- prva_liga — lote 1: Bor 1919; Borac 1926 Čačak; Dubočica Leskovac; Javor-Matis Ivanjica; Jedinstvo Ub; Loznica; Metalac Gornji Milanovac; Napredak Kruševac; OFK Vršac; Proleter 023 Zrenjanin; RFK Grafičar; Smederevo 1924; Spartak Subotica; Teleoptik Zemun; TSC Bačka Topola; Voždovac.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-042: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-043 — Dados nacionais: Síria

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 51 clubes e 1024 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/siria.json; data/identity/siria.json; data/history/siria.json; docs/entregas/DAT-043.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- syrian_premier_league: 14 clubes; temporada informada: 2026/27.
- syrian_first_division: 37 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- syrian_premier_league — lote 1: Damascus Al-Ahli Club; Al-Fotuwa SC; Homs Al Fidaa SC; Al-Hurriya SC; Hutteen SC; Al-Ittihad Ahli of Aleppo SC; Al-Jaish SC; Al-Karamah SC; Nawair SC; Qamishli Sport; Al-Shorta SC; Al-Taliya SC; Tishreen SC; Al-Wahda SC.
- syrian_first_division — lote 1: Al-Assi; Al-Kiswa; Al-Shabab Raqqa; Al-Shorta Hama; Shortet Tartus; Al-Shouleh SC; Muadamiyat Al-Sham; Douma SC; Jasim SC; Khaled Ibn Al Waleed; Al-Rowad; Al-Sahel SC; Shortat Deir Ez-Zor; Al-Muhafaza SC; Al-Nabek SC; Al-Nairab; Omaya SC; Sabikhan; Taftanaz; Jabal Al-Zawiya; Al-Jaish Aleppo; Al-Jihad SC; Khattab SC; Murek SC; Shorta Aleppo; Afrin SC; Khan Shaykhun SC; Mayadin SC; Al-Nasr SC; Al-Nidal SC; Al-Salamiyeh SC; Abu Hardoub; Binnish SC; Jableh SC; Ommal Hama; Saraqib SC; Al-Yaqdhah.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-043: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-044 — Dados nacionais: Suécia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 32 clubes e 824 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/suecia.json; data/identity/suecia.json; data/history/suecia.json; docs/entregas/DAT-044.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- allsvenskan: 16 clubes; temporada informada: 2027.
- superettan: 16 clubes; temporada informada: 2027.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- allsvenskan — lote 1: AIK; BK Häcken; Djurgårdens IF; Falkenbergs FF; GAIS; Hammarby IF; IF Brommapojkarna; IF Elfsborg; IFK Göteborg; IFK Norrköping; IK Sirius; Kalmar FF; Malmö FF; Mjällby AIF; Västerås SK; Örgryte IS.
- superettan — lote 1: Degerfors IF; FC Stockholm Internazionale; Halmstads BK; Helsingborgs IF; IFK Värnamo; IK Oddevold; Landskrona BoIS; Ljungskile SK; Nordic United FC; Norrby IF; Sandvikens IF; Trelleborgs FF; Varbergs BoIS; Örebro SK; Östers IF; Östersunds FK.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-044: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-045 — Dados nacionais: Suíça

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 22 clubes e 612 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/suica.json; data/identity/suica.json; data/history/suica.json; docs/entregas/DAT-045.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- super_league: 12 clubes; temporada informada: 2026/27.
- challenge_league: 10 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- super_league — lote 1: BSC Young Boys; FC Basel; FC Lausanne-Sport; FC Lugano; FC Luzern; FC Sion; FC St. Gallen; FC Thun; FC Vaduz; FC Zürich; Grasshopper Club Zürich; Servette FC.
- challenge_league — lote 1: FC Aarau; FC Rapperswil-Jona; FC Stade Lausanne-Ouchy; FC Stade Nyonnais; FC Wil 1900; FC Winterthur; Neuchâtel Xamax; SC Kriens; Yverdon-Sport FC; Étoile Carouge FC.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-045: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-046 — Dados nacionais: África do Sul

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 32 clubes e 745 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/africa-do-sul.json; data/identity/africa-do-sul.json; data/history/africa-do-sul.json; docs/entregas/DAT-046.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- betway_premiership: 16 clubes; temporada informada: 2026/27.
- motsepe_foundation_championship: 16 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- betway_premiership — lote 1: AmaZulu FC; Chippa United; Durban City FC; Kaizer Chiefs; Kruger United; Lamontville Golden Arrows; Mamelodi Sundowns; Marumo Gallants; Milford FC; Orlando Pirates; Polokwane City; Richards Bay FC; Sekhukhune United; Siwelele FC; Stellenbosch FC; TS Galaxy.
- motsepe_foundation_championship — lote 1: Cape Town City; Gomora United; Highbury FC; Hope FC; Hungry Lions; Leicesterford City; Lerumo Lions; Magesi FC; Midlands Wanderers; NWU Soccer Institute; Orbit College; Real Native FC; The Bees FC; University of Pretoria; Upington City; Venda FC.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-046: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-047 — Dados nacionais: Coreia do Sul

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 29 clubes e 1015 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/coreia-do-sul.json; data/identity/coreia-do-sul.json; data/history/coreia-do-sul.json; docs/entregas/DAT-047.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- k_league_1: 12 clubes; temporada informada: 2026.
- k_league_2: 17 clubes; temporada informada: 2026.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- k_league_1 — lote 1: FC Seoul; Ulsan HD FC; Jeonbuk Hyundai Motors; Pohang Steelers; Gangwon FC; Daejeon Hana Citizen; FC Anyang; Bucheon FC 1995; Gwangju FC; Incheon United; Jeju SK FC; Gimcheon Sangmu.
- k_league_2 — lote 1: Seoul E-Land; Busan IPark; Hwaseong FC; Chungnam Asan; Gimpo FC; Seongnam FC; Gyeongnam FC; Paju Frontier FC; Cheonan City FC; Chungbuk Cheongju FC; Yongin FC; Ansan Greeners; Jeonnam Dragons; Gimhae FC 2008; Suwon Samsung Bluewings; Suwon FC; Daegu FC.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-047: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-048 — Dados nacionais: Tailândia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 34 clubes e 706 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/tailandia.json; data/identity/tailandia.json; data/history/tailandia.json; docs/entregas/DAT-048.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- thai_league_1: 16 clubes; temporada informada: 2026/27.
- thai_league_2: 18 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- thai_league_1 — lote 1: Ayutthaya United; Bangkok United; BG Pathum United; Buriram United; Chiangrai United; Chonburi FC; Lamphun Warriors; Pattani FC; Port FC; PT Prachuap FC; Rasisalai United; Ratchaburi FC; Rayong FC; Sisaket United; Sukhothai FC; Uthai Thani FC.
- thai_league_2 — lote 1: Chainat Hornbill FC; Chanthaburi FC; Chiangmai United; Kanchanaburi Power FC; Kasetsart FC; Khon Kaen United; Mahasarakham SBT FC; Muang Loei United; Muangthong United; Nakhon Pathom United; Nakhon Ratchasima Mazda FC; Nongbua Pitchaya FC; Pattaya United; Phrae United; Police Tero FC; PT Satun FC; Songkhla FC; Uttaradit FC.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-048: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-049 — Dados nacionais: Tunísia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 44 clubes e 1100 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/tunisia.json; data/identity/tunisia.json; data/history/tunisia.json; docs/entregas/DAT-049.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- ligue_1: 16 clubes; temporada informada: 2026/27.
- ligue_2: 28 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- ligue_1 — lote 1: Espérance de Tunis; Club Africain; CS Sfaxien; Étoile du Sahel; Stade Tunisien; US Monastir; CA Bizertin; ES Zarzis; AS Marsa; ES Métlaoui; US Ben Guerdane; Olympique Béja; CS Hammam-Lif; JS El Omrane; ES Hammam Sousse; PS Sakiet Eddaïer.
- ligue_2 — lote 1: AS Soliman; AS Gabés; US Tataouine; Sfax Railways Sports; SC Ben Arous; OC Kerkennah; CS Chebba; CS Msaken; BS Bouhajla; Mégrine Sport; EM Mahdia; AS Agareb; ES Beni Khalled; Stade Soussien; JS Kairouanaise; Stade Gabésien; AS Kasserine; Jendouba Sport; CS Korba; ES Bouchemma; EGS Gafsa; US Ksour Essef; AS Ariana; CS Redaief; Kalaa Sport; SC Moknine; Olympique du Kef; CO Médenine.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-049: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-050 — Dados nacionais: Turquia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 38 clubes e 1095 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/turquia.json; data/identity/turquia.json; data/history/turquia.json; docs/entregas/DAT-050.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- super_lig: 18 clubes; temporada informada: 2026/27.
- tff_1_lig: 20 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- super_lig — lote 1: Alanyaspor; Amedspor; Başakşehir; Beşiktaş; Erzurumspor; Eyüpspor; Fenerbahçe; Galatasaray; Gaziantep FK; Gençlerbirliği; Göztepe; Kasımpaşa; Kocaelispor; Konyaspor; Samsunspor; Trabzonspor; Çaykur Rizespor; Çorum FK.
- tff_1_lig — lote 1: Antalyaspor; Bandırmaspor; Batman Petrolspor; Bodrum FK; Boluspor; Bursaspor; Esenler Erokspor; Fatih Karagümrük; Iğdır FK; İstanbulspor; Kayserispor; Keçiörengücü; Manisa FK; Mardin 1969 Spor; Muğlaspor; Pendikspor; Sarıyer; Sivasspor; Vanspor; Ümraniyespor.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-050: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-051 — Dados nacionais: Ucrânia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 32 clubes e 857 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/ucrania.json; data/identity/ucrania.json; data/history/ucrania.json; docs/entregas/DAT-051.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- premier_liga: 16 clubes; temporada informada: 2026/27.
- persha_liga: 16 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- premier_liga — lote 1: Bukovyna Chernivtsi; Chornomorets Odesa; Dynamo Kyiv; Epitsentr Kamianets-Podilskyi; FC Kharkiv; Karpaty Lviv; Kolos Kovalivka; Kryvbas Kryvyi Rih; Kudrivka; Livyi Bereh Kyiv; LNZ Cherkasy; Obolon Kyiv; Polissya Zhytomyr; Shakhtar Donetsk; Veres Rivne; Zorya Luhansk.
- persha_liga — lote 1: Ahrobiznes Volochysk; Chernihiv; Feniks-Mariupol; Inhulets Petrove; Kolos-2 Kovalivka; Kulykiv-Bilka; Lokomotyv Kyiv; Metalist Kharkiv; Nyva Ternopil; Oleksandriya; Polissya-2 Zhytomyr; Probiy Horodenka; Prykarpattia-Blaho Ivano-Frankivsk; SC Poltava; UCSA Tarasivka; Viktoriya Sumy.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-051: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-052 — Dados nacionais: Uzbequistão

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 30 clubes e 591 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/uzbequistao.json; data/identity/uzbequistao.json; data/history/uzbequistao.json; docs/entregas/DAT-052.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- uzbekistan_super_league: 16 clubes; temporada informada: 2026.
- uzbekistan_pro_league: 14 clubes; temporada informada: 2026.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- uzbekistan_super_league — lote 1: Neftchi Fergana; Pakhtakor Tashkent; Navbahor Namangan; Nasaf Qarshi; Lokomotiv Tashkent; AGMK Olmaliq; Bukhara; Qizilqum Zarafshon; Dinamo Samarqand; Sogdiana Jizzakh; Andijon; Surkhon Termez; Khorazm Urgench; Bunyodkor Tashkent; Kokand 1912; Mash'al Muborak.
- uzbekistan_pro_league — lote 1: Shurtan Guzar; Metallurg Bekabad; FarDU Fergana; Olympic MobiUz; Kattakurgan; Gazalkent; Lochin Qarshi; Respublika FA; Jayxun Nukus; Yaypan; BuxDU Bukhara; Aral Nukus; Pakhtakor II; Qiziriq FC.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-052: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-053 — Dados nacionais: Cazaquistão

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 30 clubes e 677 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/cazaquistao.json; data/identity/cazaquistao.json; data/history/cazaquistao.json; docs/entregas/DAT-053.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- Kazakhstan Premier League: 16 clubes; temporada informada: 2026.
- Kazakhstan First Division (Pervaya Liga): 14 clubes; temporada informada: 2026.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- Kazakhstan Premier League — lote 1: FC Ordabasy; FC Kairat; FC Astana; FC Okzhetpes; FC Aktobe; FC Elimai Semey; FC Tobol Kostanay; FC Zhenis Astana; FC Ulytau Zhezkazgan; FC Kyzylzhar Petropavl; FC Kaspiy Aktau; FC Irtysh Pavlodar; FC Atyrau; FC Altai Oskemen; FC Zhetysu Taldykorgan; FC Kaisar Kyzylorda.
- Kazakhstan First Division (Pervaya Liga) — lote 1: FC Shakhter Karagandy; FC Turan Turkistan; FC Taraz; FC Khan Tengri Almaty; FC Kairat-Zhas; FC Akademiya Ontustik; FC Astana-M; FC Arys; FC Zhayik Uralsk; FC Kaspiy-M Aktau; FC Batyr Ekibastuz; FC Aktobe II; FC Tobol-M Kostanay; FC Yelimay-M Semey.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-053: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-054 — Dados nacionais: Chile

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 32 clubes e 675 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/chile.json; data/identity/chile.json; data/history/chile.json; docs/entregas/DAT-054.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- liga_de_primera: 16 clubes; temporada informada: 2026.
- liga_de_ascenso_primera_b: 16 clubes; temporada informada: 2026.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- liga_de_primera — lote 1: Audax Italiano; Cobresal; Colo-Colo; Coquimbo Unido; Deportes Concepción; Deportes La Serena; Deportes Limache; Everton; Huachipato; Ñublense; O'Higgins; Palestino; Unión La Calera; Universidad Católica; Universidad de Chile; Universidad de Concepción.
- liga_de_ascenso_primera_b — lote 1: Cobreloa; Curicó Unido; Deportes Antofagasta; Deportes Copiapó; Deportes Iquique; Deportes Puerto Montt; Deportes Recoleta; Deportes Santa Cruz; Deportes Temuco; Magallanes; Rangers; San Luis de Quillota; San Marcos de Arica; Santiago Wanderers; Unión Española; Unión San Felipe.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-054: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-055 — Dados nacionais: Chipre

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 30 clubes e 668 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/chipre.json; data/identity/chipre.json; data/history/chipre.json; docs/entregas/DAT-055.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- primeira_divisao_cypriot_first_division: 14 clubes; temporada informada: 2026/27.
- segunda_divisao_cypriot_second_division: 16 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- primeira_divisao_cypriot_first_division — lote 1: AEK Larnaca; AEL Limassol; Anorthosis Famagusta; APOEL; Apollon Limassol; Aris Limassol; Karmiotissa Polemidion; Krasava ENY Ypsonas; Nea Salamis Famagusta; Olympiakos Nicosia; Omonia 29M (ALS Omonia 29th May); Omonia Aradippou; Omonia Nicosia; Pafos FC.
- segunda_divisao_cypriot_second_division — lote 1: AEP Polemidion; Akritas Chlorakas; Anagennisi Deryneia; APEA Akrotiriou; ASIL Lysi; Ayia Napa FC; Chalkanoras Idaliou; Digenis Akritas Morphou; Doxa Katokopias; Enosis Neon Paralimni; Ermis Aradippou; Ethnikos Achnas; Iraklis Gerolakkou; MEAP Nisou; PAEEK; Spartakos Kitiou.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-055: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-056 — Dados nacionais: Colômbia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 36 clubes e 637 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/colombia.json; data/identity/colombia.json; data/history/colombia.json; docs/entregas/DAT-056.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- categoría_primera_a: 20 clubes; temporada informada: 2026.
- categoría_primera_b: 16 clubes; temporada informada: 2026.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- categoría_primera_a — lote 1: Águilas Doradas; Alianza Valledupar; América de Cali; Atlético Bucaramanga; Atlético Nacional; Boyacá Chicó; Cúcuta Deportivo; Deportes Tolima; Deportivo Cali; Deportivo Pasto; Deportivo Pereira; Fortaleza CEIF; Independiente Medellín; Internacional de Bogotá; Jaguares de Córdoba; Junior de Barranquilla; Llaneros FC; Millonarios; Once Caldas; Independiente Santa Fe.
- categoría_primera_b — lote 1: Atlético FC; Barranquilla FC; Boca Juniors de Cali; Bogotá FC; Deportes Quindío; Envigado FC; Independiente Valle del Cauca; Internacional FC de Palmira; Itagüí Leones; Orsomarso SC; Patriotas Boyacá; Real Cartagena; Real Cundinamarca; Real Santander; Tigres FC; Unión Magdalena.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-056: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-057 — Dados nacionais: Croácia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 26 clubes e 655 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/croacia.json; data/identity/croacia.json; data/history/croacia.json; docs/entregas/DAT-057.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- SuperSport HNL (1ª Divisão): 10 clubes; temporada informada: 2026/27.
- Prva NL (2ª Divisão): 16 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- SuperSport HNL (1ª Divisão) — lote 1: GNK Dinamo Zagreb; HNK Hajduk Split; NK Osijek; NK Istra 1961; NK Varaždin; HNK Rijeka; NK Slaven Belupo; NK Rudeš; NK Lokomotiva Zagreb; HNK Gorica.
- Prva NL (2ª Divisão) — lote 1: NK Mladost Ždralovi; NK Croatia Zmijavci; NK Jadran Luka Ploče; HNK Vukovar 1991; HNK Cibalia Vinkovci; NK Kustošija Zagreb; NK Sesvete; HNK Segesta Sisak; GNK Dinamo Zagreb II; NK Opatija; HNK Orijent Rijeka; NK BSK Bijelo Brdo; NK Karlovac 1919; NK Hrvace; NK Dubrava Tim Kabel; NK Dugopolje.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-057: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-058 — Dados nacionais: Dinamarca

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 24 clubes e 524 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/dinamarca.json; data/identity/dinamarca.json; data/history/dinamarca.json; docs/entregas/DAT-058.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- 3F_Superliga_1a_Divisao: 12 clubes; temporada informada: 2026/27.
- BetiniaLiga_1st_Division_2a_Divisao: 12 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- 3F_Superliga_1a_Divisao — lote 1: AGF (Aarhus Gymnastikforening); Brøndby IF; FC København (Copenhagen); FC Midtjylland; FC Nordsjælland; Viborg FF; Odense Boldklub (OB); AC Horsens; Silkeborg IF; Randers FC; Lyngby Boldklub; Sønderjyske Fodbold.
- BetiniaLiga_1st_Division_2a_Divisao — lote 1: Hvidovre IF; Vejle Boldklub; FC Fredericia; Akademisk Boldklub (AB); Aarhus Fremad; AaB (Aalborg Boldspilklub); Esbjerg fB; Hobro IK; Kolding IF; Hillerød Fodbold; HB Køge; Vendsyssel FF.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-058: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-059 — Dados nacionais: El Salvador

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 1 divisões/grupos, 12 clubes e 343 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/el-salvador.json; data/identity/el-salvador.json; data/history/el-salvador.json; docs/entregas/DAT-059.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- primera_division: 12 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- primera_division — lote 1: Águila; Isidro Metapán; Luis Ángel Firpo; Alianza; FAS; Inter Santa Tecla; Platense; Municipal Limeño; Atlético Balboa; Cacahuatique; Fuerte San Francisco; INCA Aruba.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-059: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-060 — Dados nacionais: Equador

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 28 clubes e 478 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/equador.json; data/identity/equador.json; data/history/equador.json; docs/entregas/DAT-060.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- serie_a: 16 clubes; temporada informada: 2026.
- serie_b: 12 clubes; temporada informada: 2026.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- serie_a — lote 1: Aucas; Barcelona SC; Delfín SC; Deportivo Cuenca; CS Emelec; Guayaquil City; Independiente del Valle; Leones FC; Libertad FC; LDU Quito; Macará; Manta FC; Mushuc Runa; Orense SC; Técnico Universitario; Universidad Católica.
- serie_b — lote 1: 22 de Julio FC; 9 de Octubre FC; Atlético Rojiblanco (Atlético FC); Cuenca Juniors; Cumbayá FC; El Nacional; Gualaceo SC; Independiente Juniors; Liga de Portoviejo; San Antonio FC; SD Santo Domingo; Vinotinto Ecuador.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-060: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-061 — Dados nacionais: Escócia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 22 clubes e 704 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/escocia.json; data/identity/escocia.json; data/history/escocia.json; docs/entregas/DAT-061.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- Scottish Premiership (1ª Divisão): 12 clubes; temporada informada: 2026/27.
- Scottish Championship (2ª Divisão): 10 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- Scottish Premiership (1ª Divisão) — lote 1: Aberdeen; Celtic; Dundee; Dundee United; Falkirk; Heart of Midlothian; Hibernian; Kilmarnock; Motherwell; Rangers; St Johnstone; St Mirren.
- Scottish Championship (2ª Divisão) — lote 1: Arbroath; Ayr United; Dunfermline Athletic; Greenock Morton; Inverness Caledonian Thistle; Livingston; Partick Thistle; Queen's Park; Raith Rovers; Stenhousemuir.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-061: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-062 — Dados nacionais: Eslováquia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 28 clubes e 759 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/eslovaquia.json; data/identity/eslovaquia.json; data/history/eslovaquia.json; docs/entregas/DAT-062.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- Niké liga (1ª Divisão): 12 clubes; temporada informada: 2026/27.
- MONACObet liga (2ª Divisão): 16 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- Niké liga (1ª Divisão) — lote 1: FC DAC 1904 Dunajská Streda; ŠK Slovan Bratislava; MŠK Žilina; FC Spartak Trnava; FK Železiarne Podbrezová; FC Košice; MFK Dukla Banská Bystrica; MFK Zemplín Michalovce; KFC Komárno; MFK Skalica; MFK Ružomberok; FK AS Trenčín.
- MONACObet liga (2ª Divisão) — lote 1: FC ŠTK 1914 Šamorín; FC Petržalka; MŠK Považská Bystrica; 1. FC Tatran Prešov; FK Inter Bratislava; FK Pohronie; FC Slovan Galanta; MFK Tatran Liptovský Mikuláš; ŠK Slovan Bratislava B; MŠK Žilina B; OFK Baník Lehota pod Vtáčnikom; OFK Dynamo Malženice; FC ViOn Zlaté Moravce - Vráble; FK Humenné; MFK Zvolen; MFK Bytča.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-062: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-063 — Dados nacionais: Eslovênia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 26 clubes e 641 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/eslovenia.json; data/identity/eslovenia.json; data/history/eslovenia.json; docs/entregas/DAT-063.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- PrvaLiga (1ª Divisão): 10 clubes; temporada informada: 2026/27.
- 2. SNL (2ª Divisão): 16 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- PrvaLiga (1ª Divisão) — lote 1: FC Koper; NK Maribor; NK Celje; NK Olimpija Ljubljana; NK Bravo; NK Nafta 1903; NK Aluminij; NŠ Mura; NK Brinje Grosuplje; NK Radomlje.
- 2. SNL (2ª Divisão) — lote 1: NK Tabor Sežana; NK Triglav Kranj; ND Beltinci; NK Kety Emmi & Impol Bistrica; ND Slovan Ljubljana; ND Bilje; ND Ilirija 1911; NK Rudar Velenje; NK Jadran Dekani; NK Jesenice; ND Primorje; ND Dravinja; NK Krka; NK Vrhnika; NK Krško Posavje; NK Brežice 1919.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-063: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-064 — Dados nacionais: Espanha

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 4 divisões/grupos, 82 clubes e 1691 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/espanha.json; data/identity/espanha.json; data/history/espanha.json; docs/entregas/DAT-064.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- primeira_divisao: 20 clubes; temporada informada: 2026/27.
- segunda_divisao: 22 clubes; temporada informada: 2026/27.
- terceira_divisao/grupos/grupo_1: 20 clubes; temporada informada: 2026/27.
- terceira_divisao/grupos/grupo_2: 20 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- primeira_divisao — lote 1: Athletic Club; Atlético de Madrid; CA Osasuna; Celta de Vigo; Deportivo Alavés; Deportivo de La Coruña; Elche CF; FC Barcelona; Getafe CF; Levante UD; Málaga CF; Racing de Santander; Rayo Vallecano; RCD Espanyol; Real Betis; Real Madrid; Real Sociedad; Sevilla FC; Valencia CF; Villarreal CF.
- segunda_divisao — lote 1: AD Ceuta FC; Albacete Balompié; Burgos CF; Cádiz CF; CD Castellón; CD Eldense; CD Leganés; CD Tenerife; CE Sabadell; Celta Fortuna; Córdoba CF; FC Andorra; Girona FC; Granada CF; RCD Mallorca; Real Oviedo; Real Sociedad B; Real Sporting de Gijón; Real Valladolid; SD Eibar; UD Almería; UD Las Palmas.
- terceira_divisao/grupos/grupo_1 — lote 1: AD Mérida; Arenas Club; Barakaldo CF; Bilbao Athletic; CD Coria; CD Extremadura; CD Lugo; CD Mirandés; CP Cacereño; Cultural y Deportiva Leonesa; Pontevedra CF; Racing Club de Ferrol; RC Deportivo Fabril; Real Avilés Industrial; Real Unión Club; SD Ponferradina; UD Logroñés; UD Ourense; Unionistas de Salamanca CF; Zamora CF.
- terceira_divisao/grupos/grupo_2 — lote 1: AD Alcorcón; Águilas FC; Algeciras CF; Antequera CF; Atlético Madrileño; CD Teruel; CE Europa; CF Rayo Majadahonda; FC Cartagena; Gimnàstic de Tarragona; Hércules de Alicante CF; Juventud de Torremolinos CF; Real Jaén CF; Real Madrid Castilla; Real Murcia CF; Real Zaragoza; SD Huesca; UD Ibiza; UE Sant Andreu; Villarreal CF B.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-064: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-065 — Dados nacionais: Estônia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 20 clubes e 641 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/estonia.json; data/identity/estonia.json; data/history/estonia.json; docs/entregas/DAT-065.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- 1_divisao_meistriliiga: 10 clubes; temporada informada: 2026.
- 2_divisao_esiliiga: 10 clubes; temporada informada: 2026.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- 1_divisao_meistriliiga — lote 1: Tallinna FCI Levadia; Paide Linnameeskond; Tallinna FC Flora; Nõmme Kalju FC; Tartu JK Tammeka; Harju JK Laagri; Pärnu JK Vaprus; FC Nõmme United; FC Kuressaare; JK Narva Trans.
- 2_divisao_esiliiga — lote 1: Tartu JK Welco; Viimsi JK; Tallinna FCI Levadia U21; FC Elva; Tallinna FC Flora U21; JK Tallinna Kalev; FC Nõmme United U21; FC Tallinn; Nõmme Kalju FC U21; Maardu Linnameeskond.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-065: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-066 — Dados nacionais: Finlândia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 22 clubes e 511 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/finlandia.json; data/identity/finlandia.json; data/history/finlandia.json; docs/entregas/DAT-066.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- Veikkausliiga (1ª Divisão): 12 clubes; temporada informada: 2027.
- Ykkösliiga (2ª Divisão): 10 clubes; temporada informada: 2027.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- Veikkausliiga (1ª Divisão) — lote 1: AC Oulu; FC Inter Turku; FC Lahti; FF Jaro; HJK Helsinki; IF Gnistan; FC Ilves; FC KTP; KuPS (Kuopion Palloseura); SJK Seinäjoki; TPS Turku; VPS (Vaasan Palloseura).
- Ykkösliiga (2ª Divisão) — lote 1: Ekenäs IF (EIF); FC Haka; JIPPO Joensuu; JäPS (Järvenpään Palloseura); HJK Klubi 04; IFK Mariehamn; MP (Mikkelin Palloilijat); PK-35 Vantaa; RoPS; Tampere United.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-066: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-067 — Dados nacionais: França

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 3 divisões/grupos, 54 clubes e 1097 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/franca.json; data/identity/franca.json; data/history/franca.json; docs/entregas/DAT-067.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- Ligue 1 (1ª Divisão): 18 clubes; temporada informada: 2026/27.
- Ligue 2 (2ª Divisão): 18 clubes; temporada informada: 2026/27.
- Ligue 3 (3ª Divisão): 18 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- Ligue 1 (1ª Divisão) — lote 1: Angers SCO; AJ Auxerre; Stade Brestois 29; Le Havre AC; Le Mans FC; RC Lens; LOSC Lille; FC Lorient; Olympique Lyonnais; Olympique de Marseille; AS Monaco; OGC Nice; Paris FC; Paris Saint-Germain; Stade Rennais FC; RC Strasbourg Alsace; Toulouse FC; ESTAC Troyes.
- Ligue 2 (2ª Divisão) — lote 1: FC Annecy; US Boulogne CO; Clermont Foot 63; Dijon FCO; USL Dunkerque; Grenoble Foot 38; EA Guingamp; Stade Lavallois MFC; FC Metz; Montpellier HSC; AS Nancy Lorraine; FC Nantes; Pau FC; Red Star FC; Stade de Reims; Rodez AF; AS Saint-Étienne; FC Sochaux-Montbéliard.
- Ligue 3 (3ª Divisão) — lote 1: Amiens SC; SC Aubagne Air Bel; SC Bastia; Football Bourg-en-Bresse Péronnas 01; SM Caen; AS Cannes; US Concarneau; FC Fleury 91; VFC La Roche-sur-Yon; Le Puy Foot 43 Auvergne; US Orléans; Paris 13 Atletico; US Quevilly-Rouen Métropole; FC Rouen 1899; US Thionville Lusitanos; Valenciennes FC; FC Versailles 78; FC Villefranche Beaujolais.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-067: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-068 — Dados nacionais: Geórgia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 20 clubes e 441 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/georgia.json; data/identity/georgia.json; data/history/georgia.json; docs/entregas/DAT-068.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- erovnuli_liga: 10 clubes; temporada informada: 2026.
- erovnuli_liga_2: 10 clubes; temporada informada: 2026.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- erovnuli_liga — lote 1: dinamo batumi; fc iberia 1999; dinamo tbilisi; fc rustavi; torpedo kutaisi; fc dila gori; fc samgurali tskhaltubo; spaeri fc; fc gagra; fc meshakhte tkibuli.
- erovnuli_liga_2 — lote 1: fc gareji sagarejo; sfc shturmi; fc samtredia; fc telavi; fc merani martvili; fc sioni bolnisi; fc odishi 1919 zugdidi; fc kolkheti-1913 poti; fc aragvi dusheti; fc gori.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-068: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-069 — Dados nacionais: Grécia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 30 clubes e 687 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/grecia.json; data/identity/grecia.json; data/history/grecia.json; docs/entregas/DAT-069.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- super_league_greece: 14 clubes; temporada informada: 2026/27.
- super_league_greece_2: 16 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- super_league_greece — lote 1: AEK Athens; A.E. Kifisia; Aris Thessaloniki; Asteras Tripolis; Atromitos; Iraklis; Kalamata; Levadiakos; OFI Crete; Olympiacos; Panathinaikos; Panetolikos; PAOK; Volos.
- super_league_greece_2 — lote 1: AEL (AE Larissa); Anagennisi Karditsa; Apollon Kalamaria; Asteras Tripolis B; Athens Kallithea; Hellas Syros; GS Marko; Nestos Chrysoupoli; Niki Volos; Olympiacos B; Panionios; Panserraikos; Panthrakikos; PAOK B; PAS Pyrgos 1968; APS Zakynthos.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-069: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-070 — Dados nacionais: Haiti

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 1 divisões/grupos, 12 clubes e 323 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/haiti.json; data/identity/haiti.json; data/history/haiti.json; docs/entregas/DAT-070.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- primeira_divisao: 12 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- primeira_divisao — lote 1: Violette AC; Ouanaminthe FC; Juventus des Cayes; Real Hope FA; Don Bosco FC; AS Capoise; Racing FC des Gonaïves; FICA; Racing Club Haïtien; Tempête FC; América des Cayes; Cavaly AS.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-070: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-071 — Dados nacionais: Holanda (Países Baixos)

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 38 clubes e 867 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/holanda-paises-baixos.json; data/identity/holanda-paises-baixos.json; data/history/holanda-paises-baixos.json; docs/entregas/DAT-071.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- Eredivisie (1ª Divisão): 18 clubes; temporada informada: 2026/27.
- Eerste Divisie / Keuken Kampioen Divisie (2ª Divisão): 20 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- Eredivisie (1ª Divisão) — lote 1: ADO Den Haag; AFC Ajax; AZ Alkmaar; Excelsior Rotterdam; FC Groningen; FC Twente; FC Utrecht; Feyenoord; Fortuna Sittard; Go Ahead Eagles; N.E.C. Nijmegen; PEC Zwolle; PSV Eindhoven; SC Cambuur; SC Heerenveen; Sparta Rotterdam; Telstar; Willem II.
- Eerste Divisie / Keuken Kampioen Divisie (2ª Divisão) — lote 1: Almere City FC; De Graafschap; FC Den Bosch; FC Dordrecht; FC Eindhoven; FC Emmen; FC Volendam; Helmond Sport; Heracles Almelo; Jong Ajax; Jong AZ; Jong FC Utrecht; Jong PSV; MVV Maastricht; NAC Breda; RKC Waalwijk; Roda JC Kerkrade; TOP Oss; Vitesse; VVV-Venlo.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-071: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-072 — Dados nacionais: Hungria

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 28 clubes e 601 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/hungria.json; data/identity/hungria.json; data/history/hungria.json; docs/entregas/DAT-072.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- nemzeti_bajnoksag_i: 12 clubes; temporada informada: 2026/27.
- nemzeti_bajnoksag_ii: 16 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- nemzeti_bajnoksag_i — lote 1: Ferencvárosi TC; Győri ETO FC; Paksi FC; Debreceni VSC; Puskás Akadémia FC; Újpest FC; MTK Budapest FC; ZTE FC; Kisvárda FC; Nyíregyháza Spartacus FC; Vasas SC; Budapest Honvéd FC.
- nemzeti_bajnoksag_ii — lote 1: Diósgyőri VTK; Kazincbarcikai SC; Fehérvár FC; Kecskeméti TE; Gyirmót FC Győr; Mezőkövesd Zsóry FC; Szeged-Csanád Grosics Akadémia; Soroksár SC; FC Ajka; Tiszakécskei LC; Karcagi SE; Szentlőrinc SE; BVSC-Zugló; Aqvital FC Csákvár; FC Nagykanizsa; HR-Rent Kozármisleny FC.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-072: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-073 — Dados nacionais: Ilhas Faroé

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 20 clubes e 413 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/ilhas-faroe.json; data/identity/ilhas-faroe.json; data/history/ilhas-faroe.json; docs/entregas/DAT-073.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- Meistaradeildin (1ª Divisão): 10 clubes; temporada informada: 2026.
- 1. deild (2ª Divisão): 10 clubes; temporada informada: 2026.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- Meistaradeildin (1ª Divisão) — lote 1: NSÍ Runavík; KÍ Klaksvík; HB Tórshavn; Víkingur Gøta; B36 Tórshavn; Skála ÍF; AB Argir; EB/Streymur; 07 Vestur; B68 Toftir.
- 1. deild (2ª Divisão) — lote 1: B71 Sandoy; Víkingur Gøta II; FC Suðuroy; ÍF Fuglafjørður; B36 Tórshavn II; TB Tvøroyri; FC Hoyvík; NSÍ Runavík II; HB Tórshavn II; EB/Streymur II.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-073: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-074 — Dados nacionais: Irlanda

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 20 clubes e 484 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/irlanda.json; data/identity/irlanda.json; data/history/irlanda.json; docs/entregas/DAT-074.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- League of Ireland Premier Division (1a Divisao): 12 clubes; temporada informada: 2027.
- League of Ireland First Division (2a Divisao): 8 clubes; temporada informada: 2027.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- League of Ireland Premier Division (1a Divisao) — lote 1: Bohemians; Cork City; Derry City; Drogheda United; Dundalk; Galway United; Shamrock Rovers; Shelbourne; Sligo Rovers; St. Patrick's Athletic; UCD (University College Dublin); Waterford.
- League of Ireland First Division (2a Divisao) — lote 1: Athlone Town; Bray Wanderers; Cobh Ramblers; Finn Harps; Kerry; Limerick FC; Longford Town; Wexford.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-074: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-075 — Dados nacionais: Irlanda do Norte

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 28 clubes e 534 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/irlanda-do-norte.json; data/identity/irlanda-do-norte.json; data/history/irlanda-do-norte.json; docs/entregas/DAT-075.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- nifl_premiership: 12 clubes; temporada informada: 2026/27.
- nifl_championship: 16 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- nifl_premiership — lote 1: Ballymena United; Bangor; Carrick Rangers; Cliftonville; Coleraine; Crusaders; Dungannon Swifts; Glentoran; Larne; Limavady United; Linfield; Portadown.
- nifl_championship — lote 1: Annagh United; Ards; Armagh City; Ballinamallard United; Dundela; Glenavon; Harland & Wolff Welders; Institute; Loughgall; Moyola Park; Newington; Newry City; Queen's University; Rathfriland Rangers; Strabane Athletic; Warrenpoint Town.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-075: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-076 — Dados nacionais: Islândia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 24 clubes e 491 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/islandia.json; data/identity/islandia.json; data/history/islandia.json; docs/entregas/DAT-076.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- besta_deild_karla_1_divisao: 12 clubes; temporada informada: 2026.
- lengjudeild_karla_1_deild_2_divisao: 12 clubes; temporada informada: 2026.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- besta_deild_karla_1_divisao — lote 1: breidablik; fh hafnarfjordur; fram reykjavik; ia akranes; ibv vestmannaeyjar; ka akureyri; keflavik; kr reykjavik; stjarnan; thor akureyri; valur reykjavik; vikingur reykjavik.
- lengjudeild_karla_1_deild_2_divisao — lote 1: aegir thorlakshofn; fylkir reykjavik; hk kopavogur; if grotta; if vestri; ir reykjavik; leiknir reykjavik; throttur reykjavik; umf afturelding; umf grindavik; umf njardvik; volsungur if.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-076: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-077 — Dados nacionais: Israel

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 30 clubes e 612 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/israel.json; data/identity/israel.json; data/history/israel.json; docs/entregas/DAT-077.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- Ligat_HaAl_1a_Divisao: 14 clubes; temporada informada: 2026/27.
- Liga_Leumit_2a_Divisao: 16 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- Ligat_HaAl_1a_Divisao — lote 1: Beitar Jerusalem; Bnei Sakhnin; Hapoel Be'er Sheva; Hapoel Haifa; Hapoel Jerusalem; Hapoel Petah Tikva; Hapoel Ramat Gan; Hapoel Tel Aviv; Ironi Kiryat Shmona; Ironi Tiberias; Maccabi Haifa; Maccabi Netanya; Maccabi Petah Tikva; Maccabi Tel Aviv.
- Liga_Leumit_2a_Divisao — lote 1: Bnei Yehuda Tel Aviv; F.C. Ashdod; F.C. Kafr Qasim; F.C. Kiryat Yam; Hapoel Acre; Hapoel Afula; Hapoel Kfar Saba; Hapoel Kfar Shalem; Hapoel Ra'anana; Hapoel Rishon LeZion; Ironi Modi'in; Maccabi Akhi Nazareth; Maccabi Bnei Reineh; Maccabi Herzliya; Maccabi Kabilio Jaffa; Maccabi Kiryat Gat.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-077: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-078 — Dados nacionais: Kosovo

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 28 clubes e 559 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/kosovo.json; data/identity/kosovo.json; data/history/kosovo.json; docs/entregas/DAT-078.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- ALBI MALL Superliga e Kosovës (1ª Divisão): 10 clubes; temporada informada: 2026/27.
- Raiffeisen Liga e Parë e Kosovës (2ª Divisão): 18 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- ALBI MALL Superliga e Kosovës (1ª Divisão) — lote 1: FC Ballkani; KF Drenica; FC Drita; KF Dukagjini; FC Feronikeli 74; SC Gjilani; KF Llapi; KF Malisheva; FC Prishtina; KF Vushtrria.
- Raiffeisen Liga e Parë e Kosovës (2ª Divisão) — lote 1: KF Liria Prizren; FC Ferizaj; KF Prishtina e Re; KF Dinamo Ferizaj; KF Istogu; KF Vëllaznimi Gjakovë; KF Rilindja 1974; KF Trepça '89; FC Suhareka; KF 2 Korriku; KF Vjosa; KF Ramiz Sadiku; KF Trepça; KF Kika; FC Besa Pejë; KF Lepenci; KF Tefik Çanga; FC Mitrovica.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-078: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-079 — Dados nacionais: Letônia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 24 clubes e 625 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/letonia.json; data/identity/letonia.json; data/history/letonia.json; docs/entregas/DAT-079.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- primeira_divisao: 10 clubes; temporada informada: 2026.
- segunda_divisao: 14 clubes; temporada informada: 2026.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- primeira_divisao — lote 1: riga fc; fc rfs; fk auda; fk liepaja; bfc daugavpils; sk super nova; fs jelgava; fk grobina; fk tukums 2000; ogre united.
- segunda_divisao — lote 1: fk metta; valmiera fc; leevon ppk; riga mariners; jdfs alberts; marupes sc; skanstes sk; riga fc-2; sk super nova ii; fk tukums 2000-2; fk rfs-2; jfk ventspils; fk smiltene/bjss; rezeknes fa/bjss.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-079: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-080 — Dados nacionais: Luxemburgo

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 32 clubes e 709 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/luxemburgo.json; data/identity/luxemburgo.json; data/history/luxemburgo.json; docs/entregas/DAT-080.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- BGL_Ligue_1_Divisao: 16 clubes; temporada informada: 2026/27.
- Ehrenpromotion_2_Divisao: 16 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- BGL_Ligue_1_Divisao — lote 1: FC UNA Strassen; FC Differdange 03; US Mondorf-les-Bains; FC Atert Bissen; FC Progrès Niederkorn; Racing FC Union Luxembourg; UN Käerjéng 97; FC Résidence Walferdange; F91 Dudelange; AS Jeunesse d'Esch; FC Victoria Rosport; US Hostert; US Rumelange; FC Wiltz 71; FC Etzella Ettelbruck; FC Swift Hesperange.
- Ehrenpromotion_2_Divisao — lote 1: FC Mamer 32; FC Lorentzweiler; FC Rodange 91; CS Fola Esch; Union Titus Pétange; FC The Belval Belvaux; SC Bettembourg; FC Berdenia Berbourg; FC Mondercange; US Feulen; FC Avenir Beggen; FC Luxembourg City; FC Koeppchen Wormeldange; FC Jeunesse Canach; FC Union Remich-Bous; FC Marisca Mersch.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-080: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-081 — Dados nacionais: Macedônia do Norte

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 24 clubes e 488 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/macedonia-do-norte.json; data/identity/macedonia-do-norte.json; data/history/macedonia-do-norte.json; docs/entregas/DAT-081.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- prva_mfl_1_divisao: 10 clubes; temporada informada: 2026/27.
- vtora_mfl_2_divisao: 14 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- prva_mfl_1_divisao — lote 1: kf arsimi; fk bashkimi kumanovo; fk bregalnica stip; fk shkendija; kf shkendija 77 aracinovo; fk sileks; fk skopje; fc struga; gfk tikvesh; fk vardar.
- vtora_mfl_2_divisao — lote 1: ap brera strumica; fk belasica; fk detonit plachkovica; fk euromilk gorno lisiche; kf kamjani; fk kozhuf; fk makedonija gjorche petrov; fk novaci; gfk ohrid lychnidos; gfk osogovo; fk pelister; fk rabotnichki; fk shkupi; fk teteks.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-081: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-082 — Dados nacionais: Malta

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 28 clubes e 620 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/malta.json; data/identity/malta.json; data/history/malta.json; docs/entregas/DAT-082.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- primeira_divisao: 12 clubes; temporada informada: 2026/27.
- segunda_divisao: 16 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- primeira_divisao — lote 1: Balzan FC; Birkirkara FC; Birżebbuġa St. Peter's FC; Floriana FC; Gżira United FC; Ħamrun Spartans FC; Hibernians FC; Marsaxlokk FC; Mosta FC; Sliema Wanderers FC; Valletta FC; Żabbar St. Patrick FC.
- segunda_divisao — lote 1: Attard FC; Fgura United FC; Gudja United FC; Melita FC; Mġarr United FC; Naxxar Lions FC; Pietà Hotspurs FC; Santa Lucia FC; Sirens FC; St. Andrews FC; Swieqi United FC; Tarxien Rainbows FC; Victoria Hotspurs FC; Vittoriosa Stars FC; Żebbuġ Rangers FC; Żurrieq FC.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-082: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-083 — Dados nacionais: México

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 34 clubes e 1087 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/mexico.json; data/identity/mexico.json; data/history/mexico.json; docs/entregas/DAT-083.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- primeira_divisao: 18 clubes; temporada informada: 2026/27.
- segunda_divisao: 16 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- primeira_divisao — lote 1: Atlante; Atlas; Atlético San Luis; Club América; Club Tijuana; Cruz Azul; Guadalajara; FC Juárez; León; Monterrey; Necaxa; Pachuca; Puebla; Pumas UNAM; Querétaro; Santos Laguna; Tigres UANL; Toluca.
- segunda_divisao — lote 1: Alebrijes de Oaxaca; Cancún FC; Atlético La Paz; Atlético Morelia; Jaiba Brava; Correcaminos UAT; Cruz Azul Hidalgo; Dorados de Sinaloa; Alacranes de Durango; Leones Negros UdeG; Mineros de Zacatecas; Piratas FC; Tapatío; Tepatitlán FC; Tlaxcala FC; Venados FC.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-083: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-084 — Dados nacionais: Moldávia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 19 clubes e 447 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/moldavia.json; data/identity/moldavia.json; data/history/moldavia.json; docs/entregas/DAT-084.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- Moldovan Liga / Super Liga (1ª Divisão): 8 clubes; temporada informada: 2026/27.
- Moldovan Liga 1 / Divizia A (2ª Divisão): 11 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- Moldovan Liga / Super Liga (1ª Divisão) — lote 1: fc sheriff tiraspol; fc petrocub hincesti; fc zimbru chisinau; fc milsami orhei; fc dacia buiucani; fc politehnica utm chisinau; fk real sireti; fc balti.
- Moldovan Liga 1 / Divizia A (2ª Divisão) — lote 1: fc vulturii cutezatori singerei; fc iskra ribnita; fcm ungheni; fc zimbru-2 chisinau; cf univer comrat; csf spartanii sportul selemet; FC Oguz Comrat; fc stauceni; fc falesti; fc national ialoveni; fc victoria ialoveni.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-084: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-085 — Dados nacionais: Montenegro

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 20 clubes e 396 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/montenegro.json; data/identity/montenegro.json; data/history/montenegro.json; docs/entregas/DAT-085.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- MeridianBet 1. CFL (Montenegrin First League): 10 clubes; temporada informada: 2026/27.
- Druga CFL (Montenegrin Second League): 10 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- MeridianBet 1. CFL (Montenegrin First League) — lote 1: FK Arsenal Tivat; FK Bokelj; FK Budućnost Podgorica; FK Dečić; FK Jezero; OFK Mladost Donja Gorica; FK Mornar; FK Otrant-Olympic; OFK Petrovac; FK Sutjeska Nikšić.
- Druga CFL (Montenegrin Second League) — lote 1: FK Berane; FK Budva; OFK Grbalj; FK Iskra Danilovgrad; FK Jedinstvo Bijelo Polje; FK Kom Podgorica; FK Lovćen; FK Podgorica; FK Rudar Pljevlja; FK Zeta Golubovci.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-085: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-086 — Dados nacionais: Noruega

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 32 clubes e 674 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/noruega.json; data/identity/noruega.json; data/history/noruega.json; docs/entregas/DAT-086.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- primeira_divisao: 16 clubes; temporada informada: 2026.
- segunda_divisao: 16 clubes; temporada informada: 2026.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- primeira_divisao — lote 1: Aalesunds FK; FK Bodø/Glimt; SK Brann; Fredrikstad FK; HamKam; KFUM-Kameratene Oslo; Kristiansund BK; Lillestrøm SK; Molde FK; Rosenborg BK; Sandefjord Fotball; Sarpsborg 08 FF; IK Start; Tromsø IL; Viking FK; Vålerenga Fotball.
- segunda_divisao — lote 1: Bryne FK; Egersunds IK; FK Haugesund; IL Hødd; Kongsvinger IL; FC Lyn Oslo; Moss FK; Odds BK; Ranheim Fotball; Raufoss IL; Sandnes Ulf; Sogndal Fotball; Stabæk Fotball; Strømmen IF; Strømsgodset IF; Åsane Fotball.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-086: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-087 — Dados nacionais: Nova Zelândia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 1 divisões/grupos, 12 clubes e 380 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/nova-zelandia.json; data/identity/nova-zelandia.json; data/history/nova-zelandia.json; docs/entregas/DAT-087.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- primeira_divisao: 12 clubes; temporada informada: 2027.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- primeira_divisao — lote 1: Auckland City FC; Auckland FC Reserves; Auckland United FC; Birkenhead United AFC; Cashmere Technical FC; Coastal Spirit FC; Eastern Suburbs AFC; Miramar Rangers AFC; Napier City Rovers; Wellington Olympic AFC; Wellington Phoenix FC Reserves; Western Springs AFC.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-087: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-088 — Dados nacionais: Panamá

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 1 divisões/grupos, 12 clubes e 423 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/panama.json; data/identity/panama.json; data/history/panama.json; docs/entregas/DAT-088.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- primeira_divisao: 12 clubes; temporada informada: 2026.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- primeira_divisao — lote 1: Alianza FC; Deportivo Árabe Unido; CD Universitario; Herrera FC; CA Independiente; CD Plaza Amador; San Francisco FC; Sporting San Miguelito; Tauro FC; UMECIT FC; Unión Coclé FC; Veraguas United FC.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-088: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-089 — Dados nacionais: Paraguai

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 28 clubes e 502 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/paraguai.json; data/identity/paraguai.json; data/history/paraguai.json; docs/entregas/DAT-089.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- Primera Division: 12 clubes; temporada informada: 2026.
- Division Intermedia: 16 clubes; temporada informada: 2026.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- Primera Division — lote 1: 2 de Mayo; Cerro Porteño; Deportivo Recoleta; Guaraní; Libertad; Nacional; Olimpia; Rubio Ñu; Sportivo Ameliano; Sportivo Luqueño; Sportivo San Lorenzo; Sportivo Trinidense.
- Division Intermedia — lote 1: 12 de Junio; 3 de Noviembre; Atlético Tembetary; Benjamín Aceval; Deportivo Capiatá; Deportivo Santaní; Encarnación FC; Fernando de la Mora; General Caballero JLM; Guaireña FC; Independiente FBC; Paraguarí AC; Resistencia SC; Sol de América; Sportivo Carapeguá; Tacuary FBC.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-089: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-090 — Dados nacionais: Peru

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 36 clubes e 642 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/peru.json; data/identity/peru.json; data/history/peru.json; docs/entregas/DAT-090.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- Liga 1 (1ª Divisão): 18 clubes; temporada informada: 2026.
- Liga 2 (2ª Divisão): 18 clubes; temporada informada: 2026.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- Liga 1 (1ª Divisão) — lote 1: ADT (Asociación Deportiva Tarma); Alianza Atlético; Alianza Lima; Atlético Grau; FC Cajamarca; Cienciano; Comerciantes Unidos; Cusco FC; Deportivo Garcilaso; Deportivo Moquegua; Juan Pablo II College; Los Chankas; FBC Melgar; Sport Boys; Sport Huancayo; Sporting Cristal; Universitario de Deportes; UTC (Universidad Técnica de Cajamarca).
- Liga 2 (2ª Divisão) — lote 1: Academia Cantolao; ADA Jaén; Alianza Universidad; Ayacucho FC; Bentín Tacna Heroica; Carlos A. Mannucci; Comerciantes FC; Deportivo Binacional; Deportivo Llacuabamba; Estudiantil CNI; FC San Marcos; Pirata FC; Santos FC (Nazca); Sport Huancayo II; Unión Comercio; Unión Minas; Universidad César Vallejo; Universidad San Martín.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-090: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-091 — Dados nacionais: Polônia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 36 clubes e 811 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/polonia.json; data/identity/polonia.json; data/history/polonia.json; docs/entregas/DAT-091.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- PKO Bank Polski Ekstraklasa: 18 clubes; temporada informada: 2026/27.
- Betclic I liga: 18 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- PKO Bank Polski Ekstraklasa — lote 1: KS Cracovia; GKS Katowice; Górnik Zabrze; Jagiellonia Białystok; Korona Kielce; Lech Poznań; Legia Warszawa; Motor Lublin; Piast Gliwice; Pogoń Szczecin; Radomiak Radom; Raków Częstochowa; Śląsk Wrocław; Widzew Łódź; Wieczysta Kraków; Wisła Kraków; Wisła Płock; Zagłębie Lubin.
- Betclic I liga — lote 1: Arka Gdynia; Bruk-Bet Termalica Nieciecza; Chrobry Głogów; Lechia Gdańsk; ŁKS Łódź; Miedź Legnica; Odra Opole; Podbeskidzie Bielsko-Biała; Pogoń Grodzisk Mazowiecki; Pogoń Siedlce; Polonia Bytom; Polonia Warszawa; Puszcza Niepołomice; Ruch Chorzów; Stal Mielec; Stal Rzeszów; Unia Skierniewice; Warta Poznań.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-091: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-092 — Dados nacionais: Portugal

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 36 clubes e 858 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/portugal.json; data/identity/portugal.json; data/history/portugal.json; docs/entregas/DAT-092.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- Liga Portugal Betclic (1ª Divisão): 18 clubes; temporada informada: 2026/27.
- Liga Portugal Meu Super (2ª Divisão): 18 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- Liga Portugal Betclic (1ª Divisão) — lote 1: Académico de Viseu FC; FC Alverca; FC Arouca; SL Benfica; SC Braga; Casa Pia AC; GD Estoril Praia; CF Estrela da Amadora; FC Famalicão; Gil Vicente FC; CS Marítimo; Moreirense FC; CD Nacional; FC Porto; Rio Ave FC; CD Santa Clara; Sporting CP; Vitória SC.
- Liga Portugal Meu Super (2ª Divisão) — lote 1: Académica de Coimbra; AFS Futebol SAD; Amarante FC; SL Benfica B; GD Chaves; SC Farense; CD Feirense; FC Felgueiras 1932; Leixões SC; Lusitânia de Lourosa FC; FC Penafiel; Portimonense SC; FC Porto B; Sporting CP B; CD Tondela; SCU Torreense; UD Leiria; FC Vizela.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-092: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-093 — Dados nacionais: República Tcheca

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 32 clubes e 707 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/republica-tcheca.json; data/identity/republica-tcheca.json; data/history/republica-tcheca.json; docs/entregas/DAT-093.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- 1_divisao: 16 clubes; temporada informada: 2026/27.
- 2_divisao: 16 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- 1_divisao — lote 1: SK Slavia Praha; AC Sparta Praha; FC Viktoria Plzeň; FC Baník Ostrava; FC Slovan Liberec; FK Mladá Boleslav; SK Sigma Olomouc; FK Jablonec; Bohemians Praha 1905; FK Teplice; FC Hradec Králové; 1. FC Slovácko; FK Pardubice; FC Zlín; FC Zbrojovka Brno; SK Artis Brno.
- 2_divisao — lote 1: MFK Karviná; FK Dukla Praha; FK Příbram; FC Silon Táborsko; FC Sellier & Bellot Vlašim; FK Viktoria Žižkov; SFC Opava; FC Vysočina Jihlava; SK Slavia Praha B; FC Baník Ostrava B; 1. SK Prostějov; FK Viagem Ústí nad Labem; SK Hanácká Slavia Kroměříž; SK Kladno; FK Arsenal Česká Lípa; FK Třinec.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-093: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-094 — Dados nacionais: Romênia

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 38 clubes e 829 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/romenia.json; data/identity/romenia.json; data/history/romenia.json; docs/entregas/DAT-094.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- Liga I (Superliga): 16 clubes; temporada informada: 2026/27.
- Liga II (Liga 2 Casa Pariurilor): 22 clubes; temporada informada: 2026/27.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- Liga I (Superliga) — lote 1: CS Universitatea Craiova; FC Rapid București; FC Dinamo București; FCSB; CFR 1907 Cluj; FC Universitatea Cluj; FC Petrolul Ploiești; FC Farul Constanța; Sepsi OSK Sfântu Gheorghe; ASC Oțelul Galați; FC UTA Arad; FC Botoșani; FC Argeș Pitești; FC Voluntari; FC Corvinul Hunedoara; FK Csíkszereda Miercurea Ciuc.
- Liga II (Liga 2 Casa Pariurilor) — lote 1: AFC Chindia Târgoviște; SSU Politehnica Timișoara; SC Popești-Leordeni; CSM Slatina; CS Concordia Chiajna; CSM Școlar Reșița; AFC Metalul Buzău; FC Bacău; CSM Cetatea Suceava; FC Bihor Oradea; FC Metaloglobus București; SCM Râmnicu Vâlcea; CS Afumați; CS Gloria Bistrița-Năsăud; AFC Unirea 04 Slobozia; CSA Steaua București; FC ASA Târgu Mureș; CS Dinamo București; CSM Olimpia Satu Mare; CSL Ștefănești; CSC 1599 Șelimbăr; CSC Dumbrăvița.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-094: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-095 — Dados nacionais: Uruguai

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 30 clubes e 572 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/uruguai.json; data/identity/uruguai.json; data/history/uruguai.json; docs/entregas/DAT-095.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- primera_division: 16 clubes; temporada informada: 2026.
- segunda_division: 14 clubes; temporada informada: 2026.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- primera_division — lote 1: Albion FC; Boston River; Central Español; Cerro; Cerro Largo; Danubio; Defensor Sporting; Deportivo Maldonado; Juventud de Las Piedras; Liverpool FC; Montevideo City Torque; Montevideo Wanderers; Nacional; Peñarol; Progreso; Racing Club de Montevideo.
- segunda_division — lote 1: Atenas de San Carlos; Cerrito; Colón FC; Fénix; Huracán FC; La Luz; Miramar Misiones; Oriental de La Paz; Paysandú FC; Plaza Colonia; Rentistas; River Plate (Uruguai); Tacuarembó FC; Uruguay Montevideo.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-095: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

---

# DAT-096 — Dados nacionais: Venezuela

**Estado:** NAO_INICIADA.  
**Dependências:** TASK-005, TASK-006 e TASK-007; decisões D03/D10 quando aplicáveis.  
**Entrada fixa:** 2 divisões/grupos, 31 clubes e 759 ocorrências de atletas do país na base original.  
**Saídas autorizadas:** data/catalog/nations/venezuela.json; data/identity/venezuela.json; data/history/venezuela.json; docs/entregas/DAT-096.md.  
**Referência:** Escopo Oficial, seções 6, 8.1, 19, 20, 21 e 28; protocolo e schema deste plano.

## Objetivo

Tornar os dados deste país utilizáveis pelo motor, sem desenvolver funcionalidades do jogo nem mudar os elencos de 2026 por conta própria. Ler a base enriquecida, a auditoria e o mapa de identidades; os nomes originais não autorizam presumir pessoas distintas nem copiar a mesma referência FC para homônimos.

## Divisões/grupos que devem ser conferidos

- Liga_FUTVE_Primeira_Divisao: 14 clubes; temporada informada: 2026.
- Liga_FUTVE_2_Segunda_Divisao: 17 clubes; temporada informada: 2026.

## Entregas delimitadas

1. Conferir edição, grupos paralelos, níveis da pirâmide, participantes, fases, pontuação, desempates, calendário, janelas e substituições. Preservar regra universal de suspensão: três amarelos ou um vermelho = um jogo da mesma competição.
2. Catalogar liga(s), copa nacional, supercopa e outras copas nacionais aplicáveis. Copa nacional do jogo inclui TODOS os clubes cadastrados deste país, mesmo quando o regulamento real teria outra elegibilidade. Não aplicar essa exceção às supercopas ou continentais.
3. Definir acesso/descenso e vagas de classificação para a próxima temporada, com referências de competições; explicitar cruzamentos com CON. Competições ausentes da entrada precisam de pesquisa, não omissão.
4. Conferir estádio/capacidade/uso compartilhado; preservar números fornecidos até haver correção evidenciada. Não deduplicar estádio apenas por nome semelhante.
5. Revisar a fila de conflitos de identidade do país; conferir nomes relevantes, discrepâncias de posição/idade e atribuições de referência erradas. Não pesquisar contrato real: duração inicial é sorteada pelo jogo. Resolver conflitos cruzados pelo dono global da questão, sem produzir decisões incompatíveis.
6. Registrar títulos reais anteriores ao corte do save por clube, com fonte e edição. Estatísticas individuais anteriores entram quando verificáveis; ausência recebe null e motivo. Nunca gerar gols/partidas históricos aleatórios. Manter planilha de cobertura e pendências, sem alegar títulos completos por amostragem.
7. Registrar fontes oficiais prioritárias, data/edição consultada, campo corrigido, valor anterior/novo, motivo e efeito nas contagens. Não apagar a entrada original.
8. Validar todo o país contra schema e invariantes. Após reconciliação, revisar vínculos, mínimo/máximo de elenco e proteção dos jogadores importantes. Não liberar excedentes por índice. Qualquer alteração aos 57 livres já escolhidos exige evidência e relatório.

## Pontos de parada para controlar o tamanho

Primeiro fechar catálogo e regras nacionais. Depois conferir cada divisão e seus lotes abaixo. Ao concluir cada lote, atualizar o relatório com o que foi verificado, fontes e conflitos restantes. Se a execução terminar antes do país completo, manter EM_ANDAMENTO e continuar esta mesma DAT no próximo pedido. Não iniciar outro país.

- Liga_FUTVE_Primeira_Divisao — lote 1: Academia Puerto Cabello; Anzoátegui FC; Carabobo FC; Caracas FC; Deportivo La Guaira; Deportivo Táchira; Estudiantes de Mérida; Metropolitanos FC; Monagas SC; Portuguesa FC; Rayo Zuliano; Trujillanos FC; Universidad Central de Venezuela (UCV); Zamora FC.
- Liga_FUTVE_2_Segunda_Divisao — lote 1: Academia Puerto Cabello B; Aragua FC; Atlético Ávila FC; Atlético Barinas; Atlético El Vigía FC; Barquisimeto SC; Bolívar SC; Deportivo Lara; Deportivo Miranda FC; Dynamo Puerto FC; Marítimo de La Guaira; Mineros de Guayana; Monagas SC B; Real Frontera SC; Ureña SC; Yaracuyanos FC; Zamora FC B.

## Aceite

- Todas as divisões e todos os clubes acima têm linha na matriz de cobertura; contagens originais e finais são conciliadas.
- Formatos e participantes têm fontes e corte de temporada adequados, não apenas uma URL genérica.
- Não existem referências quebradas, atleta confirmado em dois vínculos ativos incompatíveis ou dispensas de nomes protegidos por posição na lista.
- Liga/copa/supercopa aplicável possui regras e calendário definíveis; lacuna real foi apresentada com alternativas e decidida antes de marcar como completa.
- Regras de fronteira não jogável estão alinhadas a D03; ausência de clubes fora dos 96 países não é resolvida com criação silenciosa.
- Dados históricos não comprovados continuam explicitamente pendentes/indisponíveis; a galeria não é declarada completa sem cobertura.
- O validador e amostras de integração do formato passam. Dados nacionais não são uma implementação de motor.

## Fora do escopo

Outros países, telas, API de jogo, motor, reescrita de elencos com transferências posteriores, inventar competição real, títulos e estatísticas fictícias, fusão por nome ou crédito de dinheiro. O trabalho pode consultar dados de outro país apenas para resolver referência cruzada; a alteração fica registrada no mapa global.

## Entrega e parada

Relatório DAT-096: fontes por campo/grupo; conflitos resolvidos e pendentes; hashes; contagens; validações; ajustes econômicos necessários; condições para integrar. Marcar PRONTA_PARA_REVISAO somente com critérios satisfeitos. Parar sem executar outra DAT, CON ou TASK.

# 15. Fichas completas CON — dados continentais e intercontinentais

---

# CON-001 — Catálogo UEFA

**Estado:** NAO_INICIADA. **Dependência:** TASK-007; D03 para participantes/estado temporal fora da cobertura.  
**Área:** Europa futebolística; incluir associações vinculadas à UEFA mesmo fora da Europa geográfica.  
**Arquivos:** data/catalog/continental/uefa.json; data/sources/uefa.json; docs/entregas/CON-001.md.  
**Escopo funcional:** seções 6, 19, 20, 21, 22 e 28.

## Trabalho autorizado

- Levantar o inventário completo de torneios de clubes deste bloco: Principal, Europa League, Conference League e fases de acesso; supercopa continental e demais competições de clubes pertinentes. Nomes/formatos/edições devem ser confirmados.
- Pesquisar em organizadores oficiais edição, formato, participantes iniciais, vagas por associação, classificatórios, fases, byes, desempates, agregado, prorrogação/pênaltis, substituições, mandos e datas.
- Definir supercopas/recopas aplicáveis e dependência de campeões anteriores. Conservar dados-base de elencos de 2026; o torneio inicial não autoriza atualizar todos os vínculos.
- Registrar participantes da edição inicial e fórmulas que selecionam participantes nas edições seguintes a partir do SAVE; não reimportar campeões reais todo ano.
- Mapear relações com DAT de cada associação. Clube ausente da base é pendência explícita; apresentar adaptação e efeito na cobertura de 96 países, sem acrescentar país nem excluir classificado silenciosamente.
- Aplicar suspensão universal do jogo em lugar da regra real divergente. Separar formato esportivo pesquisado de valores de premiação calibrados para jogabilidade.
- Configurar parâmetros de premiação por vitória/avanço, origem contábil e datas de exigibilidade; impedir remuneração duplicada de evento.
- Auditar fontes por campo/edição e pontos ainda desconhecidos. Calendário deve ser compatível com ligas anuais e cruzadas; registrar conflito para resolução, não sobrecarregar clube artificialmente.

## Pontos de parada

Inventário → um torneio/nível por vez → relações de classificação → calendário → participantes ausentes → validação conjunta. Se faltar tempo ou fonte, checkpoint e EM_ANDAMENTO/BLOQUEADA; a próxima resposta continua esta CON.

## Aceite

1. Todas as categorias existentes e pertinentes do bloco foram inventariadas; secundárias e classificatórias têm cobertura explícita.
2. Cada torneio tem regras executáveis pelo schema, IDs referenciáveis, edição/corte e fontes primárias prioritárias.
3. Nenhuma ausência real de torneio é escondida por uma competição inventada; adaptação está decidida por Lucas.
4. Participantes não são duplicados; classificação futura deriva do mundo; dependências com DAT estão conciliadas.
5. Validador de catálogo passa e exemplos de classificação/fases são testáveis, inclusive empate e participante inelegível.
6. O relatório diferencia pesquisado, estimado economicamente e pendente.

## Não fazer

Programar motor, telas ou simular o mundo; executar outra CON; tratar principal como cobertura completa; aplicar a copa nacional aberta a todos às competições internacionais; afirmar dados não verificados.

**Parar após a entrega desta task.**

---

# CON-002 — Catálogo CONMEBOL

**Estado:** NAO_INICIADA. **Dependência:** TASK-007; D03 para participantes/estado temporal fora da cobertura.  
**Área:** América do Sul.  
**Arquivos:** data/catalog/continental/conmebol.json; data/sources/conmebol.json; docs/entregas/CON-002.md.  
**Escopo funcional:** seções 6, 19, 20, 21, 22 e 28.

## Trabalho autorizado

- Levantar o inventário completo de torneios de clubes deste bloco: Libertadores, Sul-Americana, Recopa e demais competições de clubes pertinentes; confirmar formatos, vagas e calendário.
- Pesquisar em organizadores oficiais edição, formato, participantes iniciais, vagas por associação, classificatórios, fases, byes, desempates, agregado, prorrogação/pênaltis, substituições, mandos e datas.
- Definir supercopas/recopas aplicáveis e dependência de campeões anteriores. Conservar dados-base de elencos de 2026; o torneio inicial não autoriza atualizar todos os vínculos.
- Registrar participantes da edição inicial e fórmulas que selecionam participantes nas edições seguintes a partir do SAVE; não reimportar campeões reais todo ano.
- Mapear relações com DAT de cada associação. Clube ausente da base é pendência explícita; apresentar adaptação e efeito na cobertura de 96 países, sem acrescentar país nem excluir classificado silenciosamente.
- Aplicar suspensão universal do jogo em lugar da regra real divergente. Separar formato esportivo pesquisado de valores de premiação calibrados para jogabilidade.
- Configurar parâmetros de premiação por vitória/avanço, origem contábil e datas de exigibilidade; impedir remuneração duplicada de evento.
- Auditar fontes por campo/edição e pontos ainda desconhecidos. Calendário deve ser compatível com ligas anuais e cruzadas; registrar conflito para resolução, não sobrecarregar clube artificialmente.

## Pontos de parada

Inventário → um torneio/nível por vez → relações de classificação → calendário → participantes ausentes → validação conjunta. Se faltar tempo ou fonte, checkpoint e EM_ANDAMENTO/BLOQUEADA; a próxima resposta continua esta CON.

## Aceite

1. Todas as categorias existentes e pertinentes do bloco foram inventariadas; secundárias e classificatórias têm cobertura explícita.
2. Cada torneio tem regras executáveis pelo schema, IDs referenciáveis, edição/corte e fontes primárias prioritárias.
3. Nenhuma ausência real de torneio é escondida por uma competição inventada; adaptação está decidida por Lucas.
4. Participantes não são duplicados; classificação futura deriva do mundo; dependências com DAT estão conciliadas.
5. Validador de catálogo passa e exemplos de classificação/fases são testáveis, inclusive empate e participante inelegível.
6. O relatório diferencia pesquisado, estimado economicamente e pendente.

## Não fazer

Programar motor, telas ou simular o mundo; executar outra CON; tratar principal como cobertura completa; aplicar a copa nacional aberta a todos às competições internacionais; afirmar dados não verificados.

**Parar após a entrega desta task.**

---

# CON-003 — Catálogo CONCACAF

**Estado:** NAO_INICIADA. **Dependência:** TASK-007; D03 para participantes/estado temporal fora da cobertura.  
**Área:** América do Norte, América Central e Caribe.  
**Arquivos:** data/catalog/continental/concacaf.json; data/sources/concacaf.json; docs/entregas/CON-003.md.  
**Escopo funcional:** seções 6, 19, 20, 21, 22 e 28.

## Trabalho autorizado

- Levantar o inventário completo de torneios de clubes deste bloco: Competição principal e competições regionais/continentais secundárias de América Central e Caribe, com seu caminho de acesso. Não reduzir o levantamento a México e Estados Unidos.
- Pesquisar em organizadores oficiais edição, formato, participantes iniciais, vagas por associação, classificatórios, fases, byes, desempates, agregado, prorrogação/pênaltis, substituições, mandos e datas.
- Definir supercopas/recopas aplicáveis e dependência de campeões anteriores. Conservar dados-base de elencos de 2026; o torneio inicial não autoriza atualizar todos os vínculos.
- Registrar participantes da edição inicial e fórmulas que selecionam participantes nas edições seguintes a partir do SAVE; não reimportar campeões reais todo ano.
- Mapear relações com DAT de cada associação. Clube ausente da base é pendência explícita; apresentar adaptação e efeito na cobertura de 96 países, sem acrescentar país nem excluir classificado silenciosamente.
- Aplicar suspensão universal do jogo em lugar da regra real divergente. Separar formato esportivo pesquisado de valores de premiação calibrados para jogabilidade.
- Configurar parâmetros de premiação por vitória/avanço, origem contábil e datas de exigibilidade; impedir remuneração duplicada de evento.
- Auditar fontes por campo/edição e pontos ainda desconhecidos. Calendário deve ser compatível com ligas anuais e cruzadas; registrar conflito para resolução, não sobrecarregar clube artificialmente.

## Pontos de parada

Inventário → um torneio/nível por vez → relações de classificação → calendário → participantes ausentes → validação conjunta. Se faltar tempo ou fonte, checkpoint e EM_ANDAMENTO/BLOQUEADA; a próxima resposta continua esta CON.

## Aceite

1. Todas as categorias existentes e pertinentes do bloco foram inventariadas; secundárias e classificatórias têm cobertura explícita.
2. Cada torneio tem regras executáveis pelo schema, IDs referenciáveis, edição/corte e fontes primárias prioritárias.
3. Nenhuma ausência real de torneio é escondida por uma competição inventada; adaptação está decidida por Lucas.
4. Participantes não são duplicados; classificação futura deriva do mundo; dependências com DAT estão conciliadas.
5. Validador de catálogo passa e exemplos de classificação/fases são testáveis, inclusive empate e participante inelegível.
6. O relatório diferencia pesquisado, estimado economicamente e pendente.

## Não fazer

Programar motor, telas ou simular o mundo; executar outra CON; tratar principal como cobertura completa; aplicar a copa nacional aberta a todos às competições internacionais; afirmar dados não verificados.

**Parar após a entrega desta task.**

---

# CON-004 — Catálogo CAF

**Estado:** NAO_INICIADA. **Dependência:** TASK-007; D03 para participantes/estado temporal fora da cobertura.  
**Área:** África.  
**Arquivos:** data/catalog/continental/caf.json; data/sources/caf.json; docs/entregas/CON-004.md.  
**Escopo funcional:** seções 6, 19, 20, 21, 22 e 28.

## Trabalho autorizado

- Levantar o inventário completo de torneios de clubes deste bloco: Competição principal, competição secundária e supercopa continental aplicáveis; identificar todas as fases e vagas.
- Pesquisar em organizadores oficiais edição, formato, participantes iniciais, vagas por associação, classificatórios, fases, byes, desempates, agregado, prorrogação/pênaltis, substituições, mandos e datas.
- Definir supercopas/recopas aplicáveis e dependência de campeões anteriores. Conservar dados-base de elencos de 2026; o torneio inicial não autoriza atualizar todos os vínculos.
- Registrar participantes da edição inicial e fórmulas que selecionam participantes nas edições seguintes a partir do SAVE; não reimportar campeões reais todo ano.
- Mapear relações com DAT de cada associação. Clube ausente da base é pendência explícita; apresentar adaptação e efeito na cobertura de 96 países, sem acrescentar país nem excluir classificado silenciosamente.
- Aplicar suspensão universal do jogo em lugar da regra real divergente. Separar formato esportivo pesquisado de valores de premiação calibrados para jogabilidade.
- Configurar parâmetros de premiação por vitória/avanço, origem contábil e datas de exigibilidade; impedir remuneração duplicada de evento.
- Auditar fontes por campo/edição e pontos ainda desconhecidos. Calendário deve ser compatível com ligas anuais e cruzadas; registrar conflito para resolução, não sobrecarregar clube artificialmente.

## Pontos de parada

Inventário → um torneio/nível por vez → relações de classificação → calendário → participantes ausentes → validação conjunta. Se faltar tempo ou fonte, checkpoint e EM_ANDAMENTO/BLOQUEADA; a próxima resposta continua esta CON.

## Aceite

1. Todas as categorias existentes e pertinentes do bloco foram inventariadas; secundárias e classificatórias têm cobertura explícita.
2. Cada torneio tem regras executáveis pelo schema, IDs referenciáveis, edição/corte e fontes primárias prioritárias.
3. Nenhuma ausência real de torneio é escondida por uma competição inventada; adaptação está decidida por Lucas.
4. Participantes não são duplicados; classificação futura deriva do mundo; dependências com DAT estão conciliadas.
5. Validador de catálogo passa e exemplos de classificação/fases são testáveis, inclusive empate e participante inelegível.
6. O relatório diferencia pesquisado, estimado economicamente e pendente.

## Não fazer

Programar motor, telas ou simular o mundo; executar outra CON; tratar principal como cobertura completa; aplicar a copa nacional aberta a todos às competições internacionais; afirmar dados não verificados.

**Parar após a entrega desta task.**

---

# CON-005 — Catálogo AFC

**Estado:** NAO_INICIADA. **Dependência:** TASK-007; D03 para participantes/estado temporal fora da cobertura.  
**Área:** Ásia futebolística, incluindo associações como Austrália conforme filiação.  
**Arquivos:** data/catalog/continental/afc.json; data/sources/afc.json; docs/entregas/CON-005.md.  
**Escopo funcional:** seções 6, 19, 20, 21, 22 e 28.

## Trabalho autorizado

- Levantar o inventário completo de torneios de clubes deste bloco: Níveis continental principal, secundário e terceiro quando existentes na edição, regiões, classificatórios e eventuais copas pertinentes.
- Pesquisar em organizadores oficiais edição, formato, participantes iniciais, vagas por associação, classificatórios, fases, byes, desempates, agregado, prorrogação/pênaltis, substituições, mandos e datas.
- Definir supercopas/recopas aplicáveis e dependência de campeões anteriores. Conservar dados-base de elencos de 2026; o torneio inicial não autoriza atualizar todos os vínculos.
- Registrar participantes da edição inicial e fórmulas que selecionam participantes nas edições seguintes a partir do SAVE; não reimportar campeões reais todo ano.
- Mapear relações com DAT de cada associação. Clube ausente da base é pendência explícita; apresentar adaptação e efeito na cobertura de 96 países, sem acrescentar país nem excluir classificado silenciosamente.
- Aplicar suspensão universal do jogo em lugar da regra real divergente. Separar formato esportivo pesquisado de valores de premiação calibrados para jogabilidade.
- Configurar parâmetros de premiação por vitória/avanço, origem contábil e datas de exigibilidade; impedir remuneração duplicada de evento.
- Auditar fontes por campo/edição e pontos ainda desconhecidos. Calendário deve ser compatível com ligas anuais e cruzadas; registrar conflito para resolução, não sobrecarregar clube artificialmente.

## Pontos de parada

Inventário → um torneio/nível por vez → relações de classificação → calendário → participantes ausentes → validação conjunta. Se faltar tempo ou fonte, checkpoint e EM_ANDAMENTO/BLOQUEADA; a próxima resposta continua esta CON.

## Aceite

1. Todas as categorias existentes e pertinentes do bloco foram inventariadas; secundárias e classificatórias têm cobertura explícita.
2. Cada torneio tem regras executáveis pelo schema, IDs referenciáveis, edição/corte e fontes primárias prioritárias.
3. Nenhuma ausência real de torneio é escondida por uma competição inventada; adaptação está decidida por Lucas.
4. Participantes não são duplicados; classificação futura deriva do mundo; dependências com DAT estão conciliadas.
5. Validador de catálogo passa e exemplos de classificação/fases são testáveis, inclusive empate e participante inelegível.
6. O relatório diferencia pesquisado, estimado economicamente e pendente.

## Não fazer

Programar motor, telas ou simular o mundo; executar outra CON; tratar principal como cobertura completa; aplicar a copa nacional aberta a todos às competições internacionais; afirmar dados não verificados.

**Parar após a entrega desta task.**

---

# CON-006 — Catálogo OFC

**Estado:** NAO_INICIADA. **Dependência:** TASK-007; D03 para participantes/estado temporal fora da cobertura.  
**Área:** Oceania futebolística.  
**Arquivos:** data/catalog/continental/ofc.json; data/sources/ofc.json; docs/entregas/CON-006.md.  
**Escopo funcional:** seções 6, 19, 20, 21, 22 e 28.

## Trabalho autorizado

- Levantar o inventário completo de torneios de clubes deste bloco: Competições de clubes principais, secundárias e classificatórias que realmente existam nas edições pertinentes. Ausência de um segundo nível deve gerar lacuna/decisão, nunca competição inventada como real.
- Pesquisar em organizadores oficiais edição, formato, participantes iniciais, vagas por associação, classificatórios, fases, byes, desempates, agregado, prorrogação/pênaltis, substituições, mandos e datas.
- Definir supercopas/recopas aplicáveis e dependência de campeões anteriores. Conservar dados-base de elencos de 2026; o torneio inicial não autoriza atualizar todos os vínculos.
- Registrar participantes da edição inicial e fórmulas que selecionam participantes nas edições seguintes a partir do SAVE; não reimportar campeões reais todo ano.
- Mapear relações com DAT de cada associação. Clube ausente da base é pendência explícita; apresentar adaptação e efeito na cobertura de 96 países, sem acrescentar país nem excluir classificado silenciosamente.
- Aplicar suspensão universal do jogo em lugar da regra real divergente. Separar formato esportivo pesquisado de valores de premiação calibrados para jogabilidade.
- Configurar parâmetros de premiação por vitória/avanço, origem contábil e datas de exigibilidade; impedir remuneração duplicada de evento.
- Auditar fontes por campo/edição e pontos ainda desconhecidos. Calendário deve ser compatível com ligas anuais e cruzadas; registrar conflito para resolução, não sobrecarregar clube artificialmente.

## Pontos de parada

Inventário → um torneio/nível por vez → relações de classificação → calendário → participantes ausentes → validação conjunta. Se faltar tempo ou fonte, checkpoint e EM_ANDAMENTO/BLOQUEADA; a próxima resposta continua esta CON.

## Aceite

1. Todas as categorias existentes e pertinentes do bloco foram inventariadas; secundárias e classificatórias têm cobertura explícita.
2. Cada torneio tem regras executáveis pelo schema, IDs referenciáveis, edição/corte e fontes primárias prioritárias.
3. Nenhuma ausência real de torneio é escondida por uma competição inventada; adaptação está decidida por Lucas.
4. Participantes não são duplicados; classificação futura deriva do mundo; dependências com DAT estão conciliadas.
5. Validador de catálogo passa e exemplos de classificação/fases são testáveis, inclusive empate e participante inelegível.
6. O relatório diferencia pesquisado, estimado economicamente e pendente.

## Não fazer

Programar motor, telas ou simular o mundo; executar outra CON; tratar principal como cobertura completa; aplicar a copa nacional aberta a todos às competições internacionais; afirmar dados não verificados.

**Parar após a entrega desta task.**

---

# CON-007 — Catálogo INTERCONTINENTAL

**Estado:** NAO_INICIADA. **Dependência:** TASK-007; D03 para participantes/estado temporal fora da cobertura.  
**Área:** Torneios mundiais/intercontinentais de clubes.  
**Arquivos:** data/catalog/continental/intercontinental.json; data/sources/intercontinental.json; docs/entregas/CON-007.md.  
**Escopo funcional:** seções 6, 19, 20, 21, 22 e 28.

## Trabalho autorizado

- Levantar o inventário completo de torneios de clubes deste bloco: Competições mundiais/intercontinentais aplicáveis, periodicidades, edições, campeões classificantes e conflitos de calendário; não presumir que todo torneio ocorre anualmente.
- Pesquisar em organizadores oficiais edição, formato, participantes iniciais, vagas por associação, classificatórios, fases, byes, desempates, agregado, prorrogação/pênaltis, substituições, mandos e datas.
- Definir supercopas/recopas aplicáveis e dependência de campeões anteriores. Conservar dados-base de elencos de 2026; o torneio inicial não autoriza atualizar todos os vínculos.
- Registrar participantes da edição inicial e fórmulas que selecionam participantes nas edições seguintes a partir do SAVE; não reimportar campeões reais todo ano.
- Mapear relações com DAT de cada associação. Clube ausente da base é pendência explícita; apresentar adaptação e efeito na cobertura de 96 países, sem acrescentar país nem excluir classificado silenciosamente.
- Aplicar suspensão universal do jogo em lugar da regra real divergente. Separar formato esportivo pesquisado de valores de premiação calibrados para jogabilidade.
- Configurar parâmetros de premiação por vitória/avanço, origem contábil e datas de exigibilidade; impedir remuneração duplicada de evento.
- Auditar fontes por campo/edição e pontos ainda desconhecidos. Calendário deve ser compatível com ligas anuais e cruzadas; registrar conflito para resolução, não sobrecarregar clube artificialmente.

## Pontos de parada

Inventário → um torneio/nível por vez → relações de classificação → calendário → participantes ausentes → validação conjunta. Se faltar tempo ou fonte, checkpoint e EM_ANDAMENTO/BLOQUEADA; a próxima resposta continua esta CON.

## Aceite

1. Todas as categorias existentes e pertinentes do bloco foram inventariadas; secundárias e classificatórias têm cobertura explícita.
2. Cada torneio tem regras executáveis pelo schema, IDs referenciáveis, edição/corte e fontes primárias prioritárias.
3. Nenhuma ausência real de torneio é escondida por uma competição inventada; adaptação está decidida por Lucas.
4. Participantes não são duplicados; classificação futura deriva do mundo; dependências com DAT estão conciliadas.
5. Validador de catálogo passa e exemplos de classificação/fases são testáveis, inclusive empate e participante inelegível.
6. O relatório diferencia pesquisado, estimado economicamente e pendente.

## Não fazer

Programar motor, telas ou simular o mundo; executar outra CON; tratar principal como cobertura completa; aplicar a copa nacional aberta a todos às competições internacionais; afirmar dados não verificados.

**Parar após a entrega desta task.**

# Anexo A — Escopo funcional integral preservado

O texto abaixo preserva a versão 5 do escopo e suas evidências históricas. As correções operativas de 07/12/2026 estão no corpo deste planejamento, especialmente na seção 6, em docs/decisoes/2026-12-07-decisoes-finais-revisao-task-002.md e no escopo vigente docs/futebas/referencias/Jogo_Futebol_Escopo_Oficial.md. Em conflito, a decisão final aprovada e o escopo atualizado prevalecem.

# Jogo de Futebol — Escopo Oficial

**Autor das decisões:** Lucas Marcelino Neves.  
**Consolidação:** 4 de dezembro de 2026, horário de Brasília.  
**Última atualização funcional:** 7 de dezembro de 2026 — cobertura fixada em 96 países, preparação dos atributos e das finanças, validação dos excedentes antes da liberação, contratos aleatórios de dois a quatro anos nos outros clubes, renovações de um a cinco anos, livres e pré-contratos fora da janela, elenco de 16 a 50 com até 26 relacionados, reposição automática e jovens emergenciais, suspensões de uma partida e premiação no encerramento de cada liga.  
**Dados-base e elencos:** 2026, conforme o arquivo fornecido por Lucas.  
**Estrutura e início:** calendários anuais em janeiro de 2027, com divisões de 2027; calendários cruzados na temporada 2026/27, com início no mês correspondente de 2026.  
**Situação registrada nesta cópia histórica:** o escopo funcional foi consolidado; consulte STATUS.md para o progresso atual.  
**Nome público definitivo:** Gestor de Futebol; FUTEBAS pode permanecer em identificadores técnicos.

## 1. Finalidade e autoridade deste documento

Este documento registra o contexto completo definido nesta conversa: funcionalidades originalmente solicitadas, sugestões posteriormente aprovadas e correções finais do usuário. Sua finalidade é preservar o entendimento para futuras consultas e para a elaboração posterior do projeto técnico e da implementação.

O trabalho autorizado nesta etapa é escopar, documentar e preparar a base de dados, incluindo atributos e valores financeiros. Não é implementar o jogo, escolher uma stack definitiva, criar banco de dados, publicar um site ou iniciar integrações.

Quando Lucas pedir “o contexto do jogo”, a referência será a versão atual deste documento. A resposta deverá recuperar o escopo completo e bem descrito, e não somente as últimas decisões ou um resumo genérico. Se pedir explicitamente um resumo, poderá ser apresentada uma versão abreviada.

Este documento deve ser atualizado quando houver novas decisões. Não se devem introduzir silenciosamente novas regras, transformar possibilidades em requisitos aprovados ou misturar decisões de projetos anteriores com este projeto.

As regras funcionais estão consolidadas. Catálogos reais, parâmetros numéricos de equilíbrio, algumas regras de fronteira e o desenho técnico permanecem para detalhamento futuro, conforme a seção 25. Isso não invalida as funcionalidades aprovadas.

## 2. Visão do jogo

O jogo será um simulador de gestão de futebol jogado no navegador. Seu objetivo principal é a diversão pessoal de Lucas, sem foco inicial em comercialização.

O usuário administra um clube: elenco, formação, tática, transferências, funcionários, estrutura, base, contratos, patrocínios e finanças. Não controla diretamente jogadores em campo.

O diferencial pretendido é um mundo de futebol persistente, contextual e interligado. As decisões produzem consequências esportivas, financeiras, humanas e comerciais. Outros clubes continuam atuando no mesmo mundo, disputando competições, negociando atletas e formando suas próprias histórias.

O jogo precisa oferecer liberdade para boas e más decisões. Não deverá impedir automaticamente uma escolha apenas porque ela cria risco financeiro ou esportivo. Deverá mostrar suas consequências previsíveis e permitir que crises se desenvolvam quando o usuário assume riscos.

### 2.1. Princípios fundamentais

- Aleatoriedade com coerência: cada simulação utiliza novas variações probabilísticas, mas qualidade, contexto e decisões continuam relevantes.
- Contexto antes de penalidades automáticas: a importância de um acontecimento depende da situação de cada clube e pessoa.
- Consequências compreensíveis: relatórios e indicadores devem ajudar a entender o que ocorreu.
- Sistemas conectados: futebol, moral, relações, torcida, imprensa, finanças e mercado interagem sem reações exageradas ou ciclos infinitos de punição.
- Economia saudável: administrar bem deve permitir pagar obrigações, formar reservas e investir no crescimento, sem exigir conquistas extraordinárias ou vendas emergenciais recorrentes apenas para sobreviver.
- Gestão manual: as decisões de gestão são do usuário. Não haverá delegação gerencial nesta versão do escopo.
- Exceções expressas à gestão manual: durante a partida, o treinador faz as substituições automaticamente; se o profissional ficar abaixo de 16 atletas, o sistema promove jovens aleatórios da base para repor o mínimo. Os demais clubes e a evolução do mundo também são simulados pelo jogo.
- Longevidade: não há um ano predeterminado de encerramento da carreira. Aposentadorias são compensadas por novas gerações.
- Saves diferentes: cada carreira pode produzir trajetórias, campeões, mercados e histórias distintas.
- Novas ideias devem ser apresentadas antes de serem incorporadas como regras aprovadas.

### 2.2. Exemplo de integração entre sistemas

Vender um capitão pode gerar receita e reduzir salários, mas também alterar a liderança, a satisfação do elenco, a reação da torcida e o desempenho. Um reforço pode melhorar a equipe e o interesse comercial, mas aumentar despesas e gerar insatisfação em quem perde espaço. Nenhum desses efeitos deve ser obrigatório ou idêntico em todos os contextos.

## 3. Acesso, conta e saves

- O jogo será acessado pelo navegador, com login e senha.
- Cada conta poderá manter até cinco saves.
- Após entrar, o usuário verá um painel com as opções de carregar um jogo existente ou iniciar um novo jogo, respeitando esse limite.
- Cada save conterá sua própria carreira, calendário, estado do mundo, contratos, resultados e históricos.
- Carregar um save recupera aquela carreira; iniciar outro cria uma nova trajetória possível.
- Login, autenticação e persistência são requisitos futuros. Nada disso será implementado nesta etapa de documentação.

## 4. Navegação e telas

O menu principal não usará uma sidebar lateral. Será uma página com rolagem vertical e vários cartões ou painéis, como um catálogo de páginas. Cada painel leva a uma área de gestão.

| Área | Finalidade |
| --- | --- |
| Próxima partida | Consultar o confronto, ajustar o preço específico quando aplicável e iniciar a simulação. |
| Calendário | Visualizar o calendário anual do clube, jogos realizados e futuros. |
| Elenco e táticas | Consultar jogadores, escolher formação, posicionamento e estilo de jogo. |
| Transferências | Buscar atletas, negociar compras, vendas e empréstimos e acompanhar contratos. |
| Funcionários | Contratar e acompanhar treinador, treinador de goleiros, fisioterapeuta e diretor de futebol. |
| Treinamento e evolução | Acompanhar evolução do profissional e dos juniores, sem comandar treinos. |
| Redes sociais e notícias | Acompanhar matérias, repercussões e manifestações da torcida dentro do save. |
| Estádio | Gerenciar ingressos, capacidade, conforto, obras e alternativas durante intervenções. |
| Categorias de base | Acessar comissão de base e base de juniores como duas subtelas. |
| Financeiro | Consultar caixa, extratos, obrigações, receitas e projeções. |
| Patrocínios | Consultar contratos atuais, propostas e negociar condições. |
| Competições | Explorar países, ligas, copas e demais torneios. |
| Estatísticas do clube | Consultar títulos, histórico esportivo, recordes e estatísticas de jogadores. |

A organização visual detalhada poderá ser refinada depois, preservando a navegação por catálogo e todas as funções. Não se presume uma tela de partida com controle direto nem um editor de sessões de treinamento.

## 5. Papel do usuário e do treinador

O usuário é o gestor com decisão final sobre formação e tática, mesmo com um treinador contratado.

O treinador é um funcionário. Pode sugerir formação e estilo de jogo, mas não impõe escolhas. Possui especialidades e preferências próprias. Usar um estilo que ele domina tende a melhorar a execução; escolher outro pode reduzir sua contribuição.

A compatibilidade não depende apenas do treinador. O elenco e o clube também podem não estar adaptados ao estilo dele. Portanto, contratar um bom treinador não garante sucesso imediato, e seguir sua sugestão não elimina a necessidade de avaliar os jogadores disponíveis.

Durante a simulação da partida, o treinador decide as substituições. O usuário não interrompe o confronto para comandar mudanças.

As decisões gerenciais do usuário permanecem manuais, com as exceções expressamente aprovadas de substituições pelo treinador e reposição automática do elenco pela base quando abaixo de 16. A possibilidade de delegação gerencial adicional só será reconsiderada se Lucas solicitar depois que o jogo estiver pronto.

## 6. Mundo, calendário e temporada inicial

### 6.1. Dados de 2026 e estrutura competitiva de 2027

A data dos dados-base e a temporada da estrutura competitiva são referências distintas. Esta definição substitui a orientação anterior de usar 2026 como referência única para tudo.

Os jogadores, treinadores, elencos e vínculos iniciais terão como referência o arquivo de 2026 fornecido por Lucas. Atualizar a divisão de um clube para 2027 não significa substituir seu elenco pelo elenco real de 2027.

| Tipo de calendário | Início da carreira | Estrutura competitiva inicial | Elencos e dados-base |
| --- | --- | --- | --- |
| Anual, como o brasileiro | Janeiro de 2027 | Competições de 2027, com os acessos e rebaixamentos que definem seus participantes | Dados de 2026 do arquivo de Lucas |
| Cruzado, como os europeus mencionados | Mês correspondente ao início da temporada em 2026 | Temporada 2026/27; não antecipar promoções ou rebaixamentos de uma edição ainda não encerrada | Dados de 2026 do arquivo de Lucas |

Exemplo de configuração fornecido por Lucas: o Botafogo pode começar com o elenco do início de 2026 e estar na Série B na estrutura inicial de 2027 indicada por ele. Esse exemplo registra a combinação pretendida entre elenco e divisão; não constitui verificação externa da situação esportiva real do clube.

- As competições anuais começam com a composição atualizada para 2027, incluindo clubes promovidos e rebaixados.
- Competições de calendário cruzado ainda não encerradas usam a edição 2026/27 e começam no mês correspondente de 2026, mantendo os elencos-base de 2026. Não se presume um início na rodada em andamento no mundo real.
- O calendário da interface continua anual; as temporadas podem atravessar dois anos civis.
- Os jogos já disputados permanecem acessíveis no calendário.
- Após o início, transferências, evolução e resultados seguem a simulação própria do save. Manter elencos-base de 2026 na criação não congela esses elencos para sempre.
- As outras ligas precisam manter uma situação temporal coerente com a data mundial do save. Seu estado ao iniciar uma carreira em um país de calendário diferente será detalhado junto do catálogo, sem confundir elenco-base com composição da competição.

Os meses e dias exatos por país, a composição de cada divisão e os recortes de datas individuais serão conferidos na preparação dos dados. A regra geral de calendário anual em 2027 e calendário cruzado em 2026/27 já está definida.

### 6.2. Continuidade do mundo

Os outros clubes continuam disputando jogos, contratando, vendendo, renovando vínculos, pagando obrigações e reagindo aos próprios problemas. Seu comportamento precisa considerar necessidades reais, e não apenas servir às ações do usuário.

Todas as mecânicas de gestão aplicáveis ao clube do usuário também devem funcionar nos clubes controlados pelo jogo: transferências, pré-contratos, renovações, base, reposição do elenco, comissões, infraestrutura, patrocinadores, receitas, despesas e decisões esportivas. A diferença é quem decide: o usuário administra seu clube, e a simulação administra os demais conforme contexto, recursos e objetivos. Não basta simular apenas partidas enquanto o restante dos clubes fica economicamente parado.

O jogo acompanha envelhecimento, aposentadorias, novos jogadores e novos treinadores. O mundo não termina quando os profissionais reais deixam de atuar.

### 6.3. Arquivo fornecido e enriquecimento das características

Lucas fornecerá um arquivo com jogadores, treinadores, clubes, estádios, capacidades e vínculos. Não preencherá as características esportivas de jogadores e treinadores.

O assistente será responsável por preparar um arquivo enriquecido com essas informações: posições quando faltantes, atributos, overall, intervalo de potencial e perfis dos treinadores, incluindo estilos e especialidades compatíveis com este escopo.

EA Sports FC e eFootball, anteriormente FIFA e PES, servirão como referências quando houver dados acessíveis e adequados ao recorte de 2026. Quando não houver cobertura, os valores serão estimados de forma coerente com o perfil e as informações disponíveis. Para treinadores sem avaliação equivalente nessas referências, será construído um perfil voltado às mecânicas do jogo.

Dados consultados e estimados serão distinguíveis; estimativas não serão apresentadas como valores oficiais desses jogos. A escala e a coerência entre fontes precisam ser ajustadas ao modelo de atributos do projeto. O arquivo de Lucas terá sua estrutura e seus vínculos conferidos antes do enriquecimento, preservando as informações fornecidas e apontando inconsistências em vez de corrigi-las silenciosamente.

Essas características definem o ponto de partida. Potencial dinâmico, evolução, aposentadorias e demais mudanças posteriores são calculados pelo jogo durante a carreira.

## 7. Motor de simulação de partidas

### 7.1. Único modo de simular

As partidas do clube controlado pelo gestor usam apresentação minuto a minuto com duração aproximada de dez segundos reais. As demais partidas usam o mesmo núcleo probabilístico, atributos, regras, táticas e consequências. O processamento da IA ocorre em segundo plano e sem animação, interação do usuário ou espera artificial. O tempo de apresentação pertence à interface do clube controlado. Durante a apresentação, os demais compromissos elegíveis da data são calculados e consolidados em paralelo. O objetivo é concluir o mundo até o oitavo segundo e apresentar a rodada até 200 ms após o fim visual, com classificação já disponível e sem uma etapa adicional de espera. O servidor libera os acontecimentos de acordo com a revelação autorizada.

O usuário inicia e acompanha até o fim. Não haverá um modo rápido separado nem outro modo interativo para substituir ou ajustar tática durante o jogo. As substituições serão feitas pelo treinador.

O tratamento de acréscimos, prorrogação e disputa de pênaltis dentro dessa duração aproximada será detalhado conforme as competições. A duração solicitada é uma meta de experiência, não uma justificativa para omitir resultados ou regras necessários ao confronto.

### 7.2. Fatores que influenciam a partida

- Qualidade e características individuais dos atletas.
- Qualidade coletiva e equilíbrio da escalação.
- Formação, posicionamento e confronto entre estilos.
- Adaptação às funções e posições.
- Compatibilidade entre treinador, proposta de jogo e elenco.
- Condição física, desgaste e sequência de jogos.
- Forma recente, moral e motivação.
- Relações internas, liderança e conflitos relevantes.
- Mando de campo e ambiente da torcida.
- Importância do jogo e objetivos de cada lado.
- Pressão, expectativas e situação esportiva.
- Crises financeiras e salariais, por seus efeitos no ambiente e na preparação.
- Reputação e tradição, com efeitos controlados e principalmente indiretos.
- Variação probabilística dos acontecimentos.

Tradição não deve garantir uma vantagem permanente a um time tradicional com elenco ruim. Deve influenciar sobretudo expectativas, pressão, torcida e capacidade de atrair profissionais.

### 7.3. Aleatoriedade e coerência

Repetir a simulação de um mesmo confronto deverá permitir novas partidas, variando placar, chances, autores dos gols, cartões, lesões e demais eventos. O motor não ficará preso a um roteiro que sempre produz os mesmos acontecimentos.

Isso não significa proibir coincidências: placares e eventos podem se repetir naturalmente. A intenção é variabilidade, não forçar artificialmente um resultado inédito em toda execução.

Times fortes têm maior probabilidade de vencer, mas não vitória garantida. Times fracos podem surpreender. Ao longo de muitas partidas, qualidade, boas decisões e contexto precisam ter efeito observável.

O confronto de estilos importa: um time inferior pode explorar características específicas do favorito. Contra-ataques, espaços, jogo aéreo e controle do meio devem ter efeitos coerentes com os atletas envolvidos.

### 7.4. Acontecimentos integrados

A partida deve gerar acontecimentos relacionados entre si: criação de chances, finalizações, gols, faltas, cartões, expulsões, lesões e substituições. As estatísticas finais precisam corresponder ao que aconteceu, em vez de serem números independentes sorteados depois.

Lesões e cartões terão componentes aleatórios contextualizados. Uma maratona de jogos, por exemplo, aumenta o desgaste e pode elevar a propensão a lesões. Não se deseja uma sequência fixa de autores de gols, cartões ou lesões.

### 7.5. Relatório pós-jogo

O resultado deve vir acompanhado de estatísticas e de uma explicação breve sustentada pela simulação: criação sem aproveitamento, fragilidade em determinado setor, desgaste ou dificuldades diante do estilo adversário.

O relatório não inventará motivos apenas para justificar um placar. Também servirá de base para notícias, moral, históricos e análises futuras.

## 8. Elenco, formação e atributos

### 8.1. Limites

- Elenco profissional: mínimo de 16 e máximo de 50 jogadores, em todos os clubes.

Na preparação inicial do JSON, se um clube tiver mais de 50 atletas, apenas o excedente será colocado como livre. A seleção precisa de validação esportiva: preservar jogadores conhecidos, relevantes, promessas e cobertura das posições. A ordem no arquivo jamais autoriza a dispensa; Harry Kane na posição 55 continua protegido. Priorizar jogadores de menor relevância entre os não conhecidos ou comprovadamente pouco utilizados. A ausência de dados de utilização não comprova que o atleta não joga. Registrar as escolhas e sua fundamentação; se não houver excedentes seguros, revisar os nomes em vez de dispensar automaticamente um jogador importante. Esta correção da base inicial não substitui as decisões manuais de gestão durante o save.

- Relacionados por partida: no máximo 26 jogadores, contando titulares e reservas. Esse limite não é a quantidade permitida de substituições.
- Juniores: mínimo de zero e máximo de 30 jogadores.

As operações devem respeitar esses limites, inclusive quando houver chegadas e saídas futuras já contratadas. A avaliação de vagas deve considerar a data efetiva de cada operação, evitando acordos que provoquem ultrapassagem do teto. Estar no profissional não garante ser relacionado para a partida.

Se qualquer clube ficar abaixo de 16 profissionais, jogadores aleatórios de sua base serão promovidos automaticamente até completar o mínimo. A regra vale igualmente para o clube do usuário e para todos os demais, inclusive quando a redução decorre de contratos encerrados. Não se devem prolongar vínculos vencidos à força para preservar o limite.

A promoção emergencial é uma exceção expressa à gestão manual e deve formalizar o vínculo profissional e os efeitos salariais pelos parâmetros equilibrados do jogo. Promove apenas a quantidade necessária para completar 16; não preenche o elenco até 50.

Se a base estiver vazia ou não tiver jovens suficientes, o jogo gerará apenas a quantidade de jovens emergenciais necessária para completar a reposição e promovê-los ao profissional. A solução foi expressamente aprovada e vale para todos os clubes. Não gera atletas extras para encher a base nem para elevar o profissional acima do mínimo de 16. Os novos atletas passam a ter vínculo, salário e evolução de acordo com os parâmetros do jogo.

O jogador emprestado conta no elenco ativo do destino, que paga 100% do salário enquanto a origem deixa de pagar. Validar admissões e retornos pelas datas efetivas e coexistência; vaga pode ser ocupada temporariamente se disponível no retorno. Não exceder 50, cancelar retorno obrigatório ou dispensar automaticamente. Lesão/suspensão não encerra vínculo. Abaixo de 16, promover somente jovens necessários e gerar apenas o déficit se a base for insuficiente.

### 8.2. Formação e posicionamento

O usuário escolhe a formação e pode arrastar os atletas, mantendo a estrutura por setores. Em um 4-3-3, por exemplo, ficam três jogadores no meio-campo, mas o usuário pode posicioná-los de maneiras diferentes dentro das áreas permitidas.

O arraste não deve transformar a formação escolhida em uma quantidade arbitrária de jogadores por setor. Áreas, posições elegíveis e regras para formações alternativas serão detalhadas no desenho da tela.

### 8.3. Estilos de jogo

O usuário poderá definir propostas como jogo reativo, contra-ataque, proposição, posse de bola, jogo vertical, maior controle, postura defensiva, ofensiva ou equilibrada.

Essas escolhas precisam influenciar o motor e respeitar as características do elenco. A organização exata dos controles pode separar dimensões complementares, sem presumir que todas essas expressões sejam opções mutuamente exclusivas.

### 8.4. Atributos, overall e posições

Os jogadores terão atributos de futebol inspirados na leitura de cartas de jogos como FIFA, incluindo passe, chute e velocidade, além dos atributos necessários para representar funções diferentes. O overall será uma síntese desses atributos; sua fórmula e a escala exata serão definidas depois.

Nas posições naturais ou dominadas, o atleta aproveita melhor suas qualidades. Fora delas, o desempenho e a avaliação efetiva podem cair conforme adaptação e características.

Um meia pode atuar como volante com pouca perda se souber desempenhar a função. Um centroavante alto, lento e especializado em cabeceio pode perder muito rendimento como segundo atacante ou armador, enquanto um centroavante técnico e móvel pode se adaptar melhor. Um atacante improvisado no gol sofrerá perda muito maior.

Será possível desenvolver adaptação gradual a uma posição mediante uso, dentro do que suas características permitem. Trocar repetidamente a posição não deve criar capacidades físicas ou técnicas incompatíveis com o atleta.

### 8.5. Qualidade e estado atual

Qualidade permanente, forma recente, condição física e moral serão conceitos distintos. Uma fase ruim não apaga automaticamente atributos; uma grande sequência não transforma instantaneamente um jogador limitado em craque.

## 9. Treinamento, evolução e potencial dinâmico

### 9.1. Acompanhamento, não comando de treinos

A tela de treinamento exibirá informações do profissional e da base. Não haverá sessões, exercícios ou rotinas de treinamento para o usuário configurar.

Para cada atleta, será possível acompanhar:

- Pontuação e atributos atuais.
- Evolução no último mês.
- Potencial estimado em intervalo, não como número exato garantido.
- Grau de confiança da estimativa.
- Histórico e tendência de evolução em períodos maiores, como três, seis e doze meses.
- Qualidade na chegada, evolução acumulada, minutos disputados quando aplicável e variação do valor de mercado.

O objetivo é ajudar a avaliar contratações, desenvolvimento, permanência, promoção ou venda.

### 9.2. Potencial e desenvolvimento

O potencial será dinâmico. Um atleta pode ter boa perspectiva e não evoluir; ter uma perspectiva modesta e surpreender; crescer em um save e estacionar em outro.

O intervalo exibido é uma estimativa revisável, não um teto rígido. Ele pode ser atualizado conforme evidências e trajetória. O jogo não deve prometer que todo atleta com estimativa alta atingirá seu limite superior.

Os jogadores reais começam com qualidades compatíveis com os dados de referência. A variabilidade futura deve respeitar características e plausibilidade, evitando tratar todo atleta comprovadamente muito limitado como provável futura lenda. Surpresas continuam possíveis dentro de uma distribuição equilibrada.

### 9.3. Trajetórias e fatores de evolução

As carreiras podem incluir desenvolvimento precoce, crescimento gradual, explosão tardia e estagnação. Tendências iniciais não serão destinos imutáveis.

Idade, qualidade, perfil, minutos adequados no profissional, comissão técnica, condição física, adaptação, estabilidade e lesões influenciam a evolução. Excesso de jogos e longos períodos sem atuar podem prejudicar profissionais. Juniores evoluem pelo sistema da base, sem depender de competições de base inexistentes neste escopo.

Os atributos podem evoluir de maneira diferente. Um veterano pode perder velocidade e melhorar em posicionamento ou passe. Um mês sem crescimento não basta para classificar uma contratação como ruim.

O investimento na comissão e na estrutura cria melhores condições; não garante evolução, craques ou lucro.

## 10. Transferências e contratos

### 10.1. Busca e análise

A área de transferências permitirá buscar jogadores por posição, overall, idade e situação de mercado: listado para transferência, listado para empréstimo ou não listado. O nome visual final dessa última categoria pode ser refinado.

O usuário poderá consultar histórico de temporadas anteriores, partidas, gols, assistências, cartões e lesões, além de atributos, evolução e potencial. Um atleta não listado continua podendo ser alvo de interesse, com dificuldade conforme seu contexto.

### 10.2. Venda imediata

- Nome aprovado: venda imediata, substituindo “leilão”.
- Só funciona com a janela de transferências aberta.
- O jogo determina o clube comprador.
- O clube vendedor recebe imediatamente 80% do valor de mercado do atleta.
- O dinheiro entra no caixa no momento da operação.
- O jogador deixa o elenco imediatamente.
- O jogador é obrigado a aceitar o contrato do comprador nessa modalidade.

Essa é uma conveniência explícita do jogo. A obrigação de aceitar vale para a venda imediata; não elimina a negociação e a possibilidade de recusa em transferências normais. A operação também deve ser conciliada com os limites do elenco.

### 10.3. Venda negociada

O usuário pode colocar o atleta na lista de transferências. Com a janela aberta, outros clubes podem apresentar propostas.

Será possível negociar valor total, entrada, parcelas, datas de vencimento e data de saída. As receitas serão creditadas conforme o contrato, não integralmente no momento do aceite quando houver pagamentos futuros.

Uma proposta parcelada pode facilitar a compra por um clube com pouco caixa imediato. Um clube vendedor que precisa de recursos urgentes pode preferir uma oferta menor à vista. Um valor total maior não significa necessariamente uma proposta melhor.

### 10.4. Compra negociada

A compra também envolverá negociação com o clube e, separadamente, com o jogador. O clube pode aceitar a transferência e o jogador recusar as condições pessoais.

Salário, papel esperado, reputação, perspectivas esportivas, adaptação, espaço no elenco, relação com o diretor de futebol e contexto do destino influenciam a aceitação. Contratar um atleta de um time de elite para um clube pequeno tende a ser mais difícil, mas a dificuldade depende da situação individual.

O salário passa a compor a folha conforme o início efetivo da responsabilidade contratual. Taxa de transferência e pagamentos futuros devem aparecer no financeiro.

### 10.5. Datas de saída e apresentação

Compra e venda podem ter execução futura, por exemplo, liberação em três meses ou na próxima janela. A negociação pode ser aceita antes da saída efetiva, mantendo coerência sobre quem utiliza o jogador e quem paga suas obrigações em cada período.

A elegibilidade de apresentação e registro deve ser compatível com a modalidade. Pré-contratos podem ser assinados fora da janela, e jogadores livres podem ser contratados e atuar fora dela conforme a seção 10.12. A venda imediata permanece expressamente limitada à janela aberta. Demais acordos de transferência com jogador ainda vinculado precisam respeitar sua regra de registro e liberação.

### 10.6. Empréstimos

- É possível disponibilizar jogadores para empréstimo e contratar atletas emprestados.
- Durante o empréstimo, o clube que recebe o jogador paga 100% do salário.
- O clube de origem deixa de pagar o salário a partir da saída efetiva durante o período acordado.
- Não haverá divisão negociável de salário nesta regra.
- Condições, duração, datas e demais cláusulas aplicáveis serão negociáveis conforme o modelo de contrato.

### 10.7. Cláusulas e contrapropostas

Foram aprovadas cláusulas opcionais como percentual de venda futura, bônus por partidas e opção de compra em empréstimos. Todas precisam ter efeitos corretos no contrato e no financeiro.

As contrapropostas deverão ser compreensíveis: necessidade de entrada maior, mudança nas parcelas ou liberação apenas depois de determinada competição, por exemplo. O usuário não deve depender de tentativas sem entender a razão das recusas.

Promessas voluntárias também podem fazer parte da negociação. Uma promessa só gera obrigação se o usuário decidir aceitá-la.

### 10.8. Inteligência de mercado dos clubes

Os clubes controlados pelo jogo decidem conforme orçamento, caixa, elenco, posições carentes, idade, estilo, relevância do atleta e objetivos. Não devem comprar sem necessidade nem dispor de dinheiro ilimitado.

Precisam pagar salários e parcelas, renovar contratos e repor saídas. Dificuldades econômicas podem criar oportunidades reais de mercado. A venda imediata é a exceção de conveniência já descrita, sem apagar a coerência financeira do restante do mundo.

### 10.9. Duração inicial padronizada dos contratos

Na criação de um novo save, a duração restante dos contratos dos jogadores vinculados a clubes será definida pelo jogo:

- Jogadores de todos os outros clubes: prazo restante sorteado individualmente entre dois, três e quatro anos.
- Jogadores do clube inicialmente escolhido pelo usuário: metade com dois anos restantes e metade com um ano restante.
- A seleção dos atletas do clube do usuário para cada grupo será aleatória.

O objetivo é simplificar a alimentação dos dados, a criação do save e a gestão das transferências, dispensando a pesquisa da duração contratual real de cada jogador. Os prazos restantes são relativos à data de início daquele save, seja em 2026 ou em 2027 conforme o calendário escolhido.

Essa inicialização ocorre uma vez, na criação do save. Não deve ser repetida ao carregar a carreira, avançar de temporada ou assumir outro clube depois de uma demissão. A partir do início, contratos evoluem conforme o tempo e as negociações do próprio mundo.

A distribuição inicial não autoriza renovar automaticamente os jogadores do usuário. Gestão e decisão de renovar continuam manuais. Os clubes controlados pelo jogo administram seus próprios contratos conforme a inteligência de mercado já aprovada.

Se o número de jogadores do clube do usuário for ímpar, os grupos terão diferença de um atleta e será sorteado qual grupo recebe o excedente. Com 25 jogadores, por exemplo, haverá 12 em um grupo e 13 no outro, com atletas e grupo maior definidos por sorteio.

A regra não define a duração dos contratos de funcionários nem transforma juniores sem contrato profissional em jogadores já contratados. Para novas contratações e renovações de jogadores, a duração negociável será de um a cinco anos. Atletas efetivamente sem clube, se existirem na base de dados, permanecem livres e não recebem um vínculo fictício para cumprir a inicialização.

Os outros clubes devem negociar renovações conforme interesse, qualidade, orçamento e vontade do atleta, com contratos e valores sustentáveis. A aleatoriedade inicial entre dois, três e quatro anos reduz a concentração dos vencimentos, mas não substitui a gestão contínua dos contratos.

### 10.10. Pré-contratos sem taxa de transferência

Será possível negociar e assinar pré-contrato com um jogador que reúna simultaneamente estas condições:

1. Seja maior de 23 anos.
2. Tenha seis meses ou menos restantes em seu contrato atual, ainda vigente.

Para uso de idade em anos completos, a expressão “maior de 23 anos” está interpretada como 24 anos ou mais; jogadores com 23 anos não são incluídos automaticamente. A idade e o prazo devem ser avaliados na data da negociação, e não apenas pela idade anotada no JSON de origem.

O pré-contrato acerta uma contratação futura, sem pagamento de taxa de transferência ao clube de origem. O jogador permanece vinculado ao clube atual até o encerramento do contrato vigente; não se trata de uma liberação imediata gratuita.

As condições pessoais, incluindo salário, precisam ser aceitas pelo atleta. Ausência de taxa de transferência não significa ausência de salário ou obrigação financeira no novo vínculo. Os compromissos futuros devem aparecer no planejamento financeiro.

A regra vale tanto para contratar atletas de outros clubes quanto para os clubes controlados pelo jogo contratarem jogadores do usuário. Ela deve criar oportunidades e também risco de perder atletas sem compensação quando não houver renovação.

O fim do vínculo vigente e a responsabilidade salarial precisam respeitar as datas efetivas; não pode haver cobrança duplicada do mesmo período por confusão entre o contrato atual e o futuro.

O pré-contrato pode ser assinado fora da janela. Cada jogador pode ter apenas um destino futuro firmado: depois da assinatura, operações incompatíveis, incluindo novo pré-contrato, renovação que impeça a saída ou venda imediata que apague o acordo, ficam bloqueadas. Não haverá cancelamento silencioso do compromisso.

A chegada ocorre após o término do vínculo anterior. A janela fechada não bloqueia a entrada e a atuação do atleta que chega após o encerramento de seu contrato, preservadas suspensões, condições físicas e os limites gerais de elenco e relacionados.

### 10.11. Alertas de vencimento e renovação

O usuário deve ser alertado quando os contratos dos jogadores de seu clube atingirem seis meses restantes. O alerta é para os contratos nessa faixa, inclusive de jogadores que ainda não cumpram a idade mínima para pré-contrato.

A informação deve permitir identificar o jogador, a data de vencimento e o prazo restante, distinguindo quem já está elegível para pré-contrato. O usuário decide se tenta renovar, negocia uma saída ou aceita o risco de perder o atleta.

Renovar depende de negociação e aceite do jogador; não há garantia de acordo apenas porque o clube deseja mantê-lo. O aviso não renova automaticamente e não transfere a decisão ao treinador ou diretor.

O avanço do calendário não pode fazer o alerta desaparecer por saltar a data exata do marco de seis meses. Ao assumir um clube durante a carreira, os contratos já nessa faixa também precisam estar identificáveis; o detalhamento dos avisos fica previsto na seção 25.1.

### 10.12. Jogadores livres e novos vínculos

Jogadores cujo contrato já terminou podem negociar com qualquer clube, independentemente da idade. A restrição de ser maior de 23 anos vale para antecipar o acordo por pré-contrato enquanto ainda há vínculo vigente; não impede contratar um jovem que já esteja livre.

Jogadores livres podem ser contratados e atuar fora da janela de transferências. A contratação depende do aceite das condições pessoais e respeita o teto de 50 atletas no profissional, o máximo de 26 relacionados por partida e as demais condições de elegibilidade do jogador. Não há taxa de transferência ao antigo clube.

Novos contratos e renovações admitem duração de um a cinco anos, negociada junto ao salário e às condições pessoais. As regras valem para todos os clubes do mundo simulado, sem garantir que o atleta aceite a proposta do usuário ou de outro clube.

## 11. Funcionários

Funcionários têm qualidade, custo e contribuição próprios. A escala de qualidade vai de uma a cinco estrelas, com profissionais melhores normalmente mais caros e mais eficazes.

| Funcionário | Contribuição |
| --- | --- |
| Treinador | Especialidade tática, sugestões de formação e estilo, execução da proposta e substituições durante as partidas. |
| Treinador de goleiros | Melhores condições de desenvolvimento dos goleiros, sem evolução garantida. |
| Fisioterapeuta | Melhora a recuperação de lesões conforme sua qualidade, sem eliminar toda incerteza ou todas as lesões. |
| Diretor de futebol | Rede de contatos e relações que facilitam negociações e podem influenciar dificuldade e condições de contratação. |

O diretor de uma estrela pode ter contatos limitados; profissionais mais qualificados podem abrir oportunidades e melhorar negociações. Não se presume que qualquer diretor conheça igualmente todos os jogadores.

Não haverá olheiro como funcionário contratável separado. A observação de jovens permanece como parte do funcionamento da comissão de base.

Treinadores iniciais serão reais, conforme os dados a fornecer. Os demais funcionários podem ser inventados pelo jogo. Novos treinadores também serão gerados com o passar das temporadas.

Os salários dos funcionários integram as despesas. Há uma vaga ativa para treinador, treinador de goleiros, fisioterapeuta e diretor de futebol; contratos de um a cinco anos e substituição antecipada com indenização informada. Não há olheiro contratável; observação de base pertence à comissão. Custos e efeitos das estrelas serão calibrados.

## 12. Moral, ambiente e pressão

### 12.1. Estados distintos

O sistema deve distinguir moral e satisfação dos jogadores, ambiente coletivo, confiança no trabalho, reação da torcida e avaliação da direção. Os envolvidos podem reagir de formas diferentes ao mesmo fato.

Resultados, clássicos, vendas importantes, contratações, salários atrasados, dívidas, liderança, promessas, conflitos e notícias podem afetar esses estados.

Os efeitos devem repercutir no desempenho, no mercado e no ambiente sem transformar qualquer acontecimento em alteração obrigatória de todos os indicadores.

### 12.2. Expectativa e contexto

Uma goleada sofrida em clássico importante pode ter grande impacto. Uma derrota sem importância, com reservas e objetivo já cumprido, pode ter pouco efeito negativo.

Exemplo de referência: o clube já é campeão, poupa os titulares antes de uma Libertadores e perde por 3 a 0 para o lanterna na última rodada. A derrota não deve automaticamente derrubar a moral do campeão. Para o adversário que luta contra o rebaixamento, a vitória pode ser extremamente importante.

A menção a um time sub-16 nesse exemplo ilustra uma escalação muito alternativa. Não cria automaticamente competições de base ou uma regra de uso de juniores no profissional sem promoção.

### 12.3. Relações, hierarquia e promessas

O elenco terá relações e hierarquia: capitão, líderes, jovens e recém-chegados podem ter diferentes influências. Amizades, integração e mentoria podem ajudar; conflitos e rivalidades podem atrapalhar.

Contratar o craque de um rival não provoca obrigatoriamente queda de moral. A reação depende de relações, antecedentes, disputa por espaço e percepção de cada grupo. Alguns podem gostar do reforço; outros podem rejeitá-lo.

Promessas sobre papel no time, reforços ou objetivos podem influenciar a confiança quando voluntariamente assumidas. O jogo não deverá cobrar promessas que o usuário não fez.

### 12.4. Recuperação e equilíbrio

A pressão deve ter caminhos de recuperação. Não se deseja um ciclo infinito em que derrota gera notícia, notícia derruba moral e novas notícias repetem a punição do mesmo fato indefinidamente.

Crises persistentes podem ser graves e levar à demissão, mas os fatores precisam ser contextualizados e distinguíveis de uma oscilação passageira.

## 13. Redes sociais e notícias

O painel de redes sociais e notícias apresentará matérias e repercussões dos acontecimentos do save: resultados da rodada, análises de atletas, clubes e treinadores, contratações, crises, revelações, recordes e disputas por títulos.

A torcida poderá cobrar, apoiar e reagir. A imprensa pode afetar a pressão e a moral, conforme alcance e relevância do acontecimento.

As notícias devem se apoiar no estado real da simulação. Rumores precisam ser identificados como rumores. Não se deve inventar uma dívida, lesão ou briga como fato se esse acontecimento não existe no mundo do save.

Histórias simuladas com profissionais reais são acontecimentos fictícios daquela carreira, não notícias sobre a vida real.

## 14. Estádio, público e bilheteria

### 14.1. Estrutura inicial

O estádio começa com a capacidade real correspondente aos dados do clube. As regras de posse, aluguel ou uso compartilhado, quando necessárias, serão detalhadas com o catálogo.

### 14.2. Preços

- O usuário define um preço padrão de ingresso por competição.
- Em jogos específicos, especialmente decisões e finais em que for mandante, pode ajustar o ingresso na tela de próxima partida.
- O preço aplicado à partida precisa ficar claro antes da simulação.

### 14.3. Público variável

O número de pagantes varia por partida e considera:

- Capacidade disponível e conforto.
- Tamanho e interesse da torcida.
- Valor cobrado.
- Fase do clube, moral e apoio da torcida.
- Adversário, rivalidade e atratividade do confronto.
- Importância esportiva, disputa por objetivos e caráter decisivo.
- Condições específicas do dia e variação aleatória coerente.

Um clube pequeno recebendo um grande tende a atrair mais interesse do que em um confronto pouco atrativo. Uma decisão tende a ter demanda maior do que um jogo sem relevância. Um estádio desconfortável com ingresso caro pode perder público.

A demanda deve combinar uma base relativamente estável com fatores da partida, evitando oscilações extremas sem explicação. A capacidade é um limite físico para os pagantes.

A receita de bilheteria da partida será o número de pagantes multiplicado pelo preço aplicado, entrando no caixa conforme a realização do jogo. Custos associados, quando definidos, devem aparecer separadamente.

### 14.4. Obras e alternativas

Melhorias podem ampliar capacidade e conforto. Têm custo e prazo. Uma intervenção com fechamento total impede a bilheteria no estádio durante a obra.

Foi aprovada a possibilidade de alternativas: interdição parcial de setores, eventualmente com prazo diferente, e aluguel de estádio temporário com custo e capacidade próprios. Essas opções não eliminam a consequência de uma obra; criam escolhas entre prazo, custo e receita preservada.

Maior conforto pode sustentar preços mais altos, sem eliminar a sensibilidade da demanda ao valor do ingresso.

## 15. Comissão de base e juniores

A área de categorias de base contém duas subtelas: comissão de base e base de juniores.

### 15.1. Comissão de base

No começo de cada mês, a comissão apresenta um relatório de jovens observados em peneiras. O relatório informa características, pontuações, overall médio, idade e potencial estimado.

O usuário escolhe quais candidatos incorporar aos juniores. A entrada na base não tem taxa de contratação. Isso não significa que manutenção da estrutura e funcionários sejam gratuitos.

O investimento na estrutura e na comissão pode melhorar oportunidades, acompanhamento e formação. Não garante a chegada de craques. Um clube pequeno ainda pode revelar um fenômeno; uma estrutura excelente pode passar um período sem talentos excepcionais.

### 15.2. Base de juniores

A base pode ter de zero a 30 jogadores. A tela apresenta os jovens já incorporados, suas características e seu histórico de evolução.

O usuário pode abrir um atleta e decidir promovê-lo. A promoção envolve negociação salarial e contrato profissional, respeitando o limite do elenco principal.

Além dessa promoção voluntária, há a promoção automática de jovens escolhidos aleatoriamente quando o profissional fica abaixo de 16 jogadores, conforme a seção 8.1. A regra vale para todos os clubes e não cria partidas ou competições de base.

Ao completar 20 anos sem ser promovido, o jovem deixa a categoria de base. Essa regra se aplica aos jogadores do grupo de juniores, não aos candidatos ainda não contratados que aparecem apenas no relatório de peneiras.

### 15.3. Sem competições de juniores

Os juniores aparecem apenas em relatórios e no acompanhamento de evolução. Não haverá partidas ou campeonatos próprios de base neste escopo.

### 15.4. Continuidade dos dispensados

Jovens que deixam o clube continuam podendo existir no mundo e procurar outros destinos. Um atleta dispensado pode ser encontrado depois em outro clube e até se desenvolver acima da expectativa inicial.

## 16. Financiamento de infraestrutura

Será possível financiar melhorias de estádio e estrutura da base. O financiamento está vinculado a infraestrutura; não se presume um empréstimo bancário genérico para qualquer gasto.

O usuário escolhe o valor desejado e negocia as condições disponíveis. Pela sugestão aprovada, a oferta e o limite consideram o projeto e a capacidade de pagamento. Não haverá crédito automaticamente ilimitado.

Os contratos contemplam valor financiado, taxa, prazo, parcelas, vencimentos e custo total. Prazos maiores terão condições de juros mais onerosas conforme a regra solicitada, com os números finais a calibrar.

As parcelas entram nas obrigações e projeções financeiras. A avaliação de capacidade para oferecer crédito não significa bloquear o uso do caixa já disponível por conta de compromissos futuros.

## 17. Financeiro

### 17.1. Objetivo

O financeiro será um extrato completo do clube: quanto há no caixa, quanto entra e sai, quais compromissos existem e qual o resultado esperado para o mês e para o ano.

Permitirá avaliar quanto pode ser gasto, quanto precisa ser arrecadado e quais efeitos uma contratação, obra ou financiamento terá no futuro.

O equilíbrio econômico é um requisito central de jogabilidade. Não é aceitável que uma boa gestão resulte sistematicamente em ausência de dinheiro por incompatibilidade entre valores de jogadores, salários, contratos e receitas. A economia precisa oferecer margem realista para manter o clube e crescer, com dificuldade proporcional ao contexto.

### 17.2. Liberdade para assumir risco

O jogo mostra compromissos futuros, mas não reserva automaticamente o dinheiro nem impede gastos por causa deles.

Exemplo obrigatório: com R$ 20 milhões no caixa e R$ 15 milhões a vencer na semana seguinte, o usuário pode gastar os R$ 20 milhões agora. A interface deve informar o risco, mas a decisão é permitida.

Quando faltarem recursos para obrigações vencidas, surgem atrasos e dívida. Salários atrasados e crise financeira afetam ambiente, moral, resultados, confiança e podem posteriormente levar à demissão.

Não se deve confundir caixa comprometido como informação com dinheiro bloqueado. Na insuficiência, o usuário escolhe a categoria; nela, pagar integralmente por ordem alfabética até a primeira obrigação que não caiba, sem parcial, salto, saldo negativo ou crédito. Manter a dívida e o restante em caixa; demissão somente no fim da temporada.

### 17.3. Despesas contempladas

- Salários dos jogadores sob responsabilidade do clube.
- Salários dos funcionários.
- Taxas de transferência, entradas e parcelas de compras.
- Obrigações e taxas de empréstimos de jogadores quando contratualmente aplicáveis.
- Obras de estádio e estrutura da base.
- Parcelas e juros de financiamento.
- Custos de alternativas de estádio, quando utilizadas.
- Bônus e cláusulas que se tornem exigíveis.
- Demais gastos efetivamente existentes nos sistemas aprovados.

### 17.4. Receitas contempladas

- Venda imediata de jogadores.
- Entradas e parcelas de vendas negociadas.
- Valores de empréstimos e cláusulas quando aplicáveis.
- Bilheteria de jogos em casa.
- Patrocínios, incluindo bônus contratuais quando cumpridos.
- Cotas televisivas proporcionais ao porte do clube, à divisão e à influência do futebol no país, conforme a seção 17.8.
- Premiações por classificação final nas ligas.
- Premiações por vitória e avanço de fase nas copas.
- Percentuais de venda futura e demais receitas contratuais aprovadas.

Receber financiamento aumenta o caixa, mas deve ser identificado como entrada de financiamento acompanhada de obrigação, sem ser confundido com receita esportiva recorrente.

### 17.5. Visões e projeções

A tela apresentará saldo atual, receitas e despesas detalhadas, médias mensais baseadas no histórico, recebimentos e pagamentos futuros, saldo projetado do mês e previsão anual.

Receitas contratadas devem ser separadas das estimadas. Uma parcela de patrocínio assinada não tem a mesma certeza de uma bilheteria futura ou de uma premiação por classificação ainda não obtida.

Foram aprovadas projeções conservadora, provável e otimista com hipóteses claras. A janela exata usada para calcular médias será definida depois e deverá ser visível ao usuário.

### 17.6. Impacto antes da confirmação

Contratações, vendas, obras e financiamentos devem mostrar seus efeitos previstos: pagamento imediato, parcelas, salários e mudança nas projeções. Essa visualização informa, não veta automaticamente decisões financeiramente arriscadas.

### 17.7. Equilíbrio econômico e responsabilidade pelos valores

Lucas delegou ao assistente a definição e a calibração dos valores econômicos. Não precisará preencher todos esses números no JSON de alimentação. Os parâmetros serão preparados considerando o conjunto dos sistemas, e não por tabelas independentes sem relação entre receitas e despesas.

Devem ser calibrados em conjunto:

- Valor de mercado dos jogadores, taxas de transferência e cláusulas.
- Salários e contratos de jogadores e funcionários.
- Patrocínios e seus bônus.
- Ingressos, público esperado e receita de bilheteria.
- Cotas televisivas.
- Premiações de ligas, copas, supercopas e competições internacionais.
- Custos de estrutura, obras, base e financiamentos já previstos no escopo.
- Caixa inicial, compromissos e capacidade econômica dos clubes controlados pelo jogo.

O objetivo é permitir que um clube bem administrado mantenha um elenco compatível com sua realidade, pague suas obrigações e acumule recursos para reforços ou melhorias ao longo de uma trajetória normal. Não deve ser obrigatório ganhar títulos, avançar excepcionalmente em torneios ou vender o principal atleta todos os anos apenas para compensar um déficit estrutural criado pelo balanceamento.

Isso não garante lucro em todo mês, para todo clube ou após qualquer decisão. Há sazonalidade de receitas, investimentos que consomem reservas, contratos ruins, dívidas e crises. A liberdade de gastar mesmo com contas futuras permanece integralmente válida. Boa administração deve ser recompensada; gastos incompatíveis com a capacidade do clube continuam podendo causar dificuldades e demissão.

Clubes grandes, pequenos, de divisões inferiores e de mercados diferentes terão escalas econômicas distintas. Uma receita menor deve vir acompanhada de custos e oportunidades compatíveis, sem transformar todos em igualmente ricos nem condenar sistematicamente clubes pequenos à insolvência.

As referências reais servirão para coerência e proporções. Os valores do jogo poderão ser ajustados para assegurar uma experiência economicamente saudável, sem apresentá-los como contratos ou cifras reais quando forem estimados ou calibrados.

### 17.8. Cotas televisivas

Cada clube terá receita de cota televisiva. O valor considerará conjuntamente:

1. Porte e alcance do clube, relacionados à sua dimensão e influência.
2. Divisão e nível competitivo em que participa.
3. Influência, popularidade e dimensão comercial do futebol no país.

Não haverá um mesmo valor fixo para todos os clubes do mundo. A combinação dos fatores deve preservar diferenças plausíveis e ser compatível com o equilíbrio geral. O fato de um clube ser grande em seu país não implica receber o mesmo que um clube de porte semelhante em outro mercado.

A cota será uma origem de receita identificável no extrato, no calendário de recebimentos e nas projeções. Valores já fixados e pagamentos devidos devem ser separados de estimativas para temporadas futuras. A periodicidade e as datas de crédito serão definidas na calibração; não há regra mensal ou anual já escolhida para essa receita.

Mudanças de divisão e de porte devem repercutir nas cotas futuras conforme regras claras de atualização. A mesma quantia não poderá ser contabilizada novamente como prêmio ou patrocínio. Todas as divisões jogáveis entram no modelo; cotas modestas não significam exclusão automática do sistema.

### 17.9. Verificação futura do equilíbrio

Na implementação, o balanceamento deverá ser avaliado por simulações de várias temporadas e diferentes variações aleatórias, com clubes de portes, divisões e países distintos. Não basta conferir se um clube de elite fecha uma temporada no positivo.

A avaliação deverá observar saldo operacional, disponibilidade de caixa nas datas de pagamento, atrasos, crescimento de reservas, capacidade de contratar e investir, evolução de salários e preços e situação dos clubes controlados pelo jogo.

Devem existir trajetórias sustentáveis de gestão prudente sem exigir desempenho excepcional constante. Estratégias de gastos excessivos devem continuar oferecendo risco real. Acúmulo ilimitado de dinheiro sem esforço, inflação descontrolada de salários ou falência generalizada também indicarão necessidade de ajuste.

As metas numéricas de margem, tempo para investir e distribuição de dificuldades serão definidas pelo assistente durante a calibração e documentadas. Não foram fixados valores monetários, percentuais de lucro garantido ou resultados de testes nesta etapa de escopo.

## 18. Patrocínios

### 18.1. Categorias e catálogo

O clube pode ter simultaneamente um patrocinador master e um patrocinador comum.

Haverá um catálogo de pelo menos 50 empresas reais para a categoria master e pelo menos 50 para a comum. As empresas exatas serão escolhidas depois. A eventual sobreposição entre os dois catálogos não foi definida.

As ofertas apresentadas serão de empresas reais, mas os contratos e condições são simulados no jogo, não alegações de parceria real.

### 18.2. Ofertas e contratos

A tela apresentará três opções de patrocinadores master e três de patrocinadores comuns quando houver ofertas para negociação. Também exibirá os patrocinadores atuais de cada categoria, vigência e termos assinados. Sem contrato vigente, será possível negociar um.

Ofertas e valores dependem de porte, reputação, fase, títulos, elenco, jogadores de destaque, moral e interesse comercial no clube. A seleção das empresas inclui variação aleatória compatível com esse contexto.

O usuário negocia valores e duração em anos. Exigir demais pode levar à recusa. Pagamentos podem ser mensais ou anuais conforme o acordo, entrando no financeiro nas datas previstas.

### 18.3. Perfis de proposta

As propostas poderão diferir: maior parcela fixa, bônus esportivos ou contratos mais longos com valor menor. A escolha não deve se reduzir sempre ao maior número inicial.

Renovação exige decisão do usuário; novas ofertas ficam disponíveis ao fim do contrato. Rescisão antecipada pode ocorrer com multa conhecida antes de confirmar. Obrigações existentes persistem nos termos pactuados.

## 19. Competições e premiações

### 19.1. Cobertura

A cobertura aprovada é de 96 países, com várias divisões conforme cada país e cobertura completa das competições previstas para o mundo do jogo. A solicitação inclui liga, copa nacional e supercopa para todos os países, além dos estaduais brasileiros, de outras copas nacionais aplicáveis, como copas da liga, e das competições continentais e intercontinentais.

Lucas forneceu o JSON de alimentação com 96 países e seus dados. O catálogo de competições deve ser conferido e complementado na preparação do jogo; a ausência de um torneio no JSON não autoriza removê-lo silenciosamente do escopo. A lista fica limitada aos 96 países do arquivo aprovado, sem importar automaticamente o catálogo de outro projeto.

A exigência de cobertura inclui todos os continentes e regiões futebolísticas do projeto: Europa, América do Sul, América do Norte, América Central e Caribe, África, Ásia e Oceania. Não deve haver foco exclusivo nas competições europeias ou sul-americanas.

Em cada região, devem ser contempladas tanto as competições principais quanto as secundárias e demais níveis existentes no catálogo aplicável. A Conference League e a Copa Sul-Americana foram citadas expressamente como exemplos de torneios que não podem ser esquecidos por estarem abaixo da principal competição continental.

Lucas reforçou expressamente que a exigência inclui as competições continentais secundárias dos outros continentes. O levantamento de África, Ásia, Oceania e da região de América do Norte, América Central e Caribe também deverá identificar e incluir seus torneios secundários aplicáveis; não basta cadastrar apenas a principal competição de cada região.

Nomes, existência, formatos e elegibilidade serão conferidos na etapa de levantamento. A solicitação de liga, copa e supercopa em todos os países fica registrada como cobertura desejada. Caso o levantamento encontre um país sem equivalente real de uma categoria solicitada, a lacuna deverá ser apresentada a Lucas para decidir uma adaptação; não se deve inventar uma competição e apresentá-la como real, nem retirar a categoria por conta própria. Também não se presume que todas as regiões possuam a mesma quantidade de níveis continentais.

Lucas definiu que os dados das competições serão reais: as ligas nacionais constam no JSON e o assistente pesquisará as competições continentais, incluindo suas edições, participantes iniciais, formatos e caminhos de classificação, com fontes adequadas. Esse levantamento faz parte da preparação do catálogo; registrar a tarefa não significa que a pesquisa já tenha sido concluída.

Para as copas nacionais, a regra específica do jogo é incluir todos os clubes daquele país presentes no mundo jogável, abrangendo as divisões cadastradas. Essa participação ampla é uma escolha expressa do usuário e prevalece sobre eventuais restrições reais de entrada. Supercopas e torneios continentais mantêm seus critérios próprios de participantes; não devem virar torneios abertos a todos por extensão indevida dessa regra.

### 19.2. Consulta

A tela de competições mostrará uma lista de países. Ao escolher um, o usuário poderá consultar suas ligas e copas, classificação, andamento e resultados. Competições continentais e intercontinentais também precisam ser acessíveis, com a organização visual a detalhar.

### 19.3. Premiações

- Ligas: premiação conforme a classificação final, paga no encerramento de cada liga, assim que essa classificação estiver definida. Isso vale também para ligas que terminam no meio do ano; não se espera dezembro.
- Copas nacionais, estaduais quando em formato de copa, continentais e intercontinentais em formato de copa: premiações por vitória e por classificação às fases seguintes.
- Os valores geram receitas no financeiro quando devidos, com origem e competição identificadas.
- Projeções de prêmios ainda não conquistados são estimativas, não caixa disponível.

As tabelas de valores e os vencimentos exatos de prêmios de copa serão detalhados na calibração. A data da premiação de liga já está definida: encerramento da própria competição em qualquer país. Essa confirmação substitui a expressão anterior “final do ano”; não há regra especial de adiamento para ligas europeias.

### 19.4. Regras esportivas

Calendário, formato, fases, acesso e rebaixamento dependerão do catálogo de cada competição. As regras disciplinares uniformes aprovadas na seção seguinte prevalecem sobre diferenças reais entre ligas.

O catálogo deverá explicitar participantes, critérios de classificação, vagas de acesso às competições internacionais, fases, desempates aplicáveis e relação com a temporada seguinte. Supercopas precisam ter participantes e momento de realização definidos; competições secundárias precisam de seu próprio caminho de classificação. Os formatos exatos serão levantados, sem presumir uma regra universal para todos os países.

### 19.5. Integração de todas as competições

Cada competição deverá funcionar no mundo simulado, e não apenas aparecer pelo nome na interface. Deve possuir calendário, participantes, resultados, histórico, campeão quando aplicável, critérios de continuidade e premiações coerentes com o modelo econômico.

As competições se integram a calendário do clube, próxima partida, bilheteria quando houver mando, finanças, notícias, moral, estatísticas, títulos e suspensões. A programação conjunta precisa considerar compromissos nacionais e internacionais para evitar incompatibilidades de datas e sobrecarga artificial gerada pelo próprio calendário.

A cobertura ampliada não altera a decisão de manter categorias de base apenas em relatórios, sem torneios de juniores. Também não inclui automaticamente competições de seleções: o escopo descrito continua sendo o futebol de clubes.

## 20. Cartões, suspensões e lesões

### 20.1. Disciplina por competição

- O terceiro cartão amarelo acumulado em uma competição gera suspensão por uma partida nessa competição.
- Um cartão vermelho gera suspensão por uma partida na competição em que ocorreu.
- Cartões de competições diferentes não são somados para produzir suspensão.
- Uma suspensão não deve ser cumprida em outra competição.

Exemplo adotado para conciliar as mensagens: três amarelos na competição X suspendem na X; um amarelo na Y fica registrado separadamente e não suspende na Y. Ter dois amarelos na X e um na Y também não completa três em nenhuma delas.

A suspensão deve ser cumprida na próxima partida do clube pela mesma competição em que foi aplicada, e não necessariamente no próximo compromisso do calendário geral. Se houver jogo de outra competição antes, o atleta pode atuar nele caso esteja elegível por todos os demais critérios.

Exemplo: suspenso por uma rodada da liga, o jogador pode disputar uma copa entre as duas rodadas; a copa não quita a suspensão da liga. A duração de uma partida já está definida e não permanece como pendência.

Dois amarelos no mesmo jogo geram expulsão e uma suspensão; esses cartões não contam também para o terceiro e preserva-se o saldo anterior. Vermelho direto não apaga amarelos. Ao chegar a três, zerar o saldo. Nova edição zera amarelos e suspensões não cumpridas; mudança de fase não é edição nova. Não duplicar punição pelo mesmo jogo.

### 20.2. Lesões

Lesões integram a simulação e o histórico individual. Condição física, desgaste, sequência de jogos e variação aleatória contextualizada influenciam o risco.

A recuperação depende da lesão e pode ser acelerada pela qualidade do fisioterapeuta. A possibilidade de lesão continua existindo mesmo com boa estrutura.

## 21. Estatísticas, títulos e história

### 21.1. Galeria de títulos

Cada clube terá seus títulos reais anteriores ao início da carreira e os conquistados posteriormente na simulação. Conquistas de clubes controlados pelo jogo também atualizam suas galerias.

O histórico anterior ao save deve ser distinguido das conquistas simuladas, evitando duplicar títulos do período de transição.

### 21.2. Estatísticas do clube

Partidas disputadas, vitórias, empates, derrotas, gols marcados e sofridos, com consulta por temporada e competição conforme o detalhamento da interface.

Assistências não são o indicador principal agregado solicitado para o clube; permanecem nas estatísticas individuais.

### 21.3. Estatísticas dos jogadores

Partidas, minutos quando aplicáveis ao acompanhamento, gols, assistências, cartões, lesões e evolução. O histórico de temporadas anteriores deve poder ser consultado antes de uma contratação.

### 21.4. Memória da carreira

Serão preservados recordes, maiores vendas, ídolos, temporadas marcantes e títulos. A história evolui para todos os clubes relevantes ao mundo simulado, não apenas para aquele atualmente comandado pelo usuário.

## 22. Demissão e continuidade da carreira

### 22.1. Causas

O usuário pode ser demitido por crise financeira, pressão e rejeição da torcida ou maus resultados. A demissão pode ocorrer em clubes de qualquer divisão.

Os critérios devem considerar contexto, expectativas, gravidade e persistência. Não se presume demissão automática por qualquer derrota ou primeira dívida. Os limites e prazos serão calibrados depois.

### 22.2. Propostas depois da demissão

Após ser demitido, o usuário recebe algumas propostas de novos clubes e pode continuar a carreira no mesmo mundo.

Os destinos devem ser aproximadamente do mesmo nível do clube anterior ou relativamente pouco inferiores. A preferência é por clubes do mesmo país, sem impedir ofertas internacionais.

Exemplo fornecido: depois de sair do Barcelona, propostas como Valencia ou Sevilla ilustram a faixa desejada; uma proposta do Mirassol não corresponde à continuidade de carreira pretendida naquele caso. Os nomes são exemplos de regra, não destinos obrigatórios.

Após demissão, três propostas de clubes diferentes, de porte semelhante ou pouco inferior, priorizando o país e completando com outros quando necessário; garantir continuidade. Ainda empregado, duas ofertas no fim da temporada, aceitando uma ou permanecendo. Não combinar os fluxos; não há pedido de demissão nem busca livre a qualquer momento.

### 22.3. Rebaixamento para divisão não jogável

Se o clube do usuário for rebaixado para uma divisão que existe no sistema de acesso e descenso, mas não é jogável no jogo, a demissão será automática.

Exemplo: o jogo oferece até a segunda divisão escocesa, que tem rebaixamento para a terceira. Se o clube do usuário cair, ele será demitido automaticamente e receberá propostas compatíveis para continuar.

Estar na última divisão disponível não causa demissão por si só. É necessário ocorrer o rebaixamento para fora do limite jogável. O destino do clube e a reposição de participantes na fronteira do mundo serão especificados junto das competições.

Não foi aprovada expressamente uma função de pedir demissão ou procurar emprego voluntariamente a qualquer momento; isso permanece uma decisão separada.

## 23. Renovação de jogadores e treinadores

Os jogadores e treinadores iniciais serão reais, conforme a base de dados futura. O jogo criará novos profissionais conforme o tempo passa, e os existentes envelhecem e se aposentam.

Os novos jogadores poderão variar de muito fracos a comuns, bons, craques e talentos históricos. O surgimento de lendas será possível, sem tornar todo jovem um candidato provável a esse nível.

A geração precisa manter equilíbrio ao longo das décadas entre posições, nacionalidades e faixas de qualidade. O mundo não deve ficar sem goleiros nem acumular uma quantidade descontrolada de atletas excepcionais.

O equilíbrio global não impede mudanças históricas: países e clubes podem crescer, cair, revelar grandes gerações ou atravessar períodos ruins.

## 24. Registro de aprovação das 40 sugestões

Lucas aprovou as sugestões apresentadas, com correções expressas nos itens 11, 26, 28 e 40. As respostas posteriores complementam e prevalecem sobre qualquer formulação anterior.

| Nº | Tema | Decisão consolidada |
| --- | --- | --- |
| 1 | Potencial estimado versus desenvolvimento | Aprovado: intervalo revisável e grau de confiança. |
| 2 | Trajetórias diferentes por save | Aprovado, preservando coerência com dados reais. |
| 3 | Evolução conforme condições da carreira | Aprovado; base funciona por relatórios, sem competições próprias. |
| 4 | Evolução diferente entre atributos | Aprovado. |
| 5 | Qualidade versus forma, condição e moral | Aprovado. |
| 6 | Histórico para avaliar contratações | Aprovado. |
| 7 | Adaptação gradual de posição | Aprovado, respeitando características. |
| 8 | Partida construída por acontecimentos coerentes | Aprovado. |
| 9 | Confronto entre estilos | Aprovado. |
| 10 | Tradição com pesos controlados | Aprovado, sobretudo por efeitos indiretos. |
| 11 | Modos de simulação | Corrigido: um único modo minuto a minuto, aproximadamente dez segundos, até o fim, com substituições pelo treinador. |
| 12 | Relatório explicativo pós-jogo | Aprovado, fundamentado nos eventos. |
| 13 | Aleatoriedade dentro de probabilidades | Aprovado; coincidências naturais são possíveis. |
| 14 | Satisfação de grupos distintos | Aprovado. |
| 15 | Reação conforme expectativas e resultado | Aprovado. |
| 16 | Contratação de rival com reação contextual | Aprovado; não há queda automática universal de moral. |
| 17 | Hierarquia e relações no elenco | Aprovado. |
| 18 | Promessas voluntariamente assumidas | Aprovado. |
| 19 | Notícias baseadas no save | Aprovado; rumores identificados. |
| 20 | Limite para efeitos repetidos de pressão | Aprovado, com caminhos de recuperação. |
| 21 | Necessidades reais dos clubes no mercado | Aprovado. |
| 22 | Aceite do clube separado do atleta | Aprovado para negociações normais; venda imediata é exceção. |
| 23 | Avaliar conjunto de condições financeiras | Aprovado. |
| 24 | Contrapropostas com motivos compreensíveis | Aprovado. |
| 25 | Cláusulas opcionais | Aprovado, incluindo venda futura, bônus por partidas e opção de compra. |
| 26 | Venda por 80% | Corrigido: venda imediata, somente com janela aberta, jogador obrigado a aceitar comprador. |
| 27 | Economia dos clubes controlados pelo jogo | Aprovado. |
| 28 | Caixa e compromissos | Corrigido: informar separadamente, sem reservar ou bloquear gasto por compromissos futuros; atrasos podem gerar crise e demissão. |
| 29 | Impacto financeiro antes da confirmação | Aprovado como informação, sem veto automático por risco. |
| 30 | Receitas contratadas versus estimadas | Aprovado, com cenários de projeção. |
| 31 | Perfis diferentes de patrocinadores | Aprovado. |
| 32 | Público contextual e probabilístico | Aprovado. |
| 33 | Alternativas para obras de estádio | Aprovado, incluindo interdição parcial e estádio temporário. |
| 34 | Financiamento vinculado a projeto e capacidade | Aprovado, sem crédito ilimitado. |
| 35 | Estrutura da base sem garantia de craques | Aprovado. |
| 36 | Tendência de evolução além de um mês | Aprovado. |
| 37 | Jovens dispensados continuam no mundo | Aprovado. |
| 38 | Equilíbrio das novas gerações | Aprovado. |
| 39 | História da carreira | Aprovado. |
| 40 | Delegação gerencial | Rejeitada nesta etapa. Exceções expressas posteriores: substituições pelo treinador e promoção aleatória da base para recompor o mínimo de 16. Avisos não autorizam outras decisões automáticas. |

## 25. Detalhamentos futuros, sem novos requisitos presumidos

Não há impedimento para preservar e utilizar este escopo. Antes da implementação de cada sistema, serão necessários os seguintes detalhamentos:

1. Nome definitivo do jogo e identidade visual.
2. Recebimento e conferência do arquivo de 2026 de Lucas, fontes para o enriquecimento das características e tratamento de datas individuais, como idade. A duração contratual inicial dos jogadores já está padronizada na seção 10.9; não depende de pesquisa dos contratos reais.
3. Lista aprovada de 96 países, clubes, divisões e capacidades dos estádios; catálogo completo de ligas, copas e supercopas nacionais e competições continentais principais e secundárias em todas as regiões, com eventuais lacunas reais apresentadas para decisão.
4. Datas exatas por país e situação das outras ligas na data mundial do save, preservando a definição aprovada: calendários anuais em janeiro de 2027 com divisões atualizadas; calendários cruzados na temporada 2026/27, com início em 2026; elencos-base de 2026 em ambos.
5. Calibração econômica pelo assistente: valores de mercado, contratos, salários, patrocínios, bilheteria, cotas televisivas, premiações e demais valores previstos, avaliados conjuntamente; periodicidade das cotas e vencimentos dos prêmios de copa. A premiação de liga é paga no encerramento da própria competição, sem pendência sobre calendário europeu.
6. Atributos completos, escala, fórmula do overall e critérios de avaliação por posição.
7. Pesos, faixas de probabilidade e limites de evolução, moral, pressão, público, negociações e lesões.
8. Contagem e zeramentos de cartões e tratamento de dois amarelos na mesma partida; a punição já está definida como uma partida da mesma competição por três amarelos acumulados ou um vermelho.
9. Contagem de elenco durante empréstimos e processamento dos movimentos com efeito futuro. Mínimo de 16, teto de 50, até 26 relacionados, promoção automática e geração apenas dos jovens emergenciais necessários quando a base for insuficiente já estão definidos.
10. Detalhes operacionais dos acordos e das datas de registro: pré-contratos fora da janela, livres de qualquer idade contratáveis e aptos a atuar fora da janela e novos vínculos de um a cinco anos já estão aprovados. Preservar a idade maior que 23 anos e até seis meses restantes como requisitos exclusivos do pré-contrato.
11. Taxas, prazos, limites e inadimplência de financiamentos; tratamento de obrigações vencidas e insuficiência de caixa.
12. Catálogos de pelo menos 50 patrocinadores master e 50 comuns, além de renovação e rescisão.
13. Critérios e quantidade de propostas depois da demissão, sem importar números de outro projeto.
14. Tratamento de clubes e participantes na fronteira das divisões jogáveis.
15. Quantidade de funcionários por cargo e detalhes dos respectivos contratos.
16. Ações disponíveis sobre saves, rotina de salvamento e recuperação da carreira.
17. Arquitetura, tecnologias, hospedagem, segurança, desempenho e persistência, a decidir apenas na etapa técnica.

Esses pontos não autorizam implementar alternativas por conta própria quando alterarem a experiência. Devem ser resolvidos com Lucas na etapa apropriada.

A escolha e o ajuste de valores econômicos, dentro dos objetivos e mecânicas aprovados, foram expressamente delegados ao assistente. Não exigem que Lucas determine cada cifra. Essa autonomia para calibrar valores não autoriza criar novas fontes de receita, novas penalidades ou modalidades de competição sem previsão ou aprovação.

### 25.1. Revisão de prontidão e decisões operacionais consolidadas

O núcleo funcional está definido para receber e auditar o JSON e preparar o plano técnico. As decisões abaixo substituem as recomendações pendentes da revisão anterior; não se deve continuar apresentando-as como questões em aberto.

> Registro anterior à aprovação final de 07/12/2026. A tabela permanece para contexto; D01–D12 e qualquer item divergente são regidos pela seção 6 e pelo anexo final aprovado.

| Ponto | Decisão vigente |
| --- | --- |
| Contratos iniciais dos outros clubes | Sortear individualmente dois, três ou quatro anos restantes, com gestão contínua de renovações pelos clubes. |
| Contratos iniciais do clube do usuário | Metade com um ano e metade com dois anos; jogadores sorteados. Se o total for ímpar, sortear também qual grupo recebe o excedente. |
| Duração dos vínculos futuros | Novas contratações e renovações de um a cinco anos, mediante acordo das condições pessoais. |
| Pré-contratos e janelas | Assinatura permitida fora da janela para maiores de 23 anos com até seis meses restantes. Chegada após o término do vínculo, sem taxa de transferência; a janela fechada não impede a atuação após a chegada, respeitados os demais critérios. |
| Compromissos concorrentes | Um único destino futuro firmado por atleta; bloquear operações incompatíveis depois da assinatura. |
| Jogadores livres | Podem negociar, ser contratados e atuar fora da janela independentemente da idade, respeitados os limites e a elegibilidade. |
| Elenco profissional | Entre 16 e 50 jogadores; até 26 relacionados por partida; considerar compromissos de entrada e saída com efeito futuro. |
| Reposição por saída de atletas | Qualquer clube abaixo de 16 promove jovens aleatórios da base automaticamente até recompor o mínimo. |
| Base vazia ou insuficiente | Gerar apenas os jovens emergenciais necessários para completar a reposição, formalizando sua promoção ao profissional. Não preencher automaticamente a base até 30 nem o profissional até 50. |
| Funcionamento dos demais clubes | Todas as mecânicas aplicáveis ao clube do usuário também são geridas pelos outros clubes, com contexto, orçamento e decisões próprias. |
| Competições iniciais | Ligas nacionais a partir do JSON; copas nacionais com todos os clubes cadastrados do país; dados reais de torneios continentais pesquisados pelo assistente, inclusive os secundários de todas as regiões. |
| Continuidade das competições | Após a configuração inicial, classificados, campeões e demais resultados são definidos pelo próprio save. |
| Inicialização financeira | Calibrar contratos, salários, caixa e receitas para a divisão inicial, mantendo custos possíveis de gerir com os elencos fornecidos. |
| Suspensão | Uma partida da mesma competição por três amarelos acumulados ou um vermelho; jogos de outros torneios não cumprem a punição. |
| Pagamento da liga | No encerramento da própria liga, quando a classificação final estiver definida, mesmo no meio do ano. A regra vale para todos os calendários. |

A auditoria do JSON deve conferir duplicidades, vínculos, idade, posições, capacidades e elencos fora dos limites. A geração emergencial de jovens está autorizada para garantir o mínimo profissional; isso não autoriza substituir silenciosamente todos os dados reais por dados inventados.

Salvamento consistente, prevenção de pagamentos ou resultados duplicados ao retomar a carreira e desempenho do mundo completo serão tratados no planejamento técnico. Não há código implementado nem validação de desempenho concluída nesta etapa.

Restam pesquisa/cadastro de dados, calibração econômica delegada e implementação. As regras aprovadas em D01–D12 não devem ser reapresentadas como decisões pendentes.

## 26. Exemplos de comportamento que devem permanecer corretos

| Situação | Comportamento esperado |
| --- | --- |
| Criar save com jogadores vinculados a outros clubes | Sortear individualmente dois, três ou quatro anos restantes de contrato. |
| Criar save com elenco profissional do usuário de tamanho par | Sortear metade dos jogadores para um ano restante e metade para dois anos. |
| Carregar save ou assumir outro clube | Preservar os contratos vigentes do mundo; não reinicializar as durações. |
| Jogador maior de 23 anos com seis meses ou menos de contrato vigente | Permitir negociação de pré-contrato sem taxa de transferência, com chegada futura e aceite das condições pessoais. |
| Contrato de atleta do usuário atinge seis meses | Alertar sobre vencimento e identificar risco de pré-contrato quando aplicável, sem renovar automaticamente. |
| Clube fica com menos de 16 profissionais | Promover automaticamente jovens aleatórios de sua base até completar 16, igualmente para clube do usuário e demais clubes. |
| Clube abaixo de 16 não possui jovens suficientes | Gerar somente os jovens necessários e promovê-los para atingir 16 profissionais, com contrato e salário. |
| Elenco profissional tem 50 jogadores | Não permitir operação que ultrapasse o teto, considerando as datas de entradas e saídas futuras. |
| Selecionar participantes da partida | Relacionar no máximo 26 atletas, incluindo titulares e reservas. |
| Atleta livre tem 21 anos e a janela está fechada | Permitir negociação, contratação e atuação, respeitadas as demais condições de elegibilidade. |
| Atleta já assinou pré-contrato | Preservar um único destino futuro e bloquear operações incompatíveis. |
| Clube pode renovar ou contratar jogador | Negociar duração de um a cinco anos e valores compatíveis com sua economia. |
| Jogador suspenso na liga tem uma copa antes da próxima rodada | Não cumprir a suspensão na copa; ficar fora de uma partida da liga. |
| Clube de outro continente tem acesso a torneio secundário aplicável | Esse torneio deve existir no catálogo e na simulação, e não apenas a competição principal da região. |
| Clube administrado com gastos compatíveis e trajetória esportiva normal | Possibilidade concreta de manter obrigações em dia, formar reservas e investir ao longo do tempo; não déficit sistemático imposto por receitas mal calibradas. |
| Comparar cotas televisivas | Considerar porte do clube, divisão e influência do futebol no país; mostrar receita e vencimentos sem duplicar prêmios. |
| Completar o catálogo continental | Incluir regiões além de Europa e América do Sul e torneios secundários, como os exemplos Conference League e Copa Sul-Americana. |
| JSON não contém uma competição exigida | Identificar e complementar o catálogo; não omitir silenciosamente o torneio. |
| Categoria de competição solicitada sem equivalente real identificado | Apresentar a lacuna para definir adaptação, sem inventar existência real nem reduzir o escopo por conta própria. |
| Criar carreira em clube de calendário anual | Começar em janeiro de 2027, com a composição das divisões atualizada para 2027 e o elenco-base de 2026. |
| Criar carreira em clube de calendário cruzado | Começar no mês correspondente de 2026, na temporada 2026/27, com elenco-base de 2026, sem antecipar resultados de uma edição ainda não encerrada. |
| Atualizar a divisão inicial de um clube | Preservar os jogadores e vínculos de 2026 fornecidos, sem importar automaticamente um elenco de 2027. |
| Arquivo de jogadores e treinadores sem características | O assistente enriquece os perfis usando referências acessíveis e estimativas identificadas. |
| Repetir um confronto | Produzir uma nova simulação probabilística, sem exigir que o placar seja inédito. |
| Partida em andamento | Avançar minuto a minuto até o fim; treinador substitui; usuário acompanha. |
| Treinador especialista em contra-ataque, elenco inadequado | Considerar especialidade e incompatibilidade do elenco, sem bônus garantido. |
| Clube já campeão perde poupando titulares | Contextualizar a derrota; não aplicar automaticamente a mesma punição de uma decisão perdida. |
| Time ameaçado vence o campeão | Reconhecer o valor da vitória para esse time, independentemente do pouco interesse do adversário. |
| Caixa de R$ 20 milhões e R$ 15 milhões vencendo depois | Permitir gastar os R$ 20 milhões e mostrar o risco futuro. |
| Salários ficam atrasados | Registrar dívida e repercussões; crise pode evoluir até demissão. |
| Venda imediata com janela fechada | Não permitir essa modalidade. |
| Venda imediata com janela aberta e operação elegível | Crédito de 80%, saída imediata e aceite obrigatório do atleta. |
| Compra normal com clube vendedor de acordo | Ainda exigir acordo com o jogador. |
| Atleta emprestado | Clube que recebe assume 100% do salário durante o empréstimo. |
| Três amarelos na competição X e um na Y | Suspensão na X; contagem da Y permanece separada. |
| Jovem chega aos 20 sem promoção | Sai dos juniores e pode continuar no mundo em outro destino. |
| Jovem com alto potencial fica estagnado | Permitir a trajetória e revisar estimativa sem tratar o potencial como promessa. |
| Jovem com estimativa modesta surpreende | Permitir crescimento plausível e revisão da faixa. |
| Clube é rebaixado para divisão não jogável | Demissão automática e novas propostas compatíveis. |
| Usuário é demitido de um clube de elite | Ofertas de faixa semelhante ou pouco inferior, preferindo o mesmo país, sem salto arbitrário para clube muito menor. |
| Liga termina e sua classificação final está definida | Creditar a premiação pela posição final nesse encerramento, seja no fim ou no meio do ano. |
| Copa paga vitória ou avanço de fase | Registrar a receita correspondente e sua origem no financeiro. |
| Outra equipe vence uma competição | Atualizar a galeria dessa equipe, não apenas a do usuário. |
| Usuário abre treinamento da base | Exibir relatórios e evolução; não inventar campeonato de juniores. |

## 27. Como continuar este projeto

O próximo trabalho deverá partir deste documento. Primeiro vêm eventuais correções e os dados reais fornecidos por Lucas; depois, detalhamento técnico e desenvolvimento quando ele solicitar.

As sugestões já aprovadas continuam fazendo parte do escopo, com as correções registradas na seção 24. Equilíbrio econômico, cotas televisivas e cobertura completa das competições acrescentam requisitos; não substituem as demais funcionalidades. O assistente definirá os valores para que as mecânicas de mercado, contratos, receitas, despesas e desenvolvimento funcionem de maneira economicamente coerente.

Também são obrigatórios os contratos iniciais aleatórios de dois, três ou quatro anos para os demais clubes e a divisão aleatória entre um e dois anos no clube do usuário, o pré-contrato para maiores de 23 anos com até seis meses restantes, o alerta de vencimento, novos vínculos de um a cinco anos e mercado de livres de qualquer idade fora da janela. Todos os clubes gerem essas mecânicas. O profissional tem 16 a 50 atletas, até 26 relacionados e reposição automática pela base quando abaixo do mínimo. As decisões finais estão na seção 6; pesquisa e implementação seguem em aberto.

Ao atualizar o escopo, preservar as decisões explícitas: cinco saves; menu por catálogo; gestão manual; treinador como funcionário; simulação única de cerca de dez segundos; potencial em intervalo e dinâmico; empréstimo com 100% do salário no destino; venda imediata com janela aberta e aceite obrigatório; liberdade financeira com consequências; disciplina por competição; juniores apenas por relatórios; continuidade após demissão; premiações; dados-base e elencos de 2026, calendários anuais começando em janeiro de 2027 com divisões atualizadas e calendários cruzados começando em 2026 na temporada 2026/27; características de jogadores e treinadores preenchidas pelo assistente com referências e estimativas identificadas.

Este arquivo é a referência documental completa. Uma lembrança resumida de conversa não deve substituí-lo quando for necessário recuperar todas as funcionalidades.


## 28. Base de dados enriquecida e validação inicial

A entrada aprovada contém 96 países, 200 registros de divisões ou grupos, 3.326 registros de clubes e 78.405 ocorrências de jogadores. Divisões paralelas ou regionais não equivalem a novos níveis da pirâmide. O arquivo de origem permanece preservado; a versão enriquecida acrescenta IDs, atributos, perfis de treinadores, contratos, finanças e lista de livres.

Os atributos podem usar referências de FIFA/EA Sports FC quando houver correspondência confiável; o restante pode ser estimado para o jogo. A referência utilizada nesta preparação é um conjunto comunitário do FC 26 com fotografia de 19 de setembro de 2025, não uma alegação de ratings atualizados ao fim de 2026. Estilos e atributos de treinadores são criados editorialmente. A procedência fica na auditoria técnica, sem distinguir artificialmente os atletas na experiência do jogo.

Os valores financeiros são calibrados para o jogo em uma unidade monetária comum, com salários mensais, transferências, patrocínios, televisão, ingressos, despesas, premiações e infraestrutura conciliados. Boa administração deve permitir acumular recursos e investir; não existe garantia de lucro diante de queda de receitas ou crescimento de despesas. As projeções não são créditos automáticos de caixa nem reservas que bloqueiem gastos.

A preparação utiliza uma semente reproduzível apenas para gerar os dados. A criação de cada save aplica os sorteios de contratos e potencial definidos neste documento; partidas têm sorteios próprios. O clube escolhido pelo usuário recebe a regra metade um ano/metade dois anos; os demais recebem dois, três ou quatro anos. Não reaplicar essa inicialização ao carregar um save ou trocar de emprego.

A auditoria acompanha a lista de liberações, a origem dos atributos, verificações de contagem e faixas, conciliação financeira e possíveis colisões de identidade. Nomes iguais em clubes diferentes não são fundidos automaticamente. Possíveis duplicidades de pessoas precisam de revisão antes de transformar ocorrências em identidades únicas do mundo. Datas, vínculos e nomes da entrada são preservados, salvo as liberações autorizadas.

A entrega desta etapa não implementa o jogo, não comprova estatísticas reais de utilização de todos os atletas e não substitui a pesquisa do catálogo completo de competições. As tabelas financeiras de copas e continentais são parâmetros econômicos; os participantes, formatos, datas e regras esportivas continuam sujeitos à preparação específica prevista no escopo.
