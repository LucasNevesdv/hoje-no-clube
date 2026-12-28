# TASK-028 · QA independente

## Ambiente e segurança

PC T, Windows, Node.js 26.14.0, npm 11.21.3, Chromium 158.0.8127.18 e PostgreSQL 18.7. O QA usou o cluster `7724406066164908276` em `127.0.0.1:55429`, banco `gestor_futebol_test`, owner `futebas_migrator`, papel de execução `futebas_app`, marcador `futebas:task-004:test` e 84 migrations. Ambiente verificado antes dos testes. O cluster iniciou e terminou com a mesma conta e os mesmos dois saves preexistentes. A limpeza, restrita às duas rodadas ordinárias, removeu seis contas e oito saves descartáveis que o perfil de teste tinha retido. Os catálogos de teste foram importados em versões sintéticas sem mudar a versão ativa.

A campanha começou da base `ee22c4d`, com a candidata no checkout auxiliar `C:\w\t028`. C02 e C07 usam ligas, países, fases e placares sintéticos. C09 e C10 usam copas publicadas pelo scheduler na fixture, com oráculos de resultado independentes. Os torneios e os tempos obtidos no catálogo oficial constam em [desempenho.md](desempenho.md) e na [entrega](../../TASK-028.md).

## Matriz de resultados

Em 28/12/2026, o reteste após o ajuste visual em `79d9a61` passou os 14 testes Playwright em 1 min, com zero falhas, zero cenários pulados e zero respostas HTTP 5xx inesperadas no backend. São 12 cenários da TASK-028 e dois de regressão, a central de 13 painéis e o elenco da TASK-017. A ampliação focada da troca de grupo e fase e da abertura intercontinental passou em 10,9 s. O recorte Vitest passou os três testes em 8,32 s, com processos HTTP reais, worker CLI e PostgreSQL.

