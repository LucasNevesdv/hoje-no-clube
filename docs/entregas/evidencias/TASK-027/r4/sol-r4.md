# Parecer independente TASK-027 R4 — APROVADO_TECNICAMENTE

SHA auditado e0ffac281fefb29b1e30c9170336c8685edf6a37. Git fetch e ls-remote confirmaram a candidata em origin/homologação. Checkout destacado C:\w\sol27-r4 limpo, git diff --check sem erros. Baseline R3 5e03be463740fa3586412786afe5b77814fb1823. O diff de 4602b71 a e0ffac2 contém somente frontend/tests/e2e/task027-r4-qa16.spec.ts. Todos os blobs de produto são idênticos. A CI exata e a limpeza geral seguem com o coordenador. O parecer não equivale a aceite pessoal de Lucas.

## Correção final de F06

O teste volta a Meus jogos e espera pelo título do painel antes de avançar B. Antes, makeCareer devolvia o ID assim que a navegação mudava de URL. O detalhe e a prévia do save B ainda podiam concluir enquanto a data era avançada pelo job real. Se o par de fevereiro já tivesse sido confirmado, a reabertura poderia reaproveitá-lo corretamente, mas o teste exigia outro GET e esperava até expirar.

Agora, sair da central de B antes do avanço cancela as leituras da montagem anterior. A data de fevereiro só existe após o retorno a Meus jogos. A releitura esperada ao reabrir B não depende de um estado de prévia iniciado enquanto o job estava em curso. A prova mantém data real, caixa, revisão e identidade de ambos os saves, valida resposta HTTP e DOM e confere que a resposta tardia de A não escreve em B. O interceptador opera uma vez, libera a barreira no finally e só tolera o erro de interceptação quando o browser registrou o cancelamento da requisição correspondente. A remoção de unroute evita desmontar manualmente esse interceptador ao liberar a resposta. O tempo limite explícito de cinco segundos torna a ausência de um GET falha localizada em vez de esperar o timeout geral. Não houve afrouxamento do oráculo.

Os dois cenários de concorrência real conservam as asserções. Um GET adicional de detalhe confirma a revisão exata quando caixa, data e identidade coincidem, sem novo resumo. Outra revisão recebida na releitura mantém a prévia indisponível sem repetir o GET. O caso entre saves permanece distinto da reprodução causal do produto em 7df9cec, quando um comando legítimo entre duas respostas 200 deixava a prévia indisponível. O timeout posterior em uma rodada de 4602b71 é registrado como motivo do ajuste de preparação. A rodada independente anterior em 4602b71 havia passado os três cenários de F06.

## Execuções e verificação de desempenho

- Chromium passou 14/14 no SHA exato em 40,2 s, sem testes pulados e sem HTTP 5xx reais. Inclui oito IDs de interface, P03, os três cenários F06 e os dois controles do monitor de rede. Log sol-e0ffac2-chromium.log.
- Em 4602b71, o recorte Chromium passou 14/14, as unidades do relógio 14/14 e o controle adicional do avanço foi aprovado. No controle, um GET passivo antigo já estava retido. O avanço estrito terminou com um GET de detalhe e um de resumo. Após liberar a resposta antiga, a prévia conservou a data e a revisão novas e não emitiu chamadas adicionais. Como produto, fixtures de avanço e configuração são idênticos, a prova vale por identidade de blobs no SHA final. A execução do controle permanece atribuída ao SHA anterior.
- Em 7df9cec, Vitest passou 41/41, com provas independentes de P10 e QA-35 em PostgreSQL. O backend é idêntico no SHA final. Isso inclui cópia de copa confirmada, diagnóstico da origem salarial inválida, vínculos com override/liberação, snapshots v1/v2, envelopes v2/v3, versão 999, replay, tombstone e 992 tuplas.
- Caminho de calendário e relógio idêntico ao commit f72ede7 medido no PC T. Evidência anterior de quatro pares e 116 dias comuns: 42,38→42,06 ms, delta pareado +0,36 ms, fechamento 2,304→2,260 s, virada civil 45,15→43,21 ms. Esta rodada não repete benchmark. O caminho passivo só acrescenta um GET de detalhe sob divergência elegível. Um GET passivo já emitido pode ficar em trânsito enquanto a ação estrita avança, sem bloquear ou sobrescrever seu estado, conforme o controle.
- PostgreSQL 18.7 isolado em 55429, ID 7724406066164908276, owner futebas_migrator, marcador futebas:task-004:test e 84 migrations verificados antes da suíte. Nenhuma edição em produto, controle, .codex, workflows ou bancos preservados. Cluster e portas de QA devolvidos.

## Resposta às 16 pendências

Os oito casos de interface desta lista executaram no SHA e0ffac2. Os esportivos e de recuperação foram executados em 7df9cec e aplicam-se por identidade dos arquivos.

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
| QA-35 | Confirmado em PostgreSQL no SHA 7df9cec com blobs idênticos. Rejeita o termo inicial inválido mesmo com override válido ou liberação posterior. Preserva a precedência da fonte no snapshot_v1, rejeita fim igual à origem e preserva cópia válida congelada. |
| QA-36 | Vitest passou. Mesmo mandante na ida e volta convencional é recusado, inversão passa. |
| QA-37 | Vitest passou. Rejeita colisão civil e janela sem dias suficientes. O planner compartilhado usa dias inteiros de descanso na sua política. |
| QA-38 | Vitest passou. Período cruzado preservado, data fora da edição recusada. |
| QA-39 | Vitest passou. Grupo ou fase inexistente produz diagnóstico. |
| QA-40 | Vitest passou para 2, 3, 4, 5, 18 e 20 clubes, equilíbrio máximo de um e mandos invertidos no returno. |
| QA-41 | Vitest passou. Confronto direto incompleto segue os demais critérios ou compartilha posição conforme regra. |
| QA-42 | Vitest passou. Ordem dos critérios preservada e resultado estável com entrada invertida. |
