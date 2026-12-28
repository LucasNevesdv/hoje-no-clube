# Parecer independente TASK-027 R4 — APROVADO_TECNICAMENTE

Candidato 7df9cec667ff13023022dcbd6ba8c75a5ecb8c2a, confirmado por git fetch e ls-remote em origin/homologação e checkout destacado limpo em C:\w\sol27-r4. Baseline R3 5e03be463740fa3586412786afe5b77814fb1823. Comparação incremental dbbf942..7df9cec toca dois arquivos de recuperação e o teste calendar-persistence.integration. O git diff --check não encontrou erros. Mantive a decisão restrita ao parecer independente. CI exata e suíte ordinária são gates separados do coordenador.

## Bloqueios anteriores retestados

- P10, reproduzido em 69b62fc e corrigido a partir de dbbf942. No probe independente repetido na candidata final, a copa Eastfield × Lakeside publicou placar 2–1 e revisão 1 com índice de datas vazio. A cópia incluiu Eastfield, Lakeside e Northvale, permaneceu utilizável e abriu com placar preservado. O recorte também exige rejeitar clube fora do catálogo, manter a cópia após tombstone e recusar alteração posterior da carreira excluída.
- QA-35, reproduzido em 69b62fc e corrigido em 7df9cec após a divergência com a folha achada em dbbf942. Repeti em carreira nova do Northvale, com origem contratual invertida. Nas três variantes, sem override, com override válido e após liberação efetiva, a recuperação recusou o termo inicial inválido com CONTRACT_DATES_INVALID. Nas duas últimas, a folha continuou acusando FINANCE_RECURRING_CONTRACT_DATES_MISSING pelo mesmo fato inconsistente. O caso verifica preservação do dado de origem e recusa de loadCopy para cópia diagnóstica.
- Em snapshot_v1, o recorte confere prevalência de base_state.contractData sobre catálogo, histórico ainda aplicável após liberação e fim igual à origem com início ausente. Em catalog_base_v2, confere a origem vinculada imutável e mantém os dados de vigência da cópia mesmo se o override da carreira viva mudar. O controle válido preservou 400.000 centavos para janeiro e abriu os envelopes v2 e v3.
- Fundo financeiro, identidade e recuperação foram inspecionados em paralelo com as datas. O patch testa a data original pelo mesmo resolvedor de eventos/recibos da folha, sem reescrever a fonte ou confundir envelope com versão da carreira. Versão 999 continua rejeitada.

## Verificações e riscos residuais

- Vitest passou 41/41 em 5 arquivos no SHA exato, sem pulos. Recortes calendar-persistence, recovery-format, qa-r4-sport-regressions, qa-r4-finance-temporal e pre-entry-alignment. O teste de agenda cobre processos e pools independentes, CAS concorrente, identidade do save, rollback, retry após perda da resposta, relógio e táticas com data vigente, isolamento, 992 tuplas e delta esparso com replays. Log sol-7df9cec-vitest.log. Probes sol-7df9cec-override-finance.log e sol-7df9cec-cup.log.
- Chromium integrado passou 12/12 em 26,4 s sem pulos no reteste do SHA exato. Todos os oito IDs de interface, P03, F06 e as duas provas do monitor de 5xx foram executados. A primeira rodada teve 11 aprovações e uma falha em F06. A prévia de B ficou sem data por cinco segundos antes de liberar a resposta de A. Na limpeza posterior ocorreu Route is already handled!. A repetição focada F06 deu 3/3 em 19,4 s e o recorte integrado repetido passou integralmente. Zero 5xx reais nas três execuções.
- **Ocorrência F06 em aberto para diagnóstico, sem bloqueio técnico demonstrado nesta revisão.** A hipótese é uma janela concorrente criada pela fixture que altera a data e o caixa de B por SQL sem aumentar a revisão, com worker ativo. Na rodada verde integrada, o worker registrou conflito de revisão transitório e retomou. A primeira falha não isolou HTTP, valores de data/revisão/caixa de B e mensagem da UI no mesmo instante. O teste pode voltar a falhar e a causa permanece sem comprovação. O erro do oráculo foi preservado. Logs sol-7df9cec-chromium.log, sol-7df9cec-f06-retry.log e sol-7df9cec-chromium-rerun.log.