| Caso | Oráculo e resultado | Canal |
|---|---|---|
| C01 | Login, Continuar jogo e clique no conteúdo dos cards. O jogo da prévia tem mesmo ID, clubes, data e motivo na agenda. A tela Competições abre diretamente a classificação vinculada à prévia. O clube do gestor apareceu em 1º, 2º e 4º em três saves, com quatro clubes por tabela. | Chromium, API e PostgreSQL |
| C02 | Carreiras iniciaram em 04/01 e 01/07. Os resultados de 31/12/2027 e 01/01/2028 têm a mesma edição cruzada e chaves edição + confronto distintas. As consultas civil e mensal concordaram. | Chromium, API e PostgreSQL |
| C03 | O save A conservou a data 11/08, anterior 10/08, o motivo chuva, os clubes e o ID. A API reiniciou de PID 1724 para 25764 e o worker de 9780 para 14864. O save B conservou 10/08. Revisões observadas 2 e 0. Snapshot anterior rejeitado com 409. | HTTP em subprocessos e PostgreSQL, com reabertura no Chromium |
| C04 | O jogo adiado reapareceu em um contexto de navegador novo. A revisão que publicou 13/09 removeu a pendência, introduziu uma ocorrência na agenda e atualizou o próximo compromisso para o mesmo ID. | Chromium, API, scheduler e PostgreSQL |
| C05 | `0×0` confirmou um resultado válido. Uma partida de 04/01 ficou `today` e outra de 03/01 ficou `overdue` com placar ausente, de acordo com o relógio. O recorte ao fim do calendário devolveu lista vazia. | Chromium, API e PostgreSQL |
| C06 | A tabela derivada à parte concordou com a classificação dos quatro clubes em três saves. O cenário base ordenou C/A/B/D com 4/4/3/0 pontos e saldos +2/+1/+1/−4. Foram sete gols pró e sete contra. | Vitest, Chromium, API e PostgreSQL |
| C07 | No grupo de confronto direto incompleto, B ficou acima de A com três pontos e saldos +2 e +1. Com regras intercaladas, B ficou acima de A com seis pontos e saldos +4 e +3. No navegador, trocar fase retirou a partida do grupo e voltar recuperou o mesmo ID e placar. O filtro de rodada devolveu o mesmo ID da primeira partida. | HTTP e PostgreSQL, com navegação de fase e classificação no Chromium |
| C08 | A reordenação da tabela acompanhou `clubId` em cada linha, inclusive nos dois homônimos União Atlética. O nome longo continuou identificável e o escudo sem mapeamento exibiu o substituto neutro. | Chromium, API e PostgreSQL |
| C09 | Grupo com placares 2×0 e 1×0, final em ida e volta, agregado 2×2 e vitória de B por 5×4 nos pênaltis. Outro confronto empatou no tempo regulamentar e foi decidido por 1×0 na prorrogação. O detalhe preservou base, prorrogação e pênaltis separados. A fase posterior voltou como pendente. O PostgreSQL confirmou que o jogo de volta veio só do plano publicado. | Chromium, API, scheduler e PostgreSQL |
| C10 | Liga nacional de outro país, competição continental principal e secundária, intercontinental e nacional sem calendário. Paginação de tamanho 1 deu itens distintos. Confederação e busca limitaram a resposta à secundária. Navegação abriu uma partida da secundária, mostrou sede neutra na intercontinental e distinguiu torneio sem calendário de busca vazia. | Chromium, API e PostgreSQL |
| C11 | Abertura por URL, Voltar/Avançar, recarga, retorno de foco e rolagem à partida, teclado na lista e toque no card. Emulação em 844×390, 740×360 e 390×844 com aviso de rotação e recuperação do contexto. | Chromium desktop e emulado |
| C12 | O mesmo clube tinha datas, adversários, posição e saldo diferentes em A e B. A resposta de A foi obtida do backend e liberada após B renderizar. B manteve 05/01, outro adversário, o escudo associado e saldo zero. | Chromium, API e PostgreSQL |
| C13 | Conta externa recebeu o mesmo 404 de save inexistente em resumo, página 2 e detalhe. O cookie da sessão expirada foi mantido e recebeu 401, assim como a sessão ausente. Save em preparação respondeu 409 e, após remoção pela aplicação, 404. Parâmetros fora do contrato foram rejeitados. | Chromium, HTTP e PostgreSQL |
| C14 | Um GET recebeu 503 injetado e outro perdeu a conexão. Em cada caso o botão local recuperou as informações sem esconder o avanço. Foram quatro GETs do navegador, dois com falha controlada e dois recuperados. | Chromium, API e monitor HTTP |
| C15 | Worker abriu `snapshot_v1` e calendário com revisão zero. `catalog_base_v2` foi exercitado em cenário distinto. A cópia válida foi carregada pelo mecanismo `PostgresSaveRecovery`. As leituras preservaram revisões, versões de linhas, contagens de eventos e outbox. | Chromium, HTTP, worker CLI e PostgreSQL |
| C16 | Avanço normal pela central mudou 04/01 para 05/01. Novo avanço até 06/01 terminou com resposta financeira anterior ainda retida. Após liberá-la, o caixa e a data permaneceram coerentes. Remarcação esportiva na mesma data mudou a revisão para 2 nas duas prévias. | Chromium, HTTP, worker e PostgreSQL |
| C17 | Grupo curto, rodada única, dados parciais, filtro sem interseção, busca sem resultado e virada civil. O país e o torneio vieram do catálogo da carreira. | Chromium, HTTP e PostgreSQL |
| C18 | Primeira abertura 190 ms até uso e 253 ms até as prévias. Reabertura 177 ms até uso e 202 ms até as prévias. No avanço, commit observado em 484 ms, tela utilizável em 617 ms e prévias em 729 ms. No percurso inteiro houve 27 HTTP, cinco de resumo esportivo e nenhum de paginação da agenda ou do explorador. A medição oficial de worker e consultas está documentada à parte. | Chromium e instrumentação oficial |

## Defeitos reproduzidos

