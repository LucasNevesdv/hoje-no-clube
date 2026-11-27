# Relatório de execução — complemento da T01

## Referência e resultado

- Branch: `homologação`.
- Ponto de partida: `6d0d11a` (`feat: entregar painel do clube com as 15 funções (T01)`). O commit existente foi mantido como ancestral direto; o complemento foi feito em um novo commit na mesma branch.
- Corte da conferência dos elencos: 26/11/2026.
- Alvo visual: build Vite de produção servido por `vite preview`, Chrome headless, viewports de 390 × 844 e 1366 × 980 px.
- Resultado final: typecheck, lint, build, 8 testes unitários e 2 cenários E2E passaram. O E2E abre todas as 15 rotas nas duas larguras; verifica rolagem horizontal, navegação por teclado e retorno ao mesmo dia.
- O fluxo financeiro mantém estado entre rotas da mesma sessão do navegador. Recarregar a página perde esse estado; persistência é T05.

## Capturas

As capturas anteriores da central são as produzidas a partir de `6d0d11a`. As capturas anteriores do pré-jogo foram produzidas em um worktree temporário do mesmo commit; o worktree já foi removido.

| Cena | 390 px | 1366 px |
|---|---|---|
| Central antes | [central-390.png](./central-390.png) | [central-1366.png](./central-1366.png) |
| Central depois | [central-after-390.png](./central-after-390.png) | [central-after-1366.png](./central-after-1366.png) |
| Pré-jogo antes | [pregame-before-390.png](./pregame-before-390.png) | [pregame-before-1366.png](./pregame-before-1366.png) |
| Pré-jogo depois | [pregame-after-390.png](./pregame-after-390.png) | [pregame-after-1366.png](./pregame-after-1366.png) |
| Elenco do Palmeiras | [roster-palmeiras-390.png](./roster-palmeiras-390.png) | [roster-palmeiras-1366.png](./roster-palmeiras-1366.png) |
| Registros do Corinthians | [roster-corinthians-390.png](./roster-corinthians-390.png) | [roster-corinthians-1366.png](./roster-corinthians-1366.png) |
| Empréstimo contratado, parcelas e projeção | [loan-flow-390.png](./loan-flow-390.png) | [loan-flow-1366.png](./loan-flow-1366.png) |

## Elencos, situações e retratos

### Palmeiras

A página oficial lista 25 atletas no futebol profissional e 9 emprestados. Os 25 registros profissionais têm retrato individual do próprio Palmeiras, empacotado no projeto e verificado no navegador. Todos estão com disponibilidade por partida como “não confirmada”, pois a página do elenco não declara convocação, lesão ou suspensão no corte de 26/11. Os retratos dos 9 cedidos ainda não foram revisados; não foi inferida ausência genuína de foto.

**Profissionais (25):** Bruno Bertinato, Carlos Miguel, Marcelo Lomba, Alexander Barboza, Benedetti, Bruno Fuchs, Gustavo Gómez, Murilo, Agustín Giay, Khellven, Arthur, Jefté, Joaquín Piquerez, Andreas Pereira, Emiliano Martínez, Felipe Anderson, Larson, Lucas Evangelista, Marlon Freitas, Mauricio, Jhon Arias, López, Paulinho, Ramón Sosa e Vitor Roque.

**Emprestados para fora (9):** Aranha (Moreirense, até 30/06/2027), Bruno Rodrigues (Cruzeiro, até 31/12/2026), Caio Paulista (Grêmio, até 31/12/2026), Gilberto (Athletico-PR, até 31/12/2026), Luighi (New York City FC, até 31/12/2026), Micael (Inter Miami, até 31/12/2026), Raphael Veiga (América-MEX, até 31/12/2026), Rômulo (Novorizontino, até 31/12/2026) e Sorriso (Al Fateh, até 30/06/2027).

### Corinthians

A relação de times CBF da Série A de 2026 foi usada como universo cadastral: 39 nomes com Corinthians no campo “Clube Atual”. A separação abaixo evita interpretar ausência em uma delegação como saída do clube:

