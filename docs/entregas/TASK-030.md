# TASK-030 · Condição física, lesões e disciplina

## Execução no PC T

Lucas autorizou a implementação em 30/12/2026 e escolheu GPT-6.1 Sol para a revisão independente. A referência recebida é o fechamento `07dd706` da TASK-029 R4. Seu aceite pessoal foi publicado separadamente em `26decc1`. A TASK-030 está em andamento.

O roteiro desta execução é o documento fornecido por Lucas `FUTEBAS_TASK030_PC_T_CONDICAO_FISICA_LESOES_DISCIPLINA.md`. As decisões de produto continuam sob D01 e o escopo oficial. A autorização específica permite as adaptações de motor, elegibilidade, persistência e recuperação necessárias à tarefa.

A primeira candidata de código foi publicada em `a7b4b2021c558b4af1ed81f29b377d7e566b55b0`. O motor 4 compartilha a geração esportiva entre detalhado e agregado, com faltas, cartões, retiradas, lesões e segundos de participação. A persistência de consequências é esparsa e transacional, com origens por competição, edição e partida. O modelo de recuperação inclui as tabelas novas. Os replays 1, 2 e 3 continuam disponíveis.

O coordenador conferiu lint, tipagem, arquitetura, build e 187 testes focais em 18 arquivos no QA 55476. Depois, os 22 casos específicos de integração de consequências passaram em uma execução com destino explicitamente verificado. São verificações da primeira candidata, anteriores às correções da revisão independente. [Achados e gates em aberto](evidencias/TASK-030/achados.md)

As correções da primeira revisão foram publicadas em `802fcff`: codec agregado estrito, instruções obsoletas com diagnóstico, retry com recibo para a chave alias, vigência contratual no cumprimento de suspensão, contexto de edição e mínimo de jogadores após mudanças injetadas. A rodada corretiva passou em 47 integrações, 35 unitários de backend e 18 de frontend. O Sol confirmou seus três defeitos corrigidos e executou outros 300 roundtrips independentes. [Logs e justificativas](evidencias/TASK-030/dev-assercoes-r2.md)

A CI de `802fcff` revelou uma regressão adicional: uma condição legada ausente aparecia como 100% na interface. O Sol rejeitou alterar o teste antigo para fazê-lo passar. A correção `8d34500` preserva a ausência na consulta, distingue baseline interna estimada de condição conhecida e mantém a fixture e o oráculo existentes. Passaram 58 testes focais e oito testes do harness permanente; o QA repetiu quatro casos de Chromium com ausência e null, sem HTTP 5xx. A revisão e a CI finais ainda serão conferidas.

A CI ordinária de `8d34500` ficou verde, incluindo o E2E antigo preservado. No primeiro diagnóstico C20 de 500 partidas, houve commit real das consequências, mas a consulta contratual posterior tentou recuperar saúde para uma data anterior. O ensaio não liberou worldReady e sua base ficou preservada. A correção focal `f9ce7fe` separa essa leitura contratual da projeção física, com falha anterior reproduzida nos dois modelos e 32 integrações aprovadas. [Prova antes/depois](evidencias/TASK-030/dev-r2-logs/contract-membership-validation.md)

O checkpoint publicado `0e045dd` acrescenta a reutilização do snapshot canônico bruto preparado, a leitura contratual restrita aos atletas solicitados, o envio apenas dos metadados necessários ao SQL de eventos e um cache FIFO de até 512 ordinais de datas válidas. A guarda do snapshot exige correspondência entre roster e mapa de proveniência; não exclui reservas lesionados ou suspensos. Os hashes e formatos persistidos permanecem os mesmos. A migration incremental 0092 corrige a precedência e o merge parcial de `initialState` na view de identidades, preservando o ramo `snapshot_v1`; foi aplicada somente nos QA 55477, 55478 e 55480. O PostgreSQL original não recebeu novas migrations depois do incidente.

