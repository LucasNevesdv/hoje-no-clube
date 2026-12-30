# TASK-030 · Condição física, lesões e disciplina

## Execução no PC T

Lucas autorizou a implementação em 30/12/2026 e escolheu GPT-6.1 Sol para a revisão independente. A referência recebida é o fechamento `07dd706` da TASK-029 R4. Seu aceite pessoal foi publicado separadamente em `26decc1`. A TASK-030 está em andamento.

O roteiro desta execução é o documento fornecido por Lucas `FUTEBAS_TASK030_PC_T_CONDICAO_FISICA_LESOES_DISCIPLINA.md`. As decisões de produto continuam sob D01 e o escopo oficial. A autorização específica permite as adaptações de motor, elegibilidade, persistência e recuperação necessárias à tarefa.

## Responsabilidades

O engenheiro mapeou os contratos e propôs o estado canônico. O QA prepara oráculos independentes e congela os replays anteriores antes do patch. O desenvolvedor implementa as camadas de domínio, integração e persistência. O revisor GPT-6.1 Sol será convocado sobre a candidata publicada, após os testes pertinentes. O coordenador cuida dos controles, das fontes externas, da identidade dos ambientes e da publicação.

## Invariantes em implementação

- Saúde por pessoa na carreira, disciplina por ocorrência, competição e edição.
- Recuperação pelo calendário mundial, com leitura pura e estado esparso.
- Cartões e lesões causais no mesmo núcleo e PRNG da partida.
- Consolidação D01 por partida, serviço de suspensão anterior por partida realmente disputada e idempotência dos efeitos.
- Replay preservado para versões 1, 2 e 3. Nova semântica esportiva versionada.
- Clube do gestor com cronologia detalhada e IA com fatos compactos equivalentes.

## Validação pendente

**Incidente operacional registrado.** Um filtro Vitest do coordenador carregou uma integração no banco de teste preservado da porta 5432. A execução aplicou migrations e criou suas fixtures. O inventário posterior tinha zero contas e saves. O coordenador informou o usuário, congelou a 0089 já aplicada e passou a exigir checkout QA sem `.env`, URLs explícitos e identidade verificada para os testes. A ausência de um inventário anterior impede afirmar preservação integral dessa base. [Registro completo e contenção](evidencias/TASK-030/incidente5432/registro.md)

O QA independente de domínio encontrou overflow ao incrementar a revisão disciplinar máxima. O desenvolvimento corrigiu o limite e a reexecução passou nos 37 oráculos. Os casos não substituem as provas de persistência ou de geração natural. [Falha preservada](evidencias/TASK-030/qa/domain-checkpoint-before.json) · [Reexecução](evidencias/TASK-030/qa/domain-after.json)

A CI do primeiro checkpoint `e39182a` falhou no lint do script de baseline por referências a globals do Node sem declaração no módulo JavaScript. O lint dirigido detectou o mesmo problema nos dois novos scripts de QA ainda locais. A correção usa imports explícitos e preserva os oráculos e as saídas congeladas. [Execução do checkpoint](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52765124973)

Antes do patch, o QA executou 192 partidas nas versões 1, 2 e 3, com quatro cenários e dezesseis sementes independentes por cenário e versão. Conferiu 192 replays, 192 passagens pelo codec, 192 comparações agregado/detalhado e 192 partidas em lote. Houve doze prorrogações e seis decisões por pênaltis. Todas as comparações passaram em 753 ms de execução de domínio. Os resultados completos ficaram congelados no SHA `07dd706`, em checkout independente. [Manifesto e sementes](evidencias/TASK-030/qa/baseline/manifest.json)

As provas C01–C22, a bateria estatística, o PostgreSQL real, o navegador e a comparação de desempenho serão registrados com os resultados efetivamente executados. As medições anteriores da TASK-029 são a referência, com teto de 1.500 ms para os cenários combinados e 5.000 ms para fechamento financeiro excepcional.

A aplicação oficial de resultados mundiais pertence à TASK-032. A experiência visual da partida pertence à TASK-033 e as substituições automáticas à TASK-031. O aceite pessoal da TASK-030 permanece aberto.

Lucas exige interromper a implementação ao atingir 9% de cota semanal restante. A ferramenta de uso não está exposta, mas a inspeção filtrada dos eventos de cota do registro desta sessão passou a permitir a aferição. Às 10h59 de 30/12/2026, a janela de 10.080 minutos registrava 58% consumidos e 42% restantes. O coordenador acompanha esse indicador durante a execução.
