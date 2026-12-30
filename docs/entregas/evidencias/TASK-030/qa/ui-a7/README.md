# TASK-030 — QA de navegador no produto a7b4b20

## Ambiente e segurança

Produto conferido no remoto `origin/homologação`: `a7b4b2021c558b4af1ed81f29b377d7e566b55b0`. A execução usou o checkout destacado `C:/w/q30ui`, sem `.env`, com SQL em LF e dependências compartilhadas por junction. Não houve diferença de produto em `backend/src`, `frontend/src` ou migrations; foram acrescentados somente os testes e o parâmetro opcional do helper de QA.

Node 26.14.0, PostgreSQL 18.7, Chromium 158.0.8127.18. API em 4450, frontend em 5450 e apenas o worker iniciado pelo servidor E2E normal. Banco `127.0.0.1:55477/gestor_futebol_test`, identificador `7725105350507342928`, diretório `C:/w/t030-runs/pg55477/data`, owner `futebas_migrator`, marcador `futebas:task-004:test`. Confirm-Targets conferiu as cinco URLs, papéis, owners, marcador, cluster e todos os checksums registrados; a 0091 foi aplicada incrementalmente com os bytes publicados. [Inventário final e 91 checksums](inventario-final.json).

Credenciais, cookies e traces brutas permaneceram fora do Git. O guard privado `C:/w/t030-runs/run-tests.ps1` executou `npm run test:e2e -- task030-players`, a partir do checkout isolado e do contexto `ctx55477-ui.ps1`. Não foram executadas suítes da TASK-024 nem usados os clusters 5432, 55475 ou 55476 nesta rodada de navegador. A exceção operacional C22 está documentada separadamente e continua limitada ao que Lucas autorizou; estes testes não reconstituem o pré-inventário da 5432.

## Cobertura e evidências

|Modelo|Ambiente real de execução|Resultado|Capturas|Oráculos SQL/HTTP|
|---|---|---|---|---|
|snapshot_v1|Chromium desktop 1440 × 900, mouse/teclado|Passou|[Impedidos](modelo-1-desktop-impedidos.png) · [Recuperado](modelo-1-desktop-recuperado.png)|[JSON](modelo-1-desktop-oraculos.json)|
|catalog_base_v2|Chromium desktop 1440 × 900, mouse/teclado|Passou|[Impedidos](modelo-2-desktop-impedidos.png) · [Recuperado](modelo-2-desktop-recuperado.png)|[JSON](modelo-2-desktop-oraculos.json)|
|snapshot_v1|Emulação Chromium 844 × 390, hasTouch/isMobile verdadeiros|Passou|[Impedidos](modelo-1-paisagem-impedidos.png) · [Recuperado](modelo-1-paisagem-recuperado.png)|[JSON](modelo-1-paisagem-oraculos.json)|
|catalog_base_v2|Emulação Chromium 844 × 390, hasTouch/isMobile verdadeiros|Passou|[Impedidos](modelo-2-paisagem-impedidos.png) · [Recuperado](modelo-2-paisagem-recuperado.png)|[JSON](modelo-2-paisagem-oraculos.json)|

Cada caso percorreu login → Meus jogos → Continuar jogo → clube → Elenco e táticas → busca sem resultado → Escalação. O menu foi usado com Enter no desktop e toque na paisagem. O navegador mostrou o atleta contundido no time-base de 04/01 e o suspenso da liga; a API rejeitou, com `422 players_ineligible` e identidades/motivos exatos, a inserção de ambos como titular e reserva. Foram quatro rejeições por caso, sem mudança persistida.

A lesão com retorno efetivo antes de 10/01 deixou o atleta disponível na projeção da liga dessa data, sem curar por leitura seu estado atual de 04/01. A suspensão da liga continuou ativa nessa liga e não se aplicou à copa de 05/01; nessa copa o lesionado ainda estava impedido. Reload, reabertura da carreira e outra aba conservaram os mesmos estados SQL. A copa QA foi adiada pelo scheduler para permitir avanço real do worker até 07/01 sem atravessar uma partida do gestor cuja jornada pertence à TASK-033. O teste de paisagem também conferiu o aviso em retrato e o retorno à edição ao girar.

