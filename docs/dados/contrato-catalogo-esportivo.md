# Contrato do catálogo esportivo e histórico

## Implementação e estado do dado

O contrato executável da TASK-007 fica em `backend/src/modules/competition-catalog/domain/`: `model.ts` contém os tipos versionados e `validate.ts` valida estrutura e referências sem importar HTTP, PostgreSQL ou ambiente. A aplicação lê por uma porta; o adaptador PostgreSQL e o comando CLI são compostos fora do domínio.

Não foram criadas tabelas nem migrations. A saída desta task é um contrato para as futuras tarefas DAT/CON; ela não publica regulamentos, edições ou resultados esportivos reais.

Todo campo factual usa um estado explícito:

- `confirmed`: valor acompanhado de URL, edição, data consultada e confiança;
- `approved`: regra de produto aprovada, acompanhada da decisão de origem e justificativa;
- `adapted`: adaptação de jogo aprovada, com decisão e justificativa;
- `pending`: informação a pesquisar, com task DAT/CON e descrição da lacuna;
- `unknown`: dado não fornecido, sem valor substituto.

Assim, ausência de data, prêmio, regulamento ou estatística nunca vira zero. Valor monetário usa unidades menores inteiras (`minorUnits`, centavos), sem ponto flutuante.

## Competições e edições

O contrato separa `CompetitionRecord` de `CompetitionEdition`. A competição registra identidade, categoria, escopo, país quando nacional, associação, confederação e evidência de existência. Uma edição registra temporada, calendário, participantes, nível de pirâmide, fases, transições, classificações para outras competições, movimentação entre níveis, prêmios, disciplina e substituições.

O formato combina fases de pontos corridos e mata-mata. Cada fase define grupos e subgrupos; pontos corridos trazem turnos, pontos por resultado e critérios de desempate ordenados. Mata-mata declara jogo único ou ida e volta, prorrogação, pênaltis e regra de gol fora com estado de evidência próprio. As transições referenciam fases existentes e a validação rejeita ciclos e incompatibilidades entre classificação por tabela e mata-mata.

Rotas de participantes preservam a origem da vaga: IDs de clubes/divisões, todos os clubes do país quando se tratar da copa nacional aprovada, vencedor de outra competição, colocação de liga ou colocação em fase. Campeão de copa e posição fixa de tabela são fontes diferentes. Competições continentais e intercontinentais exigem confederação identificada e existência real; não aceitam adaptação inventada. Supercopas e copas não aparecem automaticamente: cada registro de existência fica confirmado, adaptado com decisão ou pendente.

A referência à associação nacional é registrada por país. A confederação da associação é resolvida por seu vínculo esportivo confirmado; a validação não tenta deduzi-la da geografia. Referências de clubes, países, divisões, ocorrências de atletas e identidades são verificadas contra o catálogo PostgreSQL ativo.

## Regras de produto já aprovadas

O contrato representa, com origem rastreável:

- Elencos/vínculos de referência de 2026; a carreira entra em 2027. Calendário anual usa janeiro e cruzado usa o mês informado, ou julho por convenção identificada. Cada liga resolve sua edição na data mundial. A decisão vigente é `docs/decisoes/2026-12-11-calendario-2027.md`; os rótulos de origem continuam preservados.
- A copa nacional pode receber todos os clubes do respectivo país no catálogo, pela regra aprovada no Escopo Oficial §19.1. Supercopas e competições continentais usam elegibilidade própria.
- O 4/4 é uma adaptação apenas para interface realmente fechada e precisa ser marcado como D03; formatos abertos mantêm as quotas reais. O selector pode expressar tabela geral, semifinalistas, acumulada anual ou comparação configurada de grupos.
- Premiação de liga vence no encerramento da própria edição. Copa pode declarar prêmio por vitória e avanço; valores podem permanecer pendentes de calibração.
- D01: três amarelos ou um vermelho suspendem por uma partida na mesma competição; os dois amarelos que causam expulsão não entram no acumulado e preservam o saldo anterior; ao completar três amarelos, a contagem zera; vermelho direto preserva o saldo de amarelos. Amarelos e suspensões zeram ao começar nova edição, não na mudança de fase.