A [CI de `0e045dd`](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52810230753) passou lint, tipagem, arquitetura, testes, Chromium e build. O Sol executou provas independentes com 1.700 datas, 14 entradas inválidas e casos de roster completo, recortado, duplicado, sem fonte e com reserva lesionado. Não encontrou defeito comprovado no delta; essa revisão não qualifica PostgreSQL ou desempenho de ponta a ponta. [Evidência da CI](evidencias/TASK-030/ci-0e045dd.json)

O corte de CTE publicado em `bd739b6` preservou conteúdo e melhorou lotes grandes. A contraprova solicitada pelo Sol revelou regressão em consultas pequenas. `a1e1c53` conserva o plano original abaixo de 1.000 clubes únicos sem filtro de ocorrências e o caminho otimizado nas cargas grandes ou com ocorrências explícitas. O Sol confirmou o roteamento em 24 combinações próprias; os 69 testes focais e a comparação SQL real estão registrados. [Regressão, correção e limites](evidencias/TASK-030/dev-r2-logs/roster-small-routing-validation.md)

A migration incremental 0093 substitui somente o corpo do validador estrito de saúde: percorre buckets por índice e reutiliza conversões escalares, mantendo os predicados, retorno de erro, permissões e checks. Fixa a resolução de funções em `pg_catalog`. Foi conferida pelo desenvolvedor no QA 55476, incluindo upgrade DEV com inventários persistidos antes/depois e 71 testes focais aprovados. A equivalência experimental do QA cobriu 11.000 estados reais e 177 casos adversariais; o teste permanente acrescenta 190 entradas por formato. O microperfil TEMP observou medianas de 317,398 para 118,623 ms; não se atribui esse ganho ao clique, ao INSERT persistente ou ao C20. A revisão independente e as aplicações nos outros QA ainda são pendentes neste checkpoint. [Validação e limites](evidencias/TASK-030/dev-r2-logs/validator93-validation.md)

## Responsabilidades

O engenheiro mapeou os contratos e propôs o estado canônico. O QA prepara oráculos independentes e congela os replays anteriores antes do patch. O desenvolvedor implementa as camadas de domínio, integração e persistência. O revisor GPT-6.1 Sol audita as candidatas publicadas em checkout independente. O coordenador cuida dos controles, das fontes externas, da identidade dos ambientes e da publicação.

## Invariantes em implementação

- Saúde por pessoa na carreira, disciplina por ocorrência, competição e edição.
- Recuperação pelo calendário mundial, com leitura pura e estado esparso.
- Cartões e lesões causais no mesmo núcleo e PRNG da partida.
- Consolidação D01 por partida, serviço de suspensão anterior por partida realmente disputada e idempotência dos efeitos.
- Replay preservado para versões 1, 2 e 3. Nova semântica esportiva versionada.
- Clube do gestor com cronologia detalhada e IA com fatos compactos equivalentes.

## Validação pendente

A descoberta estatística da versão 4 executou 80 mil tentativas, com 79.984 partidas completas e dezesseis diagnósticos de campo abaixo de sete atletas. As sementes e cronologias abortadas foram preservadas. A incidência de lesão com retirada ficou entre 17,99 e 19,61 por mil horas-atleta nos cenários medidos, com intervalos por reamostragem de jogos completos. [Resultados naturais e limitações](evidencias/TASK-030/qa/discovery-v4/resultado.md)

A confirmação independente do QA executou mais 120 mil tentativas em doze cenários, incluindo recuperação em 0/1/3/7 dias. O coordenador acrescentou 260 mil tentativas causais em famílias pré-declaradas de descoberta e confirmação, com nove contrastes pareados, 9.999 reamostragens por contraste e bandas conservadoras para comparações múltiplas. Também executou 6.000 trajetórias sintéticas de doze jogos previstos: 70.961 dos 72.000 jogos foram concluídos, sem inventar resultados nas trajetórias interrompidas. Não se confundem com quatro temporadas globais ou IA de substituição.

