# TASK-029 R3 · Resultado no PC T

O código publicado em homologação inclui a leitura agrupada em `6d94075`, o agregado da IA em `92d34d7` e a reutilização de pesos em `7774c4654de527109b000a45fa309724029e0d51`. O GPT-6.3 Astra não identificou bloqueio de integridade após as correções. O fechamento combinado ainda excede o orçamento de 1.500 ms em QA e a TASK permanece em andamento. [Parecer da agregação](astra-rodada-8.md) · [Parecer mais recente](astra-rodada-9.md)

| Experiência ou recorte | Medição | Alcance da prova |
| --- | ---: | --- |
| Primeira cronologia do gestor sob carga de 1.663 jogos | 132,5 ms | Executor com entradas em memória, prioridade reservada e início do processo no relógio. A apresentação pelo botão Jogar ainda não foi integrada. |
| Mundo computado na janela do gestor | 1.479,7 ms | Mesmo cenário sintético. Último bloco validado entregue. Escrita, confirmação oficial e classificação ficaram fora do relógio. |
| Saída após a apresentação e rodada em até 200 ms | A verificar na jornada | Os efeitos da projeção foram relidos em outra prova. A jornada depende da integração oficial e da apresentação. |
| Dia comum até data, caixa, prévias e próximo clique | 298,7–593,8 ms | Produto em Chromium com API, worker e PostgreSQL reais em `7774c46`. |
| Virada civil e dez jogos nativos | 428,3–658,0 ms | Mesmo clique da virada real com carga esportiva paralela e releitura durável dos agregados em QA no SHA `7774c46`. |
| Fechamento financeiro isolado | 2.457,2–2.675,5 ms | Cinco avanços reais no SHA `07eca3f`. O avanço financeiro usa a mesma implementação no SHA mais recente. |
| Fechamento e dez jogos sobrepostos | 2.545,9–2.815,8 ms | Mesmo clique com carga de QA de outra data em `7774c46`. Cinco violações de 1.500 ms. A referência financeira de 5.000 ms foi respeitada. |
| Lote de 1.663 jogos até commit e releitura | 1.318,0–1.461,1 ms | Estresse agregado de `7774c46` em PostgreSQL de QA. Dez passagens dentro de 1.500 ms. Pior tempo até commit de 1.416,3 ms. |

[Relógio do clique, worker e releitura](aditivo/agregacao-ia.md) · [Referência anterior à agregação](aditivo/qualificacao-executor.md) · [Projeção, durabilidade e falhas](qa-aditivo/qa-astra-wire.md)

## O que mudou e como foi conferido

- **Goleiro e cronologia.** O baseline deixou o gol vazio e produziu 402 gols em 402 chutes no alvo. A candidata designou um substituto responsável e o caso comparável teve 378 chutes no alvo, 151 gols e 227 defesas. O decodificador rejeitou as cinco adulterações reproduzidas inicialmente e os casos adicionais da revisão. O replay em processo novo preservou o resultado 1 × 8 e 311 eventos nos recibos V1 exercitados em PostgreSQL. [Reprodução](qa-baseline.md) · [Prova da candidata](qa-candidata.md)
- **Realismo.** No contraste sintético 85 × 35, a média do favorito caiu de 20,045 para 5,121 gols em 512 sementes, com 502 vitórias do favorito e dez empates. Em outra série de 512 sementes, o favorito venceu 506, empatou cinco e perdeu uma. A série construída de dez zebras produziu os mesmos resultados e eventos quando executada individualmente, em lote, em ordem invertida e intercalada. [Distribuições e contraprovas](qa-candidata.md)
- **Preparo de escalações.** A leitura agrupada e a reutilização da avaliação posicional mantiveram os mesmos resultados na comparação com os 3.326 clubes oficiais. A prova oficial com o seletor isolado caiu de 9,36 s na primeira execução para 439 ms. A leitura das sete colunas diretamente do PostgreSQL reduziu a mediana da leitura de 2.014,3 para 1.361,4 ms no piloto, seguida por igualdade dos dados em três pares entre os dois códigos publicados. [Tempos, CPU, consultas e digest](aditivo/perfil-preparacao.md)
- **Isolamento e recuperação.** O QA verificou rejeição de roster e semente trocados, cronologia adulterada e revisão obsoleta, além de interrupção de worker, cancelamento, contrapressão, retry, colisão de tentativas e ausência de resultados antes da publicação. A gravação comparou dois formatos em PostgreSQL com durabilidade preservada. Os bancos pessoais ficaram fora dos experimentos. [Procedimento e evidências](qa-aditivo/qa-publicacao.md)

