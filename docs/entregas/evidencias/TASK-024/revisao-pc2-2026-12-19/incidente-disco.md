# Incidente de espaço — QA do PC 2

Em 19/12/2026, a restauração transacional de **somente 17 tabelas de catálogo**, a partir do QA5435 para o cluster novo QA5439, encontrou `No space left on device`. O PostgreSQL do QA5439 encerrou e recuperou; a transação foi revertida. Não foram copiados usuários, sessões, saves nem cópias pessoais. O dump de catálogo permaneceu fora do Git.

- Destino exclusivo: cluster `7721003558003711236`, porta 5439, banco `gestor_futebol_dev`, owner/marcador conferidos. Schema com 30 migrations.
- Após recovery: zero contas, saves, cópias, versões de catálogo, jogadores, identidades e bases preparadas. O nome `gestor_futebol_dev` nesse cluster QA não é o banco pessoal da porta 5432.
- Espaço mínimo observado em C: **33.984.512 bytes**. Dois arquivos SQL temporários desta execução, com 175.683.147 e 175.683.165 bytes, foram removidos após conferência dos caminhos e tamanhos. Nenhum arquivo anterior do usuário foi removido.
- A remoção do diretório do cluster novo foi recusada antes de executar, com `blocked by policy`. O diretório foi preservado; não se tentou contornar a recusa com outro mecanismo de exclusão.
- `VACUUM (FULL, ANALYZE) public.catalog_players` no QA vazio devolveu espaço das linhas revertidas. Medição posterior: cerca de 835 MB livres; banco QA5439 com 208.721.599 bytes ainda ocupados por outras relações revertidas.
- Inspeção somente leitura identificou 912 MiB de WAL. Uma tentativa de manutenção normal, restrita ao QA5439, usou temporariamente `max_wal_size=128MB`, `min_wal_size=32MB`, reload e dois checkpoints. O WAL permaneceu em 956.301.312 bytes. Os dois parâmetros foram restaurados com `ALTER SYSTEM RESET` e reload. Nenhum WAL foi excluído manualmente; essa tentativa não substitui a remoção recusada.
- Com menos de 1 GB livre, importação, benchmark oficial e suítes com escrita ficaram pausados. Lucas foi consultado sobre liberar pelo menos 5 GB ou disponibilizar outro disco. Cinco GB é margem operacional recomendada, não pico mínimo medido.

## Integridade e verificações que puderam continuar

O cluster pessoal 5432 permaneceu somente leitura. A [comparação](original-integrity-comparison.json) entre os inventários [anterior](original-integrity-before.json) e [posterior](original-integrity-after-disk-incident.json) confirmou identidade, contagens e digests iguais nas 41 tabelas monitoradas de cada banco original. O timestamp do relatório foi excluído da comparação. Nenhuma migration nova foi aplicada nos originais.

Lint, typecheck e arquitetura já haviam passado. Após o incidente, build passou e os 171 testes unitários dos 25 arquivos passaram em 9,34 s. Isso **não equivale** à suíte completa, E2E ou benchmark aprovado. O navegador permanece parcial, conforme [relatório QA](qa-resultados-parciais.md).

Logs: [servidor QA](infra-disk-full-server.log), [restauração revertida](catalog-only-restore-session.log), [build](gate-build.log), [unitários](gate-unit.log). A primeira tentativa de restauração também foi revertida, por dependência do trigger em `search_path`; seu ajuste de sessão e a falha estão registrados nos artefatos `catalog-restore-session.json` e `catalog-only-restore.log`.

## Atualização após a liberação de espaço

Lucas liberou espaço em C: e a leitura posterior encontrou aproximadamente 22 GB livres. Nenhuma pasta do PostgreSQL, MySQL ou Node foi apagada. O cluster QA5439 e seus arquivos remanescentes continuam preservados. As tarefas pesadas passaram a usar o QA5438 recém-provisionado, depois de conferir o destino e confirmar zero contas, saves e cópias.

No QA5438, a suíte completa passou (37 arquivos/220 testes) e o E2E passou em duas execuções: banco recém-provisionado 18/18 e banco reutilizado 18/18. O QA de navegador também foi retomado nos clusters isolados; os resultados atuais, inclusive cenários de retry e refresh, estão no [relatório de QA](qa-resultados-parciais.md). Após os testes, a comparação dos originais confirmou novamente identidade, contagens e digests iguais nas 41 tabelas monitoradas de cada banco.

As migrations pessoais inicialmente descritas como pendentes foram aplicadas depois de novo preflight, usando `npm run db:migrate:dev` e `npm run db:migrate:test`; 0025–0030 foram aplicadas sem alterar qualquer contagem/digest das 41 tabelas existentes. Cinco tabelas novas permanecem sem linhas nos dois bancos. Os detalhes estão em [preparação atualizada](preparacao.md) e [comparação das migrations](original-integrity-migration-comparison.json).

## Consequência para a entrega

TASK-024 permanece com gate aberto: a medição anual não concluiu janeiro no limite de 540 s e o caminho cruzado consistente ainda levou 476,98 s. Nenhum aceite técnico condicional foi registrado. TASK-025 e TASK-026 não foram iniciadas. A falha de espaço foi recuperada sem apagar bancos nem dados pessoais.
