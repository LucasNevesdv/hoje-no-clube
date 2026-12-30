# TASK-030 — revisões parciais do GPT-6.1 Sol

Registro do coordenador a partir dos pareceres devolvidos pelo revisor, sem reproduzir conteúdo privado de raciocínio. A autoria independente, o modelo solicitado e os metadados verificados constam em `modelo-verificado.json`. O revisor usou checkout separado, somente leitura, sem acesso a bancos ou `.env`.

## Primeira candidata: a7b4b20

Parecer bloqueante. O revisor executou 1.200 sementes próprias da família `SHA256(sol-independent-030-índice)`, índices 0–1199. Detalhado e agregado concordaram nos fatos: 2.972 gols, 3.685 cartões e 703 lesões, sem diagnóstico nesse conjunto. Conferiu seis combinações D01 e recuperação diária versus intervalo com fisioterapia.

Reproduziu instrução de troca após retirada natural causando TypeError (SOL030-01), demonstrou em executor de memória o replay sob nova chave sem recibo alias (SOL030-02) e comprovou dois estados disciplinares malformados aceitos como disponíveis (SOL030-03). Não afirmou ter reexecutado essas reproduções no PostgreSQL.

## Candidata corretiva: 802fcff

Parecer parcial: correções confirmadas, sem novo bloqueio comprovado nessa rodada. A reprodução de SOL030-01 passou a retornar `match_change_stale` em ambos os modos. Os dois casos SOL030-03 passaram a retornar `eligibility_unknown`. O ramo de SOL030-02 passou a gravar o recibo alias, confirmado por leitura; o revisor manteve explícita a ausência de reprodução própria em PostgreSQL.

Executou 300 roundtrips de agregados naturais com sementes independentes e entrada congelada: todos conservaram fatos. `git diff --check` passou. Auditou vigência contratual, edição encerrada, integridade do agregado e mínimo de jogadores, sem comprovar outro defeito nos deltas examinados.

Não aprovou o encerramento: C20, confirmação estatística, CI, navegador completo e evidências finais continuavam pendentes.

## Revisão da regressão de condição desconhecida

A CI corretiva revelou a fixture antiga `{}` aparecendo como 100%. O coordenador submeteu ao Sol a alternativa de mudar a fixture para null. O revisor rejeitou essa alternativa como correção isolada: ela removeria cobertura da ausência e não demonstrava autorização para transformar uma estimativa neutra em informação conhecida na UI.

Recomendou preservar “Condição não informada” enquanto não houver estado canônico efetivamente estabelecido ou valor legado explícito, mantendo ausência e null como casos distintos. A implementação foi corrigida em `8d34500`, sem trocar a fixture antiga. O novo SHA ainda requer a revisão final sobre o conjunto da entrega.

## Incidente e exceção

O revisor foi informado da autorização específica de Lucas para manter o estado atual do teste5432 após o incidente publicado. Essa exceção deve permanecer no fechamento; não representa igualdade integral comprovada com o estado anterior, nem aceite da TASK-030.

## Leitura contratual e snapshot: f331481 e 26dbda4

O Sol auditou a restrição da consulta contratual e o envio de metadados ao SQL de eventos, sem comprovar novo defeito nesses deltas. Ressalvou que os experimentos estatísticos condicionados a partidas concluídas podem ter viés de censura e que os intervalos não corrigem esse viés; o perfil permanente incompleto continua incompleto.

Em `26dbda4`, executou sete provas próprias em memória para saúde bruta, recuperação com staff, condição explicitamente desconhecida, identidade, condição e disciplina inválidas e proveniência ausente. Todas passaram. Não afirmou ter conferido PostgreSQL ou ACL nessa rodada.

## Cache matemático e completude: 0e045dd

Parecer parcial sem novo achado comprovado no delta. O revisor executou 1.700 datas contra o ordinal UTC, incluindo reinserção depois de exceder 512 entradas e ordinal zero, e rejeitou 14 entradas com datas ou tipos inválidos. Confirmou aceitação de roster completo, rejeição de roster recortado com proveniência original, ocorrência duplicada e fonte ausente, e preservação da saúde canônica bruta de reserva lesionado. `git diff --check` passou e seu checkout permaneceu limpo.

A guarda confere correspondência entre jogadores e mapa fornecido. Não prova completude se um chamador recortar simultaneamente ambos; a garantia depende da construção interna do mapa pelo leitor. O Sol não encontrou tal recorte no delta.

Não executou PostgreSQL, IPC real ou desempenho completo nessa revisão. O diagnóstico C20 de 3.332,12 ms continua acima de 1.500 ms; não houve aprovação final da tarefa nem relaxamento do teto.

## Consulta sem CTE: bd739b6

O Sol executou 336 combinações em memória de clube original, override, flag e clubes solicitados, incluindo null, listas vazias e repetidas: nenhuma divergência funcional. A leitura confirmou filtros de catálogo, versão, conta/save, contratos, colunas, ocorrências, ordenação, chosenRows e o caminho snapshot preservados. Checkout limpo, diff check aprovado.

Ressalvou a falta de medição para poucos clubes e subsets contratuais; não executou PostgreSQL. O coordenador pediu essa contraprova, e o desenvolvimento reproduziu regressão real nas consultas pequenas. A correção conserva o plano anterior abaixo de 1.000 clubes únicos sem filtro explícito de ocorrências. O parecer sobre a retirada incondicional não equivale a revisão dessa nova seleção de plano. C20 continua aberto.

## Roteamento: a1e1c53

O Sol confirmou deduplicação nos dois leitores públicos e executou 24 combinações próprias, incluindo 999/1.000 clubes, ocorrências ausentes, vazias e preenchidas e clubes repetidos após deduplicação. Todas escolheram o caminho esperado. Filtros, escopo, parâmetros e ordenação foram mantidos. Sem novo achado no delta, diff check e checkout limpo. Não mediu PostgreSQL nessa rodada nem qualificou C20.

## Validador incremental: 1871dc1

Leitura comparativa sem divergência comprovada nos predicados da 0093: campos, tipos, limites, integralidade, roundtrip de datas, buckets únicos e não futuros, lesão completa e exceções. Conferiu o loop vazio protegido e a assinatura substituída sem DML ou alteração de CHECK. Considerou `search_path=pg_catalog` compatível com os nomes do corpo.

Não executou equivalência, ownership/ACL ou custo do proconfig no PostgreSQL. Pediu contraprova da função pública efetivamente instalada, com configuração real e casos extremos. O QA executou onze casos independentes, incluindo escala de 4.096 casas além da precisão JavaScript, JSON/SQL null, parse inválido, buckets e datas, com zero divergências contra a referência literal 0090. O smoke5 mediu escrita persistente real com a 0093, mas o total de 3.560,475 ms continuou acima do teto. Microperfil TEMP não foi tratado como ganho total de produto.
