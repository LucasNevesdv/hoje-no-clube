# TASK-024 C4 — validação financeira em conjunto

Estado: candidata aplicada apenas no cluster QA 5433, ainda sem aceite. O banco e o cluster foram revalidados antes de cada teste; contas e saves próprios foram removidos e a contagem final voltou a 0/0/0.

## Regras transpostas

| Função anterior | Predicado da candidata 0034 | Erro preservado |
| --- | --- | --- |
| `validate_save_finance_transaction` | Cabeçalho existente; partidas 1 e 2, soma zero | `23514`; mensagem original |
| `club_transfer` | Duas partidas `cash`, clubes distintos e cruzados, valores `+amount` e `-amount` | `23514`; mensagem original |
| `infrastructure_financing` | Mesmo clube, `cash +amount` e `infrastructure_debt -amount`, sem contraparte | `23514`; mensagem original |
| `obligation_payment` / `obligation_receipt` | Ramos entre clubes ou externo conforme presença das duas contrapartes, com sinal e contas originais | `23514`; mensagem original |
| `movement_reversal` | Mesmo valor do cabeçalho original e duas partidas idênticas por número, clube, conta e contraparte, com sinais negados | `23514`; mensagem original |
| `validate_settled_finance_obligation` + candidata local 0031 | Evento de criação e outbox, identidade e payload; se liquidada, cabeçalho, duas partidas, evento de liquidação e outbox | `23514`; mensagem original |
| `validate_finance_obligation_alert` | Evento e outbox; payload de alerta aberto ou encerrado | `23514`; mensagem original |

O `CHECK` validado na 0032 restringe o número das partidas a 1 e 2. A proteção de UPDATE/DELETE dessas tabelas impede mudança posterior ao COMMIT de um save existente. As funções de proteção da obrigação e do estorno continuam instaladas.

## Evidência executada

- Ledger C4: 17/17 verificações, inclusive UPDATE/DELETE, cascatas e terceiro slot; SQLSTATE de bloqueio conforme esperado.
- Obrigações gravadas: 21/21 casos negativos; liquidadas: 29/29 casos negativos. Os arquivos JSON da mesma pasta contêm os resultados individuais.
- `SAVEPOINT`, `SET CONSTRAINTS ALL IMMEDIATE` e nova escrita: a fila/sentinela foi drenada e rearmada corretamente; cópia `catalog_base_v2` utilizável com as obrigações. Ver `qa-c4-recovery.json`.
- Inserção e atualização da mesma obrigação numa transação, `ON CONFLICT DO NOTHING` e escrita simultânea em dois saves: passaram; fila e sentinela vazias após COMMIT. Ver `qa-c4-same-transaction.json`.
- Cópia `snapshot_v1` com o catálogo oficial: **falhou** com SQLSTATE `54000`, limite de 268435455 bytes do JSONB. A falha ocorre ao inserir a cópia de recuperação; não demonstra falha do validador C4, mas impede declarar o gate v1 cumprido. Nenhuma restauração v1/v2 foi executada.
- Suíte `backend/tests/integration/finance-ledger.integration.test.ts`: 7/7 aprovados no QA com a 0034; cobre cópia de recuperação `snapshot_v1` e `catalog_base_v2` com catálogo sintético, 60 meses em ambos os modelos, concorrência/idempotência financeira e HTTP. A cópia do catálogo oficial continua com o bloqueio de tamanho acima.
- A primeira execução desta suíte encontrou defeito na 0033: a FK direta obrigação→save removida havia mudado a ordem de cascata diante da FK `RESTRICT` da contraparte. A 0035 restaura a FK direta; após essa migration a suíte passou 7/7 e limpou todos os saves. Ver inventário e scripts `qa-c3-cascade-*`.
- Lint, typecheck e verificação de arquitetura passaram.

Pendente: restauração a partir da cópia v1/v2 e comparação automatizada com funções antigas mantidas como oráculo. As evidências negativas antes da troca (0031) e depois (0034) mostram os mesmos SQLSTATE nos cenários executados, mas não substituem um oráculo integral. A cópia v1 do catálogo oficial continua bloqueada pelo limite de JSONB; o teste com catálogo sintético passou.