## Responsabilidades exercidas

- `engenheiro_software` definiu a ordem das dependências, o snapshot de leitura, o orçamento do clique e a fronteira da confirmação durável.
- `desenvolvedor` implementou a preparação agrupada, o cache, a fila com prioridade, o executor e as correções de integridade. Também reduziu a serialização da consulta de elenco, implementou a coleta agregada de fatos e verificou a reutilização de pesos.
- `qa_tester` reproduziu falhas esportivas e de concorrência, verificou equivalência por partida e mediu a projeção em PostgreSQL.
- O revisor GPT-6.3 Astra rodou contraprovas inéditas em checkout e bancos de QA próprios. Reavaliou as correções por SHA e confirmou a última projeção com dados reais e sobrescritas.

## Proteção do ambiente e reprodução

O checkout pessoal permaneceu na versão e no estado em que foi encontrado. O trabalho usou worktrees separados. O catálogo oficial foi reaproveitado em clones de QA, sem copiar saves de outra máquina. Os destinos de escrita foram conferidos por porta, diretório, identificador de cluster, papel, dono e marcador. O catálogo da carreira usada como fonte da prova esportiva foi acessado em transação somente leitura. A projeção de resultados foi gravada em 55450 com durabilidade e invariantes habilitadas.

O PC T usou Windows, Ryzen 5 5600GT, 15,37 GiB de RAM e SSD NVMe. O ambiente verificado usou Git 2.56.1.windows.2, Node.js 26.14.0, npm 11.21.3, PostgreSQL 18.7, Playwright 1.65.0 e Vitest 5.1.0. As suítes ordinárias foram iniciadas em 55461 e 55462 com as 84 migrations e sem contas, saves ou catálogos, e em 55456 e 55455 com catálogo de QA já preparado. A prova com catálogo oficial usou o clone dedicado 55458.

As medições registram qual relógio cobre cada fase. As comparações conferem fatos e não somam tempos de corridas independentes. O navegador acompanhou o job e releu o estado útil, e as 15 confirmações finais foram verificadas outra vez no PostgreSQL. [Comandos, matriz e amostras](aditivo/qualificacao-executor.md) · [Procedimento do navegador](aditivo/avanco-referencia.md)

## Verificação da entrega

Em `7774c46`, passaram `npm run lint`, `npm run typecheck`, `npm run verify:architecture`, `npm run build` e `git diff --check`. Os 43 testes focados de agregado, cronologia e executor passaram nesse SHA. A execução dos recibos antigos no PostgreSQL foi repetida nele e manteve 311 eventos e placar de 1 × 8 em cada modelo de armazenamento.

A suíte ordinária no PC T aprovou 668 testes e 90 arquivos tanto no QA novo 55461 quanto no QA com catálogo reaproveitado 55456. O filtro local excluiu somente a suíte opt-in especializada da TASK-024. As duas execuções usaram o mesmo SHA da CI final.

As duas suítes locais de Chromium também passaram, com 53 cenários em cada uma, dois pulos opt-in e zero HTTP 5xx inesperado por execução. A primeira usou o QA novo 55462, e a segunda usou o QA 55455 com catálogo e carreiras de teste já existentes. [Inventários e totais locais](aditivo/verificacoes-locais-7774c46.json)

As correções de agregação passaram na CI #169, e o código de referência do agrupamento passou na CI #164 depois de repetir o cenário de busca no elenco. A CI #172 concluiu com sucesso no SHA final, com 668 testes Vitest e 53 Chromium aprovados, um teste Vitest e dois Chromium opt-in pulados, build concluído e zero HTTP 5xx inesperado. [CI #164, segunda tentativa](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52544922260/attempts/2) · [CI #169](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52562738289) · [CI #172 do código final](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52564055711)

A execução manteve fora a bateria especializada da TASK-024. A jornada com botão Jogar, publicação esportiva oficial e resultados ao apito segue no escopo já documentado das TASK-032 e TASK-033. Os limites verificados neste relatório pertencem aos respectivos caminhos medidos.
