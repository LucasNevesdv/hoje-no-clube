# FUTEBAS | Auditoria independente do MVP em desenvolvimento
Repositório LucasNevesdv/hoje-no-clube, branch homologação. Revisão em 13/12/2026. [Commit auditado no GitHub](https://github.com/LucasNevesdv/hoje-no-clube/commit/757b3dc4c6a4b82dca0ff29dfafd848982496a93).

**Decisão técnica: devolver TASK-019.1 e TASK-020 para correção; manter a TASK-021 sem início.** O incidente relatado por Lucas no PC 2 continua aberto. A versão publicada tem **43 achados verificáveis**, contando defeitos de interface, regras e lacunas de validação de dados. O incidente do PC 2 fica fora dessa contagem. Não se trata de 43 falhas em uma única tela nem de estimativa de todos os bugs do produto.

## O incidente que iniciou a revisão

Lucas viu “Não foi possível consultar a escalação. Tente novamente” em sua carreira. Na VM, Novorizontino abriu com 22 atletas e 11 titulares nos dois formatos, inclusive após atualizar a página. O snapshot antigo foi recriado, não veio do computador de Lucas. A carreira pessoal e a base do PC 2 não foram acessadas. O print comprova o sintoma, sem informar a causa. No PC 2, iniciar por esta reprodução, registrando consulta de táticas, status, corpo de erro sem credenciais, log correlacionado, formato de save, versão fixada e migrations. Usar o perfil de runtime e o comando normal do jogo. Comparar com a prévia, que consulta outro caminho. Um erro esperado 503 de preparação ou um teste verde em uma carreira nova não fecha esse incidente.

## Cobertura que foi executada

- Chromium, app iniciado por `npm run dev` com frontend, API e worker, PostgreSQL 18.6 real na VM e catálogo oficial. Login, slots, novo jogo, continuar, edição do gestor, cancelar e confirmar exclusão, encerramento da sessão, central, elenco, busca, ficha, escalação, presets, troca de formação, estilo, controle de revisão entre abas e falha de transporte controlada. Foram usadas contas e carreiras descartáveis. A abertura da tela foi testada pelo mesmo percurso de um jogador.
- Quinze países, um clube de cada, com abertura da carreira, elenco e escalação em catálogo oficial. As 24 formações foram selecionadas no navegador. As 528 medições de alvo usam a geometria renderizada e o elemento que recebe o centro, em 1440×900 e 844×390 no Chromium. O ensaio móvel usa emulação, sem alegação de aparelho físico. A troca de formação e as posições coincidentes também tiveram ensaio de interação no navegador.
- Para dinheiro, houve transferência, estorno, reconciliação e cópia com dados reais no PostgreSQL de teste. As corrupções deliberadas ocorreram em **cópias em memória** e o resultado registrado é o da função de diagnóstico. Para calendários e critérios de classificação, invocamos as funções de produção com regulamentos e resultados mínimos controlados. Esses casos provam o comportamento da regra e não que o calendário oficial hoje contenha a anomalia.
- A varredura do JSON oficial cobriu 96 países, 3.326 clubes e 78.348 atletas vinculados. Nos controles de quantidade todos os elencos tinham de 16 a 50 profissionais e pelo menos um goleiro primário ou secundário. Os controles executados constam de catalogo.py. Isso não demonstra que todos os ratings sejam realistas, nem que a temporada inteira funcione.
- Regressão no mesmo hash: 104 testes do projeto passaram. No banco de teste provisionado e sem a preparação adicional da fixture, a suíte de navegador terminou com 6 aprovados, 1 falha e 10 não executados. Após a preparação, 17/17. Os ensaios exploratórios deste relatório são adicionais. A compra e venda completa, o motor minuto a minuto, troféus e a campanha de quatro temporadas permanecem para as etapas que os entregam.

### Entradas reais em 15 países

Tempos de um ensaio por clube, do acionamento de Iniciar jogo até a central visível. São observações locais pontuais. “Jogos no seletor” refere-se ao editor de escalação na data de entrada; zero indica ausência de opção de partida naquele contexto. Uma carreira aberta não prova que o país esteja pronto para quatro temporadas.

| País | Divisão selecionada | Clube | Elenco | Titulares | Jogos no seletor | Criação na VM |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Alemanha | Bundesliga | 1. FC Köln | 23 | 11 | 34 | 1398 ms |
| Inglaterra | Premier League | AFC Bournemouth | 35 | 11 | 0 | 1415 ms |
| Espanha | Primeira Divisão | Athletic Club | 38 | 11 | 0 | 1929 ms |
| França | Ligue 1 (1ª Divisão) | AJ Auxerre | 20 | 11 | 0 | 1408 ms |
| Itália | Série A | Atalanta | 40 | 11 | 0 | 1367 ms |
| Portugal | Liga Portugal Betclic (1ª Divisão) | Académico de Viseu FC | 24 | 11 | 0 | 1400 ms |
| Argentina | Primera División | Aldosivi | 16 | 11 | 0 | 1388 ms |
| Estados Unidos | MLS | Atlanta United FC | 32 | 11 | 0 | 1365 ms |
| México | Primeira Divisão | Atlante | 33 | 11 | 0 | 1385 ms |
| Japão | J1 League | Avispa Fukuoka | 31 | 11 | 0 | 1372 ms |
| Coreia do Sul | K League 1 | Bucheon FC 1995 | 35 | 11 | 0 | 1390 ms |
| Egito | Premier League | Abou Qir Fertilizers | 34 | 11 | 0 | 1408 ms |
| África do Sul | Betway Premiership | AmaZulu FC | 25 | 11 | 0 | 1388 ms |
| Nova Zelândia | Primeira Divisão | Auckland City FC | 31 | 11 | 0 | 1901 ms |
| Brasil | Série A | Athletico Paranaense | 46 | 11 | 38 | 1369 ms |

### Como interpretar

**Alta** pode comprometer uma operação central, o elenco, o caixa, o resultado esportivo ou a integridade da recuperação. **Média** prejudica decisões, navegação ou aceitação de dados. **Baixa** representa confusão ou atrito reproduzível. As provas de UX, domínio e recuperação estão identificadas individualmente. O nome indicado em “Prova” é o arquivo dentro do ZIP de evidências.

## Jogabilidade e interface

### QA-01 · Alta · Trocar o primeiro reserva expulsa o titular do banco

Em um elenco de 50, promova o reserva nº 1. O titular anterior terminou em 39º entre os disponíveis, fora dos 15 relacionados.

**Aceite da correção.** Ao fazer a troca, preserve o lugar do reserva que subiu e a ordem dos demais. Salve e reabra.

**Prova** — anterior/taticas.json · troca. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/frontend/src/features/tactics/lineup-draft.ts).

