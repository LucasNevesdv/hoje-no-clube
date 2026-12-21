# TASK-024 E4b — matriz QA da folha mensal dos clubes IA

Estado: **plano, sem execução**. Aplicar somente após a candidata e sua migration estarem estáveis no QA isolado e a identidade/descartabilidade do banco serem reconfirmadas. Não há aceite da TASK-024.

## Contrato a provar

Para cada clube IA e competência, a obrigação agregada deve valer exatamente a soma em centavos dos detalhes individuais únicos de jogadores e funcionários vigentes. O clube controlado continua com obrigações, pagamentos, eventos e extrato individuais. Cada detalhe IA permanece consultável e tem origem estável para retry/cópia. Receitas de TV e patrocínio seguem sua cadência e valor originais. O plano não altera termos, ordem de pagamento, data mundial, caixa inicial ou regras de insuficiência.

| ID | Fixture/ação | Oráculo independente | Prioridade |
| --- | --- | --- | --- |
| E4b-01 | Clube IA com 2 jogadores e 1 funcionário, valores ímpares, troca de contrato na virada e competência cruzada. | Soma `bigint` dos três detalhes = obrigação agregada = valor absoluto da transação; exatamente duas partidas, soma zero. Cada detalhe tem origem única e busca individual por pessoa/competência. | S0 |
| E4b-02 | Clube controlado na mesma competência, incluindo nomes homônimos. | Uma obrigação por parcela individual, sem grupo para o clube controlado; IDs, beneficiário, categoria e ordenação no extrato permanecem distintos; totais e saldo idênticos ao oráculo anterior. | S0 |
| E4b-03 | Caixa IA suficiente, exatamente suficiente e 1 centavo abaixo; grupo com valores individuais variados. | No processamento automático, paga o grupo do pagador somente quando o caixa cobre o total de suas obrigações; se insuficiente, marca o grupo vencido, sem ledger parcial. A ordem alfabética até o primeiro impagável pertence à ação manual do clube controlado e deve permanecer nela. Alerta/overdue/evento e crédito interclubes seguem a ordem publicada. | S0 |
| E4b-04 | TV e patrocínio mensal/anual com folha IA. | Receitas não entram na soma da folha; mesma quantidade, competência, valor em centavos, origem, evento e ledger do baseline; conciliação por clube antes/depois. | S1 |
| E4b-05 | Falha antes do COMMIT, resposta perdida após COMMIT, mesma chave, duas abas, dois workers. | Rollback integral; replay mantém IDs e revisão; uma única obrigação de grupo por clube/competência e um detalhe por origem individual, sem duplicar ledger, recibo ou evento. | S0 |
| E4b-06 | Save legado anterior à migration, com obrigações individuais já pagas; avanço da próxima competência. | Nenhuma reescrita de histórico; não mistura detalhe legado com grupo novo nem perde parcela; catálogo/saves originais preservados. | S0 |
| E4b-07 | Cópia/recuperação `catalog_base_v2` e `snapshot_v1`. | Grupos, detalhes, estados, IDs, ledger/eventos/outbox e saldo preservados; retry após recuperação não duplica. Para `snapshot_v1`, fixture pequena genuína; conversão artificial do catálogo oficial já falhou 54000 por limite JSONB e não serve como prova. | S1 |
| E4b-08 | Navegador: login → save → financeiro → extrato; reabrir e atualizar. Desktop 1440×900 e telefone paisagem 844×390. | O jogador vê folha IA agregada e consegue abrir os indivíduos reais; clube controlado mantém parcelas individuais; filtros, valores e datas conferem com API e SQL. Capturas reais. | S1 |
| E4b-09 | Mês oficial anual e mês cruzado, três medições por cenário, primeiro após reinício. | Fluxo normal do worker termina **<10 s** em cada medição no PC T (mínimo provisório), com cálculo/escrita/COMMIT separados. Mesmo total de caixa, salários, TV/patrocínio, clubes, data, ledger e eventos lógicos; pós-teste 0 contas/0 saves/0 cópias no QA. O limite também deve ser comprovado no servidor e PC do jogador quando suas máquinas forem definidas. | Gate |

## Oráculo SQL para adaptar à migration final

Substituir `__DETAIL_TABLE__`, `__GROUP_SOURCE_TYPE__`, `__DETAIL_AMOUNT_COLUMN__`, `__DETAIL_ORIGIN_COLUMN__` pelos nomes realmente implementados; não executar com placeholders. Filtrar sempre conta/save descartáveis e competência. Rodar sob papel somente leitura após COMMIT.

```sql
WITH details AS (
  SELECT club_id, competence, count(*) detail_count,
         sum(__DETAIL_AMOUNT_COLUMN__::numeric) detail_cents,
         count(DISTINCT __DETAIL_ORIGIN_COLUMN__) distinct_origins
  FROM __DETAIL_TABLE__
  WHERE account_id = $1 AND save_id = $2 AND competence = $3::date
  GROUP BY club_id, competence
), groups AS (
  SELECT club_id, count(*) group_count, sum(amount_cents::numeric) group_cents,
         count(*) FILTER (WHERE state='settled') settled_count
  FROM save_finance_obligations
  WHERE account_id=$1 AND save_id=$2 AND source_type='__GROUP_SOURCE_TYPE__'
    AND date_trunc('month',due_date)::date=$3::date
  GROUP BY club_id
)
SELECT d.club_id,d.detail_count,d.distinct_origins,d.detail_cents,
       g.group_count,g.group_cents,g.settled_count
FROM details d FULL JOIN groups g USING (club_id)
WHERE d.detail_count IS DISTINCT FROM d.distinct_origins
   OR d.detail_cents IS DISTINCT FROM g.group_cents
   OR g.group_count IS DISTINCT FROM 1;
-- Esperado: zero linhas para clubes IA abrangidos; excluir explicitamente clube controlado.
```

Executar ainda: `(i)` por obrigação agregada, `count(entries)=2`, `sum(amount_cents)=0`, `transaction.amount_cents=obligation.amount_cents`, uma transação de liquidação; `(ii)` detalhes sem obrigação de grupo e grupos sem detalhes: zero; `(iii)` origens duplicadas por conta/save/competência: zero; `(iv)` receitas TV/patrocínio e caixa final comparados por clube com baseline anterior em centavos; `(v)` contagens de eventos/outbox e recibos por origem antes/depois de retry. Consultas devem retornar **IDs/valores exatos** e divergências, não apenas contagens globais.

## Segurança e evidência

Preflight: host/porta/cluster/marker/owner, migrations, 78.405 jogadores e 8.232 partidas modelo, contas/saves/cópias, filas, processos e backup; QA 5433 somente se descartável. Guardar scripts e JSON sanitizado em `qa-e4b-*` nesta pasta, além de traces/capturas reais. Separar CONFIRMADO, FALHOU, NÃO TESTADO e BLOQUEADO. Não rodar mês oficial nem benchmark pesado durante desenvolvimento; não declarar <10 s por extrapolação de lote pequeno.
