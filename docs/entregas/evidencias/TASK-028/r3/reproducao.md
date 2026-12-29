# TASK-028 R3 · Reprodução antes da correção

Em 29/12/2026, o QA executou os três reprodutores em `a2bd022f427c29e008e473fd451e1b5b16a1c1d9`, antes da primeira alteração de produto. O PostgreSQL 18.7 nativo foi provisionado em um cluster novo, sistema `7724680569188437840`, em `127.0.0.1:55437`. O banco `gestor_futebol_test` tinha marcador `futebas:task-004:test`, dono e papel de migração `futebas_migrator`, papel da aplicação `futebas_app`, 84 migrations, zero contas, zero saves e zero outros clientes antes da primeira fixture. A origem foi um initdb vazio. Os testes usaram Node 26.14.0, Chromium 158.0.8127.18 e portas HTTP 4307/5307.

## R3-01 · Pendência fora do mês e do ano

O worker criou uma carreira sintética com data mundial de 01/01/2027. A publicação de revisão 1 continha o jogo nativo de 10/08. A revisão 2 por chuva levou o jogo a 11/08, verificado por GET autenticado. A revisão 3 deixou o mesmo jogo sem data. O oráculo civil independente enumerou a presença esperada em cada mês antes das leituras. A identidade interna foi conferida no agendador e a dupla pública edição/partida recuperada antes da remarcação foi conferida no leitor e na API.

| Período | Esperado | Scheduler 027 | Leitor 028 | HTTP autenticado |
| --- | ---: | ---: | ---: | ---: |
| Agosto/2027 | 1 | 1 | 1 | 1 |
| Setembro/2027 | 0 | 0 | 1 | 1 |
| Janeiro/2028 | 0 | 0 | 1 | 1 |
| Agosto/2040 | 0 | 0 | 1 | 1 |

Comando `npm test -- task028-sports-qa -t R3-01`. O caso selecionado falhou. A primeira execução usou a janela de 10 a 15/08 da fixture anterior. Em uma segunda árvore no mesmo SHA, o QA repetiu a execução com a fixture final de 10 a 12/08. Os quatro períodos produziram os mesmos números da tabela. A data mundial de janeiro é a de criação da carreira de teste.

## R3-02 · Final única anunciada como ida

No Chromium desktop, o QA entrou pela tela de login, abriu a carreira, acessou Competições, escolheu Continentais e a Taça Continental Secundária QA. O clique na única partida abriu a ficha. A regra persistida da fase era mata-mata com um jogo e a partida tinha índice técnico 1. Tanto a linha da lista como o cabeçalho da ficha exibiram **Final · Rodada 1 · Ida**. O cenário anterior comprovava a existência da partida secundária sem conferir o rótulo.

## R3-03 · Nome do torneio abre o diretório nacional

Na mesma sequência de menu, o clube do gestor não participava da final secundária. Ao clicar no nome do torneio na ficha, o endereço manteve a edição, `tab=results` e `phaseId=final`. Faltaram alcance e região. A requisição do diretório pediu `scope=national` e o botão Continentais retornou `aria-pressed=false`. A edição continental continuou visível. Os testes anteriores entravam diretamente na edição com alcance explícito.

Comando dos dois casos de navegador `npm run test:e2e -- task028-sports.spec.ts --grep 'R3-02|R3-03'`. Os dois cenários selecionados falharam por suas asserções de produto. O monitor registrou zero HTTP 5xx. As copas foram publicadas em dados sintéticos identificados de QA.
