# Procedência dos recursos visuais — T01

Os recursos são servidos do pacote local; a interface não depende de imagens remotas.

## Escudos

| Arquivo | Fonte/crédito | Observação |
|---|---|---|
| `clubs/palmeiras.svg` | [Palmeiras logo.svg — Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Palmeiras_logo.svg), identidade visual da Sociedade Esportiva Palmeiras. | Marca do clube usada para identificá-lo no protótipo. |
| `clubs/corinthians-2026.png` | [Official Logo of Sport Club Corinthians Paulista crest 2026.png — Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Official_Logo_of_Sport_Club_Corinthians_Paulista_crest_2026.png), Fratino.koko, 7 set. 2026. | CC BY-SA 4.0; a arte é preservada integralmente e sem máscara circular. |

## Retratos

| Clube | Fonte/crédito | Arquivos e situação |
|---|---|---|
| Palmeiras | Sociedade Esportiva Palmeiras, [página oficial do elenco profissional](https://www.palmeiras.com.br/elenco/) e imagens de perfil ligadas nessa página. | 25 retratos recortados localmente. Os endereços individuais, nomes, IDs e arquivos estão em `apps/web/src/data/palmeiras-portraits.json`. |
| Corinthians | Confederação Brasileira de Futebol, [cadastro do Corinthians na Série A de 2026](https://www.cbf.com.br/futebol-brasileiro/times/campeonato-brasileiro/serie-a/2026/20001) e perfis individuais indicados no manifesto. | 7 retratos locais aprovados visualmente; fontes individuais, nomes e resultados da revisão estão em `apps/web/src/data/corinthians-portraits.json`. |

Os PNGs de atletas são recortes locais das imagens oficiais listadas nos manifestos; nenhum rosto foi gerado. As fotografias não confirmadas não são substituídas por imagens de outro atleta. A utilização no protótipo local segue a premissa de conteúdo licenciado fornecida pelo responsável pelo projeto; o crédito e a fonte permanecem registrados por atleta para o tratamento de direitos previsto no produto.

## Ausência e integridade

- O retrato antigo de Raphinha não representa atleta dos elencos e foi removido do pacote público e dos dados de T01.
- Palmeiras: 25/25 profissionais têm retrato; os 9 emprestados ainda não passaram por busca individual de retrato.
- Corinthians: 7/39 registros têm retrato verificado no pacote. Nove recortes ficaram fora por erro técnico de enquadramento e 23 imagens ainda não foram revisadas/adquiridas; ambos os casos aparecem com ícone genérico e identificadores distintos no catálogo/manifesto. Não há ausência genuína confirmada.
- Corinthians: os 5 emprestados para fora também não passaram por busca individual de retrato.
- Nenhuma das 7 imagens locais aprovadas apresentou erro de arquivo/formato. O fallback genérico também foi validado em isolamento para um erro de carregamento.