### QA-02 · Alta · A escolha do técnico mantém o banco escolhido manualmente

Passe o 16º disponível à 15ª posição. Clique em Escolha do técnico. A lista conserva o atleta 26 onde a recomendação devolveu o 25.

**Aceite da correção.** Aplicar também o banco recomendado. Desfazer deve restaurar exatamente o rascunho manual.

**Prova** — anterior/taticas.json · bancoTecnico. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/frontend/src/features/tactics/lineup-draft.ts).

### QA-03 · Alta · Carregar um preset desatualizado repõe um contundido

Guarde uma escolha com o goleiro apto. Com o editor aberto, registre uma lesão na fixture. O carregamento mostrou 11 titulares, incluindo o goleiro. A consulta nova já devolvia vaga aberta e a confirmação recusou o atleta.

**Aceite da correção.** Reavaliar no momento de carregar e indicar imediatamente atleta, motivo e vaga aberta.

**Prova** — anterior/taticas.json · lesaoEnquantoAberto. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/frontend/src/features/tactics/use-lineup-editor.ts).

### QA-04 · Alta · Previsão de retorno libera hoje um atleta ainda contundido

No dia 01/01, com previsão de alta em 10/01, selecione partida de 15/01. O jogador sai de Contundidos e volta ao campo.

**Aceite da correção.** Enquanto a lesão continuar ativa, mantenha o atleta na lista médica e fora dos relacionados. Apresente aptidão projetada como informação distinta da alta efetiva.

**Prova** — anterior/taticas.json · previsao. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/backend/src/modules/tactics/domain/player-assessment.ts).

### QA-05 · Alta · Algumas posições não recebem o clique no próprio centro

Em 528 pontos examinados (24 formações × 11 posições × 2 larguras), oito centros atingiram outro marcador. No 4-1-3-2, o centro do volante atingiu o meio-campista central até em 1440 px. No legado com dois zagueiros nas mesmas coordenadas o toque escolheu só o da frente.

