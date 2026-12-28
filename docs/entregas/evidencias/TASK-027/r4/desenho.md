# TASK-027 R4 · desenho de implementação

Levantamento do engenheiro no SHA `5e03be463740fa3586412786afe5b77814fb1823`, em leitura. O desenho abaixo orienta a implementação e os testes.

## Agenda e recuperação

- A API e o worker chamam `createBackendComposition`. A porta em memória permanece para testes puros. A composição de produção precisa usar o adaptador PostgreSQL.
- `save_world_matches` conserva identidade, data original e resultados oficiais. A agenda decide datas vigentes e adiamentos. Uma data nula num ajuste explícito significa adiado. Toda leitura da próxima partida precisa observar o ajuste e a data mundial da carreira.
- Use publicação corrente por conta e save, deltas de revisão e recibos sob demanda. Revise sob lock de `saves` e faça a troca de publicação, projeção e recibo na mesma conexão. A chave repetida deve devolver a revisão original mesmo quando o chamador perdeu a resposta.
- Leitura sem publicação reconhece a programação existente em ambos os formatos. Um erro de leitura não dispara criação. Migração aditiva e envelope de recuperação distinguem cópia antiga legítima de cópia atual com coleções removidas.

## Preparação esportiva

- A fonte de referência contém 306, 306 e 380 partidas nas três edições. A inspeção do engenheiro encontrou zero colisões de clube no mesmo dia dentro de uma edição, mandos repetidos no mesmo sentido ou datas fora dos extremos da edição ou fase.
- Valide os registros de entrada antes de reparti-los. Compartilhe com o motor as invariantes de mando e classificação, respeitando a ordem e a política declaradas. Preserve o caminho versionado para verificar gerações, históricos e cópias anteriores.

## Financeiro

- Corrija as três preparações incompletas por uma operação de teste atômica e datada. Não há escritor comercial identificado nessa área do produto. O diagnóstico de dados inconsistentes permanece necessário.
- Separe a data que delimita projeção futura da transição já efetiva que prova a vigência atual. Preserve centavos, períodos devidos e guardas do avanço.
