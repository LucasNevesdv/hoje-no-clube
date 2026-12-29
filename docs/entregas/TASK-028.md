# TASK-028 · calendário do clube e navegação de competições

Abra **Meus jogos**, selecione **Continuar jogo** e consulte **Calendário** ou **Competições** na central. A primeira opção abre a agenda anual com filtros e pendências. A segunda abre a edição exibida na prévia e mantém a fase ou grupo da liga quando existe. A ficha da partida apresenta os fatos gravados. O botão **Avançar um dia** fica na área do relógio da carreira e tem seu próprio fluxo.

A implementação expõe cinco consultas autenticadas em `/saves/:saveId/world`. A central pede `sports-summary`. Calendário e explorador consultam suas próprias páginas com `calendar` e `competitions`. As rotas `competitions/:editionId` e `competitions/:editionId/matches/:matchId` abrem edições e partidas. O backend usa a agenda efetiva, os resultados confirmados e a classificação persistida por save. A lista traz os nomes dos clubes em lote. O frontend resolve os escudos pelo identificador e usa o fallback local quando o ativo não existe.

Nos saves oficiais verificados, a Série A 2027 tem 20 clubes e 380 confrontos e a Bundesliga 2027/28 tem 18 clubes e 306 confrontos, com uma única edição distribuída entre dois anos civis. O catálogo lista 96 países e 200 divisões ou grupos. A materialização esportiva atual depende do alinhamento de cada edição. Copa externa, alcance internacional, grupos paralelos e torneio secundário foram exercitados com calendários persistidos em QA. A carreira explicita a indisponibilidade quando os dados da edição estão incompletos. A ficha não apresenta lances ou estatísticas que ainda não foram gravados.

O contrato do calendário permanece de leitura. Nenhuma migration nova integra esta entrega. As 84 migrations que já sustentam a R4 foram verificadas em PostgreSQL 18.7. O mapa de leitura descreve as fontes, o escopo do caminho transversal, as versões e a origem das projeções. A matriz de QA distingue fatos no catálogo oficial de cenários raros preparados em fixture.

- [Mapa da leitura](evidencias/TASK-028/mapa-leitura.md)
- [Matriz QA C01–C18](evidencias/TASK-028/qa-matriz.md)
- [Ocorrências e reparos](evidencias/TASK-028/achados.md)
- [Comparação do relógio no PC T](evidencias/TASK-028/desempenho.md)
- [Registro de retomada](evidencias/TASK-028/RETOMADA.md)

## Verificações no PC T

- PostgreSQL 18.7 em instâncias QA de loopback com nome, marcador, identificador do cluster, proprietário e papel de execução conferidos. O banco novo do Vitest em 55434 e o banco novo do navegador em 55435 receberam as migrations pelo provisionador oficial. A base oficial de 55428 já estava preparada e foi reutilizada.
- O recorte de calendário, liga e copa passou 182 testes em 18 arquivos. O recorte específico da TASK-028 passou sete testes em dois arquivos. O Vitest ordinário reaproveitado passou 534 testes em 78 arquivos durante a implementação. O Vitest ordinário em ambiente novo passou 538 testes em 79 arquivos depois da ampliação dos casos.
- Lint, typecheck, arquitetura, build, conferência de migrations e checagem do diff passaram na validação local. O teste HTTP especializado da TASK-024 ficou fora da suíte local ordinária. Os workflows especializados da TASK-024 ficaram fora da execução.
- A matriz contém as reaberturas com API e worker reiniciados, os casos por viewport e os resultados independentes de classificação, prorrogação e pênaltis. As capturas usam Chromium desktop ou configuração móvel emulada, conforme o arquivo.
- Nos dois pares oficiais, a candidata atingiu no máximo 607 ms no dia comum, 3,307 s no fechamento e 463,1 ms na virada civil até data, caixa e ação utilizáveis. A última prévia esportiva apareceu depois, dentro dos tempos discriminados no relatório. Os saldos em centavos e a revisão final coincidiram.

## Responsabilidades executadas

- **Engenheiro de software.** Rastreou as consultas e separou o índice de próximas partidas, a publicação, pendências, resultados externos e classificação. Delimitou catálogo efetivamente materializado e disponibilidade de torneios.
- **Desenvolvedor.** Integração PostgreSQL, navegação e componentes. Corrigiu a leitura do desempate, as rotas diretas e os dois problemas de layout reproduzidos em paisagem.
- **QA tester.** Oráculos independentes, contas e saves isolados, reabertura com processos novos, provas de navegador, screenshots e conferência de regressões. Matriz por caso e reprodução versionadas.
- **Coordenação.** Acerto documental da TASK-027, integração e publicação. Provas oficiais, volumes SQL e HTTP, comparação pareada do avanço, QA novo e reaproveitado e proteção dos bancos pessoais.

## Revalidação local da segunda candidata