**Aceite da correção.** Ajustar alvos e camadas e oferecer escolha por nome quando posições coincidem. Repetir os 528 pontos com hit test e interagir realmente nos que falharam, em paisagem e desktop. Preservar coordenadas legadas.

**Prova** — brasil-final.json · hitTests e anterior/taticas.json · sobreposicao. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/frontend/src/features/tactics/tactics-field.tsx).

### QA-06 · Média · Identificadores internos escapam para a interface

Na partida do Novorizontino aparecem brazil-brasileirao-serie-a e c_520e26d81513c402. Ao salvar “Esquema QA”, a confirmação exibe “guardada para c_958561530db5b3b2”.

**Aceite da correção.** Resolver nomes para competição e clube na versão do save. Cobrir contexto, seletor e aviso do preset.

**Prova** — anterior/recorte-competicao-e-adversario.png e navegador.json · presetsReplace. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/frontend/src/features/tactics/tactics-screen.tsx).

### QA-07 · Alta · Resposta perdida deixa desabilitado o único botão para repetir o salvamento

Em uma carreira oficial descartável, o PUT retornou 200 no servidor. Interrompi somente a entrega da resposta ao cliente. O editor exibiu “Tentar novamente o salvamento”, desabilitado.

**Aceite da correção.** Habilitar a verificação/repetição com a mesma chave e o mesmo corpo. Provar uma gravação e uma revisão, preservando o rascunho.

**Prova** — navegador.json · retryAfterDroppedAcknowledgement e retry-desabilitado.png. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/frontend/src/features/tactics/tactics-screen.tsx).

### QA-08 · Média · Substituir uma escolha salva não abre sua edição

Salve um preset, recolha o editor, abra a lista e clique em Substituir. O campo de nome ficou invisível e o foco permaneceu no botão.

**Aceite da correção.** Abrir o editor da vaga correta e focar o controle visível. Confirmar a troca por teclado e toque.

**Prova** — navegador.json · presetsReplace. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/frontend/src/features/tactics/tactics-screen.tsx).

### QA-09 · Média · Arrastar um titular para ajustar as coordenadas também o seleciona para troca

Arraste Airton 14 px sem trocar atleta. A coordenada foi alterada e o goleiro terminou selecionado com ações de troca. O próximo toque num companheiro pode iniciar uma troca que o gestor não pretendia.

**Aceite da correção.** Separar o final do arraste do clique. Validar tanto o ajuste de posição quanto o toque simples e a operação seguinte.

**Prova** — navegador.json · dragMovesAndSelects. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/frontend/src/features/tactics/tactics-field.tsx).

### QA-10 · Baixa · Desmarcar um reserva informa que ele acaba de ser selecionado

Clique duas vezes no mesmo nome da lista. aria-pressed passou a false e a tela continuou dizendo “Jordi selecionado”.

**Aceite da correção.** Sincronizar a mensagem e a prévia de OVR com a seleção efetiva.

**Prova** — navegador.json · blankSearchSelectAndCancel. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/frontend/src/features/tactics/tactics-screen.tsx).

### QA-11 · Média · Sair do editor descarta a formação alterada sem aviso

Troque 4-3-3 por 6-3-1. O editor anuncia alterações não salvas. Volte ao elenco e reentre: 4-3-3, sem confirmação de descarte.

**Aceite da correção.** Preservar o rascunho durante a navegação da carreira ou oferecer salvar/descartar/continuar editando.

**Prova** — navegador.json · draftExit. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/frontend/src/features/tactics/use-lineup-editor.ts).

### QA-12 · Baixa · Salvamento do time-base é anunciado como específico da partida

Escolha Time-base, confirme e leia a mensagem. Ela diz “Escalação salva para esta partida” sem partida selecionada.

**Aceite da correção.** Descrever o contexto que foi efetivamente salvo. Provar também a variante com partida.

**Prova** — navegador.json · baseSuccess. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/frontend/src/features/tactics/use-lineup-editor.ts).

### QA-13 · Baixa · A central anuncia os titulares automáticos como confirmados

Crie o save e abra a central antes de qualquer confirmação. O grupo acessível “Titulares confirmados” já contém onze marcadores.

**Aceite da correção.** Usar a origem da escalação, padrão do técnico ou confirmação do gestor, no rótulo e na prévia.

**Prova** — navegador.json · centralBeforeConfirm. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/frontend/src/features/squad/squad-screen.tsx).