- **T028-DEEP-01 · S2.** Com sessão válida, abrir diretamente `/career/{saveId}/competitions?edition={editionId}` voltava ao quadro Meus jogos. A lista de rotas privadas do bootstrap de autenticação não reconhecia os destinos esportivos. Depois da alteração, o cenário passou por URL direta, Voltar/Avançar e recarga do detalhe.
- **T028-CUP-01 · S1.** Dois jogos com agregado regulamentar 2×2 e 1×0 na prorrogação da volta permaneciam como disputa em aberto na camada de apresentação. Depois de ler o desempate com o motor de domínio, a fixture confirmou o vencedor nos dois cenários independentes, na prorrogação e nos pênaltis.
- **Regressão prévia da TASK-017.** A execução remota #124 falhou após filtrar goleiro, ordenar por overall e recarregar. As rodadas locais abriram a ficha de Morgan Keeper, preservaram os filtros após recarga, mantiveram teclado e toque e conferiram 50 atletas no save A e 49 no B. Antes da recarga, a prova confirma campo de nome vazio, nome ausente na URL, posição `GK`, ordem `overall` e a linha de Morgan. As capturas dos testes legados usam o diretório de saída do Playwright para preservar as evidências históricas versionadas. A causa da falha remota ficou sem reprodução local.
- **T028-UX-01 · S2.** Na primeira dobra a 844×390, a central exibia identidade, data, caixa e o avanço, com as informações esportivas abaixo da dobra. Em 1440×900, apenas o próximo jogo começava a aparecer e a arte do painel Calendário concorria com o nome longo do adversário. Após compactar o relógio e agrupar os painéis de Jornada, as asserções geométricas confirmaram adversário, primeira posição e botão de avanço integralmente visíveis em 844×390 e a linha do gestor visível em 1440×900. No erro recuperável, o alerta, o botão de nova tentativa e o avanço ficaram na primeira dobra. O reteste focado passou 3/3 em 14,8 s.
- **T028-UX-02 · S2.** A suíte ordinária independente encontrou a borda inferior do card Próxima partida em 388,734 px na janela de 667×375, após o ajuste visual. No reteste do desenvolvedor, a borda do card ficou em 365,234 px em 667×375 e 374,141 px em 844×390, sem extravasamento horizontal. O botão de avanço foi medido à parte e permaneceu focável, com 148×44 px. O cenário legado de paisagem e C11 passaram, dois casos em 18,5 s. A matriz mantém separada a medição independente executada pelo QA em 844×390 e 740×360.

## Arquivos de prova

- [Central desktop](ui/qa-c01-central-desktop.png), [calendário](ui/qa-c01-calendario-desktop.png), [tabela](ui/qa-c08-tabela-desktop.png), [copa](ui/qa-c09-copa-desktop.png), [detalhe](ui/qa-c09-copa-detalhe-desktop.png), [torneio secundário](ui/qa-c10-secundaria-desktop.png) e [intercontinental](ui/qa-c10-intercontinental-desktop.png).
- [Central em 844×390](ui/qa-c11-central-paisagem.png), [competições em 844×390](ui/qa-c08-tabela-paisagem.png), [linhas da tabela em 844×390](ui/qa-c08-tabela-paisagem-linhas.png), [competições em 740×360](ui/qa-c11-tabela-paisagem-menor.png) e [aviso em retrato 390×844](ui/qa-c11-orientacao-retrato.png).
- [Filtro sem jogos](ui/qa-c17-calendario-vazio-desktop.png), [busca vazia](ui/qa-c17-vazio-desktop.png), [erro recuperável](ui/qa-c14-erro-recuperavel.png) e [tempos e rotas sanitizados do navegador](qa-c18-browser.json).

## Reprodução

Com o ambiente QA verificado, exporte suas URLs de teste e execute os dois recortes. No PC T, o banco sintético e a infraestrutura de navegador usaram as portas 55429, 4282 e 4293.

```powershell
npm test -- backend/tests/integration/task028-sports-qa.integration.test.ts
npm run test:e2e -- frontend/tests/e2e/task028-sports.spec.ts frontend/tests/e2e/saves.spec.ts --workers=1 --grep 'TASK-028|TASK-017: elenco completo|percorre os 13 painéis'
```

## Critérios em ambiente oficial

O QA sintético verifica formatos e fronteiras que a base oficial desta versão ainda não materializa. A prova do catálogo oficial deve acompanhar a candidata publicada. O recorte independente de QA passou e os defeitos confirmados têm reprodução e reteste registrados. O parecer final da entrega também depende da CI por SHA, do desempenho oficial e da revisão independente.
