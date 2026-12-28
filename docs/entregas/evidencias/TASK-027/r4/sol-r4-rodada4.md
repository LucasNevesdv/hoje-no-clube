# Parecer independente TASK-027 R4 — APROVADO_TECNICAMENTE

SHA publicado 4602b71e3060739a919558929e72fa8d00ace9e4, confirmado por git fetch e ls-remote no branch origin/homologação. Checkout destacado C:\w\sol27-r4 limpo. git diff --check entre 7df9cec e 4602b71 sem erros. Base R3 permanece 5e03be463740fa3586412786afe5b77814fb1823. A revisão incremental ficou em finance-screen.tsx, career-home.tsx, saves-screen.tsx e task027-r4-qa16.spec.ts. O backend, as migrations e a configuração Playwright são idênticos ao candidato 7df9cec. O parecer é independente do aceite pessoal de Lucas e da conclusão da CI e da suíte ordinária coordenadas separadamente.

## F06 e fronteiras

- A falha observada na revisão anterior foi explicada pela reprodução causal posterior em QA. Uma obrigação futura subiu a revisão entre dois HTTP 200 com a mesma data e o mesmo caixa. A prévia recusava a revisão nova e permanecia indisponível. O experimento de uma única carreira separou a causa do cancelamento de A e da fixture que antes alterava a data mundial por SQL. Fonte externa ao recorte independente: C:\w\t027r4-fresh\f06-causal-report.md.
- No SHA final, o positivo cria uma obrigação real de 100 centavos em PostgreSQL entre o detalhe da carreira e o resumo. O teste verifica data, caixa, IDs e revisão, aceita uma única releitura com correspondência exata e não dispara novo resumo após aceitar. O negativo força outra revisão na releitura e mantém a prévia indisponível sem ciclo. Em ambos, as obrigações persistidas foram verificadas pelo teste.
- O cenário entre dois saves usa o worker normal para avançar B por 31 dias até 01/02/2027, com data e caixa distintos de A. A resposta tardia real de A não altera data, revisão nem caixa de B. Recarregar a visão financeira de B preserva os dados. O cancelamento só admite o erro de interceptação quando a requisição identificada foi realmente abortada.
- A revisão do código conferiu save, clube, data, caixa, tipo mensal e revisão civil da resposta. Uma revisão anterior, malformada ou de outra identidade não ativa releitura. A aceitação requer que a rota ainda seja a central da mesma carreira, o detalhe exibido ainda seja o mesmo e nenhuma atualização explícita tenha tomado precedência. A releitura está ligada ao abort da prévia e limitada a 5 s. O fluxo de avanço estrito conserva seus GETs originais e entrega o resumo confirmado à prévia sem disparar novo resumo. Se um GET passivo já tiver sido emitido antes do início da atualização estrita, ele pode terminar em trânsito, perder a permissão de escrita pela sequência e ser descartado. Confirmei em um controle Chromium à parte, com carreira sintética real e a resposta da releitura passiva retida. Avançar um dia completou até 02/01/2027 enquanto o interceptor ainda segurava a resposta antiga. A atualização estrita emitiu exatamente um resumo e um detalhe. Ao liberar a resposta passiva, a data e a revisão novas permaneceram, sem novos GETs. Controle 1/1 em 15,4 s, sem 5xx, log sol-4602b71-strict.log. O roteiro e a configuração estão fora do checkout. Se uma terceira revisão chegar no único GET de reconciliação, a decisão conservadora é mostrar indisponibilidade.

## Provas, desempenho e integridade

- Chromium no SHA exato passou 14/14 em 39,8 s, sem pulos e com zero HTTP 5xx reais. Inclui oito IDs de interface, três variantes F06, P03 e os dois testes do monitor de rede. Log sol-4602b71-chromium.log.
- O contrato local do relógio passou 14/14 sem pulos no SHA exato. Log sol-4602b71-clock-unit.log. Os 41 testes de agenda, recuperação, esporte, financeiro temporal e legado passaram em 7df9cec, com os mesmos blobs no resultado atual. Os probes independentes de P10 e QA-35 foram executados naquele SHA. O parecer sol-r4-7df9cec.md contém as provas e delimitações, inclusive versão 999, leitura após tombstone e 992 tuplas.
- Migrações, relógio, composição, implantação da agenda e financeiro de execução são idênticos ao commit f72ede7 medido. A evidência anterior mantém as quatro rodadas alternadas, com 116 dias comuns em 42,38→42,06 ms, delta pareado +0,36 ms, fechamento 2,304→2,260 s e virada civil 45,15→43,21 ms. A nova rede está restrita a uma leitura condicional na entrada concorrente da prévia. A comparação mede até a leitura confirmada de backend no PC T. Impacto na cauda sob concorrência e em máquinas distintas permanece sem medição.
- Usei exclusivamente PostgreSQL 18.7 de QA em 55429, ID 7724406066164908276, 84 migrations, futebas_migrator e marcador futebas:task-004:test confirmados. Contas de teste passaram pela limpeza do harness. Bancos preservados e carreiras legadas não foram alterados. Sem edição de produto, controle ou .codex, publicação ou workflows especializados da TASK-024. Checkout limpo e portas de QA devolvidas.

## Resposta às 16 pendências

As provas de interface abaixo foram repetidas em 4602b71. Os resultados esportivos e de recuperação foram executados em 7df9cec e mantêm identidade de conteúdo neste SHA.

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