### QA-14 · Média · Os nomes das vagas não distinguem os quatro zagueiros no 6-3-1

Leia as funções das seis vagas defensivas no navegador. Entre os dois laterais há quatro marcadores chamados “Zagueiro central”.

**Aceite da correção.** Identificar funções pelo seu lado e pelo conjunto real de zagueiros. Preservar nomes naturais e permitir localizar cada vaga sem recorrer a números técnicos.

**Prova** — navegador.json · allFormations, 6-3-1. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/backend/src/modules/tactics/domain/lineup.ts).

### QA-15 · Média · Navegação por teclado nos países deixa a opção ativa fora da lista visível

Abra País e pressione End. A opção ativa foi Índia com topo em y=4896 px, fim visível da lista em y=840 px e rolagem zero.

**Aceite da correção.** Acompanhar a opção ativa com scroll dentro da lista. Testar ↑, ↓, Home e End e seleção por Enter.

**Prova** — navegador.json · countryKeyboardEnd. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/frontend/src/features/saves/catalog-picker.tsx).

### QA-16 · Baixa · A busca de atletas exige digitar o acento exato

No elenco real, “Fabricio” trouxe zero atletas. “Fabrício” trouxe Fabrício Daniel. O seletor de países já normaliza acentos.

**Aceite da correção.** Aplicar busca equivalente por nome em português preservando a grafia exibida.

**Prova** — navegador.json · squadSearch. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/frontend/src/features/squad/squad-screen.tsx).

### QA-17 · Média · O histórico do navegador cria uma parada por letra digitada

Digite “Jordi” letra por letra no elenco e use Voltar. Em vez de sair do elenco, o campo volta a “Jord”.

**Aceite da correção.** Manter filtros no URL sem empilhar uma visita por tecla. Preservar a volta da ficha com os filtros.

**Prova** — navegador.json · squadSearch. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/frontend/src/features/squad/squad-screen.tsx).

### QA-18 · Baixa · A lista exibe o salário sem identificar o valor nem a periodicidade

Na linha de Jordi, aparece apenas R$ 100.650,00 junto à duração do vínculo. Só a ficha identifica “por mês”. Isso permite confundir salário e valor de mercado.

**Aceite da correção.** Dar nome e unidade ao valor na lista; verificar a leitura por voz. Tratar a entrega do filtro de mercado na task correspondente.

**Prova** — navegador.json · squadFields. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/frontend/src/features/squad/squad-screen.tsx).

### QA-19 · Média · O vínculo continua mostrando um ano quando já restam nove meses

Em carreira descartável do Athletico, a ficha de Alejandro García exibiu “1 ano(s)” em 01/01 e em 01/04/2027. A data da carreira na própria tela passou para abril. O salto de data foi montado só para este teste.

**Aceite da correção.** Derivar o prazo restante de início/vencimento efetivos e data mundial na lista e ficha. Com origem em 01/01 e duração de um ano, mostrar nove meses em 01/04 e conferir o marco de seis meses.

**Prova** — brasil-final.json · mesesDeContrato. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/frontend/src/features/squad/squad-screen.tsx).

### QA-20 · Média · A comparação de duas abas esconde a diferença que causou o conflito

Abra a mesma escalação em duas abas. Uma salva estilo vertical, a outra tenta salvar reativo. A tela de comparação mostrou os mesmos onze nomes e “4-3-3 · Equilibrada” nos dois lados, sem exibir nenhum dos estilos. Usar versão do servidor efetivamente carregou vertical.

**Aceite da correção.** Mostrar diferenças reais, incluindo estilo, ritmo, postura, posições, banco e ordem quando tiverem mudado. Validar antes de resolver o conflito.

**Prova** — fluxos-final.json · compararAbas. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/frontend/src/features/tactics/tactics-screen.tsx).

### QA-21 · Média · Escolher novamente o país atual limpa a divisão e invalida a criação

Com Brasil, Série A e clube selecionados, reabra País e selecione Brasil de novo. O país permaneceu Brasil, mas o campo Divisão ficou vazio e Iniciar jogo ficou desabilitado.

**Aceite da correção.** Preservar seleções dependentes ao reafirmar o mesmo valor. Limpar apenas após mudança real. Conferir o mesmo comportamento ao reafirmar a divisão.

**Prova** — fluxos-final.json · reafirmarMesmoPais. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/frontend/src/features/saves/saves-screen.tsx).

