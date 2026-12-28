# TASK-027 · QA independente da correção R3

**Parecer de QA** sem bloqueio no recorte em memória após a correção. O parecer do Sol e a CI do commit publicado têm evidências próprias.

## Ambiente e execução

PC T, Windows x64, AMD Ryzen 5 5600GT com 6 núcleos e 12 threads, 15,4 GiB de RAM, Node 26.14.0, npm 11.21.3 e Vitest 5.1.0. Base documental `1785f680f6333ee5322eb7296c70ba5ef43b6613` e código publicado `98197edf58b3b5fef6c62e0c127e772d4f095dc0`. A primeira reprodução ocorreu em `C:\w\task027-r3` antes de editar o produto. Os controles adicionais e as medições da base foram executados em `C:\w\r3qa-old`, com o mesmo lockfile e a mesma instalação das dependências. Os retestes da correção ocorreram em `C:\w\task027-r3`.

O ponto de entrada testado usa a composição do worker, motores reais de liga ou a porta de publicação em memória. Ainda não há uma rota ou tela da agenda. Estes testes não abriram PostgreSQL, navegador, .env ou saves. A regressão ordinária com PostgreSQL e Chromium tem registro separado. As campanhas especializadas da TASK-024 não foram executadas.

## Reprodução e confirmação

