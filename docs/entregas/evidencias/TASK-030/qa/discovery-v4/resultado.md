# TASK-030 — exploração estatística V4 independente

Foram executadas **80.000 tentativas pré-declaradas**, em oito cenários com quatro blocos de 2.500: **79.984 partidas concluídas e 16 diagnósticos**. Nenhuma semente foi removida ou substituída. Todos os diagnósticos foram `match_abandonment_rule_missing`: a equipe ficou abaixo de sete atletas, sem regra aprovada de abandono. Os modos detalhado e agregado concordaram. Os diagnósticos permanecem no denominador total e nas sequências; cada timeline parcial está identificada como **ABORTADA**, sem placar utilizável, na pasta `diagnostics/`.

|Cenário|Tentativas|Concluídas|Diagnósticos|Vitórias mandante / empates / visitante|Lesões por 1.000 horas-atleta|IC 95%|
|---|---:|---:|---:|---|---:|---|
|70 × 70 neutro|10.000|9.999|1|3.684 / 2.647 / 3.668|18,51|18,03–18,99|
|70 × 70 mando do primeiro lado|10.000|9.998|2|4.046 / 2.581 / 3.371|18,56|18,09–19,03|
|70 × 70 lados invertidos|10.000|9.998|2|4.046 / 2.581 / 3.371|18,56|18,09–19,00|
|80 × 65 neutro|10.000|10.000|0|7.418 / 1.648 / 934|17,99|17,53–18,47|
|85 × 35 neutro|10.000|9.998|2|9.021 / 751 / 226|19,61|19,13–20,08|
|85 × 35, inferior em contra-ataque|10.000|9.998|2|8.639 / 1.011 / 348|19,52|19,04–20,01|
|Bayern × Mirassol|10.000|9.997|3|6.321 / 1.872 / 1.804|18,79|18,33–19,29|
|Guadalajara × Pachuca|10.000|9.996|4|4.719 / 1.924 / 3.353|18,81|18,35–19,29|

As contagens W/E/D e taxas de exposição descrevem as partidas concluídas; exposição incompleta das abortadas não foi inventada. Os 16 diagnósticos não são necessariamente 16 acontecimentos independentes, pois braços pareados compartilham sementes. Os placares repetidos, zebras e caudas são preservados. A maior margem observada foi de 12 gols; não se exigiu ocorrência de 20 × 0.

Cada JSON conserva faltas, amarelos, segundos amarelos, vermelhos diretos, retiradas, gravidade/minuto/atleta das lesões, segundos efetivos, gols por ocorrência/posição, placares, sequências e blocos. Em todas as partidas concluídas, os controles de autor ativo, causa do cartão, ausência de participação após retirada e igualdade dos efeitos entre detalhado e agregado passaram. A frequência natural de lesões não foi inferida de cenários injetados.

Os intervalos W/E/D usam Wilson de 95%. Os intervalos de lesões por 1.000 horas reamostram **pares de contagem e exposição por jogo completo**, com 2.000 reamostragens por cenário; segundos não foram tratados como ensaios Bernoulli. Os dados `gameMetrics` preservam o índice da semente para contrastes pareados posteriores. As taxas são descritivas, condicionadas às concluídas; a classificação de abandono e eventual censura exigem revisão antes de inferência global. Não foi realizada nesta rodada a confirmação independente nem a calibração contra epidemiologia pública.

A fonte foi congelada em `C:/w/t030-v4-discovery`, sem `.env`, a partir do HEAD `85b9a9c` e das alterações V4 anteriores à execução. Os JSON guardam HEAD, diff, hash de cada arquivo e proveniência antes/depois. O núcleo e fixture consumidos permaneceram no hash `df8e7aa26efbd914c28fe5ca3a91a20764eaf715cf32937b2def9ffa409399af`. O corpus oficial de QA tem SHA256 `9f3a2738646fcd4a666e6b1eaf0077aea8b2603d765626eb5f306999fa988169`; os oito cenários são comparáveis à referência V3 já preservada. Logs de execução ficaram fora do Git, em `C:/w/t030-runs`.

O primeiro diagnóstico, cenário neutro no índice 7.780, semente `f98ddd00352c9706a90f44c4a866f918`, retirou cinco atletas do mandante: lesão no minuto 5, vermelho no minuto 8, segundo amarelo no minuto 48, lesão no minuto 72 e segundo amarelo no minuto 80. A quinta saída deixou seis em campo. O adaptador de trace apenas tornou acessível o emissor existente em cópia privada; não alterou sorteios ou regras. A prova de que nenhum efeito parcial chega ao PostgreSQL e de que o lote trata o diagnóstico sem perder partidas já confirmadas é uma obrigação separada, encaminhada ao desenvolvedor; não é afirmada por esta amostra de domínio.

Pendências: quatro braços de descanso/recuperação já configurados, confirmação com sementes reservadas no SHA candidato final, fonte epidemiológica comparável, integração de fisioterapia persistida e comportamento de diagnóstico no pipeline atual. Esta rodada não mede perfil web, custo SQL ou E2E, e não registra aceite da TASK-030.
