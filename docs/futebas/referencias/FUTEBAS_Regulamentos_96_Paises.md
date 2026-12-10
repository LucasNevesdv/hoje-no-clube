# FUTEBAS — Regulamentos de ligas e competições internacionais

**Pesquisa de referência: 7 de dezembro de 2026.**

**Cobertura do cadastro:** 96 países, 200 registros de divisões/grupos e 3.326 clubes. Os 200 registros não são 200 níveis independentes: há grupos paralelos da mesma divisão.

**Estado do documento:** levantamento de formatos, movimentações e vagas, com pesquisa/cadastro ainda incompletos. A cobertura do cadastro é integral; a confirmação regulamentar não é. Decisões funcionais aprovadas em 07/12/2026 estão no anexo docs/decisoes/2026-12-07-decisoes-finais-revisao-task-002.md. Valores `PENDENTE` nas tabelas significam evidência, edição ou composição ainda a pesquisar; não reabrem políticas já aprovadas, como seleção 4/4 ou clubes externos.

Este documento complementa o escopo e a pesquisa de dados. Não implementa o jogo, não modifica a base, não aprova a TASK-001 e não autoriza avanço automático para outra task. A aprovação dos atributos estimados e a existência de homônimos são decisões do usuário: nome igual, sozinho, não demonstra duplicidade de pessoa.

## 1. Decisões do usuário que prevalecem

### 1.1. Ligas sem rebaixamento: quatro descem e quatro sobem

**REGRA APROVADA DO FUTEBAS:** onde não existe acesso/rebaixamento esportivo na interface entre divisões, o jogo terá **quatro rebaixados e quatro promovidos por temporada**. A MLS é o exemplo explícito. A adaptação também deve ser aplicada às outras ligas efetivamente fechadas.

| Situação | Comportamento do jogo |
|---|---|
| MLS ↔ USL Championship | Quatro saem da MLS e quatro sobem da USL |
| A-League ↔ Australian Championship | Quatro descem e quatro sobem |
| Liga MX ↔ Liga de Expansión, enquanto o sistema real estiver fechado | Quatro descem e quatro sobem |
| Liga fechada com apenas uma divisão no JSON, como a PFL filipina | Quatro descem e quatro substitutos precisam ingressar pela fronteira inferior |
| Segunda divisão com acesso real à primeira, mas sem queda para a terceira | Preservar o acesso real à primeira; aplicar o 4/4 na interface fechada com a terceira |
| Liga com rebaixamento real de 1, 2, 3 ou outra quantidade | Preservar sua regra específica; não substituir todas as ligas do mundo por 4/4 |
| Ausência de rebaixamento apenas durante expansão, desistência ou decisão excepcional | Registrar a transição; não presumir que a liga inteira seja estruturalmente fechada |
| Regra real ainda não encontrada | Campo pendente; ausência de informação não significa ausência de rebaixamento |

Os quatro são o **total da interface**, não quatro por conferência, grupo, semestre ou fase. A troca precisa conservar o número de clubes, salvo expansão/redução explicitamente configurada. Não promover um clube duas vezes por vencer Apertura e Clausura.

**Seleção aprovada em 07/12/2026:** rebaixar os quatro piores da fase regular geral; em pontos corridos, promover os quatro primeiros elegíveis; havendo um único mata-mata anual adequado ao acesso, promover os quatro semifinalistas elegíveis; em Apertura/Clausura, usar uma movimentação pela tabela acumulada anual. Em grupos com agendas desiguais, a configuração da competição define comparação justa e desempates antes do início. Essa configuração exige pesquisa/cadastro, mas não é uma escolha funcional ainda aguardando o usuário.

### 1.2. Demais regras preservadas

- Permanecem os **96 países** do JSON. Esta pesquisa não adiciona países jogáveis.
- Elencos de referência de **2026**; estrutura inicial anual de **2027** e temporadas cruzadas **2026/27**, respeitando as atualizações confirmadas.
- Copas nacionais do FUTEBAS incluem os clubes cadastrados do país, conforme decisão anterior. Isso é uma adaptação de elegibilidade; não cria vagas continentais adicionais.
- Liga paga premiação **no seu encerramento**, mesmo que seja no meio do ano. Copas podem pagar por vitória e avanço de fase conforme o modelo econômico do jogo.
- Três amarelos ou um vermelho geram suspensão de um jogo **da mesma competição**. Essa padronização prevalece sobre a disciplina diferente dos regulamentos reais.
- Rebaixamento do clube do usuário para fora da última divisão jogável provoca demissão automática. O clube e sua história não devem ser apagados.
- Os clubes controlados pela simulação seguem as mesmas regras esportivas do clube do usuário.

### 1.3. Clubes externos e lacunas de competições

Lucas aprovou clubes externos não selecionáveis, com identidade e histórico persistentes, inclusive de associações fora dos 96 países jogáveis, para fronteiras da pirâmide e vagas internacionais. Um clube que descer abaixo da pirâmide jogável pode retornar em temporada posterior. Quantidades, identidades, direitos e simulação proporcional ainda precisam de pesquisa/cadastro.

Quando a pesquisa não puder confirmar existência ou inexistência de copa/supercopa nacional, está aprovada uma adaptação de jogo identificada internamente, sem alegação de regra real. Não criar competição cuja inexistência foi confirmada. Competições continentais só podem ser as existentes; torneios secundários reais e vias regionais continuam no escopo. Pesquisa incompleta não autoriza reduzir o escopo.

## 2. Como ler e usar as tabelas

**Promovidos** significa clubes que saem daquela divisão para a superior. Na elite, `—` significa que não existe divisão doméstica superior. **Rebaixados** significa clubes que saem para a inferior. `2 diretos + 1 possível em playoff` significa duas trocas garantidas e uma dependente do confronto; não três garantidas.

`Turno e returno` corresponde a dois confrontos entre cada par. `Três/quatro turnos` corresponde a três/quatro confrontos por par. Uma fase adicional pode manter pontos, reduzi-los ou reiniciá-los: isso deve ser um campo da competição, nunca uma decisão improvisada do simulador.

**Fontes:** documentos de federações/ligas têm prioridade; notícia oficial pode confirmar uma alteração específica sem substituir o regulamento inteiro. Notícias e bases secundárias aparecem como referência e devem ser consolidadas com a circular final. As notas de cada país indicam limites e conflitos conhecidos. Uma fonte citada não deve ser interpretada como prova de todos os campos quando a nota explicita uma pendência.

**Edições diferentes:** uma liga disputada em 2026/27 normalmente concede vagas a uma edição continental posterior. A lista inicial UEFA/AFC 2026/27 abaixo não é automaticamente a lista 2027/28. Nas ligas anuais, resultados de 2027 podem alimentar torneios de 2028. Armazenar `edicao_origem` e `edicao_destino`.

## 3. Ligas dos 96 países — todos os registros do JSON

Os nomes técnicos e as quantidades da coluna Cadastro são transcritos da base. Eles não são apresentados como validação da composição real de cada edição. Diferenças encontradas são destacadas nas notas.

### 3.1. Albânia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `kategoria_superiore` | 10 | — | 1 direto + 1 vaga de permanência em disputa; posição exata pendente | 10 clubes; três turnos; depois 6 pelo título e 4 pela permanência, com redução de pontos. |
| `kategoria_e_pare` | 12 | 3 diretos + possibilidade de 1 pela disputa com a elite | PENDENTE: quantidade e posições | 12 clubes; dois primeiros e vencedor do playoff sobem; perdedor da final do playoff disputa outra vaga. |

**Aplicação e limites:** Transição 2026/27 para elite com 12 clubes em 2027/28. As fontes divergem sobre qual posição da elite disputa a permanência. Não codificar a posição até conciliar o regulamento com a alteração de formato.