Na confirmação 85 × 35, o clube inferior venceu 184 de 9.995 partidas concluídas; com contra-ataque, 270 de 9.999. O jogo preserva a possibilidade de evolução e zebra, sem cota de vitórias. Carga e condição baixa elevaram o risco, resistência reduziu desgaste, descanso e fisioterapia vigente melhoraram o desempenho agregado nas amostras pareadas. Isso não fixa os resultados de uma partida. [Resultados, intervalos e limitações](evidencias/TASK-030/qa/statistical-analysis/resultado.md) · [Pré-registro do coordenador](evidencias/TASK-030/plano-causal-coordenador.md)

O harness permanente também rodou o perfil `full` em `8d34500`, com ledgers e diagnósticos preservados. Terminou com código 1 e estado `incomplete` nos cenários com equipe abaixo de sete; não qualificou sequências atravessando essas lacunas. Não é uma suíte integralmente verde nem um placar de abandono definido. O núcleo e suas invariantes nos jogos concluídos permanecem verificáveis nos dados brutos.

O segundo diagnóstico C20, com 500 partidas em `f9ce7fe`, confirmou commit, releitura e conservação de 11.000 estados de saúde e 1.459 estados disciplinares. Levou 5.763,42 ms entre execução e conclusão, fora do teto de 1.500 ms. Quatro leituras contratuais transferiam 35,2 MB e a escrita de eventos recebia um payload integral que não utilizava. [Baseline e fases](evidencias/TASK-030/qa/c20-smoke-500-sample2.md)

Os replays seguintes conservaram fonte, sementes, tentativas, bytes dos fatos e hashes dos estados finais, usando um alvo QA novo por execução. Mediram 4.661,57 ms em `26dbda4` e **3.332,12 ms em `0e045dd`**. São amostras individuais diagnósticas, sem inferência de percentis ou aprovação de clique/API/financeiro completos. Na última, a preparação levou 759,84 ms e o adapter 1.568,72 ms, incluindo escrita, commit e releitura essencial. O INSERT de saúde levou 397,65 ms pelo cliente. Não houve aumento de timeout, redução de fatos ou relaxamento do limite. C20 continua bloqueado; faltam os relógios completos, as repetições críticas e a carga de 1.663 partidas. [Dados e limites da última rodada](evidencias/TASK-030/qa/c20-smoke-500-replay4-0e045.md)

O caso 5 em `1871dc1`, ainda com executor TSX e a mesma seedSample 2, também preservou integralmente os fatos e estados, mas terminou em **3.560,475 ms**. O INSERT de saúde caiu para 327,048 ms; identidade, contratos e COMMIT mediram 204,819, 176,212 e 82,681 ms. Não se atribui causalidade à variação total a partir de uma amostra. Planos posteriores somente de leitura mostraram varreduras amplas e 11.000 buscas por índice, sem leituras físicas ou spill nessas duas consultas. [Smoke5](evidencias/TASK-030/qa/c20-smoke-500-replay5-187.md) · [Planos](evidencias/TASK-030/qa/readmany-plan-replay5/README.md)

A 0093 foi aplicada em DEV e TEST dos QA 55477/55478/55480, com inventários persistidos antes/depois e sem mudanças nos dados. Onze contraprovas independentes da função pública passaram, sem confundir erro do parser com retorno booleano. A [CI ordinária de `1871dc1`](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52819188444) passou 818 testes e 57 casos Chromium; um teste e dois E2E especializados foram pulados com escopo registrado. Os workflows especializados da 024 não executaram suas suítes. [Inventários e contraprovas](evidencias/TASK-030/qa/migration0093/README.md)

