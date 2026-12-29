# Jogo de Futebol — Escopo Oficial

**Autor das decisões:** Lucas Marcelino Neves.  
**Consolidação:** 4 de dezembro de 2026, horário de Brasília.  
**Última atualização funcional:** 7 de dezembro de 2026 — cobertura fixada em 96 países, preparação dos atributos e das finanças, validação dos excedentes antes da liberação, contratos aleatórios de dois a quatro anos nos outros clubes, renovações de um a cinco anos, livres e pré-contratos fora da janela, elenco de 16 a 50 com até 26 relacionados, reposição automática e jovens emergenciais, suspensões de uma partida e premiação no encerramento de cada liga.  
**Dados-base e elencos:** 2026, conforme o arquivo fornecido por Lucas.  
**Estrutura e início:** calendários anuais em janeiro de 2027, com divisões de 2027; calendários cruzados na temporada 2026/27, com início no mês correspondente de 2026.  
**Situação:** escopo funcional consolidado; a estrutura técnica está sendo criada na TASK-003; funcionalidades de gestão ainda não foram implementadas.  
**Nome público definitivo:** Gestor de Futebol. FUTEBAS continua válido para identificadores técnicos e nomes de arquivos.

## 1. Finalidade e autoridade deste documento

Este documento registra o contexto completo definido nesta conversa: funcionalidades originalmente solicitadas, sugestões posteriormente aprovadas e correções finais do usuário. Sua finalidade é preservar o entendimento para futuras consultas e para a elaboração posterior do projeto técnico e da implementação.

Este arquivo define o produto e não autoriza execução por si só. A implementação segue as tasks explicitamente autorizadas, com fronteiras e limitações registradas em AGENTS.md e no planejamento.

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
- Cada ação confirmada é salva automaticamente. Também será possível renomear ou excluir um save; excluir exige confirmação.
- Reabrir ou repetir tecnicamente uma ação não duplica resultados, pagamentos ou contratos.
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

### 4.1. Prévia compacta na central

Os 13 painéis da central devem mostrar uma prévia compacta com informações reais do save antes do clique. A prévia abre o módulo no mesmo contexto de carreira e, ao voltar, reflete as alterações que o gestor confirmou. Nenhum cartão tem rolagem interna; a página da central tem rolagem vertical e funciona por toque no telefone em paisagem. Dado ausente, saldo zero e resultado indisponível são estados diferentes; a prévia não inventa valores ou acontecimentos.

| Painel | Informação antes do clique | Task do módulo |
| --- | --- | --- |
| Próxima partida | Escudos válidos, mando, adversário, posições na liga e forças de defesa, meio-campo e ataque | TASK-033 |
| Calendário | Data mundial, próxima partida e situação dos compromissos próximos | TASK-028 |
| Elenco e táticas | Tamanho do elenco, disponibilidade para a próxima partida e formação salva | TASK-017, TASK-018 e TASK-019 |
| Transferências | Janela atual, negociações abertas e lista de atletas acompanhados | TASK-043 e TASK-044 |
| Funcionários | Quatro cargos, ocupação e próximo contrato a vencer | TASK-047 |
| Treinamento e evolução | Nível atual e a evolução mais recente de um atleta | TASK-052, com evolução de TASK-051 |
| Redes sociais e notícias | Notícia ou evento mais recente do save e situação da torcida | TASK-056 |
| Estádio | Capacidade disponível, público recente e situação de obras | TASK-060 |
| Categorias de base | Nível da estrutura, próximo relatório e candidatos que aguardam decisão | TASK-050 |
| Financeiro | Caixa, movimento líquido do mês e próxima obrigação ou obrigação em atraso | TASK-023 |
| Patrocínios | Contratos ativos, próxima parcela e prazo para renovação | TASK-062 |
| Competições | Recorte da classificação com o clube do gestor destacado ou chave da fase | TASK-028 |
| Estatísticas do clube | Campanha da temporada, gols, recorde relevante e títulos do histórico | TASK-034 |

Quando a informação necessária ainda não existir, o cartão explica esse estado e mantém a navegação honesta. A implementação da prévia pertence à task do módulo indicado na tabela; TASK-015 fixa o comportamento visual compartilhado.

### 4.2. Fluxo de partida