| Achado | Cenário e efeito | Base publicada | Correção R3 |
| --- | --- | --- | --- |
| QA-027-08 · S1 | Em 08/08/2027, dois jogos de clubes diferentes disputam X em 10/08. Uma terceira liga joga em Z. Na revisão 2, apenas B muda para Y. | Com jogos fixos e com jogos móveis, a atualização publicou B e C. A ficou pendente, apesar de a mesma fonte em uma instância vazia publicar os três. O reaproveitamento recopiou a pendência de A após a separação dos componentes. | As duas variantes publicaram A, B e C, sem pendências ou avisos. Próximo jogo de A em 10/08. O replay manteve a revisão 2 e os mesmos dados. [Prova](../../../../backend/tests/unit/competition-calendar-qa-r3.test.ts#L91) |
| QA-027-09 · S2 | A tem prioridade sobre B. B deixa o recinto X ocupado por A. | Os dois jogos passaram a ter data, mas o diagnóstico `PRIORITY_CONFLICT` copiado ainda indicava X e as duas chaves de partida. | Somente o conflito resolvido desapareceu. A tentativa com segundo par no recinto Z preservou integralmente o aviso de Z e o replay anterior. [Prova mínima](../../../../backend/tests/unit/competition-calendar-qa-r3.test.ts#L115) · [Prova adversarial](../../../../backend/tests/unit/competition-calendar-qa-r3-controls.test.ts#L89) |
| QA-027-10 · S2 | Uma partida adiada tem janela de 01/01/2027 a 01/05/2028. Consulta com ano 2027 e período de fevereiro de 2028. | A janela extensa sobrepôs cada filtro separadamente e devolveu a pendência sem um dia em comum entre os filtros. | A consulta disjunta devolveu as três listas vazias e a revisão original. O último dia da janela esportiva continuou inclusivo, o fim do período de consulta continuou exclusivo e filtros inválidos foram recusados. [Prova mínima](../../../../backend/tests/unit/competition-calendar-qa-r3.test.ts#L142) · [Bordas](../../../../backend/tests/unit/competition-calendar-qa-r3-controls.test.ts#L177) |

No produto da base, os sete testes do Anexo A do pedido R3 deram **4 falhas de asserção e 3 aprovações**, código 1. Antes de rodar o produto corrigido, os 11 controles adicionais deram **8 falhas e 3 aprovações**, também código 1. Nos quatro testes de combinações, divergiram **744 de 1.152 cenários**, sendo 216 móveis sem prioridade, 96 móveis com prioridade e 216 em cada variante fixa. Com a correção, os dois arquivos deram **18 de 18 aprovados**, sem pulos. As 1.152 combinações correspondem a quatro testes parametrizados.

## Controles complementares aprovados

- Cada combinação usou seis ordens de entrada, oito alocações iniciais em X ou Y, seis alocações finais livres em X/Y/Z, com e sem prioridade e com jogos fixos e móveis. A agenda incremental conferiu com a resposta do zero e com as quatro partidas esperadas, incluindo o jogo de controle em outro dia. [Matriz executável](../../../../backend/tests/unit/competition-calendar-qa-r3-controls.test.ts#L49)
- Com dois pares disputando recintos diferentes, repetiu-se o ensaio movendo tanto o vencedor da prioridade quanto a partida pendente do primeiro par. Consultas e próximo jogo acompanharam a resolução e a reintrodução do conflito. As chaves completas distinguem edições com o mesmo ID de partida. Histórico de B mostrou a retirada, o retorno e a nova retirada da data nas revisões 1, 2 e 3. A revisão obsoleta foi recusada e os replays antigos preservaram a resposta original. [Transições e replay](../../../../backend/tests/unit/competition-calendar-qa-r3-controls.test.ts#L89)
- A troca de alias de X para X-alias conservou o conflito físico. Alterar só a janela de B liberou os dois jogos, preservando a data de origem de B. A mudança de um jogo totalmente independente manteve o conflito fixo anterior e publicou revisão 2. [Alias e janela](../../../../backend/tests/unit/competition-calendar-qa-r3-controls.test.ts#L133) · [Conflito não afetado](../../../../backend/tests/unit/competition-calendar-qa-r3-controls.test.ts#L158)
- Consultas de ano e período isolados, período sobreposto à virada, filtros contíguos em 01/01, edição, clube, janela desconhecida e fase sem partidas. A consulta com interseção vazia manteve a revisão 1 e retornou listas vazias. 29/02/2028 permaneceu incluído como último dia permitido da janela. [Consultas civis](../../../../backend/tests/unit/competition-calendar-qa-r3-controls.test.ts#L177)
- A retenção sinalizada se manteve enquanto o conflito existiu e desapareceu após sua resolução. A regressão da R2 também passou. Tentar reter uma partida vencida sem resultado recusa a publicação e mantém snapshot, revisão e histórico anteriores. [Retenção e resolução](../../../../backend/tests/unit/competition-calendar-qa-r3.test.ts#L125) · [Bloqueio de data vencida](../../../../backend/tests/unit/competition-calendar-qa-r1.test.ts#L97)
- O arquivo versionado tem 992 IDs distintos. A publicação conservou as tuplas de edição, fase, partida, mandante, visitante e data, com 126 em 2026, 695 em 2027 e 171 em 2028. O reagendamento controlado moveu apenas o confronto escolhido de 27 para 28/01/2027. As outras 991 tuplas foram comparadas integralmente. [Conferência da fonte](../../../../backend/tests/unit/competition-calendar-qa-r3-controls.test.ts#L228)

## Medições comparáveis

Cada célula é a mediana de cinco execuções da mesma prova, com uma instância nova por amostra e com a fonte e o processo já carregados. A rodada da base e da correção foi executada em sequência no mesmo PC. As medições incluem a troca da publicação em memória. Recintos e descanso do pacote de 992 foram preparados para o teste. Os valores excluem navegador, startup e persistência externa. São amostras de custo do agendador, sujeitas a variação do PC, e não medem o clique do jogador.

| Carga | Base publicada | Correção R3 |
| --- | ---: | ---: |
| 992 partidas · publicação inicial | 73,21 ms | 64,24 ms |
| 992 partidas · reagendamento de uma | 69,91 ms | 56,97 ms |
| 193 partidas com 96 pares em colisão · publicação inicial | 13,10 ms | 13,05 ms |
| 193 partidas · alteração em um par | 19,28 ms | 18,52 ms |

Na última linha, a base deixou A0 pendente e preservou incorretamente 96 avisos. A correção liberou A0 e B0 e preservou o controle, os 190 registros pendentes e os 95 avisos independentes. O teste comparou o conteúdo integral das pendências e avisos remanescentes. [Amostra com pendências](../../../../backend/tests/unit/competition-calendar-qa-r3-controls.test.ts#L291)

## Comandos e limites

- `node node_modules/vitest/vitest.mjs run competition-calendar-qa-r3 --no-color --reporter=verbose` passou 18/18 em dois arquivos, sem pulos, com o produto corrigido. O recorte foi reconferido em UTC.
- `node node_modules/vitest/vitest.mjs run competition-calendar cup league pre-entry-sport --no-color` passou 170/170 em 17 arquivos, sem pulos, em America/Sao_Paulo.
- A amostragem isolada adicionou `-t 'mede'` ao filtro `competition-calendar-qa-r3-controls`. Nove casos ficaram de fora por filtro nessa amostragem e passaram no recorte focado integral. Na base, um caso passou e o caso de pendências falhou como esperado. Na correção, passaram os dois.
- TypeScript integral e ESLint dos dois novos arquivos passaram.

Uma segunda instância do agendador não enxerga a publicação da primeira. Revisão, recibos e consulta foram exercitados na instância que publicou. A futura central deve obter ou reconstruir uma visão autorizada e consistente com a carreira após reinício e entre processos. O aceite pessoal e a implementação da TASK-028 ficam fora desta rodada. [Limite comprovado](../../../../backend/tests/unit/competition-calendar-qa-r3.test.ts#L172)