**Referências:** [F001](<https://fshf.org/sq/kategoria-e-pare-2026-2027-nis-te-shtunen-risia-e-edicionit-te-ri-premton-me-shume-emocione-gare/>), [F002](<https://rtsh.al/komiteti-ekzekutiv-i-fshf-se-miraton-ndryshimin-e-formatit-te-kampionatit-abissnet-superiore/>).

### 3.2. Alemanha

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `bundesliga` | 18 | — | 2 diretos + 1 possível em playoff | 18; turno e returno. 16º enfrenta o 3º da segunda em ida e volta. |
| `2_bundesliga` | 18 | 2 diretos + 1 possível em playoff | 2 diretos + 1 possível em playoff | 18; turno e returno. 16º enfrenta o 3º da terceira. |
| `3_liga` | 20 | 2 diretos + 1 possível em playoff | 4 diretos | 20; turno e returno. Equipes reservas não têm acesso à segunda. |

**Aplicação e limites:** A terceira divisão recebe quatro clubes das Regionalligen; não são quatro por grupo regional.

**Referências:** [F003](<https://www.bundesliga.com/en/faq/what-are-the-rules-and-regulations-of-soccer/how-does-promotion-and-relegation-work-in-the-bundesliga-10645>), [F004](<https://www.bundesliga.com/en/bundesliga/news/how-does-promotion-and-relegation-work-in-the-bundesliga-10645>).

### 3.3. Armênia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `premier_league_1_divisao` | 12 | — | 1 direto + 1 possível em playoff, sujeito às exceções regulamentares | 12; três turnos na referência 2026/27. |
| `first_league_2_divisao` | 14 | 1 direto + 1 possível em playoff | PENDENTE | 14 no JSON; impedir acesso de reservas inelegíveis. |

**Aplicação e limites:** Referência secundária sobre o novo regulamento. Confirmar a exceção do BKMA e o rebaixamento da First League antes de fechar a configuração.

**Referências:** [F005](<https://sportaran.com/en/post/utverzhden-novyj-reglament-armyanskoj-premer-ligi-202627-chto-izmenitsya-v-sezone/>).

### 3.4. Áustria

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `bundesliga` | 12 | — | 1 direto | 12; 22 rodadas e divisão em dois grupos de 6; pontos reduzidos à metade; mais 10 jogos. |
| `2_liga` | 16 | 1 direto, condicionado à licença | 2 diretos | 16; turno e returno. Se o campeão for inelegível, aplicar o procedimento de acesso entre licenciados, não escolher arbitrariamente. |

**Aplicação e limites:** Regra 2026/27: a segunda tem dois rebaixamentos. Existe playoff europeu na elite; o caminho e a vaga devem respeitar a copa e a lista UEFA.

**Referências:** [F006](<https://cdn.bundesliga.at/downloads/2026-10-08/BL2-Spielbetriebsrichtlinien_ab%2001072026.pdf#page=3>).

### 3.5. Azerbaijão

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `Premyer Liqa (1ª Divisão)` | 12 | — | 1 direto + 1 possível em playoff | 12; três turnos. 11º disputa permanência contra o vice da segunda. |
| `Birinci Liqa (2ª Divisão)` | 10 | 1 direto + 1 possível em playoff | PENDENTE | 10 no JSON; campeão com acesso direto. |

**Aplicação e limites:** Confirmar em documento da PFL o número de partidas do playoff e a queda da segunda. Não substituir a dúvida pela regra de liga fechada.

**Referências:** [F007](<https://operativmm.az/en/premyer-liqa>).

### 3.6. Bélgica

**Situação:** CONFIRMADO — estrutura principal 2026/27. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `primeira_divisao` | 18 | — | 2 diretos | 18; turno e returno, sem os antigos playoffs de título. |
| `segunda_divisao` | 15 | 2: campeão e vencedor do playoff | 2 diretos | 15; turno e returno; 2º a 5º disputam o segundo acesso. |

**Aplicação e limites:** Formato 2026/27 publicado pela Pro League. A elegibilidade das equipes U23 precisa ser preservada na seleção dos classificados.

**Referências:** [F008](<https://www.proleague.be/nieuws/challenger-pro-league-heeft-nieuw-format-zonder-quota-voor-u23>).

### 3.7. Bielorrússia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `Vysshaya Liha (1ª Divisão)` | 16 | — | 2 diretos + 1 possível em playoff | 16; turno e returno; 14º contra o 3º da segunda. |
| `Pershaya Liha (2ª Divisão)` | 18 | 2 diretos + 1 possível em playoff | PENDENTE: confirmar a quota da edição 2027 | 18; turno e returno. |

**Aplicação e limites:** Referência 2026; não tratar posições de uma classificação em andamento como regulamento definitivo de 2027.

**Referências:** [F009](<https://nashaniva.com/en/409790>), [F010](<https://www.rsssf.org/tablesw/witr2026.html>).

### 3.8. Bolivia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** CONMEBOL — tabela 4.2.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `Division Profesional (Serie A)` | 16 | — | 1 direto + 1 possível em playoff | 16; turno e returno. Último cai e penúltimo disputa permanência. |

**Aplicação e limites:** Referência FBF 2026. A publicação consultada tem redação problemática sobre o adversário da Copa Simón Bolívar; confirmar campeão/vice no regulamento integral. A copa da divisão tem quatro grupos de quatro e mata-mata. Não é a mesma coisa que a copa nacional ampliada do FUTEBAS.

**Referências:** [F011](<https://fbf.com.bo/temporada-2026-de-la-division-profesional/>).

### 3.9. Bósnia e Herzegovina

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `WWin Liga BiH (1a Divisao)` | 10 | — | 2 diretos | 10; quatro turnos na referência da elite. |
| `Prva Liga FBiH (2a Divisao - Federacao)` | 16 | 1 direto, condicionado à licença | Variável: depende dos rebaixados destinados à região | 16; turno e returno. |
| `Prva Liga RS (2a Divisao - Republika Srpska)` | 14 | 1 direto, condicionado à licença | Variável: depende dos rebaixados destinados à região | 14 no JSON; competição paralela à Prva Liga FBiH. |

**Aplicação e limites:** FBiH e Republika Srpska são ramos do mesmo segundo nível. A distribuição regional pode alterar quantos saem de cada ramo; falta a fórmula anual integral de compensação.

**Referências:** [F012](<https://www.nsfbih.ba/vijesti/13812/prva-liga-federacije-bih-od-sezone-20262027-sa-16-klubova>).

### 3.10. Brasil

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** CONMEBOL — tabela 4.2.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `serie_a` | 20 | — | 4 diretos | 20; turno e returno. |
| `serie_b` | 20 | 4: 2 diretos + 2 vencedores de playoffs | 4 diretos | 20; turno e returno. 3º x 6º e 4º x 5º, ida e volta, definem dois acessos. |
| `serie_c` | 24 | 4: dois de cada grupo da segunda fase | 2 diretos na transição pesquisada | 24 em 2027; turno único; oito avançam a dois quadrangulares em ida e volta. |
| `serie_d` | 96 | 6: quatro semifinalistas + dois pela disputa entre eliminados nas quartas | Não há queda convencional; participação seguinte depende das vias de classificação | 96; 16 grupos de 6, ida e volta; quatro de cada grupo avançam ao mata-mata. |

**Aplicação e limites:** A Série C cresce para 28 em 2028: não repetir indefinidamente a transição de 24 clubes com apenas duas quedas. A Série D tem renovação por classificação estadual, diferente de uma liga fechada. Sua reposição exige o cadastro dos estaduais e clubes externos. Não inventar quatro quedas da C, contrariando esta edição, por causa da regra para ligas fechadas.

**Referências:** [F013](<https://www.cbf.com.br/futebol-brasileiro/noticias/campeonato-brasileiro/a/cbf-oficializa-calendario-do-futebol-profissional-masculino-de-2027>), [F014](<https://www.cbf.com.br/futebol-brasileiro/noticias/selecao-masculina/comunicado-1/brasileirao-serie-b-comeca-com-novo-formato>), [F015](<https://www.cbf.com.br/futebol-brasileiro/noticias/campeonato-brasileiro-serie-c/a/titulo-do-maringa-encerra-ultima-serie-c-com-20-clubes>), [F016](<https://www.cbf.com.br/futebol-brasileiro/noticias/undefined/fortaleza-x-crb/cbf-publica-documentos-tecnicos-da-nova-serie-d>), [F017](<https://stcbfsiteprdimgbrs.blob.core.windows.net/img-site/cdn/REC_Copa_do_Brasil_2026_66989a5426.pdf#page=9>).

### 3.11. Bulgária

**Situação:** CONFIRMADO — regulamento BFU 2026/27. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `primeira_divisao` | 14 | — | 1 direto + até 2 por playoffs | 14; turno e returno; grupos de 4 pelo título, 4 pela Europa e 6 pela permanência. 12º/13º disputam vagas contra 3º/2º da segunda. |
| `segunda_divisao` | 18 | 1 direto + até 2 por playoffs | 5 diretos + 1 possível em playoff | 18; 14º a 18º caem; 13º disputa permanência. |

**Aplicação e limites:** Transição 2026/27. Não substituir os grupos por uma tabela única nem repetir automaticamente a redução da segunda divisão nas temporadas posteriores.

**Referências:** [F018](<https://bfunion.bg/uploads/2026-06-24/naredba-za-parvenstavata-26-27.pdf#page=6>).

### 3.12. Angola

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** CAF — tabela 4.4.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `girabola` | 16 | — | 3 diretos | 16; turno e returno. |
| `segundona` | 25 | 3 no total | PENDENTE: vínculo com as competições provinciais | 25 no JSON; grupos regionais, dois vencedores com acesso e disputa pela vaga restante na referência consultada. |

**Aplicação e limites:** A composição e o mecanismo da Segundona dependem da edição; falta regulamento federativo integral. Não formar uma segunda divisão de pontos corridos por conveniência.

**Referências:** [F019](<https://www.zerozero.pt/edicao/segundona-angolana-2026-27/224513>), [F020](<https://ligaunitelgirabola.com/news/comunicado-oficial-001-dce-ancaf-2026>).

### 3.13. Argélia

**Situação:** CONFIRMADO — circular de transição 2026/27. **Vagas internacionais:** CAF — tabela 4.4.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `ligue_1` | 16 | — | 3 diretos | 16; turno e returno. |
| `ligue_2` | 32 | 3 no total: 2 campeões de grupo + 1 playoff | 6 no total: 3 por grupo | 32; dois grupos de 16; 2º e 3º de cada grupo disputam o acesso adicional. |

**Aplicação e limites:** A quota é total da Ligue 2, não três promovidos por grupo. Circular 83 de setembro de 2026.

**Referências:** [F021](<https://www.lwf-eltarf.dz/files/document/circular-83_6aa147fe640e3.pdf#page=1>).

### 3.14. Argentina

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** CONMEBOL — tabela 4.2.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `primera_division` | 30 | — | 2 distintos: tabela anual e média plurianual | 30; Apertura e Clausura com duas zonas de 15 e mata-mata. Confirmar calendário e cruzamentos da edição 2027. |
| `primera_nacional` | 36 | 2 | 4 na referência 2026; mudança 2027 pendente | 36; duas zonas; final entre líderes e torneio reduzido para a outra vaga. |
| `primera_b_metropolitana` | 22 | 2 na referência pesquisada | PENDENTE: quota de 2027 | 22; ramo metropolitano do terceiro nível. |
| `torneo_federal_a` | 37 | 2 na referência pesquisada | PENDENTE: distribuição regional das quedas de 2027 | 37; zonas e fases subsequentes; ramo federal do terceiro nível. |

**Aplicação e limites:** Primera B Metropolitana e Federal A são paralelos, não níveis consecutivos. Mudanças anunciadas para 2027 envolvendo promociones precisam do boletim AFA correspondente; não misturar a quota antiga com novos playoffs.

**Referências:** [F022](<https://assets1.afa.com.ar/2026/Lau/Boletin-Especial-6823---Reglamento-del-Campeonato-de-Primera-Nacional-2026.pdf#page=1>), [F023](<https://www.ascensodelinterior.com.ar/noticias/35815/el-reglamento-oficial-del-torneo-federal-a-2026>), [F024](<https://www.ascensodelinterior.com.ar/noticias/35815/reglamento-oficial-del-torneo-federal-a-2026/>).

### 3.15. Austrália

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** AFC — tabela 4.3.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `a_league_men` | 12 | — | 4 — REGRA FUTEBAS | A-League com temporada regular e fase final; preservar o campeão dos playoffs. A seleção dos quatro rebaixados exige classificação geral da fase regular. |
| `australian_championship` | 16 | 4 — REGRA FUTEBAS | 4 na interface inferior fechada, com reposição externa a definir | 16; quatro grupos de 4, ida e volta; dois avançam por grupo; quartas, semifinal e final em jogo único. |

**Aplicação e limites:** Não existe conexão esportiva automática real entre essas duas competições; o FUTEBAS a cria. No Australian Championship 2026, empate na fase de grupos gera pênaltis: 2 pontos ao vencedor e 1 ao perdedor, mantendo o empate nas estatísticas. Definir os quatro promovidos e os quatro rebaixados sem confundir classificação entre grupos com chave eliminatória. Proposta de seleção está na seção de adaptações.

**Referências:** [F025](<https://footballaustralia.com.au/news/australian-championship-groups-confirmed-2026?page=5>), [F026](<https://footballaustralia.com.au/news/thursday-night-free-air-coverage-headlines-australian-championship-2026?page=835>), [F027](<https://footballaustralia.com.au/news/penalty-shootout-bonus-point-model-2026-australian-championship?page=867>), [F028](<https://www.sbs.com.au/sport/how-to-watch-australian-championship>).

### 3.16. Camarões

**Situação:** CONFIRMADO — regulamentos FECAFOOT 2026/27. **Vagas internacionais:** CAF — tabela 4.4.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `elite_one` | 14 | — | 2 diretos | 14; turno e returno, 26 jogos. |
| `elite_two` | 12 | 2 diretos | 2 diretos | 12; turno e returno, 22 jogos; sem as antigas subpoules. |

**Aplicação e limites:** Os regulamentos FECAFOOT 2026/27 prevalecem sobre resumos que ainda citam uma queda e uma repescagem.

**Referências:** [F029](<https://fecafoot-officiel.com/wp-content/uploads/2026/09/REGLEMENT-DU-CHAMPIONNAT-PROFESSIONNEL_MTN-ELITE-ONE_SAISON-2026-2027.pdf#page=6>), [F030](<https://fecafoot-officiel.com/wp-content/uploads/2026/09/REGLEMENT-DU-CHAMPIONNAT-PROFESSIONNEL_MTN-ELITE-TWO_SAISON-2026-2027.pdf#page=6>).

### 3.17. Catar

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** AFC — tabela 4.3.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `qatar_stars_league` | 12 | — | PENDENTE: validar quota após criação da QSL 2 | 12; turno e returno na elite. |
| `qatar_stars_league_2` | 12 | PENDENTE: elegibilidade e quota de acesso | PENDENTE | 12; nova QSL 2 incorpora equipes com situações distintas, incluindo reservas. |

**Aplicação e limites:** A composição foi confirmada, mas não a ligação esportiva completa entre níveis. Não aplicar automaticamente a antiga regra de 1 direto + 1 playoff à nova QSL 2.

**Referências:** [F031](<https://www.qsl.qa/en/news/qatar-stars-league-announces-qsl-2-league-schedule-2026-2027-season>), [F032](<https://www.qfa.qa/en/competition/league/second-division-league?tab=ranking>).

### 3.18. China

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** AFC — tabela 4.3.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `chinese_super_league` | 16 | — | 2 na referência anterior; validar transição 2027 | 16; turno e returno. |
| `china_league_one` | 16 | 2 na referência anterior; validar transição 2027 | PENDENTE: expansão anunciada | 16 no JSON; expansão para 18 na transição posterior altera a movimentação. |

**Aplicação e limites:** Necessário obter a circular CFA da edição 2027; expansão anunciada não autoriza deduzir a quota exata sem considerar acessos da terceira.

**Referências:** [F033](<https://www.ehangzhou.gov.cn/2026-11/30/c_299834.htm>).

### 3.19. Costa Rica

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** Concacaf — tabela 4.5.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `primera_division` | 10 | — | 1 pela tabela acumulada anual | 10; Apertura e Clausura, fase regular e semifinais/final. |
| `liga_de_ascenso` | 15 | 1 ao final do ciclo anual | PENDENTE: quota e critérios da edição | 15 no JSON; grupos e eliminatórias; campeões dos torneios curtos decidem o acesso. |

**Aplicação e limites:** Não promover o campeão de cada semestre separadamente. Proposta de ampliar a elite não equivale a regulamento aprovado; conferir se os dois torneios e a eventual final adicional utilizam a mesma edição.

**Referências:** [F034](<https://costaricacdn.b-cdn.net/wp-content/uploads/2025/07/Reglamento-de-Competicion-Temporada-2025-2026-.pdf#page=85>), [F035](<https://www.nacion.com/puro-deporte/asi-se-decide-el-descenso-en-la-primera-division/L3N2P2FM4BDSXFOOKFKRZEUTW4/story/>), [F036](<https://www.nacion.com/puro-deporte/futbol/como-se-jugara-la-primera-division-con-10-o-12/YTJPN6WA7BGAXCQLORX5USBL6M/story/>).

### 3.20. Egito

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** CAF — tabela 4.4.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `premier_league` | 20 | — | 4 na transição 2026/27 | 20; fase inicial e grupos finais de 6 e 14. |
| `second_division_a` | 20 | PENDENTE: validar quota 2026/27 | PENDENTE: validar quota 2026/27 | 20 no JSON; não reutilizar automaticamente os três acessos de 2025/26. |

**Aplicação e limites:** A redução projetada da elite para 18 exige conciliar a segunda divisão com a transição. A aritmética sugere dois acessos, mas isso não foi convertido em fato regulamentar confirmado.

**Referências:** [F037](<https://english.ahram.org.eg/UI/Front/NewsContent/6/51/574993/Sports/Egyptian-Football/Egyptian-Premier-League-set-for-new-season-with-fr.aspx>), [F038](<https://english.ahram.org.eg/UI/Front/Inner.aspx?NewsContentID=573720>), [F039](<https://efa.eg/media/stceqnil/%D8%B4%D8%B1%D9%88%D8%B7-%D8%A7%D9%84%D8%AF%D9%88%D8%B1%D9%8A-%D8%A7%D9%84%D8%B9%D8%A7%D9%85-%D8%A7%D9%84%D9%82%D8%B3%D9%85-%D8%A7%D9%84%D8%AB%D8%A7%D9%86%D9%8A-%D8%A7-%D9%85%D9%88%D8%B3%D9%85-2025-2026.pdf#page=2>).

### 3.21. Emirados Árabes Unidos

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** AFC — tabela 4.3.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `uae_pro_league` | 14 | — | 2 diretos | 14; turno e returno. |
| `uae_first_division_league` | 15 | 2 diretos na referência pesquisada | PENDENTE: quota 2026/27 | 15 no JSON; turno e returno. |

**Aplicação e limites:** A regra da elite tem documento oficial. A quantidade de quedas da First Division e a elegibilidade de equipes especiais exigem o regulamento próprio.

**Referências:** [F040](<https://uae-proleague-web.s3.eu-central-1.amazonaws.com/uploads/Extras/regulations/2627/ADNOC%20Pro%20League%202026-2027-English.pdf#page=32>).

### 3.22. Estados Unidos

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** Concacaf — tabela 4.5.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `mls` | 30 | — | 4 — REGRA FUTEBAS | Sprint 2027: duas conferências de 15, 14 jogos por clube; oito de cada conferência no mata-mata. Nova temporada completa começa depois. |
| `usl_championship` | 25 | 4 — REGRA FUTEBAS | 4 na interface inferior fechada, com reposição externa a definir | 25 no JSON; conferências, temporada regular e playoffs; preservar a identidade dos clubes. |

**Aplicação e limites:** MLS e USL são ligas separadas na realidade; o jogo cria o acesso entre elas. Não repetir o Sprint de 14 jogos em todos os anos: a mudança para calendário cruzado exige uma configuração posterior. Clubes canadenses da MLS não se tornam norte-americanos para fins de copas nacionais e vagas continentais.

**Referências:** [F041](<https://www.mlssoccer.com/news/2027-mls-sprint-season-schedule-unveiled>), [F042](<https://www.mlssoccer.com/news/mls-announces-new-competition-format-for-the-2027-28-mls-season>), [F043](<https://www.uslsoccer.com/news_article/show/1351433>).

### 3.23. Filipinas

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** AFC — tabela 4.3.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `philippines_football_league` | 10 | — | 4 — REGRA FUTEBAS | 10 no JSON; liga nacional. Formato doméstico da edição inicial ainda requer documento específico. |

**Aplicação e limites:** A divisão inferior não está no JSON. A quota 4/4 está aprovada, mas é necessário definir o conjunto de clubes de reposição. A fonte citada confirma a participação continental, não fecha o regulamento doméstico.

**Referências:** [F044](<https://pff.org.ph/table/philppines-football-league-team-standings/>), [F045](<https://pff.org.ph/pff-and-lgpi-joint-statement-on-one-taguig-fcs-pfl-participation-and-removal-from-the-afc-challenge-league/>), [F046](<https://assets.the-afc.com/downloads/tournament-regulations/AFC-Men%27s-Club-Competitions-2026-27-Slot-Allocation-4-May-2026.pdf#page=2>).

### 3.24. País de Gales

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `cymru_premier` | 16 | — | 2 diretos + 1 possível em playoff | 16; 30 rodadas; divisão em grupos de 6 pelo título, 4 pela vaga europeia e 6 pela permanência. |

**Aplicação e limites:** Formato 2026/27: 15º e 16º caem; 14º disputa permanência. A distribuição das vagas UEFA depende da edição continental: o anúncio doméstico para a temporada seguinte não deve substituir a lista de acesso 2026/27.

**Referências:** [F047](<https://faw.cymru/cymru-leagues/news/jd-cymru-premier-format-confirmed-for-2026-27/>), [F048](<https://faw.cymru/cymru-leagues/news/the-new-structure-how-the-novira-cymru-premier-will-work/>), [F049](<https://d3ltsdzld9nilp.cloudfront.net/20260810160451/Mens-Pyramid-Regulations-26-27-.pdf#page=4>).

### 3.25. Gana

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** CAF — tabela 4.4.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `premier_league` | 18 | — | 3 diretos | 18; turno e returno. |

**Aplicação e limites:** Reposição real: três campeões das zonas da Division One; na zona subdividida há decisão entre subgrupos. Essa divisão inferior não está no JSON.

**Referências:** [F050](<https://ghanafa.org/eighteen-clubs-confirmed-for-2026-27-ghana-premier-league-season>), [F051](<https://www.ghanafa.org/division-one/division-one-profile>).

### 3.26. Índia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** AFC — tabela 4.3.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `indian_super_league` | 13 | — | PENDENTE: distinguir exceção administrativa e regra esportiva | 13 no JSON; conferir participantes e formato da ISL 2026/27. |
| `indian_football_league` | 10 | PENDENTE: quota e licença | PENDENTE | 10 no JSON; fonte de calendário indica composição distinta. |

**Aplicação e limites:** A retirada/ausência de um clube pode ocupar a vaga de queda da edição. Não classificar a liga como estruturalmente fechada apenas porque não ocorreu queda esportiva naquele ano. Se a ausência de rebaixamento estrutural for confirmada, aplicar a regra FUTEBAS 4/4.

**Referências:** [F052](<https://www.indiansuperleague.com/standings/leagues-table-regulations>), [F053](<https://www.the-aiff.com/article/indian-football-league-2026-27-to-begin-on-october-30>), [F054](<https://test.uniindia.com/isl-2026-27-season-to-begin-on-october-10-aiff-confirms/sports/news/3965383.html>).

### 3.27. Indonésia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** AFC — tabela 4.3.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `super_league` | 18 | — | 3 diretos | 18; turno e returno. |
| `championship` | 20 | 3: dois líderes de grupo e vencedor entre vices | 3: dois últimos e perdedor entre penúltimos | 20; dois grupos de 10 em três turnos; finais específicas de acesso e permanência. |

**Aplicação e limites:** Referência 2026/27. Não usar o antigo formato de três grupos da segunda divisão.

**Referências:** [F055](<https://www.antaranews.com/berita/5613752/ileague-pastikan-format-kompetisi-championship-musim-depan-masih-sama>), [F056](<https://sport.detik.com/sepakbola/liga-indonesia/d-8633240/championship-2026-27-dibuka-psis-vs-psps-format-tak-banyak-perubahan>).

### 3.28. Inglaterra

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `premier_league` | 20 | — | 3 diretos | 20; turno e returno. |
| `championship` | 24 | 3: dois diretos + vencedor do playoff 3º–6º | 3 diretos | 24; turno e returno. |
| `league_one` | 24 | 3: dois diretos + vencedor do playoff 3º–6º | 4 diretos | 24; turno e returno. |
| `league_two` | 24 | 4: três diretos + vencedor do playoff 4º–7º | 2 diretos | 24; turno e returno. |
| `national_league` | 24 | 2: campeão + vencedor do playoff 2º–7º | 4 diretos | 24; turno e returno. |
| `sexta_divisao/national_league_north` | 24 | 2 neste grupo: campeão + vencedor do playoff 2º–7º | 4 neste grupo | 24; turno e returno; paralelo à National League South. |
| `sexta_divisao/national_league_south` | 24 | 2 neste grupo: campeão + vencedor do playoff 2º–7º | 4 neste grupo | 24; turno e returno; paralelo à National League North. |

**Aplicação e limites:** North e South oferecem quatro acessos somados, não quatro cada. As regras de licenciamento e a distribuição regional dos rebaixados precisam acompanhar as listas FA. Completar a referência EFL do ano antes de parametrizar todos os desempates.

**Referências:** [F057](<https://www.thefa.com/news/2026/may/14/nls-club-allocations-2026-27>), [F058](<https://leagueday.app/football/national-league/2027/playoffs>).

### 3.29. Irã

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** AFC — tabela 4.3.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `persian_gulf_pro_league` | 18 | — | 2 na referência anterior; confirmar edição | JSON contém 18; referência pesquisada da elite exige reconciliação de composição. |
| `azadegan_league` | 16 | 2 na referência anterior; confirmar edição | PENDENTE: quota após mudança de composição | 16 no JSON; não presumir o regulamento antigo de 18 clubes. |

**Aplicação e limites:** Conflito de tamanho e de edição. Bloqueia calendário e posições de queda; não remover clubes nem adaptar rodadas sem revisão de dados.

**Referências:** [F059](<https://www.persianleague.com/iranian-leagues>).

### 3.30. Iraque

**Situação:** CONDICIONAL — documento oficial com gatilho expresso. **Vagas internacionais:** AFC — tabela 4.3.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `iraq_stars_league` | 20 | — | 4, condicionado à ativação da alteração prevista no regulamento | 20; turno e returno. Plano de redução da elite. |
| `iraqi_premier_division_league` | 20 | 2 sob a mesma condição de transição | PENDENTE | 20 no JSON. |

**Aplicação e limites:** Regulamento 2026/27 condiciona a mudança à aprovação estatutária/FIFA até 30/05/2027. É obrigatório configurar os dois cenários; a condição futura não pode ser presumida já satisfeita.

**Referências:** [F060](<https://iraqstarsleague.com/storage/regulations/0nngI290heLGZNTMOGwYOcBQkBrjanVDtrYglLq9.pdf#page=43>).

### 3.31. Itália

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `serie_a` | 20 | — | 3 diretos | 20; turno e returno. |
| `serie_b` | 20 | 3: dois diretos e uma vaga pelo mecanismo de playoff | 4 no total, incluindo eventual playout | 20; turno e returno; playoff e playout podem ser dispensados por diferença regulamentar de pontos. |
| `serie_c/girone_a` | 20 | 1 campeão deste grupo + participação na vaga nacional adicional | 3 neste grupo, incluindo playouts | 20; turno e returno; playoff de acesso integrado aos outros dois grupos. |
| `serie_c/girone_b` | 20 | 1 campeão deste grupo + participação na vaga nacional adicional | 3 neste grupo, incluindo playouts | 20; turno e returno; playoff de acesso integrado aos outros dois grupos. |
| `serie_c/girone_c` | 20 | 1 campeão deste grupo + participação na vaga nacional adicional | 3 neste grupo, incluindo playouts | 20; turno e returno; playoff de acesso integrado aos outros dois grupos. |

**Aplicação e limites:** Serie C: quatro acessos e nove quedas no conjunto. Não conceder quatro acessos a cada grupo. Confirmar os limiares de pontos, entradas no playoff nacional e efeito da Coppa Italia Serie C na edição 2026/27; a explicação Lega B disponível é de edição anterior.

**Referências:** [F061](<https://www.figc.it/exportToPdf?path=%2Ffederazione%2Fnorme%2Fnorme-organizzative-interne#page=83>), [F062](<https://www.legab.it/news/regolamento-e-accoppiamenti-playoff-e-playout>).

### 3.32. Japão

**Situação:** CONFIRMADO — estrutura principal do novo calendário. **Vagas internacionais:** AFC — tabela 4.3.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `j1_league` | 20 | — | 3 diretos | 20; turno e returno; temporada 2026/27 a partir de agosto. |
| `j2_league` | 20 | 3: dois diretos + vencedor do playoff 3º–6º | 3 diretos | 20; turno e returno. |

**Aplicação e limites:** A competição de transição do primeiro semestre de 2026 não tinha o mesmo mecanismo de queda. Ela não é o modelo recorrente do save 2026/27.

**Referências:** [F063](<https://www.jleague.jp/en/outline/j1/>), [F064](<https://www.jleague.jp/en/outline/j2/>).

### 3.33. Jordânia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** AFC — tabela 4.3.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `jordanian_pro_league` | 10 | — | 2 diretos | 10; três turnos na referência pesquisada. |
| `jordanian_first_division_league` | 12 | 2 diretos | PENDENTE: confirmar quota com 12 participantes | 12; calendário concentrado; conferir número de turnos. |

**Aplicação e limites:** Não reaplicar os quatro rebaixamentos da edição que reduziu a segunda de 14 para 12.

**Referências:** [F065](<https://www.jfa.jo/images/rules/686711879fb3c.pdf#page=25>), [F066](<https://org.petra.gov.jo/Include/InnerPage.jsp?ID=89048&lang=en&name=en_news>).

### 3.34. Kuwait

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** AFC — tabela 4.3.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `kuwaiti_premier_league` | 12 | — | 2 indicados na classificação 2026/27; confirmar documento KFA | 12 no JSON; referência de turno e returno. |
| `kuwaiti_division_one` | 7 | PENDENTE: regra após expansão | PENDENTE | 7 no JSON; composição deve ser confrontada com a associação. |

**Aplicação e limites:** A expansão anterior ocorreu sem quedas; isso não significa liga permanentemente fechada. A notícia de composição cita seis clubes na segunda, enquanto o JSON contém sete. Conciliar participantes e obter regulamento KFA antes de fixar o acesso.

**Referências:** [F067](<https://kuwaittimes.com/article/48641/sports/football/zain-league-kicks-off-for-its-65th-season/>), [F068](<https://kuwaittimes.com/article/48517/sports/football/sulaibikhat-sahel-promoted-to-zain-premier-league/>), [F069](<https://ninjascore.com/league/premier-league-22>).

### 3.35. Líbano

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** AFC — tabela 4.3.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `lebanese_premier_league` | 12 | — | 2 na alteração posterior pesquisada | 12; fase regular e dois grupos de 6; redução de pontos na fase final. |
| `lebanese_second_division` | 12 | 2 na referência anterior; confirmar edição | PENDENTE | 12 no JSON; confirmar grupos e turnos. |

**Aplicação e limites:** Fontes secundárias contêm versões conflitantes de propostas e alterações. A proposta de quatro rebaixados não foi tratada como regra vigente; localizar a deliberação final da federação.

**Referências:** [F070](<https://en.wikipedia.org/wiki/2026%E2%80%9327_Lebanese_Premier_League>).

### 3.36. Lituânia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `a_lyga` | 10 | — | 1 direto + 1 possível em playoff | 10; quatro turnos; 9º disputa permanência. |
| `i_lyga` | 16 | 1 direto + 1 possível em playoff | 2 diretos + 1 possível em playoff na referência 2026 | 16; turno e returno; 14º disputa permanência. |

**Aplicação e limites:** Regra de 2026 como referência; a transição das divisões inferiores para 2027 precisa ser conciliada com o anúncio posterior. Reservas inelegíveis não ocupam vagas de acesso.

**Referências:** [F071](<https://1lyga.lt/wp-content/uploads/2026/02/2026-Pirmos-lygos-varzybu-nuostatai.pdf#page=9>), [F072](<https://sc.bns.lt/view/item/535217>).

### 3.37. Costa do Marfim

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** CAF — tabela 4.4.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `ligue_1` | 16 | — | 2 diretos | 16; turno e returno. |
| `ligue_2` | 28 | 2: um campeão de cada grupo | PENDENTE: quota por grupo | 28; dois grupos de 14. |

**Aplicação e limites:** Formato principal corroborado por publicação secundária; falta regulamento FIF com os critérios de acesso e rebaixamento completos.

**Referências:** [F073](<https://sport.beninwebtv.com/ligue-2-ivoirienne-la-lfp-devoile-la-composition-des-poules-de-la-saison-2026-2027/>).

### 3.38. Marrocos

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** CAF — tabela 4.4.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `botola_pro` | 16 | — | 2 diretos + até 2 por playoffs | 16; turno e returno; 13º/14º contra 4º/3º da segunda. |
| `botola_pro_2` | 16 | 2 diretos + até 2 por playoffs | 2 diretos + até 2 por playoffs | 16; turno e returno; conexão inferior com o campeonato amador. |

**Aplicação e limites:** Referência FRMF 2025. Revalidar a edição 2026/27 e o chaveamento do acesso amador; não limitar a movimentação a duas equipes quando há playoffs adicionais.

**Referências:** [F074](<https://media.frmf.ma/uploads/2025/09/RA%C2%A8glement-des-competitions-de-la-FRMF-2025.pdf#page=29>).

### 3.39. Nigéria

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** CAF — tabela 4.4.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `nigeria_premier_football_league` | 20 | — | 4 diretos | 20; turno e returno. |
| `nigeria_national_league` | 34 | 4: um vencedor por grupo | 10 na transição pesquisada; distribuição final exige circular | 34; quatro grupos, dois com 9 e dois com 8; Super Four define o título. |

**Aplicação e limites:** Transição da NNL para 32 e dois grupos em 2027/28. A notícia da assembleia 2026 não deve ser confundida com a antiga regra de Super Eight.

**Referências:** [F075](<https://thenff.com/communique-issued-at-the-end-of-the-16th-annual-general-meeting-of-the-nigeria-national-league-nnl-held-on-tuesday-16th-september-2025-at-5th-chukker-resort-limited-maraban-jos-kaduna-state/>), [F076](<https://newstap.com.ng/28916-2/>).

### 3.40. Arábia Saudita

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** AFC — tabela 4.3.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `saudi_pro_league` | 18 | — | 3 diretos | 18; turno e returno. |
| `yelo_league` | 18 | 3: dois diretos + vencedor do playoff 3º–6º | 3 diretos | 18; turno e returno. |

**Aplicação e limites:** Conferir regulamento SAFF da Yelo League para mando, desempate e eventuais dispensas do playoff; calendário da SPL sozinho não comprova essas regras.

**Referências:** [F077](<https://www.spl.com.sa/en/news/rsl-schedule-2026-27>), [F078](<https://osmeusresultados.com/futebol/arabia-saudita/saudi-first-division-league/>).

### 3.41. Senegal

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** CAF — tabela 4.4.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `ligue_1` | 16 | — | 2 diretos na referência pesquisada | 16; turno e returno. |

**Aplicação e limites:** Segunda divisão está fora do JSON. Confirmar em circular LSFP as posições e as reposições; a vaga na Confederation Cup não deve ser atribuída automaticamente ao vice da liga, pois existe a via da copa.

**Referências:** [F079](<https://aps.sn/la-fsf-fixe-le-demarrage-de-la-saison-de-football-pour-le-30-septembre/>).

### 3.42. Sérvia

**Situação:** CONFIRMADO — plano FSS, com transições por edição. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `superliga` | 14 | — | 4 diretos em 2026/27 | 14; 26 rodadas; grupos de 6 e 8, em turno único adicional. |
| `prva_liga` | 16 | 2 diretos em 2026/27 | 6 diretos em 2026/27 | 16; 30 rodadas; grupos de 6 e 10, em turno único adicional. |

**Aplicação e limites:** Reorganização FSS: elite com 12 em 2027/28; nesse estágio passa a três turnos, uma queda direta e disputa de permanência do 11º. Não repetir quatro quedas e seis quedas todos os anos.

**Referências:** [F080](<https://fss.rs/wp-content/uploads/2019/07/Odluka-o-planu-reorganizacije-sistema-takmicenja-FSS.pdf#page=2>).

### 3.43. Síria

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** AFC — tabela 4.3.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `syrian_premier_league` | 14 | — | PENDENTE: edição e composição da elite | 14 no JSON; fontes de outras edições referem 16. |
| `syrian_first_division` | 37 | 2 pela fase final na reforma pesquisada | PENDENTE: redistribuição para novos níveis | 37 no JSON; regulamento noticiado cita 40 em seis grupos, depois 14 em dois grupos de 7 e mata-mata. |

**Aplicação e limites:** Há divergência entre o cadastro e a reforma 2026/27. Não fabricar três clubes nem usar os 26 eliminados como quota anual permanente de rebaixamento.

**Referências:** [F081](<https://en.wikipedia.org/wiki/2026%E2%80%9327_Syrian_First_Division>), [F082](<https://en.wikipedia.org/wiki/Syrian_First_Division>).

### 3.44. Suécia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `allsvenskan` | 16 | — | 2 diretos + 1 possível em playoff | 16; turno e returno; 14º disputa permanência. |
| `superettan` | 16 | 2 diretos + 1 possível em playoff | 2 diretos + até 2 por playoffs | 16; turno e returno; 3º x 4º define quem enfrenta o 14º da elite; 13º/14º disputam permanência. |

**Aplicação e limites:** Mudança de 2026: o terceiro da Superettan já não é automaticamente o adversário do 14º da Allsvenskan. Revalidar a edição anual 2027.

**Referências:** [F083](<https://www.svenskfotboll.se/nyheter/serier/2026/11/superettans-slutomgang>).

### 3.45. Suíça

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `super_league` | 12 | — | 1 direto + 1 possível em playoff | 12; três turnos, depois dois grupos de 6 com mais um turno; pontos mantidos. |
| `challenge_league` | 10 | 1 direto + 1 possível em playoff | 1 direto | 10; quatro turnos; vice enfrenta o 11º da elite. |

**Aplicação e limites:** A divisão em grupos impede ultrapassagens entre metades após o corte, mesmo que a pontuação final absoluta sugira outra ordem.

**Referências:** [F084](<https://sfl.ch/articles/la-sfl-presente-le-plan-des-dates-pour-la-saison-202627>), [F085](<https://sfl.ch/la-swiss-football-league>), [F086](<https://assets-eu-01.kc-usercontent.com/3668e732-8a21-0181-1c69-be073a63937a/3270e23b-a31e-4a4f-9762-4709423eb185/SFL_R%C3%A8glement_Comp%C3%A9tition_01-07-2026.pdf#page=7>).

### 3.46. África do Sul

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** CAF — tabela 4.4.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `betway_premiership` | 16 | — | 1 direto + 1 possível no triangular | 16; turno e returno; 15º joga o triangular de permanência. |
| `motsepe_foundation_championship` | 16 | 1 direto + até 1 pelo triangular | 2 diretos | 16; campeão sobe; 2º e 3º enfrentam o 15º da elite em miniliga. |

**Aplicação e limites:** Apenas o vencedor do triangular ocupa a vaga da elite. Se o clube da primeira vencer, não existe segundo promovido.

**Referências:** [F087](<https://psl.co.za/content/125534>).

### 3.47. Coreia do Sul

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** AFC — tabela 4.3.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `k_league_1` | 12 | — | PENDENTE: quota recorrente de 2027 | JSON tem 12, mas a K League 1 passa a 14 em 2027, três turnos e sem split. |
| `k_league_2` | 17 | PENDENTE: quota recorrente de 2027 | Verificar abertura efetiva da interface K2/K3; se fechada, 4 no FUTEBAS | 17 no JSON; conciliar os acessos da expansão. |

**Aplicação e limites:** A transição 2026 inclui a descida obrigatória do Gimcheon e três acessos garantidos, com possibilidade adicional. Não transportar essa exceção para todas as temporadas; os clubes da elite 2027 precisam ser conciliados antes do calendário.

**Referências:** [F088](<https://www.kleague.com/news_view.do?category=notice&orderBy=seq&page=2&seq=94022&viewOption=album>), [F089](<https://en.yna.co.kr/view/AEN20251201011000315>).

### 3.48. Tailândia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** AFC — tabela 4.3.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `thai_league_1` | 16 | — | 3 diretos | 16; turno e returno. |
| `thai_league_2` | 18 | 3: dois diretos + vencedor do playoff 3º–6º | 3 diretos | 18; turno e returno. |

**Aplicação e limites:** Referência secundária 2026/27; fechar mando, desempate e licenciamento com a Thai League antes de transformar em configuração executável.

**Referências:** [F090](<https://soccer-tainment.com/competition/thailand-league-1/2026-2027>), [F091](<https://liquipedia.net/lab/Football/FAT/Thai_League_1/2026-27>).

### 3.49. Tunísia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** CAF — tabela 4.4.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `ligue_1` | 16 | — | 3 diretos | 16; turno e returno. |
| `ligue_2` | 28 | 3: dois líderes de grupo + um playoff | 4 no total: dois por grupo | 28; dois grupos de 14; 2º e 3º dos grupos disputam o terceiro acesso. |

**Aplicação e limites:** Documento de referência FTF 2025/26 e corroboração posterior; confirmar que não houve emenda na edição inicial do jogo.

**Referências:** [F092](<https://www.ftf.org.tn/fr/wp-content/uploads/2025/08/REGLEMENTS-GENERAUX-Juillet2025-1.pdf#page=62>), [F093](<https://newikis.com/fr/Championnat_de_Tunisie_de_football_de_deuxi%C3%A8me_division_2026-2027>).

### 3.50. Turquia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `super_lig` | 18 | — | 3 diretos | 18; turno e returno. |
| `tff_1_lig` | 20 | 3: dois diretos + vencedor do playoff | 4 diretos | 20; turno e returno; 3º entra na final do playoff; 4º–7º disputam as fases anteriores. |

**Aplicação e limites:** Playoff da segunda: fase inicial em jogo único, fase seguinte em ida e volta e final em campo neutro; observar os estatutos da edição 2026/27.

**Referências:** [F094](<https://www.tff.org/Resources/TFF/Documents/STATULER/2026-2027/2026-2027-sezonu-super-lig-musabakalari-statusu.pdf#page=1>), [F095](<https://www.tff.org/Resources/TFF/Documents/STATULER/2026-2027/2026-2027-sezonu-tff-1-lig-musabakalari-statusu.pdf#page=2>).

### 3.51. Ucrânia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `premier_liga` | 16 | — | 2 diretos + até 2 por playoffs | 16; turno e returno; 13º/14º contra 4º/3º da segunda. |
| `persha_liga` | 16 | 2 diretos + até 2 por playoffs | 2 diretos + até 2 por playoffs na referência anterior | 16; turno e returno. |

**Aplicação e limites:** Parte da referência formal é 2025/26. Confirmar a ligação da segunda com a terceira e eventuais alterações administrativas de 2026/27.

**Referências:** [F096](<https://www.pfl.ua/upload/docs/2025/688358c6efa21_Reglament_2025-26.pdf#page=32>), [F097](<https://matchchance.com/en/league/106-persha-liga>).

### 3.52. Uzbequistão

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** AFC — tabela 4.3.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `uzbekistan_super_league` | 16 | — | 1 direto + 1 possível no caminho de permanência | 16; turno e returno; 12º–15º entram em eliminatórias de permanência. |
| `uzbekistan_pro_league` | 14 | 1 direto + 1 possível no caminho de acesso | PENDENTE | 14 no JSON; campeão direto e disputa adicional. |

**Aplicação e limites:** Referência 2026. Falta o regulamento integral que define participantes e ordem das eliminatórias da Pro League; não reduzir a regra a penúltimo contra vice.

**Referências:** [F098](<https://prosport.uz/en/news/94458/the-uzbekistan-super-league-season-has-concluded-neftchi-is-the-champion-with-pakhtakor-and-navbahor-among-the-medalists-31620-en>), [F099](<https://eurasia.football/en/news-en/sylvanus-nimely-keeps-kokand-1912-in-uzbekistans-top-flight/>).

### 3.53. Cazaquistão

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `Kazakhstan Premier League` | 16 | — | 2 diretos na referência 2026 | 16; turno e returno. |
| `Kazakhstan First Division (Pervaya Liga)` | 14 | 2 clubes elegíveis | 2 na referência 2026; revalidar 2027 | 14; turno e returno; reservas não promovíveis são ignoradas conforme regulamento. |

**Aplicação e limites:** A manutenção e composição da edição 2027 precisam acompanhar a circular final da QFL.

**Referências:** [F100](<https://kffleague.kz/storage/qfl-files/document/d2684109-889e-456f-a015-ded4c1fe4c75.pdf#page=7>), [F101](<https://kff.kz/en/news/28174>).

### 3.54. Chile

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** CONMEBOL — tabela 4.2.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `liga_de_primera` | 16 | — | 2 diretos | 16; turno e returno. |
| `liga_de_ascenso_primera_b` | 16 | 2: campeão + vencedor da liguilla | 1 direto na referência pesquisada | 16; turno e returno; 2º tem vantagem de entrada na liguilla com 3º–8º. |

**Aplicação e limites:** Para Libertadores 2027, liga e copas distribuem as quatro vagas por caminhos distintos; ver tabela CONMEBOL. Não conceder automaticamente todas ao G4.

**Referências:** [F102](<https://www.anfp.cl/consejo-de-presidentes-aprueba-las-bases-de-la-liga-de-primera-liga-de-ascenso-y-el-formato-de-torneo-del-futbol-formativo/>).

### 3.55. Chipre

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `primeira_divisao_cypriot_first_division` | 14 | — | 3 diretos | 14; 26 rodadas; grupo de 6 pelo título e de 8 pela permanência, ambos em ida e volta. |
| `segunda_divisao_cypriot_second_division` | 16 | 3 diretos | 3 diretos | 16; primeiro turno de 15 jogos e dois grupos de 8 em ida e volta. |

**Aplicação e limites:** Referência secundária. Confirmar o carregamento de pontos e os desempates no documento CFA 2026/27.

**Referências:** [F103](<https://soccer-tainment.com/competition/cyprus-first-division/2026-2027>), [F104](<https://newikis.com/en/Cypriot_Second_Division>).

### 3.56. Colômbia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** CONMEBOL — tabela 4.2.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `categoría_primera_a` | 20 | — | 2 pela tabela de médias | 20; dois torneios curtos; fase regular e fase final, cujo formato precisa ser vinculado à edição. |
| `categoría_primera_b` | 16 | 2 pelo sistema anual de campeões e reclassificação | 4 no FUTEBAS se mantida a interface inferior fechada | 16; torneios semestrais e fases finais. |

**Aplicação e limites:** O acesso da Primera B exige tratar campeão dos dois semestres, campeão anual e reclassificação sem duplicar vagas. O regulamento Liga 2026 não substitui o regulamento Torneo. Não inferir oito grupos ou final anual apenas pelo cadastro.

**Referências:** [F105](<https://dimayor.com.co/wp-content/plugins/pdf-viewer/stable/web/viewer.html?file=https%3A%2F%2Fdimayor.com.co%2Fwp-content%2Fuploads%2F2026%2F04%2FREGLAMENTO-LIGA-2026-V0.pdf>).

### 3.57. Croácia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `SuperSport HNL (1ª Divisão)` | 10 | — | 1 direto na referência 2026/27 | 10; quatro turnos. |
| `Prva NL (2ª Divisão)` | 16 | 1 direto; confirmar regras de elegibilidade na expansão | PENDENTE: quota após expansão | 16 no JSON; a referência antiga de 12 com três turnos não serve para este cadastro. |

**Aplicação e limites:** A nova disputa do 9º da elite é prevista para 2027/28, não deve ser antecipada. Conciliar a expansão da Prva NL, entrada de reservas e quantidade de quedas.

**Referências:** [F106](<https://hns.family/files/documents/32073/Glasnik_48-2025.pdf#page=2>), [F107](<https://www.hnl.hr/supersport-hnl/o-natjecanju/>).

### 3.58. Dinamarca

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `3F_Superliga_1a_Divisao` | 12 | — | 2 diretos | 12; 22 rodadas, depois dois grupos de 6 em ida e volta; pontos mantidos. |
| `BetiniaLiga_1st_Division_2a_Divisao` | 12 | 2 diretos | 2 diretos | 12; mesmo esquema de 22 + 10 jogos. |

**Aplicação e limites:** A disputa europeia da elite não é playoff de acesso da segunda. A página oficial de regulamentos deve fornecer a edição usada para os critérios de desempate e a vaga europeia.

**Referências:** [F108](<https://divisionsforeningen.dk/love-og-regler>), [F109](<https://superligaenstillinger.dk/stillinger>).

### 3.59. El Salvador

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** Concacaf — tabela 4.5.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `primera_division` | 12 | — | 1 por ciclo anual; acesso suspenso na transição noticiada | 12; Apertura e Clausura; seis avançam ao mata-mata, com 1º e 2º entrando depois. |

**Aplicação e limites:** Plano de redução até 10 em duas temporadas, sem promovidos nessas transições. Há rebaixamento, portanto não é automaticamente uma liga fechada sujeita ao 4/4. Confirmar boletim FESFUT final; a fonte é publicação do INDES.

**Referências:** [F110](<https://web.indes.gob.sv/?p=141579>).

### 3.60. Equador

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** CONMEBOL — tabela 4.2.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `serie_a` | 16 | — | 2 pela fase de permanência no novo formato | 16 em 2027; 30 jogos em duas etapas de 15; mata-mata pelo título e grupo dos quatro últimos pela permanência. |
| `serie_b` | 12 | 2 diretos | 2 diretos | 12; 22 rodadas, depois dois grupos de 6 em ida e volta, mantendo pontos. |

**Aplicação e limites:** Reforma 2027 noticiada: quatro melhores com entrada posterior no mata-mata; 5º–12º disputam a fase inicial. Falta o texto final LigaPro para pontos da permanência, desempates e distribuição continental. Não reutilizar o formato de 2026.

**Referências:** [F111](<https://studiofutbol.com.ec/2026/09/29/confirmado-el-formato-de-la-ligapro-serie-a-2027-copa-de-la-liga/>), [F112](<https://cronica.com.ec/2026/10/01/ligapro-cambia-su-formato-para-2027-y-abre-el-debate-entre-aficionados/>), [F113](<https://ftp.ecuagol.com/public/index.php/noticias/ligapro/serie-b-no-se-mueve-nueve-clubes-votaron-por-mantener-el-formato-para-2027/226043/>).

### 3.61. Escócia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `Scottish Premiership (1ª Divisão)` | 12 | — | 1 direto + 1 possível em playoff | 12; três turnos e split de 6; mais cinco jogos; 11º disputa permanência. |
| `Scottish Championship (2ª Divisão)` | 10 | 1 direto + 1 possível em playoff | 1 direto + 1 possível em playoff | 10; quatro turnos; 3º x 4º, vencedor enfrenta 2º e depois 11º da elite. |

**Aplicação e limites:** A 9ª posição do Championship tem seu próprio playoff contra clubes do nível inferior. Todas as etapas de acesso são vinculadas à mesma vaga, não somadas como acessos extras.

**Referências:** [F114](<https://spfl.co.uk/admin/filemanager/images/shares/pdfs/SPFL%20Rules%20and%20Regulations%2026-Jul-23%20%28MASTER%20COPY%29%20%282%29.pdf#page=32>), [F115](<https://spfl.co.uk/news/key-dates-for-202627>).

### 3.62. Eslováquia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `Niké liga (1ª Divisão)` | 12 | — | 1 direto + 1 possível em playoff | 12; 22 rodadas; dois grupos de 6 em ida e volta; 11º disputa permanência. |
| `MONACObet liga (2ª Divisão)` | 16 | 1 direto + 1 possível em playoff | 3 na referência pesquisada | 16; turno e returno. |

**Aplicação e limites:** Pode haver playoff europeu entre posições intermediárias dependendo do campeão da copa. Confirmar documento SFZ de 2026/27 para a quota inferior e esse gatilho.

**Referências:** [F116](<https://7sport.sk/futbal/2-liga-futbal/>).

### 3.63. Eslovênia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `PrvaLiga (1ª Divisão)` | 10 | — | 1 direto + 1 possível em playoff | 10; quatro turnos; 9º enfrenta vice da segunda. |
| `2. SNL (2ª Divisão)` | 16 | 1 direto + 1 possível em playoff | 2 diretos | 16; turno e returno. |

**Aplicação e limites:** As fontes NZS consultadas confirmam a estrutura e composição; concluir a leitura do regulamento anual para licenciamento e desempates.

**Referências:** [F117](<https://www.nzs.si/sites/default/files/media/document/17-26_Sestava%20%C4%8Dlanskih%20lig%20v%20TL2627.pdf#page=1>), [F118](<https://www.nzs.si/podrocja/novinarji/novice/io-nzs-potrdil-sestavo-clanskih-lig-za-sezono-202627-377793>).

### 3.64. Espanha

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `primeira_divisao` | 20 | — | 3 diretos | 20; turno e returno. |
| `segunda_divisao` | 22 | 3: dois diretos + vencedor do playoff 3º–6º | 4 diretos | 22; turno e returno. |
| `terceira_divisao/grupos/grupo_1` | 20 | 1 campeão deste grupo + participação em duas vagas de playoff conjunto | 5 neste grupo | 20; turno e returno; 2º–5º disputam o playoff com o outro grupo. |
| `terceira_divisao/grupos/grupo_2` | 20 | 1 campeão deste grupo + participação em duas vagas de playoff conjunto | 5 neste grupo | 20; turno e returno; 2º–5º disputam o playoff com o outro grupo. |

**Aplicação e limites:** Primera Federación: quatro promovidos e dez rebaixados no total. Aplicar restrições de filiais, inclusive acesso bloqueado pela equipe principal.

**Referências:** [F119](<https://rfef.es/sites/default/files/2026-05/1._CNL_Primera_Federacion_-_20260526.pdf#page=8>).

### 3.65. Estônia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `1_divisao_meistriliiga` | 10 | — | 1 direto + 1 possível em playoff | 10; quatro turnos; 9º disputa permanência. |
| `2_divisao_esiliiga` | 10 | 1 elegível direto + 1 possível em playoff | 2 diretos + 1 possível em playoff | 10; quatro turnos; 8º disputa permanência. |

**Aplicação e limites:** Referência estrutural: completar os regulamentos masculinos de 2027. A página EJL reúne também futsal e outras categorias; não usar um PDF dessas modalidades para a liga profissional.

**Referências:** [F120](<https://jalgpall.ee/ejl/dokumendid>).

### 3.66. Finlândia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `Veikkausliiga (1ª Divisão)` | 12 | — | 1 direto + 1 possível em playoff | 12; 22 rodadas; grupo do título com mais 10 jogos e de permanência com mais 5. |
| `Ykkösliiga (2ª Divisão)` | 10 | 1 direto + 1 possível em playoff | 1 direto + 1 possível em playoff | 10; três turnos; 9º disputa permanência. |

**Aplicação e limites:** Referência 2026. Não atribuir a mesma quantidade de jogos aos dois grupos da elite. Revalidar 2027.

**Referências:** [F121](<https://www.veikkausliiga.com/veikkausliiga/sarjajarjestelma>), [F122](<https://www.veikkausliiga.com/uutiset/2026/01/08/ykkosliigan-otteluohjelma-kaudelle-2026-julkaistu>).

### 3.67. França

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `Ligue 1 (1ª Divisão)` | 18 | — | 2 diretos + 1 possível em playoff | 18; turno e returno; 16º enfrenta o vencedor do caminho da Ligue 2. |
| `Ligue 2 (2ª Divisão)` | 18 | 2 diretos + 1 possível em playoff | 2 diretos + 1 possível em playoff | 18; 3º–5º disputam a vaga para enfrentar o 16º da Ligue 1; 16º disputa permanência. |
| `Ligue 3 (3ª Divisão)` | 18 | 2 diretos + 1 possível em playoff | PENDENTE: quota final da nova Ligue 3 | 18; turno e returno; terceiro pode enfrentar o 16º da Ligue 2. |

**Aplicação e limites:** Não aplicar automaticamente as antigas quedas do National à nova Ligue 3. Confirmar regulamento de implementação da reforma, além da deliberação geral FFF.

**Referências:** [F123](<https://media.fff.fr/uploads/documents/textes-votes-a-l-ag-fff-du-06.06.2026.pdf#page=142>), [F124](<https://www.fff.fr/11-les-reglements/390-les-reglements-des-competitions-nationales.html>).

### 3.68. Geórgia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `erovnuli_liga` | 10 | — | 1 direto + até 2 por playoffs | 10; quatro turnos; 8º/9º disputam permanência. |
| `erovnuli_liga_2` | 10 | 1 direto + até 2 por playoffs | 1 direto + até 2 por playoffs na referência pesquisada | 10; quatro turnos. |

**Aplicação e limites:** Completar documento GFF: a página de classificação, isoladamente, não fecha mando, desempates ou todos os cruzamentos de 2027.

**Referências:** [F125](<https://erovnuliliga.ge/ge/tables?league=2>).

### 3.69. Grécia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `super_league_greece` | 14 | — | 2 diretos | 14; fase regular e grupos de 4 pelo título, 4 pela Europa e 6 pela permanência. |
| `super_league_greece_2` | 16 | 2 diretos | 4 diretos | 16; grupo único em turno e returno, sem os antigos grupos regionais e playoffs. |

**Aplicação e limites:** Decisão SL2 de julho de 2026. Na elite, verificar redução de pontos do grupo europeu e manutenção nos demais grupos; não aplicar um multiplicador único a toda a competição.

**Referências:** [F126](<https://www.sl2.gr/eidiseis/apofaseis-dioikitikoy-symboylioy-super-league-2-02072026>), [F127](<https://www.ertsports.gr/podosfairo/super-league-2/xoris-playoffs-kai-playouts-i-nea-sezon-sti-super-league-2-anevainoun-dyo-ypovivazontai-tesseris-omades/>).

### 3.70. Haiti

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** Concacaf — tabela 4.5.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `primeira_divisao` | 12 | — | PENDENTE: confirmar existência e quota; se liga fechada, 4 no FUTEBAS | 12; duas zonas de 6, ida e volta; quatro de cada zona avançam às quartas. |

**Aplicação e limites:** Calendário e fases encontrados; a existência de uma segunda liga cadastrada não é requisito para haver queda real. Não converter ausência de informação em ausência de rebaixamento. Haiti tem uma vaga na Caribbean Cup 2026 na lista consultada.

**Referências:** [F128](<https://www.haitilibre.com/docs/Championnat-LHF-calendrier-ouverture-Groupe-A-2026-2027.pdf#page=1>), [F129](<https://www.icihaiti.com/article-48848-icihaiti-championnat-d1-la-serie-d-ouverture-commence-calendrier-jour-1.html>).

### 3.71. Holanda (Países Baixos)

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `Eredivisie (1ª Divisão)` | 18 | — | 2 diretos + 1 possível em playoff | 18; turno e returno; 16º disputa permanência. |
| `Eerste Divisie / Keuken Kampioen Divisie (2ª Divisão)` | 20 | 2 diretos + 1 possível em playoff | 4 no FUTEBAS na interface inferior estruturalmente fechada | 20; turno e returno; playoff inclui vagas por períodos e classificação; filiais inelegíveis. |

**Aplicação e limites:** Obter chaveamento KNVB da edição, incluindo etapa de entrada da equipe da elite. A ausência de queda convencional da segunda não altera a regra real de acesso da primeira: a adaptação 4/4 atua na interface fechada inferior.

**Referências:** [F130](<https://www.knvb.nl/node/15047>).

### 3.72. Hungria

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `nemzeti_bajnoksag_i` | 12 | — | 1 direto + 1 possível em playoff | 12; três turnos; 11º disputa permanência em jogo único. |
| `nemzeti_bajnoksag_ii` | 16 | 1 direto + 1 possível em playoff | 2 diretos | 16; turno e returno; vice enfrenta o 11º da elite. |

**Aplicação e limites:** Novo modelo 2026/27. Não manter duas quedas automáticas da elite por herança de regulamento anterior.

**Referências:** [F131](<https://szovetseg.mlsz.hu/hir/low-zsolt-arra-torekedtunk-hogy-a-leheto-legjobb-megoldas-szulessen>), [F132](<https://dokumentumtar.mlsz.hu/file/dokumentumtar/4746/file/2026-2027--evi-nb-ii--ferfi-felnott-nagypalyas-versenykiiras-2026-04-14.pdf#page=6>).

### 3.73. Ilhas Faroé

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `Meistaradeildin (1ª Divisão)` | 10 | — | Até 2, condicionado à elegibilidade da segunda | 10; três turnos; último cai e penúltimo pode ter disputa de permanência conforme posição do segundo elegível. |
| `1. deild (2ª Divisão)` | 10 | Até 2, conforme elegibilidade e classificação | Condicionado à elegibilidade do nível inferior | 10; três turnos; várias equipes reservas. |

**Aplicação e limites:** Um segundo clube elegível em 2º/3º tem via direta; posições 4º–8º podem levar a playoff contra o 9º da elite. Não promover reserva inelegível nem garantir dois acessos quando o regulamento não os concede.

**Referências:** [F133](<https://www.fsf.fo/fsf/logir-og-reglur-2/kappingarreglur/kappingarreglugerdin/>).

### 3.74. Irlanda

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `League of Ireland Premier Division (1a Divisao)` | 12 | — | PENDENTE: regulamento 2027 após expansão | 12 no JSON e na lista de licenças FAI 2027; não usar calendário de 10 clubes. |
| `League of Ireland First Division (2a Divisao)` | 8 | PENDENTE: regulamento 2027 após expansão | Se a interface inferior permanecer fechada, 4 no FUTEBAS | 8 no JSON e na lista de licenças FAI 2027. |

**Aplicação e limites:** A lista de licenciamento confirma 12/8; não confirma sozinha quota de quedas, turnos ou playoff. A regra anterior de 10/10 e uma queda mais repescagem não foi marcada como definitiva para 2027.

**Referências:** [F134](<https://www.fai.ie/latest/2027-league-ireland-club-licensing/>), [F135](<https://www.leagueofireland.ie/news/2027-league-ireland-key-dates/>), [F136](<https://www.leagueofireland.ie/news/explained-sse-airtricity-mens-first-division-play-offs/>).

### 3.75. Irlanda do Norte

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `nifl_premiership` | 12 | — | 1 direto + 1 possível em playoff | 12; três turnos e split de 6; mais cinco jogos. |
| `nifl_championship` | 16 | 1 direto + 1 possível em playoff | 2 diretos + 1 possível em playoff | 16; 30 rodadas e dois grupos de 8 com mais sete jogos; 14º disputa permanência. |

**Aplicação e limites:** A ampliação do Championship altera o calendário da segunda. Preservar as condições de licenciamento e o playoff europeu da elite.

**Referências:** [F137](<https://www.nifootballleague.com/news/2026/may/championship-format-confirmed-for-202627-season/>), [F138](<https://www.nifootballleague.com/news/2026/june/back-for-the-boyle-sports-premiership/>).

### 3.76. Islândia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `besta_deild_karla_1_divisao` | 12 | — | 2 diretos | 12; 22 rodadas e dois grupos de 6 com mais cinco jogos. |
| `lengjudeild_karla_1_deild_2_divisao` | 12 | 2: campeão + vencedor do playoff 2º–5º | 2 diretos | 12; turno e returno. |

**Aplicação e limites:** Referência 2026; revalidar 2027. Não promover automaticamente o vice sem resolver o playoff.

**Referências:** [F139](<https://www.ksi.is/oll-mot/mot?id=7025545>), [F140](<https://www.skorid.is/deildir/lengjudeild-karla>).

### 3.77. Israel

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `Ligat_HaAl_1a_Divisao` | 14 | — | 2 diretos | 14; 26 rodadas; grupo de 6 em ida e volta e grupo de 8 em turno único. |
| `Liga_Leumit_2a_Divisao` | 16 | 2 diretos | 2 diretos + 1 possível em playoff | 16; 30 rodadas e dois grupos de 8; 14º disputa permanência. |

**Aplicação e limites:** Referências secundárias. Conferir regulamento IFA 2026/27, especialmente o confronto da 14ª posição e a atribuição das vagas via copas.

**Referências:** [F141](<https://soccer-tainment.com/competition/israel-ligat-ha%27al/2026-2027>), [F142](<https://footballty.com/tournament/israel-liga-leumit/>).

### 3.78. Kosovo

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `ALBI MALL Superliga e Kosovës (1ª Divisão)` | 10 | — | 2 diretos + 1 possível em playoff | 10; quatro turnos; 8º disputa permanência. |
| `Raiffeisen Liga e Parë e Kosovës (2ª Divisão)` | 18 | 2 diretos + 1 possível em playoff | 4 na referência pesquisada | 18; turno e returno. |

**Aplicação e limites:** As fontes divergem sobre a seleção do desafiante ao 8º da elite: terceiro diretamente ou disputa anterior. Este campo fica pendente até confirmação FFK.

**Referências:** [F143](<https://www.ffk-ks.com/en/liga-e-pare/>), [F144](<https://soccer-tainment.com/competition/football-superleague-of-kosovo/2026-2027>), [F145](<https://osmeusresultados.com/futebol/kosovo/liga-e-pare/>).

### 3.79. Letônia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `primeira_divisao` | 10 | — | 1 direto + 1 possível em playoff | 10; quatro turnos; 9º disputa permanência. |
| `segunda_divisao` | 14 | 1 elegível direto + 1 possível em playoff | PENDENTE: quota e eventual playoff inferior | 14; turno e returno; respeitar reservas inelegíveis. |

**Aplicação e limites:** O playoff da elite está corroborado pela LFF. Falta fechar o regulamento da segunda e a edição anual 2027.

**Referências:** [F146](<https://lff.lv/sacensibas/viriesi/parspeles/>).

### 3.80. Luxemburgo

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `BGL_Ligue_1_Divisao` | 16 | — | 2 diretos + até 2 por playoffs | 16; turno e returno; 13º/14º disputam permanência. |
| `Ehrenpromotion_2_Divisao` | 16 | 2 diretos + até 2 por playoffs | 2 diretos + até 2 por playoffs | 16; turno e returno; 3º/4º disputam acesso. |

**Aplicação e limites:** Cruzar os playoffs de ambos os níveis com o regulamento FLF; não somar participantes do playoff como se todos necessariamente trocassem de divisão.

**Referências:** [F147](<https://infos.rtl.lu/sport/local/wiltz-promu-mamer-relegue-apres-les-tirs-au-but-1047685760>), [F148](<https://www.ventremousleague.fr/index.php?id=29&page=fiche_ligue&saison=2027>), [F149](<https://app.flf.lu/bio/getPDF/319#page=50>).

### 3.81. Macedônia do Norte

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `prva_mfl_1_divisao` | 10 | — | 2 diretos + 1 possível em playoff | 10 no JSON; 8º disputa permanência; confirmar número de turnos da reforma. |
| `vtora_mfl_2_divisao` | 14 | 2 diretos + 1 possível em playoff | 3 diretos na referência pesquisada | 14; turno e returno. |

**Aplicação e limites:** Formato de transição 2026/27. A confirmação da segunda e a legenda de classificação da primeira não substituem o regulamento FFM integral.

**Referências:** [F150](<https://macedonianfootball.com/2-mfl-season-26-27-schedule-made/>), [F151](<https://sporteden.com/da-DK/football/league/292/first-league>).

### 3.82. Malta

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `primeira_divisao` | 12 | — | 2 definidos pelas combinações das duas fases e eventuais playouts | 12; Opening e Closing; cada um tem fase regular e split em dois grupos de 6; título pode exigir final/final four. |
| `segunda_divisao` | 16 | 2 diretos | 2 diretos | 16; primeiro turno e dois grupos de 8. |

**Aplicação e limites:** Não somar simplesmente os pontos dos dois torneios da elite para definir campeão ou queda. O motor precisa da matriz de combinações da seção VII MFA; sem ela, a configuração fica incompleta.

**Referências:** [F152](<https://cms.mfa.com.mt/media/11981/7-section-vii-rules-governing-competitions.pdf#page=7>), [F153](<https://www.mfa.com.mt/news/competitions/draws-held-ahead-of-202627-domestic-league-season/?language=en>), [F154](<https://www.maltapremierleague.mt/history>).

### 3.83. México

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** Concacaf — tabela 4.5.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `primeira_divisao` | 18 | — | 4 — REGRA FUTEBAS | 18; Apertura e Clausura, fase regular e liguilla. Definir uma classificação anual para a movimentação entre divisões. |
| `segunda_divisao` | 16 | 4 — REGRA FUTEBAS | 4 na interface inferior fechada, com reposição externa a definir | 16 no JSON; dois torneios curtos e fases finais. |

**Aplicação e limites:** A ausência real de acesso/queda em 2026/27 é substituída por 4/4. Não executar quatro quedas em cada semestre. Confirmar as regras de play-in da edição e conciliar a composição da Expansión.

**Referências:** [F155](<https://www.elfinanciero.com.mx/deportes/2026/07/15/oficial-liga-mx-se-queda-sin-ascenso-ni-descenso-a-partir-de-esta-temporada/>).

### 3.84. Moldávia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `Moldovan Liga / Super Liga (1ª Divisão)` | 8 | — | 0 a 2, conforme vagas recuperadas na fase mista | 8; fase inicial em três turnos; seis seguem pelo título e dois vão à fase mista com a Liga 1. |
| `Moldovan Liga 1 / Divizia A (2ª Divisão)` | 11 | 0 a 2 acessos líquidos; a fase mista concede duas vagas totais na elite | Exceção 2026/27 noticiada: sem queda direta; confirmar tratamento dos playoffs | 11 no JSON, mas regulamento inicial considera 12; grupos e segunda fase mista. |

**Aplicação e limites:** A fase mista reúne dois clubes da elite e quatro da segunda. Seu campeão e vencedor do caminho de playoff ocupam duas vagas na elite; um clube da elite pode recuperar sua vaga. Atualização por desistência altera a configuração original. Não contar os dois participantes da elite como rebaixados definitivos antecipadamente.

**Referências:** [F156](<https://www.fmf.md/cdn/docs/Regulamentul%20Campionatului%20RM%20la%20fotbal%202026-2027%20%28ComEx%2019.06.2026%29%20.pdf#page=8>), [F157](<https://www.fmf.md/noutate/19217/comitetul-executiv-din-22-octombrie?lang=en>).

### 3.85. Montenegro

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `MeridianBet 1. CFL (Montenegrin First League)` | 10 | — | 1 direto + até 2 por playoffs | 10; quatro turnos; 8º/9º contra 3º/2º da segunda. |
| `Druga CFL (Montenegrin Second League)` | 10 | 1 direto + até 2 por playoffs | 1 direto + até 2 por playoffs na referência anterior | 10; quatro turnos. |

**Aplicação e limites:** Conferir edição FSCG 2026/27 e composição regional da ligação inferior; o PDF de referência da segunda é de 2025/26.

**Referências:** [F158](<https://fscg.me/files/documents/6676/Propozicije%20Druge%20lige%20-%2025-26.pdf#page=14>), [F159](<https://fscg.me/propisi-i-dokumenti/propozicije/>), [F160](<https://onlinekladionice.me/druga-crnogorska-liga/>).

### 3.86. Noruega

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `primeira_divisao` | 16 | — | 2 diretos + 1 possível em playoff | 16; turno e returno; 14º disputa permanência. |
| `segunda_divisao` | 16 | 2 diretos + 1 possível em playoff | 2 diretos + 1 possível em playoff | 16; escada 5º x 6º, vencedor x 4º, vencedor x 3º, depois confronto com 14º da elite. |

**Aplicação e limites:** O 14º da segunda tem caminho de permanência próprio contra clubes do terceiro nível. Revalidar calendário e regras de 2027.

**Referências:** [F161](<https://www.fotball.no/tema/nff-nyheter/2026/slik-spilles-kvalifiseringskampene/>).

### 3.87. Nova Zelândia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** OFC — seção 4.6.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `primeira_divisao` | 12 | — | PENDENTE: modelo de acesso/queda de 2027 | 12; turno e returno nacional completo, seguido de finais; substitui o antigo regional + campeonato de verão. |

**Aplicação e limites:** A NZF confirma que haverá acesso e rebaixamento, mas a FAQ consultada ainda deixa o mecanismo para decisão posterior. Portanto, não é caso comprovado de liga fechada para impor 4/4. A quantidade de classificados às finais também precisa da publicação final.

**Referências:** [F162](<https://www.nzfootball.co.nz/newsarticle/168426?newsfeedId=569425>), [F163](<https://www.nzfootball.co.nz/newsarticle/168440?newsfeedId=1275622>).

### 3.88. Panamá

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** Concacaf — tabela 4.5.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `primeira_divisao` | 12 | — | 1 direto + 1 possível em playoff, sujeito à licença | 12; duas conferências; torneios curtos, jogos internos e cruzados; líderes avançam às semifinais e 2º/3º disputam entrada. |

**Aplicação e limites:** Regulamento LPF 2026: tabela anual e conferências participam da seleção da queda/repescagem. O nível PROM não está no JSON; a elegibilidade do promovido não pode ser ignorada.

**Referências:** [F164](<https://lpf.com.pa/wp-content/uploads/2026/01/Reglamento-de-Competencias-Enero-2026-v2.pdf#page=86>), [F165](<https://lpf.com.pa/wp-content/uploads/2024/12/Reglamento-de-Competencias-Enero-2025.pdf#page=87>).

### 3.89. Paraguai

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** CONMEBOL — tabela 4.2.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `Primera Division` | 12 | — | 2 pela média plurianual | 12; Apertura e Clausura em turno e returno, 22 jogos cada. |
| `Division Intermedia` | 16 | 2 diretos | 3 pela média plurianual | 16; turno e returno. |

**Aplicação e limites:** Aplicar a média usando os jogos efetivamente disputados por cada clube no período, incluindo tratamento de recém-promovidos; não dividir todos pelo mesmo número de temporadas.

**Referências:** [F166](<https://www.apf.org.py/torneo-clausura>), [F167](<https://www.apf.org.py/intermedia->), [F168](<https://www.apf.org.py/noticias/arbitros-para-el-inicio-de-la-division-intermedia-2026>), [F169](<https://statics-maker.llt-services.com/apf/documents/2026/04/07/0762f514-4f06-4e63-9e7f-e7c12b84b6ef-95.pdf#page=5>).

### 3.90. Peru

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** CONMEBOL — tabela 4.2.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `Liga 1 (1ª Divisão)` | 18 | — | 2 na referência 2026; confirmar edição 2027 | 18; Apertura, Clausura e possível definição do título envolvendo campeões e tabela acumulada. |
| `Liga 2 (2ª Divisão)` | 18 | 2: campeão e vencedor da disputa final de acesso | 2: último de cada grupo de permanência | 18; dois grupos regionais; 12 avançam a três grupos de 4, com bônus; quatro chegam às semifinais. |

**Aplicação e limites:** Liga 2 2026: campeão sobe; vice enfrenta, em jogo único, o vencedor entre os perdedores das semifinais. O vice não sobe automaticamente. Grupos de permanência são dois de três. Para 2027, revalidar a edição sem presumir continuidade de todas as fases.

**Referências:** [F170](<https://fpf.org.pe/home/documentos/?ano_documentos=0&categoria=1740&gerencia_documentos=0>), [F171](<https://fpf.org.pe/wp-content/uploads/2026/06/Reglamento-Liga2-2026-3.pdf#page=21>), [F172](<https://liga2.pe/liga2-caliente-2026-equipos-fechas-formato-y-todo-lo-que-necesitas-saber-sobre-la-lucha-ascenso-y-la-permanencia/>).

### 3.91. Polônia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `PKO Bank Polski Ekstraklasa` | 18 | — | 3 diretos | 18; turno e returno. |
| `Betclic I liga` | 18 | 3: dois diretos + vencedor do playoff 3º–6º | 3 diretos | 18; turno e returno. |

**Aplicação e limites:** Referência secundária; anexar a resolução PZPN 2026/27 para fechar mando e desempates do playoff.

**Referências:** [F173](<https://scoretransfer.com/guides/ekstraklasa-format>).

### 3.92. Portugal

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `Liga Portugal Betclic (1ª Divisão)` | 18 | — | 2 diretos + 1 possível em playoff | 18; turno e returno; 16º contra o 3º da segunda. |
| `Liga Portugal Meu Super (2ª Divisão)` | 18 | 2 diretos + 1 possível em playoff | 2 diretos + 1 possível em playoff | 18; turno e returno; 16º enfrenta o representante da Liga 3. |

**Aplicação e limites:** Clubes B têm restrições de acesso e coexistência com a equipe principal. O terceiro da Liga 3 resulta de seu formato próprio, não de uma tabela única inexistente.

**Referências:** [F174](<https://www.ligaportugal.pt/news/28154/definido-o-emparelhamento-dos-playoffs-202627>).

### 3.93. República Tcheca

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `1_divisao` | 16 | — | 1 direto + até 2 por playoffs | 16; 30 rodadas; grupos de 6 pelo título, 4 intermediários em mata-mata e 6 pela permanência. |
| `2_divisao` | 16 | 1 direto + até 2 por playoffs | 2 diretos | 16; turno e returno; 2º/3º contra 15º/14º da elite. |

**Aplicação e limites:** A fase intermediária não concede automaticamente a mesma vaga continental em todas as edições. Confirmar o efeito esportivo do grupo e as regras de filiais.

**Referências:** [F175](<https://www.edgepedia.org/2026-27-czech-national-football-league>), [F176](<https://stadiro.com/leagues/czech-republic/chnl/>), [F177](<https://www.fotbal.cz/facr/document/download/165577#page=18>).

### 3.94. Romênia

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** UEFA — tabela 4.1.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `Liga I (Superliga)` | 16 | — | 2 diretos + até 2 por playoffs | 16; 30 rodadas; grupos de 6 em ida e volta e de 10 em turno único; pontos reduzidos à metade. |
| `Liga II (Liga 2 Casa Pariurilor)` | 22 | 2 diretos + até 2 por playoffs | 5 no modelo pesquisado | 22; turno único; grupo de 6 pelo acesso e dois grupos de 8 pela permanência. |

**Aplicação e limites:** Na segunda, dois últimos de cada grupo de permanência caem e os dois sextos disputam a quinta queda. Confirmar regulamento FRF 2026/27, reservas e clubes sem direito de acesso.

**Referências:** [F178](<https://superscore.live/ro-RO/blog/regulament-clasament-liga-2-romania>).

### 3.95. Uruguai

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** CONMEBOL — tabela 4.2.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `primera_division` | 16 | — | 3 pela média de duas temporadas | 16; Apertura e Clausura, Intermedio em dois grupos de 8 e decisões do título ligadas à tabela anual. |
| `segunda_division` | 14 | 3: dois pela anual + um por playoff | 2 na referência mantida para 2026 | 14; Torneo Competencia com dois grupos de 7, depois fase regular de 26 jogos. |

**Aplicação e limites:** O campeão do Torneo Competencia pode alterar os participantes do playoff; não fixar sempre 3º–6º. Confirmar a edição 2027 e não usar isoladamente o regulamento de 2019 para os detalhes atuais.

**Referências:** [F179](<https://auf.org.uy/se-sorteo-el-fixture-de-la-segunda-division-profesional-2026/>), [F180](<https://www.montevideo.com.uy/Deportes/AUF-se-decidio-no-modificar-reglamento-y-se-sostendran-descensos-de-la-divisional-B-a-C-uc980923>), [F181](<https://www.auf.org.uy/download.php?archivo=Q29udGVuaWRvcy8xNTQ4OC9SRUdMQU1FTlRPIDIwMTkucGRm&nombre=UkVHTEFNRU5UTyAyMDE5LnBkZg%3D%3D&tipo=YXBwbGljYXRpb24vcGRm&tk=951c58693207bbcc2e8f57468f470990#page=2>).

### 3.96. Venezuela

**Situação:** REFERÊNCIA — conferir a edição indicada e as pendências locais. **Vagas internacionais:** CONMEBOL — tabela 4.2.

| Registro no cadastro | Clubes no JSON | Promovidos para cima | Rebaixados para baixo | Formato / particularidade |
|---|---:|---|---|---|
| `Liga_FUTVE_Primeira_Divisao` | 14 | — | 1 pela tabela anual | 14; Apertura e Clausura, 13 jogos regulares por torneio e oito no mata-mata; final anual entre campeões. |
| `Liga_FUTVE_2_Segunda_Divisao` | 17 | 1 pelo título anual | PENDENTE: confirmar interface inferior; se fechada, 4 no FUTEBAS | 17 no JSON; grupos e fases finais. |

**Aplicação e limites:** Mudança oficial da elite para 2027: mata-mata em vez dos antigos quadrangulares; confrontos em ida e volta. A fonte do novo formato não fecha todas as regras da segunda divisão.

**Referências:** [F182](<https://ligafutve.org/clubes-aprueban-el-formato-de-competicion-de-la-temporada-2027-de-la-liga-futve/>), [F183](<https://es.scribd.com/document/1008057423/Normas-Reguladoras-LIGA-FUTVE-2026-Primera-y-Segunda-Divisio-n-APROBADAS>).

## 4. Vagas e regulamentos continentais

As quantidades abaixo são vagas de entrada por associação, incluindo preliminares quando indicado. Uma vaga numa eliminatória **não garante** lugar na fase de grupos/liga. Não contar um clube que migra de uma competição para outra como uma segunda pessoa jurídica ou como nova vaga nacional.

### 4.1. UEFA — Champions League, Europa League e Conference League

#### Quotas-base da lista de acesso 2026/27

Valores na ordem **Champions / Europa League / Conference**. Não incluem vagas adicionais de desempenho europeu, títulos continentais ou mudanças de fase por reequilíbrio. As associações sem cadastro no FUTEBAS não foram transformadas em países jogáveis.

| Quota-base | Países do cadastro |
|---|---|
| 4/2/1 | Inglaterra, Itália, Espanha, Alemanha, França |
| 3/2/1 | Holanda (Países Baixos) |
| 2/2/1 | Portugal, Bélgica, República Tcheca, Turquia, Noruega, Grécia |
| 2/1/2 | Áustria, Escócia, Polônia |
| 1/1/2 | Dinamarca, Suíça, Israel, Chipre, Suécia, Croácia, Sérvia, Ucrânia, Hungria, Romênia, Eslováquia, Eslovênia, Bulgária, Azerbaijão, Irlanda, Moldávia, Islândia |
| 1/0/3 | Bósnia e Herzegovina, Armênia, Letônia, Kosovo, Finlândia, Cazaquistão, Ilhas Faroé, Malta, Irlanda do Norte, Lituânia, Estônia, Albânia, Montenegro, Luxemburgo, País de Gales, Geórgia |
| 1/0/2 | Macedônia do Norte, Bielorrússia |

Fontes da distribuição: [F184](<https://documents.uefa.com/r/Regulations-of-the-UEFA-Conference-League-2026/27/Annex-A-Access-List-for-the-2026/27-UEFA-Club-Competitions-Online>), [F185](<https://www.uefa.com/nationalassociations/uefarankings/accesslist/allcompetitions/>).

#### Entrada, fases e redistribuição

- A vaga da copa nacional participa da quota da associação. Em geral ela alimenta a Europa League onde há esse direito; nas associações sem vaga para essa competição, alimenta a Conference. Copas de liga e playoffs domésticos só substituem uma vaga quando isso estiver previsto.
- Se o campeão da copa já tem vaga superior, redistribuir pelo caminho regulamentar da liga; não dar automaticamente a vaga ao vice da copa.
- Champions e Europa League: 36 clubes, oito adversários por equipe na fase de liga. Conference: 36, seis adversários. Não é turno único completo de 35 jogos.
- Em cada uma: 1º–8º vão às oitavas; 9º–24º disputam playoff; 25º–36º são eliminados. Do playoff às semifinais, ida e volta; final única.
- Não existe transferência da fase de liga da Champions para a Europa League ou desta para a Conference. As migrações ocorrem nas eliminatórias, conforme caminho dos campeões ou das ligas.
- Campeão da Champions e da Europa League têm via à Champions seguinte; campeão da Conference tem via à Europa League. Tratar conflitos e reequilíbrios sem simplesmente somar uma vaga em todos os casos.
- As duas vagas de desempenho europeu são calculadas para as duas associações de melhor desempenho coletivo no período regulamentar, não um bônus fixo eterno de Inglaterra ou Itália.
- Supercopa UEFA: campeões da Champions e Europa League; decisão única.

**Fase de entrada:** a configuração deve importar a coluna do Anexo A para cada tipo de vaga — liga, Q1, Q2, Q3 ou playoff — e aplicar o reequilíbrio da edição. Este MD fornece quotas-base e o caminho geral; não substitui a tabela completa de entrada e seus ajustes. Exemplo: ter quatro vagas de Champions não significa necessariamente quatro entradas diretas na fase de liga.

Referências de funcionamento e redistribuição: [F186](<https://documents.uefa.com/r/Regulations-of-the-UEFA-Europa-League-2026/27/Article-3-Entries-for-the-competition-Online>), [F187](<https://documents.uefa.com/r/Regulations-of-the-UEFA-Conference-League-2026/27/Article-3-Entries-for-the-competition-Online>), [F188](<https://documents.uefa.com/r/Regulations-of-the-UEFA-Champions-League-2026/27/Article-3-Entries-for-the-competition-Online>), [F189](<https://www.uefa.com/uefaeuropaleague/news/02a6-20d57d095740-e1e0b3de85df-1000--2026-27-europa-league-teams-dates-draws-format-final/>), [F190](<https://ligue1.com/en/articles/l1_article_5609-2026-27-everything-you-need-to-know-about-european-competitions>).

### 4.2. CONMEBOL — Libertadores, Sul-Americana e Recopa

#### Vagas-base por país

| País | Libertadores | Entrada-base na Libertadores | Sul-Americana direta pela associação |
|---|---:|---|---:|
| Argentina | 6 | 5 grupos; 1 fase 2 | 6 |
| Brasil | 7 | 5 grupos; 2 fase 2 | 6 |
| Chile | 4 | 2 grupos; 2 fase 2 | 4 na primeira fase |
| Colômbia | 4 | 2 grupos; 2 fase 2 | 4 na primeira fase |
| Bolivia | 4 | 2 grupos; 1 fase 2; 1 fase 1 | 4 na primeira fase |
| Equador | 4 | 2 grupos; 1 fase 2; 1 fase 1 | 4 na primeira fase |
| Paraguai | 4 | 2 grupos; 1 fase 2; 1 fase 1 | 4 na primeira fase |
| Peru | 4 | 2 grupos; 1 fase 2; 1 fase 1 | 4 na primeira fase |
| Uruguai | 4 | 2 grupos; 1 fase 2; 1 fase 1 | 4 na primeira fase |
| Venezuela | 4 | 2 grupos; 1 fase 2; 1 fase 1 | 4 na primeira fase |

Libertadores soma 45 vagas nacionais e duas dos campeões continentais anteriores, chegando a 47. Os detentores dos títulos entram nos grupos, observadas as regras de sobreposição. A Sul-Americana recebe ainda clubes eliminados da Libertadores; não somá-los como quota nacional direta.

Referência do desenho e das quotas: [F191](<https://cdn.conmebol.com/wp-content/uploads/2025/12/CL-2026-Manual-de-Clubes-POR-1.pdf#page=65>), [F192](<https://cdn.conmebol.com/wp-content/uploads/2025/12/CL-2026-Manual-de-Clubes-POR.pdf#page=39>), [F193](<https://gol.conmebol.com/sudamericana/en/news/conmebol-sudamericana-2026-group-stage-draw-date-time-qualified-teams-pots-and-format>).

#### Caminhos nacionais que não podem ser reduzidos ao G4/G6/G7

| País | Cuidados de classificação |
|---|---|
| Brasil | Para Libertadores 2027: quatro da liga e campeão da Copa do Brasil nos grupos; quinto da liga e vice da copa na fase 2. Aplicar as regras de elegibilidade e redistribuição da CBF; seis melhores elegíveis remanescentes da liga vão à Sul-Americana. |
| Argentina | Campeões dos torneios nacionais, Copa Argentina e tabela anual; resolver duplicidade de campeão. Confirmar o boletim específico de 2027 antes de atribuir posições fixas. |
| Bolivia | Liga e copa da divisão distribuem as vagas; a referência 2026 reserva caminhos para campeão/vice da liga e campeão da copa. Validar ordenação final e sobreposições. |
| Chile | Libertadores 2027: campeão/vice da liga nos grupos; campeão da Copa da Liga na fase 2; terceiro da liga disputa outra vaga com campeão da Copa Chile. Perdedor segue para a Sul-Americana, com demais vagas pela liga. |
| Colômbia | Campeões semestrais e reclassificação distribuem Libertadores; Copa Colombia participa do caminho da Sul-Americana. Regras do Torneo de acesso são independentes. |
| Equador | Campeões/finalistas e acumulada, conforme reforma. Não transportar automaticamente a ordenação continental do formato anterior para o mata-mata 2027. |
| Paraguai | Campeões Apertura/Clausura nos grupos; acumulada e Copa Paraguay alimentam preliminares. Sobreposição exige sucessão na classificação. |
| Peru | Campeão/vice e posições/decisões da acumulada; confirmar a disputa específica que ordena as vagas preliminares. |
| Uruguai | Classificação anual e definição do campeonato afetam a ordem das quatro vagas; não usar apenas o vencedor do Intermedio. |
| Venezuela | Campeões/finalistas dos torneios curtos e tabela anual; a reforma 2027 requer sua própria ordem de redistribuição. |

Estas observações não completam os campos ainda pendentes da regra de sucessão. Eles precisam ser transcritos do regulamento nacional da edição, não inferidos apenas a partir da quota continental.

#### Formatos

**Libertadores:** três fases preliminares eliminatórias; quatro vencedores da fase 3 entram nos grupos e quatro perdedores migram à Sul-Americana. Grupos: oito de quatro, seis jogos por clube; dois avançam às oitavas e os terceiros seguem ao playoff da Sul-Americana. Mata-mata em ida e volta; final única. Não usar gol fora como desempate.

**Sul-Americana:** Argentina e Brasil entram diretamente nos grupos. Os quatro representantes de cada uma das outras oito associações jogam confrontos nacionais para produzir dois classificados por país. Com os quatro vindos da fase 3 da Libertadores, são 32 clubes em oito grupos de quatro. Campeões de grupo vão às oitavas; vices enfrentam os terceiros dos grupos da Libertadores em playoff. Mata-mata em ida e volta; final única.

**Mudança confirmada no calendário 2027:** a primeira fase da Sul-Americana passa a ida e volta. Não reutilizar automaticamente o jogo único de edições anteriores. O calendário confirma a mudança, mas não substitui o Manual de Clubes completo de 2027.

**Recopa:** campeão da Libertadores x campeão da Sul-Americana, em ida e volta. Configurar os critérios de desempate próprios da edição, sem copiar automaticamente os da final única.

Referências complementares: [F017](<https://stcbfsiteprdimgbrs.blob.core.windows.net/img-site/cdn/REC_Copa_do_Brasil_2026_66989a5426.pdf#page=9>), [F102](<https://www.anfp.cl/consejo-de-presidentes-aprueba-las-bases-de-la-liga-de-primera-liga-de-ascenso-y-el-formato-de-torneo-del-futbol-formativo/>), [F011](<https://fbf.com.bo/temporada-2026-de-la-division-profesional/>), [F169](<https://statics-maker.llt-services.com/apf/documents/2026/04/07/0762f514-4f06-4e63-9e7f-e7c12b84b6ef-95.pdf#page=5>), [F194](<https://www.afa.com.ar/es/posts/calendario-de-la-copa-libertadores-copa-sudamericana-y-recopa-2027>), [F193](<https://gol.conmebol.com/sudamericana/en/news/conmebol-sudamericana-2026-group-stage-draw-date-time-qualified-teams-pots-and-format>), [F195](<https://cdn.conmebol.com/wp-content/uploads/2025/12/CS-2026-Manual-de-Clubes-POR-Fev26.pdf#page=64>).

### 4.3. AFC — Champions League Elite, Champions League Two e Challenge League

#### Quotas-base publicadas para 2026/27

Cada célula usa **diretas + preliminares**. Exemplo: `3+2` são três entradas diretas e duas tentativas de classificação, não cinco vagas garantidas na fase principal. Esta é a alocação de 4/05/2026, anterior a algumas alterações por licenças e títulos.

| País | Região | Elite | Two | Challenge |
|---|---|---|---|---|
| Arábia Saudita | Oeste | 3+2 | 1+0 | 0+0 |
| Emirados Árabes Unidos | Oeste | 3+1 | 1+0 | 0+0 |
| Catar | Oeste | 3+0 | 1+0 | 0+0 |
| Irã | Oeste | 2+0 | 1+0 | 0+0 |
| Uzbequistão | Oeste | 1+1 | 1+0 | 0+0 |
| Iraque | Oeste | 1+0 | 1+0 | 0+0 |
| Jordânia | Oeste | 0+1 | 1+0 | 0+0 |
| Índia | Oeste | 0+0 | 1+1 | 0+0 |
| Kuwait | Oeste | 0+0 | 0+1 | 1+0 |
| Líbano | Oeste | 0+0 | 0+0 | 1+0 |
| Síria | Oeste | 0+0 | 0+0 | 0+1 |
| Japão | Leste | 3+2 | 1+0 | 0+0 |
| Coreia do Sul | Leste | 3+1 | 1+0 | 0+0 |
| Tailândia | Leste | 3+0 | 1+0 | 0+0 |
| China | Leste | 2+0 | 1+0 | 0+0 |
| Austrália | Leste | 1+1 | 1+0 | 0+0 |
| Indonésia | Leste | 0+0 | 0+1 | 0+1 |
| Filipinas | Leste | 0+0 | 0+1 | 0+1 |

Fonte da alocação: [F046](<https://assets.the-afc.com/downloads/tournament-regulations/AFC-Men%27s-Club-Competitions-2026-27-Slot-Allocation-4-May-2026.pdf#page=2>).

**Não confundir alocação com inscritos efetivos:** a lista posterior apresenta alterações como entradas da Índia nas preliminares da Two e caminhos do Kuwait modificados por títulos/rebalanceamento. O caso One Taguig também mostra que uma quota não garante inscrição sem elegibilidade. Guardar separadamente a quota-base, os ajustes e a lista final.

As vagas são preenchidas pelas prioridades domésticas e licenças da AFC, incluindo campeão da liga e copa conforme o país. Não dar todas ao topo de uma tabela de liga quando há uma vaga reservada à copa. Faltam, neste levantamento, algumas ordens nacionais de substituição por duplicidade; esses campos devem ser confirmados antes da implementação.

**Elite 2026/27:** usar o regulamento emendado: 32 clubes, 16 no Oeste e 16 no Leste. Cada um disputa oito jogos na fase de liga regional, quatro em casa e quatro fora. Oito de cada região avançam às oitavas, em ida e volta; quartas, semifinais e final em jogos únicos no estágio centralizado. Não usar a versão anterior com 24 participantes.

**Two:** 32 clubes em oito grupos de quatro, separados em quatro grupos por região; seis jogos, dois classificados por grupo; oitavas, quartas e semifinais em ida e volta e final única.

**Challenge:** 20 clubes em cinco grupos de quatro, em sedes concentradas. Oeste: três campeões de grupo e melhor vice; Leste: dois primeiros dos dois grupos. Oito classificados; quartas e semifinais em ida e volta, final única. Recebe também clubes eliminados em vias preliminares previstas da Two.

Campeões podem obter acesso ao nível superior conforme o regulamento; a via do vice da Challenge para preliminares da Two foi adicionada para 2026/27. Não implementar rebaixamento nacional de quatro clubes entre torneios AFC: são competições continentais com vias de classificação próprias.

Fontes de formatos e ajustes: [F196](<https://assets.the-afc.com/downloads/tournament-regulations/Amended-ACL-Elite-26-27-Competition-Regulations-Apr28upd.pdf#page=10>), [F197](<https://assets.the-afc.com/downloads/tournament-regulations/AFC-Champions-League-Two-2026-27-Competition-Regulations-Jun18upd.pdf#page=21>), [F198](<https://www.the-afc.com/en/club/afc_challenge_league.html/news/challengeleague-road-to-glory-paved>), [F199](<https://www.the-afc.com/en/more/afc_competitions.html/news/202627-line-ups-confirmed-for-afc-men%E2%80%99s-club-competitions>), [F200](<https://www.the-afc.com/en/about_afc/committees.html/news/afc-professional-football-committee-adopts-key-changes-to-elevate-asian-club-football>), [F045](<https://pff.org.ph/pff-and-lgpi-joint-statement-on-one-taguig-fcs-pfl-participation-and-removal-from-the-afc-challenge-league/>).

### 4.4. CAF — Champions League, Confederation Cup e Supercopa

#### Quotas de referência para as associações do cadastro

| Países | Champions League | Confederation Cup |
|---|---:|---:|
| Angola, Argélia, Egito, Costa do Marfim, Marrocos, Nigéria, África do Sul, Tunísia | 2 | 2 |
| Camarões, Gana, Senegal | 1 | 1 |

A regra de duas vagas depende de a associação estar entre as 12 habilitadas pelo ranking CAF. A relação utilizada acima foi corroborada por publicação secundária; confirmar a lista oficial específica de 2026/27 e atualizar por edição. Não transformar a tabela em direito permanente de cada país.

Na Champions, a via normal é campeão nacional e, nas associações habilitadas, vice. Na Confederation Cup, a copa nacional tem prioridade; nas associações com duas vagas há ainda o representante de liga elegível. Exceções por título, desistência e sobreposição seguem os regulamentos CAF.

**Ambas:** eliminatórias em ida e volta para chegar a 16 clubes; quatro grupos de quatro, seis jogos; dois por grupo às quartas; quartas, semifinais e final em ida e volta. Os regulamentos consultados ainda usam gol fora em determinados confrontos: não copiar a abolição da UEFA para a CAF.

**Confederation Cup 2026/27:** o desenho publicado tem duas fases preliminares até os 16 da fase de grupos; não adicionar a antiga repescagem de eliminados da Champions sem previsão na edição.

**Títulos e limite:** o campeão defensor não é automaticamente uma terceira vaga da associação; os regulamentos limitam a dois e preveem substituições dentro da quota. Supercopa CAF reúne os campeões das duas competições em jogo único.

Não foi confirmada nesta pesquisa uma terceira competição CAF anual equivalente à Conference para 2027. A African Football League de edição anterior não deve ser inventada como torneio anual recorrente sem publicação correspondente.

Fontes: [F201](<https://www.cafonline.com/media/5lcnnvja/caf-cl-regulations.pdf#page=10>), [F202](<https://www.cafonline.com/media/0cajd3ti/caf-cc-regulations.pdf#page=3>), [F203](<https://www.cafonline.com/caf-confederation-cup/news/explainer-draw-procedures-for-totalenergies-caf-confederation-cup-202627-preliminary-rounds/>), [F204](<https://african.football/caf-rejects-proposed-expansion-of-interclub-competitions/>), [F205](<https://www.cafonline.com/caf-champions-league/news/caf-interclub-group-stage-draw-to-be-held-in-cairo-on-28-october-2026/>).

### 4.5. Concacaf — Champions Cup e caminhos regionais

#### Champions Cup 2027: 27 participantes

| Via de entrada | Vagas |
|---|---:|
| Liga MX | 6 |
| MLS | 5 |
| US Open Cup | 1 |
| Canadian Premier League | 2 |
| Canadian Championship | 1 |
| Leagues Cup | 3 |
| Central American Cup | 6 |
| Caribbean Cup | 3 |
| **Total** | **27** |

Cinco campeões qualificados recebem entrada nas oitavas: MLS Cup, campeão mexicano prioritário pelo critério da edição, Leagues Cup, Central American Cup e Caribbean Cup. Os outros 22 disputam a primeira rodada. Eliminatórias em ida e volta até as semifinais; final única. Duplicidades entre vias exigem redistribuição própria, não simplesmente convocar outro clube aleatório.

**MLS não é sinônimo de Estados Unidos:** inclui clubes canadenses. Não atribuir todas as vagas MLS à federação dos EUA. O Canadá não consta entre os 96 países do cadastro, mas seus clubes e suas vias continentais criam uma dependência de dados.

#### Representação dos países jogáveis nas competições de acesso

| País | Caminho registrado |
|---|---|
| Estados Unidos | MLS e US Open Cup; classificados à Leagues Cup também podem obter vaga por ela |
| México | Seis vagas-base pela Liga MX, além das vagas conquistadas via Leagues Cup |
| Costa Rica | Quatro participantes na Central American Cup 2026 pesquisada |
| El Salvador | Três participantes na Central American Cup 2026 pesquisada |
| Panamá | Três participantes na Central American Cup 2026 pesquisada |
| Haiti | Um participante na Caribbean Cup 2026 pesquisada |

As quantidades das copas regionais podem variar com desempenho, elegibilidade e distribuição da edição. Não conceder seis vagas de Champions Cup a cada país centro-americano: são seis vagas totais produzidas pela competição regional.

**Central American Cup:** 20 clubes, quatro grupos de cinco. Quatro jogos por clube, dois em casa e dois fora; dois avançam por grupo. Quartas em diante em ida e volta. Os quatro semifinalistas vão à Champions Cup; os quatro derrotados nas quartas disputam duas vagas adicionais. O campeão entra diretamente nas oitavas da Champions Cup.

**Caribbean Cup:** dez clubes em dois grupos de cinco; dois por grupo às semifinais. Semifinais, disputa de terceiro e final definem três classificados à Champions Cup; campeão com bye nas oitavas. Preservar a participação dos países caribenhos que não estão no cadastro jogável.

**Caribbean Club Shield:** competição regional de acesso à Caribbean Cup, incluindo as vias dos finalistas conforme edição. Quantidade de participantes e grupos não são constantes; falta consolidar o regulamento da edição utilizada.

**Leagues Cup 2026:** 36 clubes, 18 de cada liga. Primeira fase com três jogos por clube, sempre MLS x Liga MX; classificações separadas por liga; quatro de cada lado avançam às quartas. Depois semifinais, terceiro lugar e final. Três melhores obtêm vaga na Champions Cup. Não usar o antigo formato de grupos de três como se fosse o vigente.

A Concacaf não possui uma segunda divisão continental única equivalente à Sul-Americana: suas copas regionais são parte do caminho à Champions Cup e precisam existir no jogo.

Fontes: [F206](<https://www.concacaf.com/competitions/champions-cup/news/key-dates-and-draw-procedures-for-2027-concacaf-champions-cup-confirmed>), [F207](<https://www.concacaf.com/news/key-details-and-qualified-teams-for-2026-central-american-cup>), [F208](<https://www.concacaf.com/news/2026-central-american-cup-participating-clubs-and-draw-pots-confirmed>), [F209](<https://www.concacaf.com/competitions/caribbean-cup/news/2026-caribbean-cup-participating-clubs-and-draw-pots-confirmed>), [F210](<https://www.concacaf.com/competitions/caribbean-cup/news/qualified-teams-confirmed-for-2026-caribbean-cup>), [F211](<https://images.concacaf.com/image/private/fl_attachment/prd/wf15kn2kn2rza9tdiywn.pdf#page=6>), [F212](<https://www.leaguescup.com/news/leagues-cup-2026-set-to-be-played-august-4-september-6-participating-clubs-announced>).

### 4.6. OFC — Pro League e Champions League

**OFC Pro League 2027:** oito clubes; fase de liga em circuitos e fase final. A edição 2027 tem novo mata-mata envolvendo os oito: playoffs, quartas, semifinais e final. Os melhores colocados entram em etapas posteriores. O chaveamento detalhado deve seguir o regulamento e o calendário 2027, não o antigo split de líderes e desafiantes de 2026.

Os dois representantes neozelandeses e o representante australiano são participantes da competição profissional por sua admissão própria; não são três vagas automaticamente entregues aos melhores da National League ou A-League. A participação australiana na OFC Pro League não desloca a Austrália da AFC para a OFC em suas outras competições.

**Elegibilidade FIFA:** o regulamento da Pro League distingue clubes de territórios OFC; um participante australiano campeão não deve automaticamente consumir a vaga OFC para torneios FIFA. Aplicar a sucessão prevista entre elegíveis.

**OFC Champions League tradicional:** continua separadamente. Referência 2026: oito na fase principal, dois grupos de quatro; dois por grupo avançam a semifinais e final únicas. As vias de entrada incluem playoffs nacionais e classificatória entre associações elegíveis. A Nova Zelândia disputa uma vaga principal por sua via nacional; não são automaticamente dois clubes neozelandeses na fase principal.

A edição 2027 está prevista para Fiji, de 29/08 a 11/09, e sua qualificatória para Tonga, de 06 a 12/02. A continuidade foi confirmada; concluir o regulamento 2027 para não atribuir indevidamente à Champions tradicional a vaga mundial agora ligada à competição profissional.

Não foi identificada uma “Conference da Oceania” anual separada. A presença de Pro League, Champions League e qualificatória precisa ser representada com seus nomes e caminhos reais, sem inventar equivalência hierárquica.

Fontes: [F213](<https://www.oceaniafootball.com/match-schedule-announced-for-2027-ofc-pro-league/>), [F214](<https://www.oceaniafootball.com/cms/wp-content/uploads/2026/10/OFC-Pro-League-Competition-Regulations-ENG.pdf#page=24>), [F215](<https://www.oceaniafootball.com/ofc-mens-champions-league-2026-tournament-preview/>), [F216](<https://www.oceaniafootball.com/hosts-confirmed-for-2027-ofc-competitions/>).

### 4.7. Competições intercontinentais FIFA

**Copa Intercontinental anual:** seis representantes dos campeões continentais elegíveis; cinco confrontos em etapas com entradas diferentes, incluindo o campeão UEFA diretamente na final. O caminho das Américas encontra o vencedor do caminho África–Ásia–Oceania antes da decisão. Não é uma fase de grupos de seis.

**Mundial de Clubes quadrienal:** competição distinta. O modelo de 32 clubes usa oito grupos de quatro e mata-mata desde as oitavas. O ciclo seguinte é 2029. Títulos continentais do período têm efeito na classificação, mas a matriz completa de vagas, ranking, limites e país-sede de 2029 deve ser confirmada em seu regulamento; não copiar a lista de 2025 como participantes fixos.

Os títulos e rankings são atualizados pela simulação. No encerramento de cada temporada, registrar o direito conquistado para a edição futura, sem substituir o vencedor simulado pelo vencedor histórico real.

Fontes: [F217](<https://www.fifa.com/fr/tournaments/mens/intercontinentalcup/2026/articles/tout-savoir-coupe-intercontinentale-2026-dates-villes-hotes-format>), [F218](<https://www.cafonline.com/news/explainer-what-mamelodi-sundowns-face-in-the-fifa-intercontinental-cup/>), [F219](<https://inside.fifa.com/tournament-organisation/commercial/news/fifa-club-world-cup-2025-tm-and-2029-media-rights-tender-launched>), [F220](<https://www.fifa.com/en/tournaments/mens/fifa-club-world-cup/articles/mamelodi-sundowns-pyramids-qualify-2025-club-2029>).

## 5. Dependências que impedem tratar este MD como configuração executável completa

### 5.1. Fronteira abaixo da última divisão jogável

Várias ligas do JSON terminam num nível que, na realidade, recebe clubes de divisões inferiores. A existência de clubes externos persistentes e seu papel na fronteira já foram aprovados, inclusive a possibilidade de retorno após rebaixamento para fora da pirâmide jogável. Isso é uma política definida; ainda é necessário pesquisar/cadastrar a população externa, quantidades, identidades, movimento e continuidade.

**Decisão aprovada:** manter participantes externos não selecionáveis, com identidade e histórico persistentes. Não criar países jogáveis extras, apagar o clube rebaixado, duplicar identidade ou libertar automaticamente seus atletas. O fechamento de temporada depende da execução dos dados e regras correspondentes, não de nova aprovação dessa política.

### 5.2. Países não jogáveis que participam dos continentais

As competições reais envolvem associações fora dos 96 países. Isso afeta especialmente CAF, AFC, Concacaf e OFC, mas também UEFA. São necessárias equipes participantes externas ou uma adaptação explícita de formato. Não substituir países ausentes por vagas extras para Brasil, México, Nova Zelândia ou outro país cadastrado sem autorização.

**Decisão aprovada:** associações externas podem fornecer clubes participantes sem ampliar a lista de países selecionáveis. Quantidade, identidade, elegibilidade e edição de destino são pesquisa/cadastro da task de dados própria.

### 5.3. Transições, composição e períodos

| Caso | Pendência concreta |
|---|---|
| Coreia do Sul | Elite 2027 anunciada com 14; cadastro contém 12 |
| Irã | Reconciliação de 18 clubes na elite do JSON e fontes da edição |
| Síria | Cadastro 14/37 versus reforma e referências de 16/40 |
| Índia | Composição e exceções administrativas; confirmar o sistema efetivo de acesso |
| Kuwait | Segunda divisão tem sete no JSON; publicação de composição consultada cita seis |
| Moldávia | Regulamento original trabalha com 12 na Liga 1; cadastro tem 11 e houve alteração por desistência |
| Irlanda | Licenças 2027 confirmam 12/8; regras anteriores 10/10 não servem integralmente |
| Croácia | Segunda com 16 exige regulamento da expansão; calendário antigo de 12 é incompatível |
| Brasil, Sérvia, Bulgária, Egito e China | Transições não podem ser repetidas indefinidamente como regra anual estável |
| Estados Unidos | Separar Sprint 2027 da temporada cruzada iniciada depois |
| Japão | Separar torneio transitório de 2026 da temporada normal 2026/27 |
| Nova Zelândia | Novo formato 2027 confirmado; faltam quota final de acesso/queda e desenho das finais na documentação recuperada |

### 5.4. Regras que ainda precisam de detalhe por competição

Cada item `PENDENTE` nas tabelas nacionais é uma lacuna de pesquisa ou configuração da edição, não uma pergunta funcional quando coberta pelas decisões aprovadas. A configuração executável exige dados de desempates, jogos por confronto, mando, prorrogação/pênaltis, arredondamento, elegibilidade, redistribuição de vagas e transições estáveis. Em ligas fechadas, a política 4/4 e sua seleção geral estão aprovadas; pesquisa ainda identifica qual formato/fonte se aplica a cada edição.

O levantamento continental inclui as competições secundárias existentes e as vias regionais. Ainda faltam algumas ordens nacionais de indicação, a transcrição completa das fases de entrada UEFA e a matriz de reequilíbrio/participantes externos. Não aprovar uma task de “regulamentos concluídos” apenas porque os 96 países aparecem nesta lista.

## 6. Orientações para as tarefas de dados e de construção

Este documento deve ser entregue junto ao pacote oficial. O executor deve ler AGENTS.md, escopo, tarefas e dependências; executar apenas a task autorizada. Este material não troca automaticamente o status de nenhuma task.

### Dados mínimos de uma edição

| Campo | Finalidade |
|---|---|
| `competicao_id`, `pais_id`, `nivel`, `grupo_id` | Distinguir divisão de grupo paralelo |
| `edicao`, `inicio`, `fim`, `edicao_sucessora` | Separar ano civil e temporada cruzada |
| `status_pesquisa`, `fontes`, `data_consulta` | Distinguir confirmado, referência anterior, condicional e pendente |
| `regra_real`, `regra_futebas`, `origem_da_decisao` | Preservar a adaptação aprovada sem alegar que é regra real |
| `fases`, `turnos`, `participantes_por_fase` | Gerar o calendário correto |
| `carregamento_pontos`, `bonus`, `arredondamento` | Modelar splits, médias e bônus |
| `desempates`, `confrontos`, `mandos` | Ordenar clubes e resolver eliminatórias |
| `acesso_direto`, `acesso_playoff`, `queda_direta`, `queda_playoff` | Registrar caminhos, não apenas números totais |
| `origem_vaga`, `destino_vaga`, `fase_entrada`, `edicao_destino` | Qualificação internacional verificável |
| `restricoes_reservas`, `licenca`, `substituicao_vaga` | Impedir participantes inelegíveis ou duplicados |
| `transicao`, `condicao_ativacao`, `regra_posterior` | Não eternizar expansões e exceções |
| `fronteira_inferior`, `participantes_externos` | Fechar a pirâmide e as competições continentais |

### Verificações necessárias antes de liberar o encerramento de temporada

1. Cada registro do JSON está associado a exatamente uma divisão/grupo da edição.
2. Clubes que sobem equivalem às vagas abertas no destino, descontadas expansões/reduções explícitas.
3. Ligas fechadas aplicam quatro trocas por interface, sem duplicar por grupo ou semestre.
4. Grupos paralelos somam a quota correta: Serie C italiana, Primera Federación espanhola e National League North/South não multiplicam acessos indevidamente.
5. O mesmo clube não é simultaneamente promovido, rebaixado ou classificado duas vezes pela mesma via.
6. Todas as fases recebem a quantidade prevista de participantes; byes e migrações estão contabilizados.
7. O campeão da copa que já tem vaga superior aciona a regra de sucessão correta da associação.
8. Vagas conquistadas em uma temporada são destinadas à edição continental correta.
9. O mundo consegue executar pelo menos três viradas anuais consecutivas, incluindo uma transição e a regra estável posterior.
10. Cada campo pendente é resolvido por pesquisa ou adaptação expressamente aprovada; não por valor padrão silencioso.

## 7. Resultado da conferência deste documento

O gerador confrontou os nomes e a quantidade de registros com o JSON original. As fontes foram vinculadas aos itens e as divergências identificadas ficaram visíveis. Isso valida a cobertura documental; não certifica que os regulamentos pendentes tenham sido confirmados nem substitui a revisão de implementação.

- Países documentados: **96 / 96**.
- Registros de divisão/grupo documentados: **200 / 200**.
- Países vinculados a uma seção continental: **96 / 96**.
- Clubes contados no cadastro: **3326**.
- JSON de origem preservado; SHA-256: `1c78e1b3ca46fcb94a175394139b8bbc16d4e8f1b8f967536df7f27a8beb69d7`.
- Regra 4/4 para ligas fechadas: **aprovada pelo usuário e incorporada**.
- Seleção 4/4 por formato e política de participantes externos: **aprovadas em 07/12/2026**; identificação, fontes, quantidades e regulamentos por edição continuam sob pesquisa/cadastro e implementação.

## 8. Índice de fontes

As referências abaixo foram recuperadas na pesquisa. A identificação da edição e os limites de uso estão nas seções correspondentes; uma notícia de calendário não substitui um regulamento integral. Links de documentos podem incluir a página recuperada.

- **F001:** <https://fshf.org/sq/kategoria-e-pare-2026-2027-nis-te-shtunen-risia-e-edicionit-te-ri-premton-me-shume-emocione-gare/>

- **F002:** <https://rtsh.al/komiteti-ekzekutiv-i-fshf-se-miraton-ndryshimin-e-formatit-te-kampionatit-abissnet-superiore/>

- **F003:** <https://www.bundesliga.com/en/faq/what-are-the-rules-and-regulations-of-soccer/how-does-promotion-and-relegation-work-in-the-bundesliga-10645>

- **F004:** <https://www.bundesliga.com/en/bundesliga/news/how-does-promotion-and-relegation-work-in-the-bundesliga-10645>

- **F005:** <https://sportaran.com/en/post/utverzhden-novyj-reglament-armyanskoj-premer-ligi-202627-chto-izmenitsya-v-sezone/>

- **F006:** <https://cdn.bundesliga.at/downloads/2026-10-08/BL2-Spielbetriebsrichtlinien_ab%2001072026.pdf#page=3>

- **F007:** <https://operativmm.az/en/premyer-liqa>

- **F008:** <https://www.proleague.be/nieuws/challenger-pro-league-heeft-nieuw-format-zonder-quota-voor-u23>

- **F009:** <https://nashaniva.com/en/409790>

- **F010:** <https://www.rsssf.org/tablesw/witr2026.html>

- **F011:** <https://fbf.com.bo/temporada-2026-de-la-division-profesional/>

- **F012:** <https://www.nsfbih.ba/vijesti/13812/prva-liga-federacije-bih-od-sezone-20262027-sa-16-klubova>

- **F013:** <https://www.cbf.com.br/futebol-brasileiro/noticias/campeonato-brasileiro/a/cbf-oficializa-calendario-do-futebol-profissional-masculino-de-2027>

- **F014:** <https://www.cbf.com.br/futebol-brasileiro/noticias/selecao-masculina/comunicado-1/brasileirao-serie-b-comeca-com-novo-formato>

- **F015:** <https://www.cbf.com.br/futebol-brasileiro/noticias/campeonato-brasileiro-serie-c/a/titulo-do-maringa-encerra-ultima-serie-c-com-20-clubes>

- **F016:** <https://www.cbf.com.br/futebol-brasileiro/noticias/undefined/fortaleza-x-crb/cbf-publica-documentos-tecnicos-da-nova-serie-d>

- **F017:** <https://stcbfsiteprdimgbrs.blob.core.windows.net/img-site/cdn/REC_Copa_do_Brasil_2026_66989a5426.pdf#page=9>

- **F018:** <https://bfunion.bg/uploads/2026-06-24/naredba-za-parvenstavata-26-27.pdf#page=6>

- **F019:** <https://www.zerozero.pt/edicao/segundona-angolana-2026-27/224513>

- **F020:** <https://ligaunitelgirabola.com/news/comunicado-oficial-001-dce-ancaf-2026>

- **F021:** <https://www.lwf-eltarf.dz/files/document/circular-83_6aa147fe640e3.pdf#page=1>

- **F022:** <https://assets1.afa.com.ar/2026/Lau/Boletin-Especial-6823---Reglamento-del-Campeonato-de-Primera-Nacional-2026.pdf#page=1>

- **F023:** <https://www.ascensodelinterior.com.ar/noticias/35815/el-reglamento-oficial-del-torneo-federal-a-2026>

- **F024:** <https://www.ascensodelinterior.com.ar/noticias/35815/reglamento-oficial-del-torneo-federal-a-2026/>

- **F025:** <https://footballaustralia.com.au/news/australian-championship-groups-confirmed-2026?page=5>

- **F026:** <https://footballaustralia.com.au/news/thursday-night-free-air-coverage-headlines-australian-championship-2026?page=835>

- **F027:** <https://footballaustralia.com.au/news/penalty-shootout-bonus-point-model-2026-australian-championship?page=867>

- **F028:** <https://www.sbs.com.au/sport/how-to-watch-australian-championship>

- **F029:** <https://fecafoot-officiel.com/wp-content/uploads/2026/09/REGLEMENT-DU-CHAMPIONNAT-PROFESSIONNEL_MTN-ELITE-ONE_SAISON-2026-2027.pdf#page=6>

- **F030:** <https://fecafoot-officiel.com/wp-content/uploads/2026/09/REGLEMENT-DU-CHAMPIONNAT-PROFESSIONNEL_MTN-ELITE-TWO_SAISON-2026-2027.pdf#page=6>

- **F031:** <https://www.qsl.qa/en/news/qatar-stars-league-announces-qsl-2-league-schedule-2026-2027-season>

- **F032:** <https://www.qfa.qa/en/competition/league/second-division-league?tab=ranking>

- **F033:** <https://www.ehangzhou.gov.cn/2026-11/30/c_299834.htm>

- **F034:** <https://costaricacdn.b-cdn.net/wp-content/uploads/2025/07/Reglamento-de-Competicion-Temporada-2025-2026-.pdf#page=85>

- **F035:** <https://www.nacion.com/puro-deporte/asi-se-decide-el-descenso-en-la-primera-division/L3N2P2FM4BDSXFOOKFKRZEUTW4/story/>

- **F036:** <https://www.nacion.com/puro-deporte/futbol/como-se-jugara-la-primera-division-con-10-o-12/YTJPN6WA7BGAXCQLORX5USBL6M/story/>

- **F037:** <https://english.ahram.org.eg/UI/Front/NewsContent/6/51/574993/Sports/Egyptian-Football/Egyptian-Premier-League-set-for-new-season-with-fr.aspx>

- **F038:** <https://english.ahram.org.eg/UI/Front/Inner.aspx?NewsContentID=573720>

- **F039:** <https://efa.eg/media/stceqnil/%D8%B4%D8%B1%D9%88%D8%B7-%D8%A7%D9%84%D8%AF%D9%88%D8%B1%D9%8A-%D8%A7%D9%84%D8%B9%D8%A7%D9%85-%D8%A7%D9%84%D9%82%D8%B3%D9%85-%D8%A7%D9%84%D8%AB%D8%A7%D9%86%D9%8A-%D8%A7-%D9%85%D9%88%D8%B3%D9%85-2025-2026.pdf#page=2>

- **F040:** <https://uae-proleague-web.s3.eu-central-1.amazonaws.com/uploads/Extras/regulations/2627/ADNOC%20Pro%20League%202026-2027-English.pdf#page=32>

- **F041:** <https://www.mlssoccer.com/news/2027-mls-sprint-season-schedule-unveiled>

- **F042:** <https://www.mlssoccer.com/news/mls-announces-new-competition-format-for-the-2027-28-mls-season>

- **F043:** <https://www.uslsoccer.com/news_article/show/1351433>

- **F044:** <https://pff.org.ph/table/philppines-football-league-team-standings/>

- **F045:** <https://pff.org.ph/pff-and-lgpi-joint-statement-on-one-taguig-fcs-pfl-participation-and-removal-from-the-afc-challenge-league/>

- **F046:** <https://assets.the-afc.com/downloads/tournament-regulations/AFC-Men%27s-Club-Competitions-2026-27-Slot-Allocation-4-May-2026.pdf#page=2>

- **F047:** <https://faw.cymru/cymru-leagues/news/jd-cymru-premier-format-confirmed-for-2026-27/>

- **F048:** <https://faw.cymru/cymru-leagues/news/the-new-structure-how-the-novira-cymru-premier-will-work/>

- **F049:** <https://d3ltsdzld9nilp.cloudfront.net/20260810160451/Mens-Pyramid-Regulations-26-27-.pdf#page=4>

- **F050:** <https://ghanafa.org/eighteen-clubs-confirmed-for-2026-27-ghana-premier-league-season>

- **F051:** <https://www.ghanafa.org/division-one/division-one-profile>

- **F052:** <https://www.indiansuperleague.com/standings/leagues-table-regulations>

- **F053:** <https://www.the-aiff.com/article/indian-football-league-2026-27-to-begin-on-october-30>

- **F054:** <https://test.uniindia.com/isl-2026-27-season-to-begin-on-october-10-aiff-confirms/sports/news/3965383.html>

- **F055:** <https://www.antaranews.com/berita/5613752/ileague-pastikan-format-kompetisi-championship-musim-depan-masih-sama>

- **F056:** <https://sport.detik.com/sepakbola/liga-indonesia/d-8633240/championship-2026-27-dibuka-psis-vs-psps-format-tak-banyak-perubahan>

- **F057:** <https://www.thefa.com/news/2026/may/14/nls-club-allocations-2026-27>

- **F058:** <https://leagueday.app/football/national-league/2027/playoffs>

- **F059:** <https://www.persianleague.com/iranian-leagues>

- **F060:** <https://iraqstarsleague.com/storage/regulations/0nngI290heLGZNTMOGwYOcBQkBrjanVDtrYglLq9.pdf#page=43>

- **F061:** <https://www.figc.it/exportToPdf?path=%2Ffederazione%2Fnorme%2Fnorme-organizzative-interne#page=83>

- **F062:** <https://www.legab.it/news/regolamento-e-accoppiamenti-playoff-e-playout>

- **F063:** <https://www.jleague.jp/en/outline/j1/>

- **F064:** <https://www.jleague.jp/en/outline/j2/>

- **F065:** <https://www.jfa.jo/images/rules/686711879fb3c.pdf#page=25>

- **F066:** <https://org.petra.gov.jo/Include/InnerPage.jsp?ID=89048&lang=en&name=en_news>

- **F067:** <https://kuwaittimes.com/article/48641/sports/football/zain-league-kicks-off-for-its-65th-season/>

- **F068:** <https://kuwaittimes.com/article/48517/sports/football/sulaibikhat-sahel-promoted-to-zain-premier-league/>

- **F069:** <https://ninjascore.com/league/premier-league-22>

- **F070:** <https://en.wikipedia.org/wiki/2026%E2%80%9327_Lebanese_Premier_League>

- **F071:** <https://1lyga.lt/wp-content/uploads/2026/02/2026-Pirmos-lygos-varzybu-nuostatai.pdf#page=9>

- **F072:** <https://sc.bns.lt/view/item/535217>

- **F073:** <https://sport.beninwebtv.com/ligue-2-ivoirienne-la-lfp-devoile-la-composition-des-poules-de-la-saison-2026-2027/>

- **F074:** <https://media.frmf.ma/uploads/2025/09/RA%C2%A8glement-des-competitions-de-la-FRMF-2025.pdf#page=29>

- **F075:** <https://thenff.com/communique-issued-at-the-end-of-the-16th-annual-general-meeting-of-the-nigeria-national-league-nnl-held-on-tuesday-16th-september-2025-at-5th-chukker-resort-limited-maraban-jos-kaduna-state/>

- **F076:** <https://newstap.com.ng/28916-2/>

- **F077:** <https://www.spl.com.sa/en/news/rsl-schedule-2026-27>

- **F078:** <https://osmeusresultados.com/futebol/arabia-saudita/saudi-first-division-league/>

- **F079:** <https://aps.sn/la-fsf-fixe-le-demarrage-de-la-saison-de-football-pour-le-30-septembre/>

- **F080:** <https://fss.rs/wp-content/uploads/2019/07/Odluka-o-planu-reorganizacije-sistema-takmicenja-FSS.pdf#page=2>

- **F081:** <https://en.wikipedia.org/wiki/2026%E2%80%9327_Syrian_First_Division>

- **F082:** <https://en.wikipedia.org/wiki/Syrian_First_Division>

- **F083:** <https://www.svenskfotboll.se/nyheter/serier/2026/11/superettans-slutomgang>

- **F084:** <https://sfl.ch/articles/la-sfl-presente-le-plan-des-dates-pour-la-saison-202627>

- **F085:** <https://sfl.ch/la-swiss-football-league>

- **F086:** <https://assets-eu-01.kc-usercontent.com/3668e732-8a21-0181-1c69-be073a63937a/3270e23b-a31e-4a4f-9762-4709423eb185/SFL_R%C3%A8glement_Comp%C3%A9tition_01-07-2026.pdf#page=7>

- **F087:** <https://psl.co.za/content/125534>

- **F088:** <https://www.kleague.com/news_view.do?category=notice&orderBy=seq&page=2&seq=94022&viewOption=album>

- **F089:** <https://en.yna.co.kr/view/AEN20251201011000315>

- **F090:** <https://soccer-tainment.com/competition/thailand-league-1/2026-2027>

- **F091:** <https://liquipedia.net/lab/Football/FAT/Thai_League_1/2026-27>

- **F092:** <https://www.ftf.org.tn/fr/wp-content/uploads/2025/08/REGLEMENTS-GENERAUX-Juillet2025-1.pdf#page=62>

- **F093:** <https://newikis.com/fr/Championnat_de_Tunisie_de_football_de_deuxi%C3%A8me_division_2026-2027>

- **F094:** <https://www.tff.org/Resources/TFF/Documents/STATULER/2026-2027/2026-2027-sezonu-super-lig-musabakalari-statusu.pdf#page=1>

- **F095:** <https://www.tff.org/Resources/TFF/Documents/STATULER/2026-2027/2026-2027-sezonu-tff-1-lig-musabakalari-statusu.pdf#page=2>

- **F096:** <https://www.pfl.ua/upload/docs/2025/688358c6efa21_Reglament_2025-26.pdf#page=32>

- **F097:** <https://matchchance.com/en/league/106-persha-liga>

- **F098:** <https://prosport.uz/en/news/94458/the-uzbekistan-super-league-season-has-concluded-neftchi-is-the-champion-with-pakhtakor-and-navbahor-among-the-medalists-31620-en>

- **F099:** <https://eurasia.football/en/news-en/sylvanus-nimely-keeps-kokand-1912-in-uzbekistans-top-flight/>

- **F100:** <https://kffleague.kz/storage/qfl-files/document/d2684109-889e-456f-a015-ded4c1fe4c75.pdf#page=7>

- **F101:** <https://kff.kz/en/news/28174>

- **F102:** <https://www.anfp.cl/consejo-de-presidentes-aprueba-las-bases-de-la-liga-de-primera-liga-de-ascenso-y-el-formato-de-torneo-del-futbol-formativo/>

- **F103:** <https://soccer-tainment.com/competition/cyprus-first-division/2026-2027>

- **F104:** <https://newikis.com/en/Cypriot_Second_Division>

- **F105:** <https://dimayor.com.co/wp-content/plugins/pdf-viewer/stable/web/viewer.html?file=https%3A%2F%2Fdimayor.com.co%2Fwp-content%2Fuploads%2F2026%2F04%2FREGLAMENTO-LIGA-2026-V0.pdf>

- **F106:** <https://hns.family/files/documents/32073/Glasnik_48-2025.pdf#page=2>

- **F107:** <https://www.hnl.hr/supersport-hnl/o-natjecanju/>

- **F108:** <https://divisionsforeningen.dk/love-og-regler>

- **F109:** <https://superligaenstillinger.dk/stillinger>

- **F110:** <https://web.indes.gob.sv/?p=141579>

- **F111:** <https://studiofutbol.com.ec/2026/09/29/confirmado-el-formato-de-la-ligapro-serie-a-2027-copa-de-la-liga/>

- **F112:** <https://cronica.com.ec/2026/10/01/ligapro-cambia-su-formato-para-2027-y-abre-el-debate-entre-aficionados/>

- **F113:** <https://ftp.ecuagol.com/public/index.php/noticias/ligapro/serie-b-no-se-mueve-nueve-clubes-votaron-por-mantener-el-formato-para-2027/226043/>

- **F114:** <https://spfl.co.uk/admin/filemanager/images/shares/pdfs/SPFL%20Rules%20and%20Regulations%2026-Jul-23%20%28MASTER%20COPY%29%20%282%29.pdf#page=32>

- **F115:** <https://spfl.co.uk/news/key-dates-for-202627>

- **F116:** <https://7sport.sk/futbal/2-liga-futbal/>

- **F117:** <https://www.nzs.si/sites/default/files/media/document/17-26_Sestava%20%C4%8Dlanskih%20lig%20v%20TL2627.pdf#page=1>

- **F118:** <https://www.nzs.si/podrocja/novinarji/novice/io-nzs-potrdil-sestavo-clanskih-lig-za-sezono-202627-377793>

- **F119:** <https://rfef.es/sites/default/files/2026-05/1._CNL_Primera_Federacion_-_20260526.pdf#page=8>

- **F120:** <https://jalgpall.ee/ejl/dokumendid>

- **F121:** <https://www.veikkausliiga.com/veikkausliiga/sarjajarjestelma>

- **F122:** <https://www.veikkausliiga.com/uutiset/2026/01/08/ykkosliigan-otteluohjelma-kaudelle-2026-julkaistu>

- **F123:** <https://media.fff.fr/uploads/documents/textes-votes-a-l-ag-fff-du-06.06.2026.pdf#page=142>

- **F124:** <https://www.fff.fr/11-les-reglements/390-les-reglements-des-competitions-nationales.html>

- **F125:** <https://erovnuliliga.ge/ge/tables?league=2>

- **F126:** <https://www.sl2.gr/eidiseis/apofaseis-dioikitikoy-symboylioy-super-league-2-02072026>

- **F127:** <https://www.ertsports.gr/podosfairo/super-league-2/xoris-playoffs-kai-playouts-i-nea-sezon-sti-super-league-2-anevainoun-dyo-ypovivazontai-tesseris-omades/>

- **F128:** <https://www.haitilibre.com/docs/Championnat-LHF-calendrier-ouverture-Groupe-A-2026-2027.pdf#page=1>

- **F129:** <https://www.icihaiti.com/article-48848-icihaiti-championnat-d1-la-serie-d-ouverture-commence-calendrier-jour-1.html>

- **F130:** <https://www.knvb.nl/node/15047>

- **F131:** <https://szovetseg.mlsz.hu/hir/low-zsolt-arra-torekedtunk-hogy-a-leheto-legjobb-megoldas-szulessen>

- **F132:** <https://dokumentumtar.mlsz.hu/file/dokumentumtar/4746/file/2026-2027--evi-nb-ii--ferfi-felnott-nagypalyas-versenykiiras-2026-04-14.pdf#page=6>

- **F133:** <https://www.fsf.fo/fsf/logir-og-reglur-2/kappingarreglur/kappingarreglugerdin/>

- **F134:** <https://www.fai.ie/latest/2027-league-ireland-club-licensing/>

- **F135:** <https://www.leagueofireland.ie/news/2027-league-ireland-key-dates/>

- **F136:** <https://www.leagueofireland.ie/news/explained-sse-airtricity-mens-first-division-play-offs/>

- **F137:** <https://www.nifootballleague.com/news/2026/may/championship-format-confirmed-for-202627-season/>

- **F138:** <https://www.nifootballleague.com/news/2026/june/back-for-the-boyle-sports-premiership/>

- **F139:** <https://www.ksi.is/oll-mot/mot?id=7025545>

- **F140:** <https://www.skorid.is/deildir/lengjudeild-karla>

- **F141:** <https://soccer-tainment.com/competition/israel-ligat-ha%27al/2026-2027>

- **F142:** <https://footballty.com/tournament/israel-liga-leumit/>

- **F143:** <https://www.ffk-ks.com/en/liga-e-pare/>

- **F144:** <https://soccer-tainment.com/competition/football-superleague-of-kosovo/2026-2027>

- **F145:** <https://osmeusresultados.com/futebol/kosovo/liga-e-pare/>

- **F146:** <https://lff.lv/sacensibas/viriesi/parspeles/>

- **F147:** <https://infos.rtl.lu/sport/local/wiltz-promu-mamer-relegue-apres-les-tirs-au-but-1047685760>

- **F148:** <https://www.ventremousleague.fr/index.php?id=29&page=fiche_ligue&saison=2027>

- **F149:** <https://app.flf.lu/bio/getPDF/319#page=50>

- **F150:** <https://macedonianfootball.com/2-mfl-season-26-27-schedule-made/>

- **F151:** <https://sporteden.com/da-DK/football/league/292/first-league>

- **F152:** <https://cms.mfa.com.mt/media/11981/7-section-vii-rules-governing-competitions.pdf#page=7>

- **F153:** <https://www.mfa.com.mt/news/competitions/draws-held-ahead-of-202627-domestic-league-season/?language=en>

- **F154:** <https://www.maltapremierleague.mt/history>

- **F155:** <https://www.elfinanciero.com.mx/deportes/2026/07/15/oficial-liga-mx-se-queda-sin-ascenso-ni-descenso-a-partir-de-esta-temporada/>

- **F156:** <https://www.fmf.md/cdn/docs/Regulamentul%20Campionatului%20RM%20la%20fotbal%202026-2027%20%28ComEx%2019.06.2026%29%20.pdf#page=8>

- **F157:** <https://www.fmf.md/noutate/19217/comitetul-executiv-din-22-octombrie?lang=en>

- **F158:** <https://fscg.me/files/documents/6676/Propozicije%20Druge%20lige%20-%2025-26.pdf#page=14>

- **F159:** <https://fscg.me/propisi-i-dokumenti/propozicije/>

- **F160:** <https://onlinekladionice.me/druga-crnogorska-liga/>

- **F161:** <https://www.fotball.no/tema/nff-nyheter/2026/slik-spilles-kvalifiseringskampene/>

- **F162:** <https://www.nzfootball.co.nz/newsarticle/168426?newsfeedId=569425>

- **F163:** <https://www.nzfootball.co.nz/newsarticle/168440?newsfeedId=1275622>

- **F164:** <https://lpf.com.pa/wp-content/uploads/2026/01/Reglamento-de-Competencias-Enero-2026-v2.pdf#page=86>

- **F165:** <https://lpf.com.pa/wp-content/uploads/2024/12/Reglamento-de-Competencias-Enero-2025.pdf#page=87>

- **F166:** <https://www.apf.org.py/torneo-clausura>

- **F167:** <https://www.apf.org.py/intermedia->

- **F168:** <https://www.apf.org.py/noticias/arbitros-para-el-inicio-de-la-division-intermedia-2026>

- **F169:** <https://statics-maker.llt-services.com/apf/documents/2026/04/07/0762f514-4f06-4e63-9e7f-e7c12b84b6ef-95.pdf#page=5>

- **F170:** <https://fpf.org.pe/home/documentos/?ano_documentos=0&categoria=1740&gerencia_documentos=0>

- **F171:** <https://fpf.org.pe/wp-content/uploads/2026/06/Reglamento-Liga2-2026-3.pdf#page=21>

- **F172:** <https://liga2.pe/liga2-caliente-2026-equipos-fechas-formato-y-todo-lo-que-necesitas-saber-sobre-la-lucha-ascenso-y-la-permanencia/>

- **F173:** <https://scoretransfer.com/guides/ekstraklasa-format>

- **F174:** <https://www.ligaportugal.pt/news/28154/definido-o-emparelhamento-dos-playoffs-202627>

- **F175:** <https://www.edgepedia.org/2026-27-czech-national-football-league>

- **F176:** <https://stadiro.com/leagues/czech-republic/chnl/>

- **F177:** <https://www.fotbal.cz/facr/document/download/165577#page=18>

- **F178:** <https://superscore.live/ro-RO/blog/regulament-clasament-liga-2-romania>

- **F179:** <https://auf.org.uy/se-sorteo-el-fixture-de-la-segunda-division-profesional-2026/>

- **F180:** <https://www.montevideo.com.uy/Deportes/AUF-se-decidio-no-modificar-reglamento-y-se-sostendran-descensos-de-la-divisional-B-a-C-uc980923>

- **F181:** <https://www.auf.org.uy/download.php?archivo=Q29udGVuaWRvcy8xNTQ4OC9SRUdMQU1FTlRPIDIwMTkucGRm&nombre=UkVHTEFNRU5UTyAyMDE5LnBkZg%3D%3D&tipo=YXBwbGljYXRpb24vcGRm&tk=951c58693207bbcc2e8f57468f470990#page=2>

- **F182:** <https://ligafutve.org/clubes-aprueban-el-formato-de-competicion-de-la-temporada-2027-de-la-liga-futve/>

- **F183:** <https://es.scribd.com/document/1008057423/Normas-Reguladoras-LIGA-FUTVE-2026-Primera-y-Segunda-Divisio-n-APROBADAS>

- **F184:** <https://documents.uefa.com/r/Regulations-of-the-UEFA-Conference-League-2026/27/Annex-A-Access-List-for-the-2026/27-UEFA-Club-Competitions-Online>

- **F185:** <https://www.uefa.com/nationalassociations/uefarankings/accesslist/allcompetitions/>

- **F186:** <https://documents.uefa.com/r/Regulations-of-the-UEFA-Europa-League-2026/27/Article-3-Entries-for-the-competition-Online>

- **F187:** <https://documents.uefa.com/r/Regulations-of-the-UEFA-Conference-League-2026/27/Article-3-Entries-for-the-competition-Online>

- **F188:** <https://documents.uefa.com/r/Regulations-of-the-UEFA-Champions-League-2026/27/Article-3-Entries-for-the-competition-Online>

- **F189:** <https://www.uefa.com/uefaeuropaleague/news/02a6-20d57d095740-e1e0b3de85df-1000--2026-27-europa-league-teams-dates-draws-format-final/>

- **F190:** <https://ligue1.com/en/articles/l1_article_5609-2026-27-everything-you-need-to-know-about-european-competitions>

- **F191:** <https://cdn.conmebol.com/wp-content/uploads/2025/12/CL-2026-Manual-de-Clubes-POR-1.pdf#page=65>

- **F192:** <https://cdn.conmebol.com/wp-content/uploads/2025/12/CL-2026-Manual-de-Clubes-POR.pdf#page=39>

- **F193:** <https://gol.conmebol.com/sudamericana/en/news/conmebol-sudamericana-2026-group-stage-draw-date-time-qualified-teams-pots-and-format>

- **F194:** <https://www.afa.com.ar/es/posts/calendario-de-la-copa-libertadores-copa-sudamericana-y-recopa-2027>

- **F195:** <https://cdn.conmebol.com/wp-content/uploads/2025/12/CS-2026-Manual-de-Clubes-POR-Fev26.pdf#page=64>

- **F196:** <https://assets.the-afc.com/downloads/tournament-regulations/Amended-ACL-Elite-26-27-Competition-Regulations-Apr28upd.pdf#page=10>

- **F197:** <https://assets.the-afc.com/downloads/tournament-regulations/AFC-Champions-League-Two-2026-27-Competition-Regulations-Jun18upd.pdf#page=21>

- **F198:** <https://www.the-afc.com/en/club/afc_challenge_league.html/news/challengeleague-road-to-glory-paved>

- **F199:** <https://www.the-afc.com/en/more/afc_competitions.html/news/202627-line-ups-confirmed-for-afc-men%E2%80%99s-club-competitions>

- **F200:** <https://www.the-afc.com/en/about_afc/committees.html/news/afc-professional-football-committee-adopts-key-changes-to-elevate-asian-club-football>

- **F201:** <https://www.cafonline.com/media/5lcnnvja/caf-cl-regulations.pdf#page=10>

- **F202:** <https://www.cafonline.com/media/0cajd3ti/caf-cc-regulations.pdf#page=3>

- **F203:** <https://www.cafonline.com/caf-confederation-cup/news/explainer-draw-procedures-for-totalenergies-caf-confederation-cup-202627-preliminary-rounds/>

- **F204:** <https://african.football/caf-rejects-proposed-expansion-of-interclub-competitions/>

- **F205:** <https://www.cafonline.com/caf-champions-league/news/caf-interclub-group-stage-draw-to-be-held-in-cairo-on-28-october-2026/>

- **F206:** <https://www.concacaf.com/competitions/champions-cup/news/key-dates-and-draw-procedures-for-2027-concacaf-champions-cup-confirmed>

- **F207:** <https://www.concacaf.com/news/key-details-and-qualified-teams-for-2026-central-american-cup>

- **F208:** <https://www.concacaf.com/news/2026-central-american-cup-participating-clubs-and-draw-pots-confirmed>

- **F209:** <https://www.concacaf.com/competitions/caribbean-cup/news/2026-caribbean-cup-participating-clubs-and-draw-pots-confirmed>

- **F210:** <https://www.concacaf.com/competitions/caribbean-cup/news/qualified-teams-confirmed-for-2026-caribbean-cup>

- **F211:** <https://images.concacaf.com/image/private/fl_attachment/prd/wf15kn2kn2rza9tdiywn.pdf#page=6>

- **F212:** <https://www.leaguescup.com/news/leagues-cup-2026-set-to-be-played-august-4-september-6-participating-clubs-announced>

- **F213:** <https://www.oceaniafootball.com/match-schedule-announced-for-2027-ofc-pro-league/>

- **F214:** <https://www.oceaniafootball.com/cms/wp-content/uploads/2026/10/OFC-Pro-League-Competition-Regulations-ENG.pdf#page=24>

- **F215:** <https://www.oceaniafootball.com/ofc-mens-champions-league-2026-tournament-preview/>

- **F216:** <https://www.oceaniafootball.com/hosts-confirmed-for-2027-ofc-competitions/>

- **F217:** <https://www.fifa.com/fr/tournaments/mens/intercontinentalcup/2026/articles/tout-savoir-coupe-intercontinentale-2026-dates-villes-hotes-format>

- **F218:** <https://www.cafonline.com/news/explainer-what-mamelodi-sundowns-face-in-the-fifa-intercontinental-cup/>

- **F219:** <https://inside.fifa.com/tournament-organisation/commercial/news/fifa-club-world-cup-2025-tm-and-2029-media-rights-tender-launched>

- **F220:** <https://www.fifa.com/en/tournaments/mens/fifa-club-world-cup/articles/mamelodi-sundowns-pyramids-qualify-2025-club-2029>