- O recorte independente do SHA 69b62fc passou 37/37 Vitest e Chromium 12/12. Em dbbf942, o recorte de recuperação passou 14/14. Os dois pareceres bloqueados registram os defeitos conforme existiam nesses SHAs. Os blobs de frontend, esporte, finanças e relógio relevantes são idênticos no SHA final.
- Revisei as quatro rodadas alternadas de julho no PC T. Nos 116 dias comuns, confirmei 42,38→42,06 ms e delta pareado de +0,36 ms. Fechamento 2,304→2,260 s e virada civil 45,15→43,21 ms. Pico ordinário 78,17→88,48 ms. O caminho de relógio, migrações, agendador, finanças e composição é idêntico ao commit f72ede7 medido. O P09 no recorte final exercita reaproveitamento de planos e leitura após commit externo. A medição não caracteriza caudas nem outro hardware, e trabalha com uma remarcação em projeção v2. A consulta adicional de recuperação é fora do caminho do relógio e não foi medida em cópia de catálogo oficial nesta rodada.
- O restart físico de PostgreSQL e migração do legado 81→84 permanecem documentados como evidência prévia. Não repeti a reinicialização, o benchmark pesado, os workflows especializados TASK-024 nem a suíte ordinária inteira. A revisão não cobre simulação futura em jogo fora do escopo da TASK-027.
- Usei apenas PostgreSQL 18.7 de QA em 55429, ID 7724406066164908276, 84 migrations, owner futebas_migrator e marcador futebas:task-004:test verificados. Carreiras legadas e outros bancos preservados. Probes removeram suas próprias contas e cópias. As variantes sintéticas de catálogo identificadas por qa-sol-invalid-contract-catalog permitem futura reprodução. Nenhum arquivo de produto/controle foi editado pelo revisor. Logs e parecer fora do Git, em C:\w\t027r4-ui.

## Resposta às 16 pendências

| ID | Resultado independente na candidata |
| --- | --- |
| QA-15 | Chromium passou. Home, End e setas mantêm opção ativa visível, Enter e toque selecionam e Escape fecha. |
| QA-16 | Chromium passou. NFC/NFD e busca sem acento retornam dois homônimos por IDs diferentes, inclusive paginação. |
| QA-17 | Chromium passou. Filtro não cria uma entrada por tecla e retorno restaura consulta, ordenação, foco e rolagem. |
| QA-18 | Chromium passou em desktop e telefone em paisagem com R$ 4.321,09 por mês e controle R$ 0,00. |
| QA-19 | Chromium passou com data mundial fixa, meses, dias e vencimento. O caso de vigência inválida continua sob QA-35. |
| QA-21 | Chromium passou. Mesmo país mantém os campos e país alternativo limpa as dependências. |
| QA-22 | Chromium passou. Vazio/espaço gera feedback acessível, mantém a seleção e não escreve save. |
| QA-23 | Chromium passou. Cancelamento conserva o save e restaura foco, teclado fica no diálogo e confirmação posterior exclui só o save sintético. |
| QA-35 | Confirmado na candidata final em PostgreSQL. Rejeita o termo inicial inválido mesmo com override válido ou liberação posterior. Preserva a precedência da fonte no snapshot_v1, rejeita fim igual à origem e preserva cópia válida congelada. |
| QA-36 | Vitest passou. Mesmo mandante na ida e volta convencional é recusado, inversão passa. |
| QA-37 | Vitest passou. Rejeita colisão civil e janela sem dias suficientes. O planner compartilhado usa dias inteiros de descanso na sua política. |
| QA-38 | Vitest passou. Período cruzado preservado, data fora da edição recusada. |
| QA-39 | Vitest passou. Grupo ou fase inexistente produz diagnóstico. |
| QA-40 | Vitest passou para 2, 3, 4, 5, 18 e 20 clubes, equilíbrio máximo de um e mandos invertidos no returno. |
| QA-41 | Vitest passou. Confronto direto incompleto segue os demais critérios ou compartilha posição conforme regra. |
| QA-42 | Vitest passou. Ordem dos critérios preservada e resultado estável com entrada invertida. |
