# Auditoria independente — primeiro checkpoint

Baseline `a1fe9aaaad423e43c996768188002451843ed998`; diff de trabalho anterior às correções adicionais. Papel `revisor`, somente leitura. **Parecer: bloqueia neste checkpoint.** Não é o parecer final da entrega.

| ID | Severidade | Prova executada | Resultado e correção necessária |
| --- | --- | --- | --- |
| R23-REV-01 | Alta | `loadRecurringContracts` real com executor SQL controlado, sem PostgreSQL. Snapshot: salário inicial A=310000 centavos/mês; contrato atual B=620000; termo B em `[16/01/2027,01/01/2028)`, origem 01/01. | Janeiro A=0/B=620000, esperado A=150000/B=320000. A consulta de iniciais usava `save_world_player_contracts.club_id` atual. Separar origem imutável de estado atual; preferir `save_world_players.base_state.financialData/contractData`, com fallback compatível para o catálogo fixado. Conferir também elenco original usado no sorteio. Defeito herdado do worker, agora exposto pela projeção. |
| R23-REV-02 | Alta | Mesmo adaptador com executor controlado, dois formatos: contratado atualmente por A em janeiro, termo futuro B em `[01/07/2027,01/01/2028)`, projeção até dezembro. | Ambos lançaram `FINANCE_RECURRING_PLAYER_TERM_STATE_INVALID:athlete`. Validador exigia trajetória até o clube atual para termo ainda futuro. A exceção não tratada pode chegar como HTTP 500; isso ainda não era uma reprodução HTTP. Validar coerência temporal sem exigir antecipar o estado atual. |

Fontes principais: `backend/src/modules/finance/infrastructure/postgres/postgres-recurring-contracts.ts`, seleção snapshot e `validatePlayerSalaryTermTrajectory`. As linhas do checkpoint mudam com a correção; os nomes das funções identificam os trechos.

O revisor examinou geração compartilhada, deduplicação incluindo liquidados, salários e cortes, simulação, composição/estornos, autenticação e pagamento/retry. Não identificou outro bloqueador demonstrável. Não executou HTTP, PostgreSQL, Chromium ou a suíte. Pagamento após resposta perdida, concorrência, desempenho e conciliação anual dependem da fase QA. Não houve escrita em arquivos ou bancos pelo auditor; este registro foi transcrito pelo coordenador.

O coordenador aprovou a correção dos dois achados pelo único desenvolvedor, com reprodução integrada pelo QA e nova revisão posterior. O empréstimo/negociação futura não ganha writer nesta task; a prova usa termos datados efetivamente representáveis na estrutura existente.
