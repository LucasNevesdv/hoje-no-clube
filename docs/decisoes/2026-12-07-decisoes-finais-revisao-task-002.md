# Gestor de Futebol — decisões finais da revisão da TASK-002

Data: 7 de dezembro de 2026.

## 1. Autoridade, alcance e aplicação

As decisões funcionais deste documento foram aprovadas por Lucas durante a revisão da TASK-002, incluindo a confirmação final: “o que nao mencionei, concordo”. As correções específicas prevalecem sobre as recomendações anteriores. Este adendo complementa o escopo e deve substituir os trechos conflitantes do planejamento, do documento D01–D12 e das referências.

O nome público do jogo é **Gestor de Futebol**. FUTEBAS pode permanecer em identificadores técnicos e nomes de arquivos existentes; não é necessário renomear todo o projeto.

As dúvidas funcionais enumeradas nesta revisão estão resolvidas. Pesquisa de dados, preenchimento dos regulamentos, calibração e implementação continuam sendo trabalho a executar, não perguntas de produto automaticamente devolvidas ao usuário. Não afirmar que todos os regulamentos do mundo foram confirmados.

Esta aprovação de decisões não atesta uma inspeção do ADR completo nem executa uma alteração no computador do usuário. Para fechar a TASK-002 no repositório, incorporar este adendo, conferir os critérios documentais e registrar o aceite conforme o prompt encaminhado pelo usuário. A próxima implementação autorizada por esse prompt é somente a TASK-003.

## 2. Salvamento e administração dos saves — D04

- Até cinco saves independentes por conta.
- Salvar automaticamente cada ação confirmada; não depender de botão manual de salvar.
- Permitir criar, carregar, renomear e excluir; exclusão exige confirmação.
- Reabrir ou repetir tecnicamente uma operação não duplica resultados, pagamentos ou contratos.
- Isolamento, concorrência, recuperação e contagem de inicializações em curso são responsabilidades técnicas. Não usar isso para reabrir a escolha de salvamento automático.

## 3. Disciplina — D01

- Três amarelos acumulados geram uma partida de suspensão na mesma competição.
- Vermelho direto gera uma partida de suspensão na mesma competição.
- Dois amarelos no mesmo jogo produzem expulsão e uma partida de suspensão. Os dois cartões dessa expulsão não são somados também ao acumulado de três; preservar o saldo anterior à partida.
- Vermelho direto não apaga amarelos anteriores.
- Ao completar três amarelos, reiniciar a contagem. Se houver também expulsão naquela partida, a punição combinada é de uma partida, sem duplicação pelo mesmo jogo.
- **Ao iniciar nova edição da competição, zerar tanto os amarelos quanto as suspensões não cumpridas.** Não carregar punição para outra edição.
- Mudança de fase dentro da mesma edição não é automaticamente uma nova edição.
- Não somar cartões de competições diferentes.

## 4. Pagamentos, falta de caixa e quitação por categoria — D02

- Todas as obrigações mensais têm pagamento automático nos vencimentos pactuados.
- Se não houver recursos suficientes, notificar o usuário para que escolha a categoria a quitar. Não decidir uma prioridade gerencial entre categorias pelo usuário em situação de insuficiência.
- Disponibilizar ações em massa como **Pagar salários**, **Pagar financiamentos/empréstimos** e as demais categorias financeiras pertinentes. O botão se refere a obrigações do tipo indicado; não autoriza criar crédito bancário genérico fora do escopo.
- Dentro da categoria escolhida, ordenar alfabeticamente pelos beneficiários e pagar obrigações integralmente, até chegar à primeira que não caiba no saldo restante.
- **Parar nessa obrigação: não pagar parcialmente e não pular para uma posterior mais barata.** O dinheiro restante fica no caixa.
- Exemplo aprovado: caixa de R$ 8.000; Ana e Bruno têm R$ 5.000 a receber cada. Pagar R$ 5.000 a Ana; não pagar Bruno; manter R$ 3.000 no caixa e R$ 5.000 de Bruno em aberto.
- A ação em massa pode encerrar com pendências; a interface precisa mostrar o que foi pago, o que permaneceu devido e o saldo. Não anunciar quitação total indevidamente.
- A obrigação vencida continua existindo. Um novo clique ou processamento mensal não pode recriar a dívida ou pagar duas vezes.
- Sem saldo negativo ou crédito automático para cobrir a falta. Não reservar caixa para todas as obrigações futuras: continua permitido gastar R$ 20 milhões hoje mesmo devendo R$ 15 milhões na próxima semana.
- Atrasos e dívidas afetam moral, ambiente, resultados e confiança, podendo resultar em demissão **apenas no encerramento da temporada**.
- Ordem estável para homônimos, vencimentos e obrigações do mesmo beneficiário deve ser definida tecnicamente e documentada, sem unificar pessoas pelo nome.