Antes de confirmar a simulação, o gestor compara os 11 titulares de cada lado. Em seguida confirma **Simular partida**; a partida acontece minuto a minuto, mostra os resultados da rodada e atualiza a classificação ou a chave da fase antes de retornar à central. Escalações e resultados continuam vinculados ao mesmo save.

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

O jogador emprestado conta no elenco ativo do clube em que atua. Durante o período, o destino paga 100% do salário e a origem deixa de pagá-lo. O retorno é compromisso futuro conhecido: validar admissões e retornos pela data efetiva e pelos períodos em que os vínculos coexistem. Uma vaga pode ser ocupada temporariamente se estiver livre na data de retorno. Não confirmar operação que exceda 50 numa data comprometida, cancelar retorno obrigatório ou dispensar atleta automaticamente.

Se qualquer clube ficar abaixo de 16 profissionais, jogadores aleatórios de sua base serão promovidos automaticamente até completar o mínimo. A regra vale igualmente para o clube do usuário e para todos os demais, inclusive quando a redução decorre de contratos encerrados. Não se devem prolongar vínculos vencidos à força para preservar o limite.

A promoção emergencial é uma exceção expressa à gestão manual e deve formalizar o vínculo profissional e os efeitos salariais pelos parâmetros equilibrados do jogo. Promove apenas a quantidade necessária para completar 16; não preenche o elenco até 50.

Se a base estiver vazia ou não tiver jovens suficientes, o jogo gerará apenas a quantidade de jovens emergenciais necessária para completar a reposição e promovê-los ao profissional. A solução foi expressamente aprovada e vale para todos os clubes. Não gera atletas extras para encher a base nem para elevar o profissional acima do mínimo de 16. Os novos atletas passam a ter vínculo, salário e evolução de acordo com os parâmetros do jogo.

Lesão ou suspensão, por si só, não encerra o vínculo nem retira o jogador do elenco contratado. Abaixo de 16 profissionais, promover apenas os jovens necessários; se a base for insuficiente, gerar somente o déficit necessário, para o usuário e para os demais clubes.

### 8.2. Formação e posicionamento

**Diretrizes adicionais de Lucas em 12/12/2026:** a [decisão versionada](../../decisoes/2026-12-12-aceite-task-017.1-e-diretrizes-task-018.md) vincula às TASK-043/051 o valor de mercado efetivo separado de salário e preço negociado, a coluna/ordenação no elenco e os filtros opcionais independentes (incluindo nacionalidade comprovada do atleta, nunca o país do clube). A falta de nacionalidade é uma lacuna a enriquecer com fonte e identidade auditáveis; desconhecidos permanecem nas buscas sem esse filtro. Às TASK-024/036/038 vincula vencimento pela data mundial, meses de calendário e dias abaixo de um mês, datas contratuais ancoradas na origem, renovação e alerta único ao cruzar seis meses para todos os atletas do gestor. Os exemplos e provas obrigatórias constam das fichas correspondentes; o pré-contrato mantém 24 anos completos e até seis meses restantes.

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
- O jogo escolhe aleatoriamente um clube existente com condições financeiras e vaga no elenco para comprar.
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

A transferência normal de jogador vinculado pode ser negociada e assinada fora da janela, com registro/apresentação na próxima abertura válida ou em data futura válida acordada. Até a saída efetiva, o atleta permanece na origem, disponível para utilização e sob a responsabilidade salarial aplicável. Pré-contratos podem ser assinados fora da janela, e jogadores livres podem ser contratados e atuar fora dela conforme a seção 10.12. Venda imediata permanece limitada à janela aberta.

### 10.6. Empréstimos

- É possível disponibilizar jogadores para empréstimo e contratar atletas emprestados.
- Durante o empréstimo, o clube que recebe o jogador paga 100% do salário.
- O clube de origem deixa de pagar o salário a partir da saída efetiva durante o período acordado.
- Não haverá divisão negociável de salário nesta regra.
- Condições, duração, datas e demais cláusulas aplicáveis serão negociáveis conforme o modelo de contrato.

### 10.7. Cláusulas e contrapropostas

Foram aprovadas cláusulas opcionais como percentual de venda futura, bônus por partidas e opção de compra em empréstimos. Todas precisam ter efeitos corretos no contrato e no financeiro.

