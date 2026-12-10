# Fixture sintética do catálogo

`backend/tests/fixtures/catalog/catalog-small-v1.json` é um conjunto fixo de teste no formato `futebas-paises-enriquecidos-v2`. O campo `_fixture` marca a origem sintética e `fullCatalogEligible: false`. Não contém regulamentos reais nem pode substituir o JSON oficial de 96 países.

## Cenários e contagens

| Registro | Quantidade |
|---|---:|
| País sintético | 1 |
| Divisões | 2 |
| Clubes | 3 |
| Estádios | 3 |
| Treinadores | 3 |
| Atletas vinculados | 4 |
| Atleta livre | 1 |
| Ocorrências de atletas | 5 |

A divisão anual usa a temporada de teste `2027`; a divisão cruzada usa `2026/2027`. Os três clubes têm caixas sintéticos diferentes (50.000, 8.000.000 e 320.000 unidades de jogo) e capacidades de estádio distintas. `limites_teste` registra limites de elenco/inscrição para cenários futuros; não é regra de jogo aprovada. Dois registros chamados `Alex Example` têm IDs de ocorrência distintos. Ao inicializar a reconciliação de teste, cada um recebe identidade própria até existir uma decisão explícita.

Os registros e parâmetros foram criados para testes. A fixture omite pesquisa de competições, regulamentos, calendário de partidas, histórico e estado de carreira. Nenhum campo sintético deve ser interpretado como fato real.

## Carregar e conferir no PostgreSQL

Na raiz do projeto, execute:

~~~powershell
npm run catalog:fixture:verify
~~~

O comando lê somente `gestor_futebol_test`. Antes de migrations ou gravações, confirma o nome e o marcador do banco e os papéis `futebas_app` e `futebas_migrator`. Ele não tem opção de limpeza. Importa a fixture usando o `ImportCatalog` e consulta o PostgreSQL por `QueryCatalog`. O importador em seu modo padrão mantém a barreira de contagens oficiais e rejeita esta fixture; o comando de teste habilita contagens reduzidas somente após confirmar o banco exclusivo de testes.

O SHA-256 fixo do arquivo é `0fad15fedb9c0751ec3b0266ea830cb3ec651db5a783c4db0a6250dad8ebfd4a`. Reexecutar o comando mantém a mesma versão e as mesmas contagens. Os testes de integração removem somente a versão identificada por esse SHA e pelo caminho exato da fixture, sempre após confirmar que a conexão é o banco de teste. Não usam `TRUNCATE`, não recriam o banco e não alteram `gestor_futebol_dev`.

A verificação consulta país/divisões, clubes da divisão anual, perfil do Northvale FC (elenco, treinador, estádio e limites sintéticos), valores financeiros sintéticos, o jogador livre e os dois homônimos por ID. Também confirma que os dois homônimos têm `person_id` distintos.

Para executar os testes específicos da fixture e do importador PostgreSQL:

~~~powershell
npm run test:catalog-fixture
~~~

O projeto usa Node.js 26.14.0 e npm 11.21.3 conforme `.node-version` e `package.json`.