## 5. Elenco, empréstimos e movimentos futuros — D05

- Profissional: mínimo 16 e máximo 50; até 26 relacionados por partida.
- Emprestado conta no elenco ativo do clube em que joga. O receptor paga 100% do salário durante o período; a origem deixa de pagá-lo nesse intervalo.
- Retorno é compromisso futuro conhecido. Validar admissões e retornos pela data efetiva e pelos períodos em que os vínculos coexistem.
- A vaga pode ser ocupada temporariamente, desde que esteja disponível no retorno. Não bloquear uma vaga para sempre apenas porque há jogador emprestado.
- Não confirmar operação que produza elenco acima de 50 em uma data comprometida. Retorno obrigatório não pode ser cancelado para esconder falta de vaga.
- Processar movimentos simultâneos de maneira consistente; não dispensar automaticamente atletas para corrigir excesso.
- Abaixo de 16: promover aleatoriamente apenas os jovens necessários. Se a base não tiver quantidade suficiente, gerar somente a quantidade emergencial necessária. Isso vale para o usuário e para a IA.

## 6. Mercado fora da janela e cláusulas — D06

- Permitir negociar e assinar transferência normal de jogador vinculado fora da janela, mantendo a apresentação/registro para a próxima abertura válida ou data futura válida acordada.
- Até a saída efetiva, o atleta permanece na origem com utilização e responsabilidade salarial correspondentes.
- Venda imediata permanece restrita à janela aberta.
- Jogadores livres podem ser contratados e atuar fora da janela, independentemente da idade, respeitados os limites já aprovados.
- Pré-contrato continua permitido fora da janela para jogador **maior de 23 anos** com seis meses ou menos de vínculo restante. Não reabrir esse requisito.
- Percentual de revenda pode ser negociado em duas modalidades: sobre o valor bruto da próxima venda ou sobre seu lucro. Mostrar a modalidade expressamente.
- Exemplos: compra por R$ 20 milhões e revenda por R$ 30 milhões, cláusula de 10%: R$ 3 milhões sobre o bruto; R$ 1 milhão sobre o lucro.
- Repasses acompanham os valores efetivamente recebidos, inclusive bônus condicionais que forem efetivamente pagos. Não antecipar dinheiro ainda não recebido.
- Definir contabilização e apuração do custo na modalidade lucro de forma explícita, auditável e sem cobranças duplicadas. Percentual sobre lucro não gera cobrança por prejuízo.
- Bônus e demais cláusulas usam fatos geradores identificados e os termos negociados. Evitar gatilhos repetidos é responsabilidade técnica.

## 7. Venda imediata com comprador garantido — D07

**É uma regra de negócio, não uma busca que pode terminar sem oferta.**

- Na janela aberta e respeitadas as condições já aprovadas de elegibilidade da operação, o usuário pode vender imediatamente por 80% do valor de mercado.
- O jogo escolhe aleatoriamente um **clube existente** com condições financeiras para comprar.
- A operação credita o valor imediatamente e transfere o jogador imediatamente.
- O atleta é obrigado a aceitar o contrato do comprador nessa modalidade.
- O comprador precisa respeitar os limites de elenco e os demais invariantes aplicáveis. O balanceamento econômico e a gestão dos clubes devem sustentar a existência de destinos aptos; não transformar uma falha desse balanceamento em caminho normal de “sem comprador”.
- Não criar clube fictício de resgate durante a operação, não inventar crédito gratuito e não escolher comprador incapaz de pagar.
- O caso de teste deve exigir sucesso da operação elegível e conservação financeira. Se o mundo gerado não consegue cumprir a garantia, corrigir o mundo/algoritmo antes de aprovar a implementação da modalidade.
- Esta regra não transforma transferências comuns em vendas compulsórias. Nos demais fluxos, clube e atleta negociam conforme o escopo.