O percentual de revenda pode ser negociado sobre o valor bruto da próxima venda ou sobre o lucro; a modalidade precisa aparecer no acordo. Repasses acompanham o dinheiro efetivamente recebido, inclusive bônus condicionais pagos. Na modalidade sobre lucro, a apuração de custo deve ser explícita, auditável e sem duplicidade; venda com prejuízo não gera cobrança percentual sobre lucro.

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

Os salários dos funcionários integram as despesas do clube. Há uma vaga ativa por função e contratos de um a cinco anos. Custos/efeitos são calibrados; indenização de substituição é mostrada antes de confirmar.

Há uma vaga ativa por função: treinador, treinador de goleiros, fisioterapeuta e diretor de futebol. Os contratos são negociáveis de um a cinco anos. A substituição antecipada exige indenização informada antes da confirmação. Não há olheiro contratável separado; a observação de jovens pertence à comissão de base. O usuário decide pelo próprio clube e a IA decide pelos demais. Custos e efeitos das estrelas permanecem sujeitos à calibração delegada.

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

O estádio começa com a capacidade de referência do clube e sem aluguel por padrão. Um imóvel pode ser utilizado por mais de um clube, com identidade física, agenda e capacidade coerentes, sem duplicar o estádio ou presumir propriedades exclusivas integrais. Direitos de uso e propriedade serão registrados no catálogo.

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

O aluguel temporário durante obras informa custo e capacidade. Aluguel após confisco do estádio é permitido conforme a seção 16; não há cobrança de aluguel inicial apenas por um clube não ser proprietário real do imóvel.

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

Durante inadimplência, aplicam-se os encargos previstos no contrato e fica mais difícil obter novos financiamentos. Ao atingir a quantidade contratual de parcelas vencidas, o estádio dado em garantia pode ser confiscado; o limite é calibrado e informado antes da contratação. Depois do confisco, o clube pode continuar usando o estádio mediante aluguel. A garantia quita apenas o valor apurado, sem apagar dívida residual nem cobrar novamente valor já satisfeito. Em estádio compartilhado, somente o direito do clube devedor pode ser dado em garantia. Valores e quantidade de parcelas são calibração delegada ao assistente, não decisões funcionais pendentes.

## 17. Financeiro

### 17.1. Objetivo

O financeiro será um extrato completo do clube: quanto há no caixa, quanto entra e sai, quais compromissos existem e qual o resultado esperado para o mês e para o ano.

Permitirá avaliar quanto pode ser gasto, quanto precisa ser arrecadado e quais efeitos uma contratação, obra ou financiamento terá no futuro.

O equilíbrio econômico é um requisito central de jogabilidade. Não é aceitável que uma boa gestão resulte sistematicamente em ausência de dinheiro por incompatibilidade entre valores de jogadores, salários, contratos e receitas. A economia precisa oferecer margem realista para manter o clube e crescer, com dificuldade proporcional ao contexto.

### 17.2. Liberdade para assumir risco

O jogo mostra compromissos futuros, mas não reserva automaticamente o dinheiro nem impede gastos por causa deles.

Exemplo obrigatório: com R$ 20 milhões no caixa e R$ 15 milhões a vencer na semana seguinte, o usuário pode gastar os R$ 20 milhões agora. A interface deve informar o risco, mas a decisão é permitida.

Obrigações vencidas são pagas automaticamente nos vencimentos quando houver recursos. Se o saldo for insuficiente, avisar o usuário para escolher a categoria a quitar; não escolher prioridade gerencial entre categorias por ele. Dentro da categoria escolhida, ordenar alfabeticamente por beneficiário e pagar cada obrigação integralmente até a primeira que não caiba. Parar nela: sem pagamento parcial, sem pular para outra mais barata e sem saldo negativo ou crédito automático. O restante fica no caixa e a obrigação não paga permanece devida. A ação em massa mostra pagamentos, pendências e saldo; repetição não duplica dívida nem pagamento. Atrasos podem afetar moral, ambiente, resultados e confiança e causar demissão somente no encerramento da temporada.

Não se deve confundir “caixa comprometido” como informação gerencial com dinheiro bloqueado. A regra funcional para insuficiência está definida acima; idempotência, ordenação estável para homônimos e conciliação são responsabilidades técnicas.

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

Renovação exige decisão do usuário; ao encerrar contrato, novas ofertas ficam disponíveis. Rescisão antecipada é permitida com multa contratual informada antes da confirmação. Obrigações existentes persistem nos termos pactuados; receitas condicionais futuras não continuam sem base contratual.

