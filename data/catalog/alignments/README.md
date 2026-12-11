# Alinhamentos oficiais v1

`official-2027-v1.json` está vinculado ao SHA-256 do catálogo `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`. A carga acontece em `catalog:import` ou `world:prepare`, nunca em `npm run dev`, login, lista de saves ou clique de criação. A carga é idempotente: uma definição igual não dispara a invalidação da projeção preparada.

Cada edição tem turno e returno, clubes referenciados pelos IDs do catálogo e 306 partidas para a Bundesliga ou 380 para a Série A. A criação da carreira copia o calendário leve para o save. Só partidas com data anterior à data mundial recebem placar simulado. Placares e cartões são derivados da semente e do ID estável da partida; jogos futuros continuam agendados sem placar. A classificação é reconstruída dos resultados persistidos, sem mudar quando a carreira é reaberta.

## Alemanha — Bundesliga 2026/27

Participantes e confrontos vêm da lista oficial DFL de 2026/27. O documento publica janelas para várias rodadas, não a data individual de cada jogo; por isso cada partida em uma janela usa o primeiro dia dessa janela como data-base do jogo. A abertura e o encerramento seguem a temporada publicada. Em 01/01/2027, as rodadas 1–14 já estão no passado e as rodadas a partir da 15 continuam futuras, conforme a pausa de inverno e o reinício publicados.

Desempate, na ordem da DFL: pontos; saldo de gols; gols marcados; pontos no confronto direto de ida e volta; gols fora no confronto direto; gols fora totais; playoff em campo neutro. Durante a temporada, se a ida e a volta do confronto direto ainda não ocorreram, são aplicados somente saldo e gols após os pontos; sem desempate, os clubes compartilham a posição. O playoff não é usado para desempatar uma tabela em andamento.

Referências: [lista DFL 2026/27](https://media.dfl.de/sites/3/2026/07/EN_eFyJmg6k_Bundesliga_Fixture-List_2026_27.pdf), [Spielordnung DFL, §2](https://media.dfl.de/sites/2/2026/03/Spielordnung-SpOL-2026-03-06-Stand.pdf).

## Alemanha — Bundesliga 2027/28

Em 11/12/2026, a DFL publicou as janelas de rodada, mas ainda não os participantes nem os confrontos definitivos. Esta edição usa os 18 clubes da divisão Bundesliga do catálogo versionado 2026/27 como participantes provisórios. O jogo gera as partidas de ida e volta por ordem estável dos IDs do catálogo e encaixa cada rodada na janela oficial: sábado quando há rodada de fim de semana e 12/01/2028 para a rodada de meio de semana. Os clubes e os confrontos são uma adaptação gerada para a carreira, não uma tabela oficial da temporada.

Aplicam-se os mesmos critérios DFL da edição anterior. Com entrada em 01/07/2027, as 34 rodadas permanecem futuras e sem placares.

Referências: [calendário estrutural DFL/DFB 2027/28](https://cdn.bundesligamedia.com/mailfiles/94/94ff7930-a061-4b5a-af46-af08d4627ae9/Rahmenterminkalender_2027_2028.pdf), [resumo oficial das datas](https://www.bundesliga.com/en/bundesliga/news/calendar-schedule-2027-28-season-39776), [Spielordnung DFL, §2](https://media.dfl.de/sites/2/2026/03/Spielordnung-SpOL-2026-03-06-Stand.pdf).

## Brasil — Série A 2027

A divisão Série A 2027 do catálogo contém 20 participantes. A composição incorpora os quatro acessos confirmados da Série B — Novorizontino, Juventude, Fortaleza e Vila Nova — e não contém os quatro rebaixados da Série A 2026 — Botafogo, Internacional, Remo e Chapecoense. Como a tabela de confrontos 2027 ainda não está publicada, as partidas de ida e volta são geradas de forma estável a partir dos 20 IDs da divisão.

As datas-base das 38 rodadas vêm do calendário oficial CBF 2027, inclusive a pausa entre 17/06 e 28/07. O calendário detalhado dos jogos ainda pode ser publicado ou sofrer alteração; os pares são gerados para a carreira e não representam uma tabela oficial da CBF. O REC 2027 ainda não estava publicado em 11/12/2026, então a referência de formato e desempate é o REC Série A 2026, arts. 14–15: turno e returno; vitórias; saldo; gols pró; confronto direto entre exatamente dois clubes (pontos de ida e volta somados, depois saldo agregado); menos cartões vermelhos; menos cartões amarelos; sorteio. Com três ou mais empatados, confronto direto é ignorado. Enquanto só um jogo do confronto direto estiver disputado, o resultado disponível vale para a comparação entre dois clubes; nenhum confronto futuro recebe resultado antecipado.

Referências: [calendário CBF 2027](https://www.cbf.com.br/futebol-brasileiro/noticias/campeonato-brasileiro/a/cbf-oficializa-calendario-do-futebol-profissional-masculino-de-2027), [anexo de datas-base CBF](https://stcbfsiteprdimgbrs.blob.core.windows.net/img-site/cdn/Calendario_do_Futebol_do_Brasil_2027_Masculino_Profissional_72d490f3c6.pdf), [REC Série A 2026](https://stcbfsiteprdimgbrs.blob.core.windows.net/img-site/cdn/REC_Brasileiro_SA_rie_A_2026_v15_12_2025_final_02692c1077.pdf), [acessos definidos pela CBF](https://www.cbf.com.br/futebol-brasileiro/noticias/campeonato-brasileiro/campeonato-brasileiro-serie-b/fortaleza-e-vila-nova-garantem-acesso-a-serie-a-de-2027), [tabela final Série A 2026](https://www.cbf.com.br/futebol-brasileiro/tabelas/campeonato-brasileiro/serie-a/2026?doc=Tabela+Detalhada).