## 8. Funcionários — D08

- Uma vaga ativa por função: treinador, treinador de goleiros, fisioterapeuta e diretor de futebol.
- Escala de uma a cinco estrelas, com custos e efeitos calibrados pelo assistente.
- Contratos negociáveis de um a cinco anos.
- Permitir substituição antecipada mediante indenização informada antes de confirmar a operação.
- Não contratar olheiro como quinto cargo; observação das peneiras integra a comissão de base.
- Decisões de contratação, renovação e substituição são do usuário; a IA decide pelos demais clubes.

## 9. Relatórios e candidatos da base — D09

- Relatório mensal persistido; reabrir não sorteia nova lista.
- Candidatos não contratados ficam disponíveis até o relatório do mês seguinte.
- Relatórios anteriores continuam consultáveis, mas não permitem contratar por uma oportunidade expirada.
- Jovens não escolhidos podem seguir carreira em outros clubes; preservar identidade e histórico.
- Contratação para juniores não tem taxa de transferência; a estrutura tem os custos previstos no escopo.

## 10. Estádios, obras e compartilhamento — D10

- Cada clube começa com seu estádio de referência, **sem aluguel por padrão**. Não reproduzir cobrança de aluguel real de um clube apenas porque, fora do jogo, ele não é proprietário do imóvel.
- Um mesmo estádio pode atender mais de um clube. Exemplo expressamente permitido: Flamengo e Fluminense utilizam o Maracanã.
- Representar o estádio compartilhado com uma identidade física e agenda coerentes; não duplicar a capacidade ou tratar dois registros como dois imóveis independentes.
- Não presumir duas propriedades exclusivas integrais sobre o mesmo imóvel. A organização técnica dos direitos deve permitir o compartilhamento aprovado sem cobrança inicial de aluguel.
- Obras podem envolver fechamento completo ou parcial conforme as alternativas aprovadas. Permitir aluguel temporário de outro estádio durante obras, com custo e capacidade informados.
- A relação entre financiamento, obra e direito do clube devedor precisa ficar explícita, particularmente em estádio compartilhado; não aplicar automaticamente ao outro clube a dívida de quem contratou a obra.
- O aluguel após confisco é uma **exceção adicional expressamente aceita na decisão sobre financiamento**, distinta de aluguel inicial por padrão.

## 11. Patrocínios — D11

- Um contrato master e um comum ativos por vez; três opções de cada conforme o escopo.
- Renovação exige decisão do usuário; não renovar gerencialmente por conta própria.
- Disponibilizar ofertas para a continuidade ao encerrar contratos.
- Permitir rescisão antecipada para trocar patrocinador, com multa contratual conhecida antes da confirmação.
- Obrigações existentes não somem com vencimento ou rescisão. Obrigações futuras condicionadas ao contrato seguem seus termos, sem manter receitas de patrocínio já encerrado indevidamente.
- Valores, multas e equilíbrio econômico ficam sob calibração do assistente.

## 12. Financiamento, inadimplência e confisco — D11

