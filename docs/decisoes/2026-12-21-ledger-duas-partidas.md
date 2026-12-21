# Ledger financeiro: duas partidas por transação

Na TASK-024, a migration 0032 restringe `entry_number` a 1 ou 2. O limite anterior de 1 a 20 permitia uma futura transação com várias pernas, mas os tipos e writers atuais geram exatamente duas, e o validador de transação exige duas para transferências e financiamentos; estornos espelham essas partidas. O inventário dos writers não encontrou uso legítimo de posições acima de 2. A restrição impede inserir uma terceira partida após a validação do cabeçalho. Os triggers append-only impedem substituir ou apagar as duas partidas enquanto o save existe.

Esta é uma restrição do contrato de armazenamento. Uma futura regra que precise de mais de duas pernas exige nova decisão, migration e validador antes de ser implementada. A migration conserva o CHECK histórico de 1 a 20; o novo CHECK é adicional. Se algum banco legado contiver posição acima de 2, a validação falha atomicamente e a migration não deve ser forçada.

O papel dono/migrator ainda pode alterar DDL ou executar TRUNCATE; isso permanece na fronteira operacional administrativa. A aplicação não possui esses privilégios.
