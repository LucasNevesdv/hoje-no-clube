# FUTEBAS — base enriquecida dos 96 países

Preparação de 7 de dezembro de 2026. Esta entrega prepara os dados; o jogo ainda não foi implementado. O JSON original foi preservado.

**Decisões operativas posteriores:** usar docs/decisoes/2026-12-07-decisoes-finais-revisao-task-002.md e docs/decisoes/TASK-002-D01-D12.md para regras aprovadas. A aceitação de atributos estimados não os transforma em fatos pesquisados; nomes repetidos continuam sem mesclagem automática. Pesquisa regulatória e implementação continuam separadas da aprovação funcional.

## O que foi entregue

| Item | Quantidade |
|---|---:|
| Países | 96 |
| Registros de divisões/grupos | 200 |
| Clubes | 3.326 |
| Registros de jogadores, preservados | 78.405 |
| Jogadores vinculados após o ajuste | 78.348 |
| Excedentes colocados como livres | 57 |
| Clubes ajustados para 50 atletas | 13 |
| Perfis de treinadores preenchidos | 3.326 |
| Registros com referência FC 26 | 14.895 |
| Perfis com estimativa editorial individual | 89 |
| Perfis com estimativa contextual | 63.421 |

Registros de jogadores não significam pessoas únicas verificadas: a entrada contém nomes repetidos e possíveis duplicidades entre clubes. Grupos de divisões paralelas não devem virar níveis consecutivos da pirâmide.

## Proteção dos jogadores importantes

A seleção dos excedentes acontece depois da criação dos perfis. Não se mantém simplesmente os primeiros 50 nomes. São protegidos os jogadores reconhecidos na referência, os nomes relevantes revisados editorialmente nos clubes excedidos, os 26 perfis de maior prioridade esportiva e três jovens de maior potencial por clube. A seleção também preserva cobertura de goleiros, defesa, meio-campo e ataque.

Entre os demais, a prioridade de retenção combina overall, potencial e juventude. Só sai o número estritamente necessário para chegar a 50. Se não houver candidatos seguros suficientes, o processo falha para revisão, em vez de liberar um protegido.

Neymar, Gabigol, Everton Cebolinha, Lucas Moura, Jonathan Calleri, Dudu, Bernard, Eduardo Sasha e os demais nomes protegidos foram mantidos. O teste específico colocou Harry Kane na posição 55 de um elenco de teste: ele permaneceu, e cinco reservas foram liberados. Inverter a ordem de seleção produziu as mesmas dispensas.

Os candidatos liberados são os de menor prioridade estimada entre os não protegidos. **Não houve comprovação individual de minutos jogados para os 57 atletas.** Falta de referência em FIFA/FC não comprova que alguém seja reserva na vida real. A seleção é editorial para este universo do jogo; todos os nomes e motivos estão em `futebas_jogadores_livres.csv` e na auditoria. Os livres continuam existindo na base, com vínculo nulo, sem salário ativo e com pretensão salarial para negociação. Seu valor estimado de mercado não é uma taxa de transferência exigida: contratar um livre tem taxa de transferência zero.

## Atributos e potencial

Cada jogador recebeu posição principal, posições secundárias quando disponíveis ou estimadas, overall, 34 atributos técnicos/físicos, resumo de seis atributos, avaliação por posição, intervalo de potencial, perfil comportamental, estado inicial, informações biográficas, valor de mercado e contrato.

A referência acessível foi o conjunto comunitário **EAFC26-DataHub**, distribuído a partir de dados publicados no Kaggle. São 18.405 registros de referência da edição FC 26, com fotografia de **19 de setembro de 2025**. Os 14.895 registros aproveitados no JSON não representam 14.895 identidades únicas, pois a entrada contém nomes em mais de um clube. Não foi feita uma consulta individual à EA para cada atleta, nem uma atualização completa dos ratings para dezembro de 2026.

Fontes da referência:

- https://github.com/ismailoksuz/EAFC26-DataHub
- https://github.com/ismailoksuz/EAFC26-DataHub/blob/main/data/players.csv
- https://www.kaggle.com/datasets/rovnez/fc-26-fifa-26-player-data

A correspondência utiliza nomes completos, aliases e contexto de clube para casos ambíguos. Nomes comuns recebem tratamento mais conservador. Ainda é uma correspondência automatizada, sujeita a homônimos; a auditoria identifica referências reutilizadas para revisão.

Onde faltam dados, os perfis foram estimados conforme nível do país/divisão/clube, função e idade estimada, com variação individual. As posições sem fonte usam também a ordenação do elenco como pista, portanto podem precisar de correção. Datas de nascimento, altura, peso, lateralidade e idade estimadas não devem ser apresentados como fatos biográficos confirmados. O campo `origem_dados` diferencia referência e estimativa para manutenção técnica. Não é necessário expor essa diferença na interface do jogo.

O overall estimado usa pesos por posição. Um goleiro e um atacante não recebem a mesma fórmula. Os atributos reais aproveitados da referência mantêm seu overall de origem; a fórmula de jogo não tenta recriar exatamente o cálculo proprietário da EA. O potencial é um intervalo inicial, sujeito a evolução dinâmica e variação por save, não uma promessa de crescimento nem teto definitivo.

Os treinadores receberam estilo preferido, formação, domínio dos outros estilos, atributos de gestão/tática/desenvolvimento, estrelas e salário. Esses perfis são criações editoriais autorizadas, não avaliações oficiais da EA ou Konami. O treinador continua sendo funcionário; o usuário decide formação e estratégia.

## Finanças calibradas

Todos os valores usam `BRL_JOGO`, uma unidade comum com apresentação em reais para facilitar a comparação. São valores de simulação, não cotações, salários ou contratos reais das instituições citadas.

Foram preenchidos salários, valores de mercado, caixa inicial, TV, bilheteria prevista, preços de ingresso, patrocínios, despesas da comissão e operação, manutenção de estádio, base, premiações e parâmetros de obras/financiamento. Há 50 empresas reais no catálogo master e 50 no comum; os contratos e ofertas são fictícios do jogo.

A TV considera país, força do mercado de futebol, divisão e porte do clube. A bilheteria combina capacidade fornecida, ocupação estimada, preço e jogos em casa previstos. O número de jogos é uma hipótese orçamentária, limitada entre 10 e 19 jogos de liga em casa; a implementação deve recalcular a previsão a partir do calendário efetivo de cada competição.

A folha foi distribuída por qualidade e perfil dos jogadores, limitada inicialmente por uma faixa de 53% a 59% da receita recorrente do clube. Comissão, estádio, operação e base entram nas despesas. O caixa inicial oferece fôlego para a sazonalidade. As dívidas iniciais foram definidas como zero nesta preparação; não representam balanços históricos reais.

Os 3.326 clubes tiveram sobra operacional positiva no cenário-base, sem incluir vendas de jogadores ou premiações. A auditoria contém margem mínima, máxima e mediana. Isso cria espaço para gestão e investimento; não garante lucro após contratações caras, obras, queda de público ou dívidas.

Foi verificada uma projeção de 60 meses para cada clube, com bilheteria distribuída de forma desigual e dois meses anuais sem bilheteria: 199.560 observações, sem caixa negativo no cenário-base. Essa projeção pressupõe renovação das receitas e manutenção dos custos; não simula negociações, inflação, rebaixamentos, evolução de atletas ou o mundo do jogo. No cenário de receita 30% menor e despesas 10% maiores, todos os clubes passam a déficit operacional, mostrando que a base não elimina a possibilidade de crise.