- Manter financiamento vinculado à infraestrutura, com condições, limites e capacidade conforme escopo.
- Aplicar encargos previstos no contrato e dificultar novos financiamentos durante inadimplência.
- **Permitir confisco do estádio após atingir a quantidade contratual de parcelas atrasadas.** Não manter a antiga proposta que excluía confisco.
- A quantidade de parcelas e as condições econômicas serão calibradas pelo assistente e mostradas claramente antes de contratar. O usuário delegou essa definição; não há nova pergunta pendente sobre o valor de X.
- Após confisco, o clube pode continuar utilizando o estádio mediante aluguel, permitindo continuidade da carreira.
- Registrar a execução da garantia e o tratamento da dívida de modo coerente. Não apagar toda a dívida sem apuração, nem cobrar novamente um valor já satisfeito pela garantia.
- Em estádio compartilhado, o contrato deve identificar o direito dado em garantia; a implementação não pode confiscar silenciosamente o direito de um clube que não assumiu a dívida.
- O confisco e a crise podem ocorrer conforme o contrato; a demissão do usuário permanece limitada ao fim da temporada.

## 13. Demissão e propostas de emprego — D12

- Demissão apenas no fim da temporada do clube, por crise financeira, pressão/rejeição da torcida, maus resultados ou queda para divisão não jogável.
- Não demitir no meio do ano esportivo por confirmação matemática antecipada de rebaixamento ou agravamento da crise. Pressão e efeitos de desempenho podem ocorrer antes do encerramento.
- Rebaixamento para fora da pirâmide jogável continua sendo causa automática de demissão, executada nesse encerramento.
- **Após demissão: três propostas de clubes diferentes**, de porte semelhante ou um pouco inferior, priorizando o mesmo país e completando com outros países quando necessário. A recomendação 12 foi aprovada pela confirmação geral do usuário.
- Garantir propostas e continuidade; pode ser simulada a substituição do gestor atual do clube contratante. Não exigir uma vaga previamente vazia em todos os candidatos e não travar a carreira sem ofertas.
- **Ainda empregado: receber duas propostas no fim da temporada**, podendo aceitar uma ou recusar e permanecer. Esta é a correção específica do usuário à recomendação 13.
- Não somar os dois fluxos para entregar cinco ofertas após demissão: há três no caso de demissão e duas para mudança voluntária enquanto empregado.
- Não implementar pedido de demissão ou procura livre a qualquer momento como requisito presumido; a mudança voluntária aprovada acontece por essas ofertas no encerramento.
- Escolher e calibrar métricas de porte e afinidade nacional preservando os exemplos e a continuidade já definidos. Não reabrir números agora aprovados.

## 14. Data mundial e inicialização das demais ligas — D03

- Uma única data mundial por save.
- Ao iniciar em uma liga anual, respeitar o início de 2027; ao iniciar em calendário cruzado, respeitar o início da edição 2026/27 em 2026, conforme escopo.
- As outras ligas ficam no ponto coerente de suas edições nessa data. Gerar o andamento esportivo anterior necessário até o início escolhido.
- Manter os elencos-base de 2026 aprovados; o preenchimento esportivo inicial não autoriza alterar silenciosamente esses elencos por transferências retrospectivas.
- Resultados gerados para inicialização são história daquele save, não alegações de resultados reais. Não importar resultados reais futuros em relação à data mundial.
- A composição por edição deve respeitar os dados e regulamentos pesquisados; não confundir a geração de andamento com autorização para inventar promoções históricas conhecidas.

## 15. Clubes externos e fronteira da pirâmide — D03

- Aprovado manter clubes não selecionáveis pelo usuário, com identidade e histórico persistentes, para fornecer promovidos, receber rebaixados e completar competições continentais.
- Isso inclui representantes de associações que não integram os 96 países jogáveis. Não ampliar por isso a lista de países selecionáveis.
- Um clube rebaixado para fora da parte jogável pode voltar em temporada posterior.
- Quantidade, cadastro, regras de seleção e simulação proporcional desses participantes são tarefas de dados e implementação.
- Preservar o balanço completo de entradas/saídas da divisão; receber rebaixados do nível superior não implica, sozinho, receber igual quantidade de clubes externos.

## 16. Ligas fechadas: seleção dos quatro — D03