Renovar exige decisão do usuário; ao encerrar contrato, disponibilizar novas ofertas. A rescisão antecipada pode permitir a troca mediante multa contratual conhecida antes da confirmação. Obrigações existentes persistem nos termos contratados; receitas condicionais futuras não continuam após o fim do vínculo sem base contratual.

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

### 19.6. Interfaces fechadas e seleção de promovidos

Onde a interface entre divisões não tem acesso/rebaixamento esportivo próprio, o jogo aplica quatro rebaixados e quatro promovidos por temporada. Isso não substitui regras reais em ligas abertas.

- Rebaixar os quatro piores da fase regular geral.
- Em pontos corridos, promover os quatro primeiros elegíveis.
- Em mata-mata anual adequado para acesso, promover os quatro semifinalistas elegíveis.
- Em Apertura/Clausura, aplicar uma movimentação pela tabela acumulada anual.
- Em grupos com calendários desiguais, configurar comparação justa e desempates antes da edição.

Manter campeão e galeria conforme o formato; acesso e título podem ter critérios diferentes. Os formatos e participantes concretos ainda dependem de pesquisa.

### 19.7. Clubes externos e categorias sem equivalente confirmado

Manter clubes externos não selecionáveis pelo usuário, com identidade e histórico, para preencher fronteiras e vagas internacionais. Isso pode incluir associações fora dos 96 países jogáveis sem ampliar a lista de países selecionáveis. Um clube rebaixado para fora da parte jogável pode voltar em temporada posterior. Cadastro, quantidade e simulação proporcional são trabalho de dados/implementação.

Priorizar competições existentes. Se a pesquisa não conseguir confirmar se uma copa ou supercopa nacional existe, está aprovada uma adaptação para o jogo, identificada internamente e sem apresentá-la como regulamento real. Não inventar uma competição cuja inexistência esteja confirmada. Competições continentais devem existir na realidade; incluir torneios secundários reais e vias regionais.

## 20. Cartões, suspensões e lesões

### 20.1. Disciplina por competição

- O terceiro cartão amarelo acumulado em uma competição gera suspensão por uma partida nessa competição.
- Um cartão vermelho gera suspensão por uma partida na competição em que ocorreu.
- Cartões de competições diferentes não são somados para produzir suspensão.
- Uma suspensão não deve ser cumprida em outra competição.

Exemplo adotado para conciliar as mensagens: três amarelos na competição X suspendem na X; um amarelo na Y fica registrado separadamente e não suspende na Y. Ter dois amarelos na X e um na Y também não completa três em nenhuma delas.

A suspensão deve ser cumprida na próxima partida do clube pela mesma competição em que foi aplicada, e não necessariamente no próximo compromisso do calendário geral. Se houver jogo de outra competição antes, o atleta pode atuar nele caso esteja elegível por todos os demais critérios.

Exemplo: suspenso por uma rodada da liga, o jogador pode disputar uma copa entre as duas rodadas; a copa não quita a suspensão da liga. A duração de uma partida já está definida e não permanece como pendência.

Dois amarelos na mesma partida produzem expulsão e uma partida de suspensão; esses dois cartões não são somados também ao acumulado de três e preserva-se o saldo anterior à partida. Vermelho direto não apaga amarelos prévios. Ao completar três amarelos, zera-se a contagem. Se houver expulsão na mesma partida, a punição total é uma partida, sem duplicação pelo mesmo jogo. Ao começar nova edição, zeram-se amarelos e suspensões ainda não cumpridas; mudança de fase dentro da mesma edição não zera. Estas regras foram aprovadas na revisão final da TASK-002.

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

O usuário pode ser demitido por crise financeira, pressão e rejeição da torcida ou maus resultados, somente no encerramento da temporada. A regra vale para clubes de qualquer divisão.

Os critérios consideram contexto, expectativas, gravidade e persistência. A demissão ocorre somente no encerramento da temporada, inclusive quando a causa for crise financeira; confirmação matemática antecipada de rebaixamento ou agravamento da crise não antecipa a demissão. Não se presume demissão automática por qualquer derrota ou primeira dívida. Métricas e limiares são calibrados.

### 22.2. Propostas depois da demissão

Após ser demitido, o usuário recebe três propostas de clubes diferentes e pode continuar a carreira no mesmo mundo.

