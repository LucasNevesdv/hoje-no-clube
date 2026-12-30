# Contratos da TASK-030 antes do patch

Análise do engenheiro sobre `07dd706`, em 30/12/2026. O desenvolvedor recebeu esta decisão antes de editar o produto. O documento registra o desenho inicial e será confrontado com a implementação e as contraprovas.

## Identidade e tempo

Saúde pertence à pessoa na carreira. Disciplina pertence à ocorrência e ao par competição/edição. Os envelopes persistidos incluem conta e save. Os leitores de preparação rápida precisam transportar `personId`, que já existe no roster completo. Nome não identifica atleta.

A condição usa uma escala explícita, limitada, com data da última avaliação. A recuperação é função do intervalo do calendário mundial. Carregar novamente uma tela não cria recuperação nem sorteios. Qualidade de fisioterapia só se aplica aos intervalos de vigência comprovados. Sem profissional contratado, a porta tem comportamento neutro.

## Eventos e D01

Os acontecimentos novos pertencem ao mesmo núcleo e gerador aleatório da partida. Cada retirada altera imediatamente o conjunto de atletas ativos e o perfil do time. Minutos de disputa de pênaltis não somam uma prorrogação fictícia.

Consolidar os cartões de cada atleta ao final da partida antes de alterar a acumulação. Saldo anterior de dois amarelos seguido de dois amarelos no mesmo jogo mantém o saldo dois e gera suspensão de uma partida. Saldo dois seguido de amarelo simples e vermelho direto zera a acumulação e gera uma suspensão de uma partida.

O serviço da suspensão considera quem estava suspenso antes da partida efetivamente disputada, incluindo lesionados e não relacionados daquele clube. A suspensão gerada no próprio jogo fica para o próximo compromisso pertinente. Jogo adiado ou de outra edição não consome punição.

## Persistência e concorrência

Leituras e efeitos em lotes. Estado esparso, revisão esperada e recibo por origem de aplicação. Mesmo identificador com payload divergente falha. Efeitos, recibo e revisões compartilham a transação do chamador. O serviço de aplicação não cria commit próprio. A TASK-032 consumirá esse contrato na publicação oficial.

As tabelas incrementais precisam integrar a recuperação dos dois modelos de save e os papéis existentes. A leitura de dados legados distingue ausência, nulo e inválido. Merge parcial de `initialState` deve conservar a lesão anterior quando o override trata somente outro atributo.

## Compatibilidade e fronteiras

Os sorteios adicionais exigem versão nova. As versões anteriores 1, 2 e 3 permanecem disponíveis com o mesmo resultado, inclusive codec, replay, agregado e recovery. A IA emite fatos essenciais diretamente, sem construir toda a cronologia.

A TASK-031 decide substituições automáticas, a TASK-032 publica resultados no mundo e a TASK-033 apresenta a experiência visual. Insuficiência de atletas sem regra aprovada deve produzir diagnóstico explícito. Mudança de ocorrência após transferência não autoriza criar, transferir ou perdoar uma suspensão por inferência.

## Provas exigidas

O QA usa sementes próprias e oráculos separados do redutor. Cobre D01 completo, participação efetiva, recuperação acumulada, dados legados, goleiro retirado, falha antes e depois do commit, concorrência, identidade, recuperação de saves e replay histórico. A qualificação mantém os tetos da TASK-029 com commit e releitura no relógio.
