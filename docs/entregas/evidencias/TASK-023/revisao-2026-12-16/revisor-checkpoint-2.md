# Auditoria independente — segundo checkpoint

**Parecer: ainda bloqueia neste checkpoint.** Não equivale ao parecer final. Auditor somente leitura, sem arquivos ou PostgreSQL alterados.

O revisor confirmou na leitura e em provas puras que as mudanças corrigiam os contraexemplos originais R23-REV-01/02. O QA repetiu as fixtures preservadas: o contrato futuro preparado e o salário histórico snapshot passaram; o contrato futuro snapshot apresentou outra exceção `FINANCE_RECURRING_UNDATED_CONTRACT_OVERRIDE`, registrada sem substituir a evidência anterior. A causa dessa última diferença ainda estava em investigação nesse checkpoint.

Diagnóstico posterior do QA: o conversor de fixture havia copiado todos os jogadores snapshot, mas criado contratos apenas para o elenco A. Os dois jogadores originalmente de B não possuíam linha contratual, apesar do vínculo B. O erro adicional `UNDATED_CONTRACT_OVERRIDE` era proteção correta contra essa inconsistência de fixture, não um novo defeito do produto. O coordenador determinou preparar fixtures completas, com sorteios e contratos fiéis à inicialização, preservando a massa e os resultados anteriores. Não autorizou relaxar a proteção para aceitar a fixture incompleta.

## R23-REV-03 — alta, reproduzido por execução pura

Em `postgres-recurring-contracts.ts`, a seleção `storedInitial` exigia ausência de transição. Um termo/corte futuro fazia abandonar salário e duração iniciais persistidos, mesmo quando ainda vigentes.

Oráculo: snapshot em 20/01/2027, jogador ainda no clube A, salário persistido **zero**, metadado inicial de R$ 3.100, termo B começando em 01/07. O adaptador real com executor SQL controlado gerou **310000 centavos para janeiro**, esperado **zero**. O teste anterior de salário zero só cobria ausência de transição.

Correção requerida: escolher a proveniência pela data e estado da transição; preservar zero, salário persistido diferente do metadado e duração persistida quando o termo futuro ainda não se efetivou. Conferir invariância da materialização das competências passadas.

A validação do DTO de pagamento foi examinada: rejeita resposta incompatível e mantém a tentativa para retry. Nenhum bloqueador adicional demonstrável nesse trecho. O coordenador autorizou nova correção limitada ao loader/testes pelo mesmo desenvolvedor, com repetição do QA e auditoria posterior. Este registro foi transcrito pelo coordenador.