### QA-22 · Baixa · Salvar nome em branco é uma ação aparentemente válida e silenciosa

Em Meus jogos, edite o gestor, digite dois espaços e clique Salvar nome. O botão estava habilitado, o clique não fez nada e nenhum alerta foi exibido. A renomeação válida funcionou na sequência.

**Aceite da correção.** Validar o nome no formulário, com indicação compreensível e recuperação pelo teclado.

**Prova** — fluxos-final.json · nomeVazio. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/frontend/src/features/saves/saves-screen.tsx).

### QA-23 · Média · O diálogo de exclusão deixa o teclado sair para ações de fundo

Abra Excluir em carreira descartável. Escape manteve a caixa aberta. Shift+Tab a partir de Cancelar levou o foco ao botão Excluir fora do diálogo. Cancelar preservou o save e confirmar abriu a vaga.

**Aceite da correção.** Conter o foco enquanto o diálogo estiver aberto, permitir cancelamento pelo teclado e devolver o foco ao controle de origem.

**Prova** — fluxos-final.json · modalExcluir. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/frontend/src/features/saves/saves-screen.tsx).

## Financeiro e recuperação

### QA-24 · Alta · O estorno aceita retirar dinheiro de um clube cujo caixa já está zerado

Em PostgreSQL, A tinha R$ 100. A pagou R$ 80 para B, B pagou os R$ 80 a C. Estornar A→B deixou B com −R$ 80.

**Aceite da correção.** Checar todas as pontas de caixa antes de confirmar e aplicar a regra de insuficiência acordada. Rejeição não pode deixar lançamentos parciais nem consumir a repetição.

**Prova** — financeiro.json · estorno. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/backend/src/modules/finance/application/finance-application.ts).

### QA-25 · Alta · Saldo e extrato podem retratar dois instantes na mesma resposta

Intercale um débito real de R$ 1 entre as consultas do saldo e do histórico em duas conexões. A mesma reconciliação devolveu R$ 100 de saldo com movimentos que somam R$ 99.

**Aceite da correção.** Ler saldo, total e página na mesma visão consistente do banco. Provar as duas ordens de concorrência.

**Prova** — financeiro.json · leituraConcorrente. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/backend/src/modules/finance/infrastructure/postgres/postgres-finance-store.ts).

### QA-26 · Alta · A recuperação aceita uma abertura financeira de clube inexistente

Em cópia descartável válida de mundo preparado, acrescente uma abertura para um clube ausente do catálogo. O diagnóstico devolve lista vazia.

**Aceite da correção.** Conferir a identidade contra a base fixada no save também no formato preparado. Validar a cópia original e rejeitar a cópia incoerente.

**Prova** — financeiro.json · recuperacao.clubeOrfao. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/backend/src/modules/save-context/domain/recovery-snapshot.ts).

### QA-27 · Média · A recuperação aceita lançamentos irmãos com o mesmo número

Na cópia válida, iguale os números das duas pernas de uma transferência que permanece balanceada. O diagnóstico devolve lista vazia.

**Aceite da correção.** Validar identidade e unicidade de cada lançamento como o esquema persistido exige.

**Prova** — financeiro.json · recuperacao.linhaDuplicada. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/backend/src/modules/save-context/domain/recovery-snapshot.ts).

### QA-28 · Alta · A recuperação aceita um movimento de 2099 como já realizado em 2027

Troque a data de uma transação já realizada para 31/12/2099 e preserve a data mundial e as demais evidências. A cópia recebe zero diagnósticos.

**Aceite da correção.** Validar a data econômica em relação à carreira e ao evento original; compromisso futuro e lançamento realizado têm semânticas distintas.

**Prova** — financeiro.json · recuperacao.dataFutura. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/backend/src/modules/save-context/domain/recovery-snapshot.ts).

### QA-29 · Média · Centavos ilegíveis interrompem o diagnóstico de uma cópia

Na cópia de ensaio, substitua um valor de lançamento por texto. Em vez de terminar o relatório de integridade, a rotina lançou SyntaxError em BigInt.

**Aceite da correção.** Verificar o tipo/valor antes da reconciliação e devolver diagnóstico estável com referência da inconsistência; preservar o original.

**Prova** — financeiro.json · recuperacao.corruptoCentavos. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/backend/src/modules/save-context/domain/recovery-snapshot.ts).

## Escalação e integridade dos dados

