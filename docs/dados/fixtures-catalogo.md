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

A divisão anual usa a temporada de teste `2027`; a divisão cruzada usa `2026/2027` e registra julho (`mes_inicio_temporada: 7`) como mês sintético de início para exercitar datas. Esse mês é exclusivo desta fixture e não é uma afirmação sobre uma liga real. A ocorrência `fixture-player-homonym-a` tem data de nascimento sintética `2000-12-30`, para conferir 25 anos em `2026-07-01` e 26 anos em `2027-01-01`. Os três clubes têm caixas sintéticas diferentes (50.000, 8.000.000 e 320.000 unidades de jogo) e capacidades de estádio distintas. `limites_teste` registra limites de elenco/inscrição para cenários futuros; não é regra de jogo aprovada. Dois registros chamados `Alex Example` têm IDs de ocorrência distintos. Ao inicializar a reconciliação de teste, cada um recebe identidade própria até existir uma decisão explícita.

Os registros e parâmetros foram criados para testes. A fixture omite pesquisa de competições, regulamentos, calendário de partidas, histórico e estado de carreira. Nenhum campo sintético deve ser interpretado como fato real.

## Carregar e conferir no PostgreSQL

Na raiz do projeto, execute:

~~~powershell
npm run catalog:fixture:verify
~~~

O comando lê somente `gestor_futebol_test`. Antes de migrations ou gravações, confirma o nome e o marcador do banco e os papéis `futebas_app` e `futebas_migrator`. Ele não tem opção de limpeza. Importa a fixture usando o `ImportCatalog` e consulta o PostgreSQL por `QueryCatalog`. O importador em seu modo padrão mantém a barreira de contagens oficiais e rejeita esta fixture; o comando de teste habilita contagens reduzidas somente após confirmar o banco exclusivo de testes.

O SHA-256 fixo do arquivo é `526ea5a1ccb8ee9513b2b3e5ae37a1b4388d95a4e6c968a06ee2a4443f09160e`. Reexecutar o comando mantém a mesma versão e as mesmas contagens. Os testes de integração removem somente contas e catálogos temporários que eles próprios criaram, sempre após confirmar que a conexão é o banco de teste. Não usam `TRUNCATE`, não recriam o banco e não alteram `gestor_futebol_dev`.

A verificação consulta país/divisões, clubes da divisão anual, perfil do Northvale FC (elenco, treinador, estádio e limites sintéticos), valores financeiros sintéticos, o jogador livre e os dois homônimos por ID. Também confirma que os dois homônimos têm `person_id` distintos.

Para executar os testes específicos da fixture e do importador PostgreSQL:

~~~powershell
npm run test:catalog-fixture
~~~

O projeto usa Node.js 26.14.0 e npm 11.21.3 conforme `.node-version` e `package.json`.