Esses campos documentam política e forma de dados. Não implementam calendário, elegibilidade efetiva, simulação, suspensão, pagamento ou transição esportiva.

## Histórico

`HistoricalRecord` identifica clube ou ocorrência de atleta e separa três estados:

- `known`: valor e uma ou mais fontes;
- `unknown`: justificativa sem propriedade `value`;
- `simulated`: valor com `saveId`, separado dos fatos pré-save.

Um zero histórico só pode ser registrado como conhecido ou produzido em um save com proveniência; `unknown` acompanhado de `value: 0` falha na validação. O ID de ocorrência mantém vínculo com o registro importado; `personId` reconciliado pode ser associado sem apagar a origem.

## Inventário do catálogo ativo

O inventário em [coverage-inventory-v1.json](../../data/catalog/schema/coverage-inventory-v1.json) foi lido de `gestor_futebol_dev`, usando a versão ativa do catálogo. Ele mantém os 96 países e cada um dos 200 IDs de registro de divisão/grupo, além dos IDs de clube que pertencem a cada registro.

| Campo ou regra | Estado identificado |
|---|---|
| IDs e nomes de país/divisão; temporada de origem; nível da pirâmide; ordem do registro | Disponíveis no catálogo importado |
| País, divisão e clubes presentes por registro, IDs preservados | Disponíveis no catálogo importado |
| Parâmetros financeiros de referência | Disponíveis, mas não definem formato, participantes ou regulamento |
| Associação esportiva nacional | Não está no catálogo importado; DAT fará o levantamento por país |
| Confederação | Não está no catálogo importado; resolvida pela associação e verificada nas tarefas DAT/CON |
| Existência/categoria de cada competição e regras da edição | O MD de regulamentos é referência parcial; DAT/CON validam e completam por competição |
| Datas, fases, grupos esportivos, desempates, acessos/rebaixamentos, janelas e substituições | Pendentes de pesquisa local DAT/CON |
| Classificação continental e competições secundárias | CON pesquisará por confederação, incluindo as secundárias reais |
| Valores de premiação | Política de pagamento aprovada; valores exatos continuam na calibração financeira |

Os dados têm **194 níveis de pirâmide** a partir do campo fornecido. Cinco níveis contêm 11 registros de origem no total. O inventário conserva os registros sob seu mesmo nível e marca a topologia da competição para confirmação DAT; não os transforma em 11 novos níveis nem presume que todos formem uma única competição. Isso mantém casos como divisões regionais, séries paralelas e grupos até a tarefa de alimentação verificar sua relação.

`FUTEBAS_Regulamentos_96_Paises.md` contém pontos com status `CONFIRMADO`, outros como `REFERÊNCIA` e pendências locais. A etiqueta de um parágrafo não significa que toda a estrutura, edição, vaga ou participante daquele país esteja validada. O inventário conserva esse estado parcial e não promove pesquisa pendente a fato.

## Uso e comandos

Na raiz do projeto, com `.env` apontando para os bancos locais:

~~~powershell
# Regenerar o inventário a partir do catálogo ativo de desenvolvimento.
npm run sports-catalog:inventory

# Validar um documento DAT/CON contra IDs reais e a versão ativa no PostgreSQL.
$contractFile = ".\data\catalog\edicao-alimentacao.json"
npm run sports-catalog:validate -- --file $contractFile

# Executar apenas os exemplos sintéticos deste contrato.
npm run test:competition-contract
~~~

A validação exige que `sourceCatalogSha256` corresponda à versão ativa em `gestor_futebol_dev`. Ela lê IDs de país, divisão, clube, jogador/ocorrência e `person_id`; só depois verifica os identificadores de associação e confederação declarados no documento. Não altera o banco nem importa o documento.

Os dez casos em `backend/tests/unit/competition-catalog.test.ts` cobrem liga anual, grupos→mata-mata, registros paralelos no mesmo nível, Apertura/Clausura, calendário cruzado 2026/27, vaga continental via vencedor de competição, elegibilidade continental distinta da copa nacional, regra fechada 4/4, disciplina D01 e histórico desconhecido versus resultado de save. Os objetos e citações desses testes são explicitamente ilustrativos (`example.invalid`), não regulamentos reais.