### QA-30 · Alta · Uma escalação legada válida de onze reaparece com dez titulares

No 4-3-3 sem roleId, um meio-campista legado está em y=0,49, dentro do setor. O validador aceita os onze, mas a hidratação do editor só encaixa dez, perdendo QA6.

**Aceite da correção.** Mapear o legado para vagas compatíveis sem perder a identidade do titular. Se ajuste for indispensável, deixá-lo explícito e preservar o original.

**Prova** — dominio.json · legado. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/frontend/src/features/tactics/lineup-draft.ts).

### QA-31 · Alta · O contrato do esquema aceita duas ocupações para a mesma vaga ou um papel incompatível

Em 4-3-3, passe a dois atletas da defesa o mesmo roleId. Em outro ensaio, marque como lateral direito o ocupante da vaga de lateral esquerdo. Ambos passam validateLineup.

**Aceite da correção.** Validar uma ocupação por vaga e a coerência entre posição da vaga e esquema. Manter separada a posição de origem do atleta, que pode improvisar.

**Prova** — dominio.json · posicoes.duplaVaga e ladoEmConflito. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/backend/src/modules/tactics/domain/lineup.ts).

### QA-32 · Média · Cliente e domínio aceitam limites laterais diferentes

Defina x=1 para um defensor cuja vaga vai de 0,035 a 0,965. O validador de domínio aceita e o editor recusa a mesma coordenada.

**Aceite da correção.** Harmonizar limites por versão do formato e testar os dois extremos imediatamente dentro e fora da faixa.

**Prova** — dominio.json · posicoes.foraLateral e frontendAceitaX1. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/backend/src/modules/tactics/domain/lineup.ts).

### QA-33 · Alta · Uma escalação parcialmente legada ignora a composição das sublinhas

Mantenha os roleIds da defesa e do ataque no 4-2-3-1, omita-os apenas no meio e ponha os cinco meias em y=0,66. O domínio aceita a linha única.

**Aceite da correção.** Normalizar o formato legado antes de validar a distribuição; manter compatibilidade com saves válidos.

**Prova** — dominio.json · posicoes.linhaMista. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/backend/src/modules/tactics/domain/lineup.ts).

### QA-34 · Média · O técnico prefere seis defensores mesmo quando faltam especialistas e existe encaixe completo

Monte elenco com as onze posições naturais do 3-4-3, sem secundárias. A preferência 6-3-1 produziu seis atletas em posição natural; o 3-4-3 colocou os onze. A regra aprovada manda comparar alternativas quando falta cobertura.

**Aceite da correção.** Usar cobertura das vagas e alternativas para decidir se a preferência é viável. Não exigir que o técnico sempre maximize o OVR.

**Prova** — dominio.json · tecnico. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/backend/src/modules/tactics/domain/coach-selection.ts).

### QA-35 · Média · Um vínculo com término anterior ao início é apresentado como datas efetivas

Passe início 15/05 e fim 01/02 do mesmo ano à resolução de contrato. O retorno mantém as datas invertidas e a origem effective_contract_dates.

**Aceite da correção.** Detectar o intervalo impossível no ponto de ingestão/resolução e apresentar diagnóstico coerente. Caso construído, sem ocorrência alegada no catálogo oficial.

**Prova** — dominio.json · contratoInvertido. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/backend/src/modules/tactics/domain/contract-dates.ts).

## Calendário e classificação

### QA-36 · Alta · Calendário de ida e volta aceita o mesmo mandante nos dois confrontos

Em grupo de quatro com dois turnos, ordene cada par para que o mesmo clube mande ambos os jogos. A preparação aceitou os 12 confrontos.

**Aceite da correção.** Conferir mandos por par nos formatos de ida/volta, com exceções apenas quando previstas pela competição.

**Prova** — dominio.json · sport.idaVoltaMesmoMandante. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/backend/src/modules/world-initialization/domain/pre-entry-sport.ts).

### QA-37 · Alta · A preparação aceita seis rodadas do mesmo grupo no mesmo dia

Ponha todas as partidas de quatro times na mesma data, mantendo rodadas distintas. Os doze jogos passaram. Cada clube teria de jogar seis vezes naquele dia.

**Aceite da correção.** Detectar conflito por clube e data na programação publicada; validar também a regra aplicável a adiamentos.

**Prova** — dominio.json · sport.doisJogosMesmoDia. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/backend/src/modules/world-initialization/domain/pre-entry-sport.ts).