Os destinos devem ser aproximadamente do mesmo nível do clube anterior ou relativamente pouco inferiores. A preferência é por clubes do mesmo país, sem impedir ofertas internacionais.

Exemplo fornecido: depois de sair do Barcelona, propostas como Valencia ou Sevilla ilustram a faixa desejada; uma proposta do Mirassol não corresponde à continuidade de carreira pretendida naquele caso. Os nomes são exemplos de regra, não destinos obrigatórios.

As propostas são de clubes de porte semelhante ou um pouco inferior, priorizando o mesmo país e completando com outros países quando necessário. A continuidade é garantida; pode-se simular a substituição do gestor do clube contratante sem exigir vaga aberta. Ainda empregado, o usuário recebe duas ofertas no encerramento da temporada e pode aceitar uma ou permanecer. Esses fluxos não se somam. Não há pedido de demissão nem busca livre a qualquer momento.

### 22.3. Rebaixamento para divisão não jogável

Se o clube do usuário for rebaixado para uma divisão que existe no sistema de acesso e descenso, mas não é jogável no jogo, a demissão será automática no encerramento daquela temporada.

Exemplo: o jogo oferece até a segunda divisão escocesa, que tem rebaixamento para a terceira. Se o clube do usuário cair, ele será demitido automaticamente no encerramento da temporada e receberá três propostas para continuar.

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

## 25. Pesquisa, calibração e implementação restantes

As escolhas funcionais D01–D12 foram aprovadas em 07/12/2026 e estão consolidadas na seção 25.2 e no documento docs/decisoes/2026-12-07-decisoes-finais-revisao-task-002.md. Os itens abaixo indicam dados a pesquisar, valores a calibrar ou sistemas a implementar; não reabrem essas decisões.

1. Aplicar o nome público aprovado, **Gestor de Futebol**, e concluir identidade visual nas tarefas de interface.
2. Recebimento e conferência do arquivo de 2026 de Lucas, fontes para o enriquecimento das características e tratamento de datas individuais, como idade. A duração contratual inicial dos jogadores já está padronizada na seção 10.9; não depende de pesquisa dos contratos reais.
3. Conferência dos 96 países, clubes, divisões e capacidades; pesquisa/cadastro de edições e regulamentos nacionais/continentais. A política de adaptação para incerteza de copa/supercopa nacional e de uso exclusivo de competições continentais reais está aprovada na seção 25.2.
4. Pesquisar e configurar datas exatas por país e andamento esportivo das outras ligas na data mundial única do save, preservando a regra aprovada: anual em janeiro de 2027 com divisões atualizadas, cruzado em 2026 na edição 2026/27, elencos-base de 2026 e sem resultados reais futuros.
5. Calibração econômica pelo assistente: valores de mercado, contratos, salários, patrocínios, bilheteria, cotas televisivas, premiações e demais valores previstos, avaliados conjuntamente; periodicidade das cotas e vencimentos dos prêmios de copa. A premiação de liga é paga no encerramento da própria competição, sem pendência sobre calendário europeu.
6. Atributos completos, escala, fórmula do overall e critérios de avaliação por posição.
7. Pesos, faixas de probabilidade e limites de evolução, moral, pressão, público, negociações e lesões.
8. Implementar contagem e zeramentos conforme as regras de cartões já aprovadas na seção 20.1.
9. Implementar contagem temporal de elenco/empréstimos e movimentos futuros conforme as regras aprovadas na seção 8.1.
10. Detalhes operacionais dos acordos e das datas de registro: pré-contratos fora da janela, livres de qualquer idade contratáveis e aptos a atuar fora da janela e novos vínculos de um a cinco anos já estão aprovados. Preservar a idade maior que 23 anos e até seis meses restantes como requisitos exclusivos do pré-contrato.
11. Calibrar taxas, prazos, limites e quantidade contratual de parcelas para confisco; implementar inadimplência e a regra já aprovada de pagamentos por categoria.
12. Pesquisar empresas para catálogos de patrocinadores; implementar renovação/rescisão conforme decisões aprovadas.
13. Calibrar métricas de porte/afinidade e implementar as três ofertas após demissão ou duas ofertas ao gestor ainda empregado.
14. Pesquisar, cadastrar e simular os clubes externos já aprovados para fronteira e torneios internacionais.
15. Calibrar custos/efeitos e implementar os quatro cargos, contratos e rescisão aprovados.
16. Implementar criação, carregamento, renomeação, exclusão confirmada, autosave, isolamento e recuperação dos saves.
17. Implementar a arquitetura e os contratos técnicos registrados na ADR-0001, incluindo segurança, desempenho e persistência nas tasks próprias.

