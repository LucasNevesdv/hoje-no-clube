# TASK-027 R4 · reteste financeiro no PC T

Código financeiro `eca09b6874f1b5782d91d8362952eb80a7618332`. Harness `5fa2ad266427b87d4f54d4751223e561e280493f`. Provas em PostgreSQL 18.7, cluster descartável `7724405684746170900`, porta 55428 e Chromium do projeto.

| Cenário do resumo mensal | HTTP 500 antes | HTTP 500 após |
| --- | ---: | ---: |
| Elenco de 50 para 49, sem corte na fixture anterior | 4 | 0 |
| Elenco vazio, sem contratos e cortes na fixture anterior | 2 | 0 |
| Táticas, elenco de 50 para 22 | 6 | 0 |

A preparação agora escreve a retirada de vínculo, o contrato liberado e o corte datado no mesmo cliente e transação. A fixture de zero jogadores testa deliberadamente o estado vazio. A seleção de 22 preserva livres, outros clubes e o segundo save. A prova pelo navegador confirma resumo HTTP 200, prévia, extrato e projeção de janeiro e fevereiro mediante SQL de leitura independente. Também verifica a abertura vinda da base preparada quando o ledger ainda não tem linha de abertura.

`npm run test:e2e -- frontend/tests/e2e/saves.spec.ts frontend/tests/e2e/api-http-monitor.spec.ts --grep 'TASK-017:|TASK-019:|TASK-023:|R4: o monitor'` retornou cinco aprovações em 1,7 min e o reporter registrou zero 5xx reais. A matriz de 1.056 alvos de clique executou 528 alvos na fixture e 528 no ensaio com dados oficiais. As duas provas isoladas do observador rejeitaram 500 inesperado em aba secundária e contexto de telefone e aceitaram uma resposta 503 intencional de retry com expectativa local.

O recorte nativo `npm test -- qa-r4-finance-temporal world-time-failure-classification --no-color` passou 24/24 em dois arquivos. A liberação com corte apenas futuro passou a devolver diagnóstico HTTP 409 seguro nos dois formatos. Cortes coerentes preservaram 193.548 e 245.161 centavos de janeiro. A falha injetada após vínculo e contrato reverteu a escrita antes do corte. A repetição gravou um único corte e deixou o outro save intacto.

Limites do recorte: a comprovação de origem combina [reprovação anterior](financeiro-antes.md), leitura no PostgreSQL e E2E direcionado. A suíte completa e o SHA integrado terão provas próprias.

## Janela histórica

A primeira guarda rejeitou indevidamente termos com vencimento natural durante a prova ordinária de 60 meses. O commit `ed8b6dcf39eb7124b1bdbe5d1b695f7750ab9908` preserva os termos com histórico aplicável, mantém a guarda para a transição sustentada apenas por termo futuro e inclui dois controles novos. A rodada conjunta `npm test -- finance-ledger finance-migration finance-recurring-loader qa-r4-finance-temporal --no-color` passou **26/26 em quatro arquivos**, com os dois formatos, 60 meses e centavos reconciliados. Na liberação e na transferência incoerentes, o HTTP 409 contém diagnóstico estável e a transação deixa o outro save intacto.

O observador de rede foi exercitado também com as injeções acionadas deliberadamente durante um teste temporário. Cada injeção 500 indevida em contexto secundário ou telefone fez o comando encerrar com código 1. O observador não depende de o erro aparecer na página principal. Os logs da injeção ficaram fora do repositório.
