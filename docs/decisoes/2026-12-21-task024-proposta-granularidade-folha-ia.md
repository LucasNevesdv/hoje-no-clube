# Proposta de decisão — granularidade da folha dos clubes da IA (TASK-024)

**Atualização posterior:** Lucas definiu em 26/12 que novas folhas da IA devem ser agregadas sem armazenar detalhes individuais anteriores à sua entrada no clube. Ver [decisão vigente](2026-12-26-task024-folha-ia-agregada-sem-detalhe-retroativo.md). O texto abaixo preserva a alternativa e a medição históricas.

**Estado: opção B autorizada explicitamente por Lucas em 2026-12-21 para a TASK-024.** A task continua sem aceite; desenho, implementação e medição ainda dependem de validação.

## Evidência do PC T

O mês anual oficial em PostgreSQL QA 18.7 concluiu com 88.326 obrigações/pagamentos individuais, 176.652 partidas e 3.326 clubes conciliados. Após E3, o worker levou 45,390 s (leitura 3,264 s, cálculo 4,909 s, escrita 30,006 s e COMMIT 2,462 s no dia de fechamento). Enviar JSON menor não reduziu o tempo; a serialização medida dos quatro lotes principais ficou em ~0,86 s e a execução SQL ficou em ~26,7 s. Os índices de vencimento tiveram uso real; removê-los sem teste de leitura não se justifica.

No catálogo oficial, há 78.348 salários de jogadores por mês: 20 do clube controlado no cenário anual e 78.328 em 3.325 clubes da IA. Esses 78.328 salários geram hoje o mesmo número de obrigações, pagamentos e eventos individuais. TV e patrocínio somam 9.978 pagamentos. Uma folha por clube da IA e mês, mantendo os 20 salários do clube controlado e TV/patrocínio, projetaria **13.323 pagamentos** em vez de 88.326; é contagem hipotética, não benchmark de implementação.

## Alternativas

**A. Preservar um pagamento por atleta.** Manter contratos, obrigações, transações, partidas, eventos/outbox e extrato individuais. Buscar ganho em `COPY`/ingestão, FKs/índices medidos, leitura e cálculo, sem reduzir linhas. A medição atual não prova que isso atinja menos de 10 s; a escrita precisa cair de 30 s para cerca de 5 s e leitura/cálculo/COMMIT também precisam melhorar.

**B. Agregar a folha mensal dos clubes da IA — autorizada.** Um pagamento e lançamento por clube/categoria/mês, com total exato em centavos e detalhamento individual imutável consultável; o clube controlado mantém pagamentos individuais. Alteram-se granularidade de obrigações, transações, eventos, idempotência, extrato e auditoria dos clubes da IA. O desenho deve especificar onde o detalhamento histórico será persistido, como se prova soma das parcelas igual ao pagamento, o que ocorre com inadimplência parcial, estorno, transferências e mudança de clube, e como saves antigos são lidos, copiados e recuperados.

Uma candidata de armazenamento é um JSONB imutável por clube/competência com os cerca de 24 salários individuais, valor, origem e nome histórico. Isso reduziria as linhas de detalhe de 78.328 para cerca de 3.325, mas a unicidade de uma origem entre clubes/competências precisa de prova no banco; um índice GIN de consulta não impõe unicidade. Uma tabela estreita de identidades individuais resolveria esse ponto e acrescentaria 78.328 linhas, portanto seu custo deve ser medido. O pagamento automático atual é integral por grupo pagador quando há caixa; insuficiência deixa o grupo vencido. A quitação alfabética parcial é ação manual do clube controlado e não deve ser transferida silenciosamente para a IA.

**Desenho escolhido para a candidata:** uma tabela de detalhes enxutos, com UNIQUE da origem individual por conta/save, ligada a uma obrigação agregada por clube/categoria/competência. A escolha protege a unicidade no PostgreSQL e permite consulta por jogador; o custo das 78.328 linhas leves será medido antes de alegar a meta. O JSONB puro permanece alternativa estudada, sem implementação.

O código atual não muda `save_worlds.selected_club_id` após a inicialização; a proteção do grupo deve conferir o clube controlado na criação. Se uma task futura permitir trocar de clube durante uma competência já materializada, ela precisará definir como exibir e administrar os grupos históricos sem reescrever a auditoria.

## Gates da implementação autorizada

Registrar decisão funcional, desenhar schema e eventos versionados, manter reversão de migrations e saves legados, comparar por clube/atleta os centavos com o motor atual, testar inadimplência, mudança de contrato, retry/duas abas, recuperação/cópia e conciliação. Medir ambos os calendários no fluxo normal, incluindo o clique e o COMMIT; a meta continua inferior a 10 s no PC T de referência.

Evidências: `docs/entregas/evidencias/TASK-024/estrutural-pc-t-2026-12-21/e3-annual-clean-c5/`, `e4-payload-annual-clean/` e `qa-e4-aggregation-volume.json`.