Esses pontos não autorizam alterar decisões aprovadas. Pesquisas e calibrações delegadas seguem nas tasks próprias; requisitos funcionais ainda não cobertos por decisão explícita devem ser apresentados com evidência antes de escolher uma regra nova.

A escolha e o ajuste de valores econômicos, dentro dos objetivos e mecânicas aprovados, foram expressamente delegados ao assistente. Não exigem que Lucas determine cada cifra. Essa autonomia para calibrar valores não autoriza criar novas fontes de receita, novas penalidades ou modalidades de competição sem previsão ou aprovação.

### 25.1. Decisões operacionais consolidadas antes da revisão final

O núcleo funcional está definido para receber e auditar o JSON e preparar o plano técnico. As decisões abaixo substituem as recomendações pendentes da revisão anterior; não se deve continuar apresentando-as como questões em aberto.

> A tabela a seguir preserva decisões consolidadas antes da revisão final de 07/12/2026. Para D01–D12, consultar a seção 25.2 e a decisão final, que prevalecem em caso de conflito.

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

Restam pesquisa/cadastro de dados, calibração econômica delegada e implementação. As regras de contagem, pagamentos, movimentos, saves, estádios e ofertas aprovadas em 07/12/2026 estão na seção 25.2 e não devem ser apresentadas como decisões pendentes.

### 25.2. Decisões finais aprovadas em 07/12/2026

Lucas aprovou o documento docs/decisoes/2026-12-07-decisoes-finais-revisao-task-002.md. Seu resumo operativo está em docs/decisoes/TASK-002-D01-D12.md. Nenhuma decisão funcional D01–D12 permanece pendente de Lucas.

| ID | Regra final | Trabalho restante |
|---|---|---|
| D01 | Disciplina por competição, expulsão por dois amarelos, contagem e reset de saldo/suspensão na nova edição conforme seção 20.1. | Implementar e verificar. |
| D02 | Vencimento automático; em insuficiência, usuário escolhe categoria; pagar integralmente por ordem alfabética até a primeira que não caiba, sem parcial, salto, saldo negativo ou crédito. Dívida permanece; demissão só no fim da temporada. | Implementar ledger e ações; calibrar repercussões. |
| D03 | Data mundial, continuidade das outras ligas, clubes externos, quota 4/4 e política para incerteza de copas/competições continentais conforme seção 19. | Pesquisar e cadastrar edições, regras e participantes; implementar simulação. |
| D04 | Até cinco saves, autosave por ação confirmada, criar/carregar/renomear/excluir com confirmação e retry sem duplicação. | Implementar isolamento e recuperação. |
| D05 | Limites de elenco, empréstimos/salários, retornos temporais e reposição mínima aprovados. | Implementar vínculos e validações. |
| D06 | Transferências normais com registro futuro fora da janela; regras de livres/pré-contrato e cláusula de revenda sobre bruto ou lucro com recebimento efetivo. | Implementar datas e apuração financeira auditável. |
| D07 | Venda imediata na janela por 80%, comprador real apto sorteado, crédito e saída imediatos e aceitação do atleta garantida. | Garantir destinos pelo balanceamento; testar invariantes. |
| D08 | Uma vaga por cada um dos quatro cargos; 1–5 estrelas, contratos 1–5 anos e indenização de substituição informada; sem olheiro contratável. | Calibrar custos/efeitos e implementar. |
| D09 | Relatório mensal persistido; candidatos até o próximo relatório; relatórios anteriores somente leitura. | Implementar histórico e validade. |
| D10 | Estádio inicial sem aluguel padrão, identidade/uso compartilhado sem duplicação, obras totais/parciais e aluguel temporário; garantia não afeta direito alheio. | Pesquisar dados e implementar. |
| D11 | Patrocínio não renova sem usuário; rescisão com multa informada; financiamento de infraestrutura com confisco contratual após X parcelas e aluguel após confisco. | Calibrar valores/X delegados; implementar garantia e conciliação. |
| D12 | Demissão só no encerramento; três propostas após demissão e duas para gestor ainda empregado, com continuidade garantida. | Calibrar porte/afinidade e implementar fluxos separados. |