- **24 relacionados para Atlético-MG x Corinthians em 25/11:** Hugo Souza, Felipe Longo, Kauê Camargo, Matheuzinho, Pedro Milans, Matheus Bidu, Fabrizio Angileri, Gustavo Henrique, André Ramalho, João Pedro Tchoca, Raniele, André Luiz, Alex Santana, Breno Bidon, Rodrigo Garro, Charles, Matheus Pereira, Kaio César, Guilherme, Memphis Depay, Pedro Raul, Jesse Lingard, Vitinho e Dieguinho.
- **7 ausências descritas na semana:** Yuri Alberto e André Carrillo (suspensos); Gabriel Paulista (lesão); Allan (não viajou, opção técnica); Hugo Ferreira de Farias (não viajou); Zakaria Labyad e Kayke (em recuperação de lesão, retorno previsto para 2027). Esses estados valem para o jogo citado, não significam desligamento do clube.
- **8 registros CBF sem status individual confirmado no corte:** Bahia (Luiz Gustavo Lemos Carvalho), Nícollas Melo, Yago, João Vitor, Iago Machado, Gustavo Milani, Luiz Fernando e Matheus Corrêa. Permanecem listados como pendentes, não como saídas.
- **3 emprestados ao Corinthians, com acordo reportado até o fim de 2026:** Matheus Pereira (Fortaleza), Kaio César (Al-Hilal) e Allan (Flamengo). Estão dentro dos 39 registros e identificados como “emprestado ao clube”.
- **5 cedidos pelo Corinthians:** Matheus Donelli (Shabab Al-Ahli, até 31/12/2026), Cacá (Vitória; metas da obrigação de compra atingidas e venda encaminhada, ainda condicionada à permanência do Vitória na Série A), Félix Torres (Internacional, empréstimo até 31/12/2026), Diego Palacios (Universidad Católica, até o fim de 2026) e Ryan Gustavo (Fortaleza, até o fim de 2026). Cacá aparece no CBF com clube atual Vitória e não foi contado entre os 39 registros corintianos.

**Retratos do Corinthians:** 7 de 39 registros ativos têm recorte aprovado e arquivo local — Matheuzinho, Charles, Matheus Pereira, Memphis Depay, Pedro Raul, Vitinho e Yago. Nove recortes capturados foram reprovados por erro técnico de enquadramento e removidos do pacote: Kauê Camargo, Matheus Bidu, Breno Bidon, Guilherme, André Carrillo, Hugo Ferreira de Farias, Kayke, Bahia e Nícollas Melo. As outras 23 imagens não foram revisadas/adquiridas. Os três casos usam avatar genérico com estados diferentes no catálogo; nenhum deles foi classificado como ausência genuína confirmada. As fotos dos cinco cedidos também não foram revisadas.

**Divergência nominal:** o ge chama um atacante relacionado de “Gui Negão”; a lista CBF do clube e a súmula consultada usam “Guilherme”. A interface conserva “Guilherme”, registra a divergência e não cria um segundo atleta por suposição.

Os arquivos de imagem e procedências individuais estão em [`ASSET_SOURCES.md`](../../apps/web/public/assets/ASSET_SOURCES.md), [`palmeiras-portraits.json`](../../apps/web/src/data/palmeiras-portraits.json) e [`corinthians-portraits.json`](../../apps/web/src/data/corinthians-portraits.json). Os retratos são locais, não gerados, e o fallback de imagem foi testado isoladamente. Não foi encontrado erro de carregamento/formato nos 32 retratos aprovados (25 Palmeiras + 7 Corinthians).

## Matriz de interação das 15 telas

| Tela | Interação exercitada | Resultado observado no build | Escopo T01 / lógica de produto futura |
|---|---|---|---|
| Calendário | Avançar para abril e voltar a março; abrir jogo confirmado. | Mês atualizado, vazio de abril explicado; jogo confirmado abre o pré-jogo. Fases sem adversário e depois de eliminação permanecem informativas. | Navegação e estados demonstrativos; calendário oficial por edição em T13, T14 e T36. |
| Base | Trocar para Juniores e abrir Pedro Leme. | Detalhe do atleta demonstrativo aparece. | Interação local; captação e desenvolvimento em T25–T26. |
| Transferências | Buscar Lucas Evangelista e abrir o registro. | Detalhe visível; operação não é gravada. | Pesquisa local; negociação em T21–T24. |
| Financeiro | Filtrar crédito bancário, simular R$ 12.000, cancelar e tentar valor inválido. | Cancelamento mantém caixa em R$ 100.000; zero é rejeitado; sem crédito/dívida após cancelamento. | Registros de demonstração; T04/T31 conectam razão, save, banco e relatórios. |
| Estádio | Abrir obra de R$ 9,8 mi/11 meses e aplicar efeito. | Capacidade da sessão aumenta 2.800 lugares uma vez; botão fica desabilitado. | Proposta local; contratação/mando e custos em T30. |
| Bilheteria | Salvar ingresso padrão a R$ 200 e preço de final a R$ 250. | Revisão confirma os dois valores na sessão. | Valores não persistem; aplicação ao jogo em T29. |
| Troféus | Alternar Clube/Dirigente. | Acervo demonstrativo ou vazio explícito da carreira do dirigente. | Galeria de save em T32–T33. |
| Estatísticas | Alternar para Atletas e filtrar Copa do Brasil. | Destaque individual aparece; recorte da Copa mostra zero jogos. | Dados numéricos sintéticos; estatísticas de partidas/competições em T08, T15 e T38. |
| Redes sociais | Abrir, fechar e reabrir a primeira matéria. | Origem e repercussão aparecem; reler não soma novamente moral. | Feed sintético; notícias e eventos de moral em T19, T27 e T39. |
| Elenco | Abrir aviso demonstrativo, conferir Palmeiras e Corinthians, clicar em foto, fallback e cedidos. | Status por jogo/registro legível; 25/25 imagens Palmeiras e 7/7 imagens aprovadas Corinthians carregam; erro técnico e não revisão exibem avatar genérico; cinco cedidos aparecem separados. | Elenco/ficha de save e escalação em T08–T10/T26. O aviso de suspensão da T01 é demonstrativo e não afirma suspensão real de Marlon Freitas. |
| Próxima partida | Escolher rápida, fechar e escolher minuto a minuto. | Placar e linha de eventos determinísticos aparecem sem gravar resultado. | Prévia da T01; partida completa e registro em T11–T12, com regras de T35. |
| Funcionários | Abrir vínculo de Abel Ferreira. | Função e prazo divulgado aparecem; remuneração não divulgada continua explicitamente ausente. | Consulta demonstrativa; gestão em T20. |
| Contratos | Buscar Lucas Evangelista. | Salário/prazo/multa demonstrativos vinculados ao atleta e identificados como demo. | Sem negociação real; contratos em T22–T23/T37. |
| Patrocinadores | Abrir oferta demonstrativa. | Valor e condição de exposição aparecem; assinatura não é efetivada. | Termos fictícios; contratos em T28. |
| Outras competições | Alternar Portugal para Espanha. | Tabela local troca para LaLiga e exibe Atlético de Madrid. | Snapshot demonstrativo; mundo consultável em T13/T15/T16/T40. |

