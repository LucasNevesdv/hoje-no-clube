# TASK-022 — análise econômica contratual do catálogo oficial

Leitura em 2026-12-15 no cluster QA isolado 5433 (`gestor_futebol_test`, sistema `7719575185206327136`), transação PostgreSQL `READ ONLY`. Fonte: versão completa do catálogo `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`, selecionada pelo SHA explícito. Script e dados reproduzíveis: [`economic-scan.mjs`](economic-scan.mjs) e [`economic-scan.json`](economic-scan.json). O catálogo oficial nessa base está completo e inativo; o fixture de testes é a versão ativa. Nenhum banco original ou save foi escrito.

## Método e limites

Para cada clube, `TV anual + soma dos valores anuais dos dois patrocínios iniciais − 12 × soma dos salários mensais dos atletas vinculados`. Os 78.348 atletas vinculados compõem a folha; os 57 livres não têm clube pagador. Os valores do catálogo estão em `BRL_JOGO` e são parâmetros calibrados para o jogo, não alegações de contratos comerciais reais. O cálculo usa os contratos iniciais, não a projeção agregada `projecao_base`, nem as ofertas `propostas_patrocinio`. Ele não representa o fluxo de caixa após a expiração dos patrocínios de dois anos. Funcionários têm perfis e salários de referência, mas não termos contratuais efetivos datados; por isso a folha efetiva de staff é zero nesta análise. O salário projetado do treinador consta separadamente no JSON e **não é lançado** como obrigação. Não foram imputadas bilheteria, premiações, vendas, novas cotas ou patrocínios futuros.

## Resultado agregado

| Indicador anual | BRL_JOGO |
| --- | ---: |
| TV contratual inicial | 58.353.634.800 |
| Dois patrocínios iniciais | 36.756.195.600 |
| Folha de atletas vinculados | 68.224.949.400 |
| Resultado parcial agregado | +26.884.881.000 |

Os 3.326 clubes cobrem 96 países. Neste recorte, 464 clubes (14,0%) têm resultado parcial negativo; 2.862 (86,0%) têm resultado não negativo. A razão `(TV + patrocínios) / folha` tem mediana **1,311**, percentis 10/90 **0,930/1,608** e extremos **0,604/1,836**. Logo, o catálogo diferencia economicamente os clubes e a maioria não nasce deficitária apenas por esses três contratos. Não há justificativa, por essa evidência isolada, para alterar parâmetros oficiais. A viabilidade completa depende de fontes e despesas ainda fora desta tarefa.

## Amostra entre continentes, portes e divisões

| Clube | País/divisão | Reputação | Atletas | TV anual | Patrocínios anuais | Folha anual | Resultado parcial | Cobertura |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Flamengo | Brasil/1ª | 88 | 34 | 103.599.600 | 83.220.000 | 167.265.600 | +19.554.000 | 1,117 |
| Serra Branca | Brasil/4ª | 41 | 16 | 2.474.400 | 3.280.800 | 6.881.400 | -1.126.200 | 0,836 |
| Liverpool | Inglaterra/1ª | 93 | 39 | 539.784.000 | 322.425.600 | 604.246.800 | +257.962.800 | 1,427 |
| Harborough Town | Inglaterra/6ª | 19 | 16 | 2.229.600 | 1.498.800 | 2.732.400 | +996.000 | 1,365 |
| FC Bayern München | Alemanha/1ª | 94 | 26 | 256.563.600 | 168.134.400 | 317.524.200 | +107.173.800 | 1,338 |
| Yokohama F. Marinos | Japão/1ª | 62 | 25 | 29.499.600 | 42.762.000 | 75.081.600 | -2.820.000 | 0,962 |
| Iwaki FC | Japão/2ª | 34 | 17 | 6.136.800 | 3.708.000 | 7.048.200 | +2.796.600 | 1,397 |
| Rivers United | Nigéria/1ª | 45 | 25 | 2.368.800 | 4.290.000 | 8.004.600 | -1.345.800 | 0,832 |
| Mamelodi Sundowns | África do Sul/1ª | 70 | 41 | 12.480.000 | 10.759.200 | 21.497.400 | +1.741.800 | 1,081 |
| Inter Miami CF | Estados Unidos/1ª | 73 | 32 | 56.192.400 | 42.622.800 | 81.655.800 | +17.159.400 | 1,210 |
| River Plate | Argentina/1ª | 83 | 20 | 38.610.000 | 37.819.200 | 77.250.000 | -820.800 | 0,989 |
| Melbourne Victory | Austrália/1ª | 54 | 23 | 9.405.600 | 9.243.600 | 18.843.600 | -194.400 | 0,990 |

Os valores do catálogo para TV incorporam nível da divisão, porte do clube e influência econômica nacional. A amostra mostra diferenças materiais entre mercados e ligas. Resultado parcial negativo de um clube isolado não demonstra desequilíbrio global: outras receitas e despesas ainda não são simuladas aqui. A execução de cinco anos deve avaliar o fluxo temporal real, sobretudo o término dos patrocínios iniciais após dois anos.