O orçamento recomendado de transferências é informativo. Não bloqueia o gasto de dinheiro que será necessário para contas futuras. Projeções anuais nunca devem ser lançadas automaticamente no caixa: TV e patrocínio entram conforme contrato; bilheteria, conforme evento; prêmio de liga, no encerramento da competição; copas, por vitória e classificação. Evitar contabilizar duas vezes a receita prevista e a efetivamente recebida.

## Contratos e criação do save

Os registros vinculados têm duração padrão de dois, três ou quatro anos. Esses valores são modelos de inicialização. Ao criar um save, sortear novamente e aplicar ao clube escolhido pelo usuário metade dos atletas com um ano e metade com dois; sortear também o grupo excedente quando o elenco for ímpar. Usar a data inicial efetiva do save para calcular vencimentos. Não aplicar novamente ao carregar o jogo ou trocar de clube.

Pré-contratos: idade completa mínima de 24 anos, até seis meses restantes, destino futuro único e saída ao fim do contrato. Livres podem ser contratados sem a restrição etária do pré-contrato. A auditoria e as regras de inicialização mantêm as demais decisões do escopo, incluindo o limite de 26 relacionados e empréstimos com 100% do salário pago pelo destino.

A semente desta preparação serve somente para reproduzir os arquivos. Não deve congelar resultados de partidas, potencial ou futuros saves.

## Pendências reais da entrada

- Foram detectados 7.255 grupos de nomes normalizados repetidos e 2.264 referências FC 26 associadas a mais de um registro. Alguns são homônimos; outros podem ser a mesma pessoa duplicada. Os vínculos fornecidos foram mantidos e as ocorrências receberam IDs diferentes. Resolver identidade antes de exigir unicidade de pessoas no mundo persistente; não mesclar só pelo nome.
- Os atributos estimados são completos para alimentação técnica, mas não equivalem a uma pesquisa biográfica e esportiva individual de todos os atletas. Posições e idades sem fonte são estimativas, especialmente nos clubes de menor cobertura.
- O catálogo esportivo completo de copas, supercopas e continentais ainda exige a pesquisa prevista no escopo. Esta entrega fornece parâmetros financeiros; não afirma ter finalizado formatos, participantes e calendários dessas competições.
- Os dados-base permanecem os da entrada de Lucas. O enriquecimento não corrige automaticamente possíveis transferências, promoções, rebaixamentos ou temporadas incorretas do arquivo original.

## Arquivos e reprodução

- `futebas_base_completa.json`: dados enriquecidos, jogadores livres, regras e parâmetros econômicos.
- `futebas_auditoria_enriquecimento.json`: contagens, fontes, hashes, dispensas, colisões e verificações.
- `futebas_jogadores_livres.csv`: lista legível dos 57 liberados e seus motivos.
- `futebas_parametros_preparacao.json`: calibração por país, pesos, proteções e estimativas editoriais.
- `Jogo_Futebol_Escopo_Oficial.md`: regras completas, com os 96 países e proteção dos excedentes registrados.
- `work_enrichment/`: scripts reproduzíveis e fotografia CSV de referência usada.
- `upload/futebas_paises_unificados.json`: entrada original, preservada para reprodução.

O formato evoluiu de uma lista de nomes para objetos de jogadores. O importador futuro deve usar o formato `futebas-paises-enriquecidos-v2` e seus IDs, não esperar strings no array `jogadores`. O campo original `treinador` foi preservado e o perfil está em `perfil_treinador`. A lista de livres está na raiz do JSON. As capacidades originais dos estádios foram mantidas.

Para reproduzir, extrair o ZIP preservando as pastas e executar Python 3.10 ou superior, sem dependências adicionais:

```bash
python3 work_enrichment/preparar_base.py
python3 work_enrichment/validar_entrega.py
```

As verificações conferem limites de elenco, preservação das ocorrências, proteção dos nomes revisados, goleiros, atributos dentro de 1–99, salários e totais conciliados, estado dos livres e o caso de Harry Kane na posição 55. Não são testes de um motor de jogo já implementado.