## Fluxo bancário verificado

Caixa inicial: **R$ 100.000,00**. Simulação de **R$ 12.000,00** cancelada sem mutação. A mesma proposta, em 12 meses a 1,8% ao mês, contratada uma vez: crédito único de **R$ 12.000,00**, caixa de **R$ 112.000,00**, uma dívida de **R$ 13.449,87** (R$ 1.449,87 de juros) e doze parcelas entre abril/2026 e março/2027. A projeção desconta a série uma vez, chegando a **R$ 98.550,13**, sem subtrair dívida do caixa disponível. Clique duplo foi bloqueado; a central e Financeiro exibiram os mesmos valores ao navegar por links internos. A sessão é volátil e isolada; razão/save definitivo em T04/T31 e persistência em T05.

## Fontes de reconciliação

- [Elenco profissional e emprestados do Palmeiras — fonte oficial do clube](https://www.palmeiras.com.br/elenco/), consultado no corte de 26/11/2026.
- [Lista CBF Corinthians — Série A 2026](https://www.cbf.com.br/futebol-brasileiro/times/campeonato-brasileiro/serie-a/2026/20001), base dos 39 cadastros e da exclusão de Cacá do grupo CBF corintiano.
- [Súmula CBF Atlético-MG x Corinthians, 25/11/2026](https://www.cbf.com.br/futebol-brasileiro/jogos/campeonato-brasileiro/serie-a/2026/atletico-mineiro-x-corinthians/832246?view=escalacao), confirmação oficial da partida e do registro de jogo.
- [Delegação e ausências do Corinthians — ge, 24/11/2026](https://ge.globo.com/futebol/times/corinthians/noticia/2026/11/24/com-garro-corinthians-chega-a-belo-horizonte-para-jogo-contra-o-atletico-mg-veja-relacionados.ghtml), relacionados, ausências e divergência Guilherme/Gui Negão.
- [Contratos por empréstimo de Matheus Pereira, Kaio César e Allan — ge, 28/10/2026](https://ge.globo.com/google/amp/futebol/times/corinthians/noticia/2026/10/28/stabile-buscara-candidatos-a-presidencia-do-corinthians-para-debater-renovacoes-no-elenco.ghtml).
- [Situação dos cinco cedidos pelo Corinthians — Central do Timão, 13/11/2026](https://centraldotimao.com.br/noticias/confira-como-estao-os-atletas-emprestados-pelo-corinthians/); para datas e clubes também foram registrados [Donelli/ge](https://ge.globo.com/futebol/times/corinthians/noticia/2026/07/09/corinthians-renova-o-emprestimo-de-matheus-donelli-com-clube-dos-emirados-arabes-ate-o-fim-do-ano.ghtml), [Félix Torres/Internacional](https://internacional.com.br/noticias/masculino/felix-torres-e-o-novo-zagueiro-do-inter), [Diego Palacios/ge](https://ge.globo.com/futebol/times/corinthians/noticia/2026/01/21/corinthians-empresta-palacios-para-clube-do-equador-ate-o-fim-de-2026.ghtml) e [Ryan/Fortaleza](https://2026.fortaleza1918.com.br/fortaleza-contrata-ryan-como-novo-meio-campista/).

## Comandos e validação

Executados em `apps/web` contra o build desta alteração:

```text
pnpm typecheck   PASSOU
pnpm lint        PASSOU sem erros ou avisos
pnpm test        8/8 passaram
pnpm build       PASSOU
pnpm test:e2e    2/2 passaram (15 telas, 390 e 1366 px, teclado/histórico, assets e empréstimo)
```
