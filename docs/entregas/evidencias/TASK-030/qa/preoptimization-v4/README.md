# TASK-030 — V4 congelada antes da otimização

A árvore privada `C:/w/t030-v4-preopt` preserva as fontes anteriores ao patch de CPU e transporte. Parte do HEAD `94499c0d0eb17a7481674662dbf8ce73e24e4204`, com alterações de produto identificadas no manifesto. Não contém `.env`; as dependências são compartilhadas por junction.

O arquivo `outputs.json.gz` contém 1.000 tentativas com entradas e sementes próprias pré-declaradas, todos os eventos da timeline e os fatos do agregado. São 500 partidas de liga, 250 copas de jogo único e 250 jogos de volta; 200 cenários também retiram o goleiro aos 35 minutos reais, representados por `minute=36, second=0`. Os 1.000 casos terminaram; não houve diagnóstico de abandono nesta amostra. O capturador preserva diagnósticos, sem excluir sementes, quando eles aparecem.

A comparação permite somente omitir efeitos de atletas com zero segundos, zero minutos e sem lesão. A ordem dos efeitos físicos é normalizada por lado e ocorrência. Eventos e demais fatos permanecem exatos: a prova não se limita à paridade entre dois caminhos da implementação nova.

Hash SHA256 do JSON original: `bdda9fd2100130565794b0aa78d8030696500255452dcfeff0838c7275ad6dfb`. O manifesto registra fontes, política e contagens. A captura levou aproximadamente 4,6 segundos de domínio, sem PostgreSQL, worker ou navegador.

Verificação da candidata: `node --import tsx backend/tests/qa/task030-optimization-baseline.mjs verify <árvore-candidata> docs/entregas/evidencias/TASK-030/qa/preoptimization-v4`.
