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