Os efeitos são fixtures declaradas aplicadas pelo store030 real, não publicação oficial da TASK-032. A recuperação foi persistida por esse contrato QA após o avanço da data. O helper comum028 conserva exatamente seu comportamento padrão: o digest do documento sem a opção permaneceu `c4484336492b8be9eb509975f9e6f5c44cb4190ee8159c277fe7034ede484513`. A opção030 importa 22 profissionais por clube, 176 IDs únicos e dois goleiros por clube. Não se alteraram fixtures ou goldens029.

## Execuções e problemas encontrados no próprio teste

|Passagem|Aprovados|Falhos|Pulados|Tempo|Causa e tratamento|
|---|---:|---:|---:|---:|---|
|1|0|4|0|32,8 s|Fixture028 tinha somente um atleta de linha e um goleiro. Foi acrescentada opção de elenco válido pelo importador real.|
|2|0|4|0|16,6 s|A fixture não tinha compromisso futuro de copa do gestor; seus jogos estavam confirmados. Acrescentado compromisso QA futuro pelo scheduler.|
|3|0|4|0|14,0 s|Histórico confirmado até 03/01 era publicado com data mundial01/01 e corretamente rejeitado. O teste passou a avançar normalmente até04/01 e verificar o status de publicação.|
|4|0|4|0|17,6 s|Oráculo esperava lesão atual numa liga futura posterior à recuperação. Corrigido para comparar time-base, copa próxima e liga futura nas respectivas datas.|
|5|0|4|0|17,4 s|Locator alcançava artigo e imagem com o mesmo atributo. Restringido ao artigo do atleta, sem alterar asserção.|
|6|0|4|0|18,3 s|API direta sem Origin autorizado recebeu403 corretamente. O teste envia a mesma origem do navegador; não houve alteração da proteção.|
|7|4|0|0|24,2 s|Fluxo integral aprovado.|
|8, evidências|4|0|0|22,2 s|Mesmas asserções, com gravação explícita dos JSON sanitizados de oráculos para casos aprovados.|

As seis primeiras passagens são falhas de preparação/oráculo/harness, **não 24 defeitos de produto**. Nenhum resultado original foi apagado. Logs e traces dessas passagens estão preservados privadamente em `C:/w/t030-runs/ui-*-results` e `ui-*-run.log`; as contagens e tempos sanitizados estão em [execucoes.json](execucoes.json). Todas as oito passagens tiveram zero HTTP5xx esperado ou inesperado. Nenhum teste foi pulado. ESLint dos arquivos QA e typecheck passaram.

## Integridade e risco residual

Nos quatro casos finais, o estado passou de 04/01/2027, revisão9 e um lote de efeitos para 07/01/2027, revisão16 e dois lotes. O atleta lesionado passou de condição9200, lesão contusion e revisão1 para condição10000, lesão nula e revisão2. O suspenso conservou saldo0, suspensão1 e revisão1 na liga: datas sem partida e adiamento não cumpriram sua pena. Os JSON contêm as identidades exatas e os contextos consultados. Nenhuma leitura/reabertura gerou lote adicional.

A limpeza foi limitada às contas sintéticas criadas pelo helper. Ao final: zero contas, zero saves, zero registros de saúde, disciplina e lotes; três versões de catálogo QA permaneceram, sem reset global. Todos os 91 checksums continuam iguais aos arquivos publicados. As portas web foram encerradas normalmente. As oito capturas são reais e foram inspecionadas, mas não representam aceite visual de Lucas.

Parecer deste recorte: **não bloqueia tecnicamente os fluxos de elegibilidade exercitados no SHA a7b4b20**. A TASK-030 inteira continua dependendo das demais provas, da revisão independente Sol6.1 e da regressão dos trechos afetados no SHA final. A confirmação estatística e C20 não foram executados nesta rodada. O aceite da TASK-030 continua em aberto.