As duas execuções completas usaram o código e os testes de `50e074d4b7746b59bb9b4c9ca01cab791a94ddd0`. O commit publicado `5ced10b809d818a9ef12ad72e183f67512a98b24` acrescentou somente documentação e tem o mesmo diff de produto, testes e dependências.

| Ambiente Chromium | Base inicial | Resultado | Duração |
| --- | --- | --- | ---: |
| QA novo, porta 55436, cluster 7724450952920557828 | 84 migrations, zero contas, saves e versões de catálogo | 46 aprovados, dois opt-ins pulados | 6,1 min |
| QA reaproveitado, porta 55433, cluster 7724443657898307568 | 84 migrations, uma conta sintética, três saves e quatro versões de catálogo | 46 aprovados, dois opt-ins pulados | 5,9 min |

Cada execução teve um 5xx previsto pelo teste de recuperação e zero inesperado. O cenário de escudos, F06, P03, criação da carreira em 667×375 e as duas provas de histórico e paginação passaram em ambos os ambientes. As suítes seguiram `npm run test:e2e` com `E2E_RETAIN_TEST_ACCOUNTS=1`, seguindo o perfil de CI. Os últimos ensaios deixaram somente suas contas sintéticas nas bases descartáveis. Bancos de teste foram encerrados por identidade após liberação das sessões, com dados preservados. O serviço pessoal na porta 5432 continuou ativo.

[Primeira revisão independente e reprodução da falha de CI](evidencias/TASK-028/sol-rodada1.md) · [Reparo dos casos e prova de escudos](evidencias/TASK-028/qa-sol028.md)

## Publicação e revisão técnica

O código e as evidências da candidata `5ced10b809d818a9ef12ad72e183f67512a98b24` foram publicados por push normal em `origin/homologação`. A [CI #126](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52377899981) conferiu esse SHA e passou 538 Vitest e 46 Chromium, provisionamento, migrations, lint, typecheck, arquitetura, limpeza do banco efêmero e build. Um Vitest e dois cenários Chromium opt-in da TASK-024 ficaram pulados. O navegador registrou um 5xx esperado e zero inesperado.

O **revisor independente GPT-6.2 Sol**, modelo `gpt-6.2-sol`, emitiu [parecer favorável vinculado ao mesmo SHA](evidencias/TASK-028/sol-rodada2.md). Além das provas da equipe, reconciliou classificação e copa com consultas próprias, conferiu escudos oficiais após reordenar 20 clubes, validou avanço com GET esportivo retido e passou 16 cenários Chromium no reteste. A primeira rodada bloqueou a entrega por dois defeitos de navegação e pela premissa do teste de escudos. Os reparos passaram na repetição independente e na CI #126.

## Revisão corretiva R3 · PC T, 29/12/2026

A revisão externa encontrou uma divergência entre a janela de uma partida adiada e o filtro do calendário, uma final única rotulada como ida e uma ficha de copa que levava ao diretório nacional. O QA reproduziu os três casos no SHA publicado da R2. O quarto achado era a orientação de iniciar um worker adicional. O supervisor já inicia os três componentes.

A R3 aplica a interseção da janela antes da paginação, deriva o rótulo da regra da fase e navega com os dados da edição recebida do backend. O jogador pode voltar à origem ou abrir diretamente o torneio. As provas incluem liga oficial, copas sintéticas persistidas pelo agendador, banco local isolado e Chromium.

[Reprodução anterior](evidencias/TASK-028/r3/reproducao.md) · [Matriz de regressão e capturas](evidencias/TASK-028/r3/qa-matriz.md) · [Supervisor e comparação de desempenho](evidencias/TASK-028/r3/supervisor-e-desempenho.md)

O Sol concluiu a revisão técnica do SHA publicado e a CI #130 passou. A matriz R01–R08 inclui as duas suítes locais, a comparação pareada das leituras e o teste do supervisor. [Validação R3](evidencias/TASK-028/r3/validacao.md) · [Parecer da candidata final](evidencias/TASK-028/r3/parecer-sol-ci.md)

## Como experimentar no PC T

Abra `C:\w\t028r3` no VS Code. Com a configuração de desenvolvimento local do [guia de ambiente](../ambiente-local.md), rode `npm run dev` nesse diretório e acesse `http://127.0.0.1:5173`. O supervisor inicia a API, o frontend e o worker que processa a criação da carreira e o avanço do dia. Para encerrar os três processos, pressione Ctrl+C nesse terminal. A TASK-028 utiliza a migration 0084 da R4.

Na R2, os QAs de prova foram isolados e o checkout original em `C:\Pj\FUTEBAS`, a árvore da R4 e os saves pessoais foram preservados.

- TASK-027 `APROVADA`, com aceite pessoal no commit documental separado `077668c27e7fb54ff7157e6c3798adb0a79e4ffd`.
- TASK-028 R3 `APROVADA`, com [aceite pessoal de Lucas em 29/12/2026](../decisoes/2026-12-29-aceite-task-028-r3.md).
- TASK-029 `NAO_INICIADA`.