A candidata posterior reutiliza somente material recursivamente congelado e certificado por fábrica privada. JSON vindo do SQL como texto passa pelo parse original uma única vez; material externo conserva a clonagem estrita e a captura dos mapas. A certificação prova propriedade imutável dos clubes/jogadores capturados, não autoridade de save nem imutabilidade de todos os metadados de preparação. Passaram 79 testes focais, os 17 oráculos experimentais reaplicados ao código real e a comparação com o leitor literal `0e045dd` nos dois formatos. Ganho completo ainda não medido. [Contrato e provas](evidencias/TASK-030/dev-r2-logs/json-owned-validation.md)

O navegador real aprovou quatro casos no produto `a7b4b20`, cobrindo `snapshot_v1` e `catalog_base_v2`, desktop e telefone em paisagem. A rodada final durou 22,2 s e o monitor registrou zero HTTP 5xx. As tentativas anteriores expuseram problemas de preparação e oráculos do teste, descritos no relatório. A regressão no SHA final permanece como gate. [Capturas e oráculos de navegador](evidencias/TASK-030/qa/ui-a7/README.md)

**Incidente operacional registrado.** Um filtro Vitest do coordenador carregou uma integração no banco de teste preservado da porta 5432. A execução aplicou migrations e criou suas fixtures. O inventário posterior tinha zero contas e saves. O coordenador informou o usuário, congelou a 0089 já aplicada e passou a exigir checkout QA sem `.env`, URLs explícitos e identidade verificada para os testes. A ausência de um inventário anterior impede afirmar preservação integral dessa base. [Registro completo e contenção](evidencias/TASK-030/incidente5432/registro.md)

Depois da explicação, Lucas autorizou manter o estado atual da base de teste e continuar. A exceção refere-se ao incidente e o aceite da TASK-030 permanece aberto.

O QA independente de domínio encontrou overflow ao incrementar a revisão disciplinar máxima. O desenvolvimento corrigiu o limite e a reexecução passou nos 37 oráculos. Os casos não substituem as provas de persistência ou de geração natural. [Falha preservada](evidencias/TASK-030/qa/domain-checkpoint-before.json) · [Reexecução](evidencias/TASK-030/qa/domain-after.json)

A CI do primeiro checkpoint `e39182a` falhou no lint do script de baseline por referências a globals do Node sem declaração no módulo JavaScript. O lint dirigido detectou o mesmo problema nos dois novos scripts de QA ainda locais. A correção usa imports explícitos e preserva os oráculos e as saídas congeladas. [Execução do checkpoint](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52765124973)

Antes do patch, o QA executou 192 partidas nas versões 1, 2 e 3, com quatro cenários e dezesseis sementes independentes por cenário e versão. Conferiu 192 replays, 192 passagens pelo codec, 192 comparações agregado/detalhado e 192 partidas em lote. Houve doze prorrogações e seis decisões por pênaltis. Todas as comparações passaram em 753 ms de execução de domínio. Os resultados completos ficaram congelados no SHA `07dd706`, em checkout independente. [Manifesto e sementes](evidencias/TASK-030/qa/baseline/manifest.json)

As provas C01–C22, a bateria estatística, o PostgreSQL real, o navegador e a comparação de desempenho serão registrados com os resultados efetivamente executados. As medições anteriores da TASK-029 são a referência, com teto de 1.500 ms para os cenários combinados e 5.000 ms para fechamento financeiro excepcional.

A aplicação oficial de resultados mundiais pertence à TASK-032. A experiência visual da partida pertence à TASK-033 e as substituições automáticas à TASK-031. O aceite pessoal da TASK-030 permanece aberto.

Lucas exige interromper a implementação ao atingir 9% de cota semanal restante. A ferramenta de uso não está exposta, mas a inspeção filtrada dos eventos de cota do registro desta sessão passou a permitir a aferição. Às 10h59 de 30/12/2026, a janela de 10.080 minutos registrava 58% consumidos e 42% restantes. O coordenador acompanha esse indicador durante a execução.