- Nas interfaces sem acesso/rebaixamento esportivo, quatro promovidos e quatro rebaixados por temporada, como adaptação do jogo.
- Rebaixar os quatro piores da fase regular geral.
- Em pontos corridos, promover os quatro primeiros elegíveis.
- Havendo um único mata-mata anual adequado ao acesso, promover os quatro semifinalistas elegíveis.
- Em Apertura/Clausura, usar a acumulada anual para uma única movimentação; não executar quatro por semestre.
- Em grupos com agendas desiguais, definir comparação justa e desempates no regulamento daquela configuração, antes do início da competição.
- Manter campeão e galeria conforme o formato do torneio; acesso e título podem ter critérios diferentes.
- Preservar regras reais nas interfaces que já possuem movimentação. Não trocar todos os campeonatos do mundo por 4/4.

## 17. Competições inexistentes e falta de informação

- Priorizar as competições que existem.
- **Copa ou supercopa nacional:** quando a pesquisa não conseguir confirmar sua existência ou inexistência, é autorizado criar uma adaptação para o jogo. Identificar internamente a origem e não apresentar a adaptação como regulamento real confirmado.
- Não interpretar isso como obrigação de inventar uma competição cuja inexistência foi confirmada: a instrução é manter somente existentes, com exceção autorizada para incerteza das copas/supercopas nacionais.
- **Competição continental:** usar somente as existentes. Não criar uma continental fictícia para preencher uma categoria ausente ou compensar falta de dados.
- Continuar incluindo as continentais secundárias reais e as vias regionais necessárias.
- Falta de pesquisa permanece tarefa de dados. As regras acima resolvem a política de produto, não dispensam a pesquisa.

## 18. Nome, interface e identidade visual

- Nome público: **Gestor de Futebol**.
- Interface predominantemente escura, elegante e estilosa.
- Bastante detalhe verde, associado ao futebol, preservando contraste, leitura e consistência visual.
- Menu principal por catálogo de cartões/janelas com rolagem vertical, sem sidebar como navegação principal.
- Identidade completa e telas funcionais são implementadas nas tarefas próprias. Na TASK-003, apenas tela neutra acessível com identificação do projeto; não antecipar o dashboard.

## 19. Mapa de resolução da TASK-002

| Decisão | Resolução neste adendo |
|---|---|
| D01 | Seção 3: punição, contagem e zeramento inclusive de suspensões |
| D02 | Seção 4: automático, escolha por categoria e pagamento integral alfabético |
| D03 | Seções 14–17: início mundial, externos, 4/4 e política de competições |
| D04 | Seção 2: salvamento automático e administração dos saves |
| D05 | Seção 5: elenco ativo e capacidade futura |
| D06 | Seção 6: janela, modalidades de revenda e recebimentos |
| D07 | Seção 7: comprador existente garantido |
| D08 | Seção 8: um por cargo, estrelas, prazo e rescisão |
| D09 | Seção 9: validade mensal e persistência |
| D10 | Seção 10: estádios sem aluguel inicial, compartilhamento e obras |
| D11 | Seções 11–12: patrocínio, encargos e confisco |
| D12 | Seção 13: demissão no encerramento; três ofertas após demissão e duas ainda empregado |

Atualizar os documentos operativos para remover propostas superadas: suspensão entre temporadas; rateio salarial ou pagamento parcial; prioridade salarial automática na falta de caixa; ausência de comprador como resultado normal da venda imediata; aluguel inicial por propriedade real; proibição de confisco; carreira sem ofertas; exclusão de participantes externos já autorizados.

Não eliminar as evidências históricas das entregas anteriores. Registrar a revisão de forma rastreável e manter o escopo atual coerente.

## 20. Próxima etapa: TASK-003

A TASK-003 cria uma aplicação vazia e verificável: workspace TypeScript, web, API e worker, dependências mínimas, lockfile, scripts, configuração de ambiente, healthcheck, tela neutra acessível e verificações básicas.

Não implementar nesta etapa as regras aprovadas neste adendo. Não criar autenticação, saves, mercado, motor de partidas, catálogo completo importado, finanças ou migrations de todos os módulos futuros. A documentação deste adendo torna as próximas tarefas mais claras; não amplia a implementação da TASK-003.

Encerrar TASK-003 como PRONTA_PARA_REVISAO quando seus critérios passarem, com evidências reais e sem preencher o aceite do usuário. Não iniciar TASK-004.
