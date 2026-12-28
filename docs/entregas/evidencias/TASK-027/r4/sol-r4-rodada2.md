# Parecer independente TASK-027 R4 — BLOQUEADO

Candidato dbbf942da9e9872ccc0f30637f32d842c99e7abe confirmado por git fetch e ls-remote em origin/homologação. Base de revisão incremental 69b62fc96976e12e4e4e6d8112c2dbee74b964b9. Checkout destacado C:\w\sol27-r4, git diff --check sem saída e status limpo. O diff contém dois arquivos de recuperação e calendar-persistence.integration.test.ts. Interface, arquivo de lock, regras esportivas, finanças e relógio são idênticos ao candidato anterior.

## Achado

**[S2] Recuperação aceita carreira preparada que continua com o resumo financeiro indisponível, reproduzido.** PostgreSQL de QA 55429. No catálogo sintético, a vigência inicial do goleiro do Northvale vai de 01/02/2027 a 01/01/2027. A carreira recém-criada sem override passa agora a ser diagnosticada como inválida, conforme esperado. A partir dela, dois caminhos independentes reabrem o problema.

1. Gravar um override de vigência visível com 01/01/2027 a 01/01/2028. copy devolve usable:true, loadCopy abre formato 3 e financeApplication.overview para o Northvale em janeiro falha com FINANCE_RECURRING_CONTRACT_DATES_MISSING.
2. Remover o override e aplicar a fixture transacional de liberação, com corte efetivo na data mundial em uma carreira criada pelo fluxo normal. diagnose retorna usable:true e lista vazia. O mesmo caso de uso financeiro falha com o mesmo erro. A liberação efetuou uma transição.

Em postgres-save-recovery.ts:155–160, a verificação da origem ignora a ocorrência quando há qualquer contractData no override ou quando clube atual é nulo. Em postgres-recurring-contracts.ts:65–80 e :187–206, o financeiro usa dados de vigência do termo inicial do catálogo, inclusive para jogador liberado. O retorno não é um problema do navegador ou de montagem do resumo, pois tanto o carregador PostgreSQL quanto o caso de uso de overview devolvem o erro. Esperado é a recuperação marcar inconsistência quando o termo inicial ainda é necessário, ou o consumidor financeiro reconciliar a situação por fonte autorizada. Se corte na origem elimina integralmente o termo, esse tratamento deve ser comprovado sem alterar salários adquiridos. Preservar a precedência correta do override para elenco e ficha. Retestar as duas variantes, o histórico antes e após o corte e centavos em ambos modelos, mais cópia legado/v3. Prova sol-dbbf942-override-finance.mts e sol-dbbf942-override-finance.log.

## Retestes e cobertura

- No teste próprio P10, a final externa Eastfield × Lakeside ficou confirmada 2–1 em uma publicação de revisão 1 e o índice esparso continuou vazio. A cópia registrou Northvale, Eastfield e Lakeside, permaneceu utilizável e abriu com revisão e placar preservados. Log sol-dbbf942-cup.log.
- No teste próprio QA-35 sem override, o catálogo compartilhado permaneceu com as datas invertidas, copy devolveu CONTRACT_DATES_INVALID e loadCopy recusou. Log sol-dbbf942-contract.log. As duas variantes adicionais delimitam o bloqueio acima.
- Vitest calendar-persistence e recovery-format 14/14, sem pulos, no PostgreSQL reservado e verificado. Inclui publicação externa, clube inexistente, tombstone, consulta independente da origem apagada, remarcação/adiamento, replay, concorrência, versão da carreira e envelope, payload adulterado, override da cópia após a remoção no original e envelope v2 sem o novo campo de evidência. Log sol-dbbf942-vitest.log.
- Na candidata 69b62fc, os cinco arquivos do recorte Vitest deram 37/37 e Chromium 12/12, sem pulos nem 5xx reais. A evidência de interface, esporte, relógio e monitor de rede permanece do SHA anterior com blobs idênticos. Confira o parecer sol-r4-69b62fc.md para limites, cenários e metodologia. Não repeti a suíte ordinária completa, workflows especializados TASK-024, reinício físico do PostgreSQL ou benchmark pesado nesta revisão.
- Porta PostgreSQL 55429, ID 7724406066164908276, 84 migrations e marcador futebas:task-004:test verificados. Contas e cópias criadas pelos probes foram removidas por eles. Os catálogos sintéticos de repro mantêm o identificador qa-sol-invalid-contract-catalog e ficam reservados à reprodução. Carreiras legadas, código, Git do usuário, .codex e outros clusters preservados.

## Resposta às 16 pendências

Interface e unidades esportivas abaixo tiveram execução em 69b62fc com arquivos idênticos em dbbf942. QA-35 teve reteste PostgreSQL adicional em dbbf942.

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
| QA-35 | Parcial. A inversão no catálogo sem override impede a cópia, mas duas variantes ainda diagnosticam como utilizável apesar de falha no financeiro. |
| QA-36 | Vitest passou. Mesmo mandante na ida e volta convencional é recusado, inversão passa. |
| QA-37 | Vitest passou. Rejeita colisão civil e janela sem dias suficientes. O planner compartilhado usa dias inteiros de descanso na sua política. |
| QA-38 | Vitest passou. Período cruzado preservado, data fora da edição recusada. |
| QA-39 | Vitest passou. Grupo ou fase inexistente produz diagnóstico. |
| QA-40 | Vitest passou para 2, 3, 4, 5, 18 e 20 clubes, equilíbrio máximo de um e mandos invertidos no returno. |
| QA-41 | Vitest passou. Confronto direto incompleto segue os demais critérios ou compartilha posição conforme regra. |
| QA-42 | Vitest passou. Ordem dos critérios preservada e resultado estável com entrada invertida. |