Também ficam confirmados: nome público **Gestor de Futebol**; atributos estimados aceitos como estimativas; nome igual isolado não permite excluir/unificar jogador. Pesquisa regulatória, calibração delegada e implementação não significam que as regras estejam pendentes nem que o catálogo esteja integralmente validado.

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

Também são obrigatórios os contratos iniciais aleatórios de dois, três ou quatro anos para os demais clubes e a divisão aleatória entre um e dois anos no clube do usuário, o pré-contrato para maiores de 23 anos com até seis meses restantes, o alerta de vencimento, os novos vínculos de um a cinco anos e o mercado de livres de qualquer idade fora da janela. Todos os clubes devem gerir essas mecânicas. O profissional tem de 16 a 50 atletas, com até 26 relacionados por partida e reposição automática pela base quando abaixo do mínimo. A seção 25.1 distingue as decisões já fechadas dos detalhes ainda pendentes.

Ao atualizar o escopo, preservar as decisões explícitas: cinco saves; menu por catálogo; gestão manual; treinador como funcionário; simulação única de cerca de dez segundos; potencial em intervalo e dinâmico; empréstimo com 100% do salário no destino; venda imediata com janela aberta e aceite obrigatório; liberdade financeira com consequências; disciplina por competição; juniores apenas por relatórios; continuidade após demissão; premiações; dados-base e elencos de 2026, calendários anuais começando em janeiro de 2027 com divisões atualizadas e calendários cruzados começando em 2026 na temporada 2026/27; características de jogadores e treinadores preenchidas pelo assistente com referências e estimativas identificadas.

Este arquivo é a referência documental completa. Uma lembrança resumida de conversa não deve substituí-lo quando for necessário recuperar todas as funcionalidades.


## 28. Base de dados enriquecida e validação inicial

A entrada aprovada contém 96 países, 200 registros de divisões ou grupos, 3.326 registros de clubes e 78.405 ocorrências de jogadores. Divisões paralelas ou regionais não equivalem a novos níveis da pirâmide. O arquivo de origem permanece preservado; a versão enriquecida acrescenta IDs, atributos, perfis de treinadores, contratos, finanças e lista de livres.

Os atributos podem usar referências de FIFA/EA Sports FC quando houver correspondência confiável; o restante pode ser estimado para o jogo. A referência utilizada nesta preparação é um conjunto comunitário do FC 26 com fotografia de 19 de setembro de 2025, não uma alegação de ratings atualizados ao fim de 2026. Estilos e atributos de treinadores são criados editorialmente. A procedência fica na auditoria técnica, sem distinguir artificialmente os atletas na experiência do jogo.

Os valores financeiros são calibrados para o jogo em uma unidade monetária comum, com salários mensais, transferências, patrocínios, televisão, ingressos, despesas, premiações e infraestrutura conciliados. Boa administração deve permitir acumular recursos e investir; não existe garantia de lucro diante de queda de receitas ou crescimento de despesas. As projeções não são créditos automáticos de caixa nem reservas que bloqueiem gastos.

A preparação utiliza uma semente reproduzível apenas para gerar os dados. A criação de cada save aplica os sorteios de contratos e potencial definidos neste documento; partidas têm sorteios próprios. O clube escolhido pelo usuário recebe a regra metade um ano/metade dois anos; os demais recebem dois, três ou quatro anos. Não reaplicar essa inicialização ao carregar um save ou trocar de emprego.

A auditoria acompanha a lista de liberações, a origem dos atributos, verificações de contagem e faixas, conciliação financeira e possíveis colisões de identidade. Nomes iguais em clubes diferentes não são fundidos automaticamente. Possíveis duplicidades de pessoas precisam de revisão antes de transformar ocorrências em identidades únicas do mundo. Datas, vínculos e nomes da entrada são preservados, salvo as liberações autorizadas.

A entrega desta etapa não implementa o jogo, não comprova estatísticas reais de utilização de todos os atletas e não substitui a pesquisa do catálogo completo de competições. As tabelas financeiras de copas e continentais são parâmetros econômicos; os participantes, formatos, datas e regras esportivas continuam sujeitos à preparação específica prevista no escopo.