### QA-38 · Alta · Uma partida de 2040 é aceita na edição anual de 2027

Mova apenas um jogo datado para 31/12/2040. A validação aceita a edição com o jogo fora de todas as janelas.

**Aceite da correção.** Conferir intervalo de fase/edição e autorizar exceções apenas com reprogramação explícita.

**Prova** — dominio.json · sport.foraDaEdicao. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/backend/src/modules/world-initialization/domain/pre-entry-sport.ts).

### QA-39 · Média · Um jogo de grupo inexistente desaparece da programação sem diagnóstico

Acrescente uma 13ª partida vinculada a um grupo inexistente. O resultado continua com 12 partidas e o preparador de calendário não acusa a linha perdida.

**Aceite da correção.** Exigir que cada partida informada tenha sido consumida uma única vez pela sua edição/fase/grupo.

**Prova** — dominio.json · sport.grupoDesconhecido. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/backend/src/modules/world-initialization/domain/pre-entry-sport.ts).

### QA-40 · Alta · Em turno único gerado, um dos quatro clubes disputa tudo fora

Gere turno único para quatro clubes. A distribuição de mandos foi 2, 2, 2 e 0. Em torneio gerado sem mando excepcional, isso elimina a bilheteria de um clube.

**Aceite da correção.** Balancear mandos; para três partidas por clube, cada um tem um ou dois mandos. Testar grupos pares e ímpares.

**Prova** — dominio.json · turnoUnico. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/backend/src/modules/world-initialization/domain/pre-entry-sport.ts).

### QA-41 · Alta · Confronto direto incompleto separa clubes quando o regulamento manda compartilhar posição

Em ida/volta com share_position_after_preceding, A venceu B e B venceu C, sem o retorno A×B. A e B têm 3 pontos e saldo +1. A rotina os separou em 1º e 2º.

**Aceite da correção.** Respeitar a política de confronto incompleto enquanto faltar um jogo entre os empatados. Recalcular depois da volta.

**Prova** — dominio.json · sport.empateParcial. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/backend/src/modules/world-initialization/domain/pre-entry-sport.ts).

### QA-42 · Alta · O desempate altera a ordem expressa dos critérios

Com A 3–0 B, B 1–0 A, A 1–0 C e B 6–0 C, use pontos no confronto direto, depois saldo geral, depois gols no confronto direto. A e B empatam em pontos diretos. A com saldo +3 ficou acima de B com +4.

**Aceite da correção.** Avaliar os critérios na sequência definida. Esperado B acima de A. Acrescentar o caso em que dois critérios de confronto direto são intercalados por um geral.

**Prova** — dominio.json · sport.ordemCriterios. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/backend/src/modules/world-initialization/domain/pre-entry-sport.ts).

## Reprodutibilidade dos testes

### QA-43 · Alta · A suíte E2E publicada perde dez cenários quando parte de banco recém-provisionado

No mesmo hash, com PostgreSQL migrado, o fluxo de criação da fixture encontrou base não preparada. Resultado: 6 passaram, 1 falhou, 10 não rodaram. Após preparar explicitamente a base pequena, os 17 passaram.

**Aceite da correção.** O bootstrap do teste deve garantir sua própria base. Provar execução em banco de teste vazio e repetição, registrando todos os pulados.

**Prova** — anterior/suites.txt. [Trecho a investigar no commit](https://github.com/LucasNevesdv/hoje-no-clube/blob/757b3dc4c6a4b82dca0ff29dfafd848982496a93/backend/scripts/auth-e2e-server.ts).


## Limites e pendências para o Codex

Além do erro do PC 2, a central brasileira tem um texto de próxima partida ainda indisponível, enquanto a consulta de táticas já conhece o calendário. As prévias e a jornada completa devem ser provadas na task funcional correspondente, com o clube, data e rival reais do mesmo save. Não se contou como bug cada card do roadmap que ainda não possui página. O propósito do levantamento é corrigir o que se pode demonstrar neste commit. Nem o número de testes publicados nem a lista acima constituem atestado de ausência de outros defeitos.

O protocolo permanente anexo define o inventário de rotas e estados para cada task. Uma função de domínio que aceitou entrada incompatível precisa de regressão no domínio e na passagem do dado para o produto. Todos os fluxos com tela exigem nova execução no navegador. Depois do reparo, repetir também os controles que deram certo e relatar quantas regressões novas foram encontradas.
