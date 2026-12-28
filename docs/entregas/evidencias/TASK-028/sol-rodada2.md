# TASK-028 · Parecer independente 2

Candidata publicada `5ced10b809d818a9ef12ad72e183f67512a98b24`. O `git ls-remote origin refs/heads/homologação` confirmou o SHA e a revisão usou a árvore separada `C:\w\s28b`, com `npm ci` e `git diff --check` concluídos. Modelo de execução `gpt-6.2-sol`.

A comparação com `be91fcd9600bc452e5b34bb45eb347f681d23570` contém correções de busca e recuperação de páginas em `bd81e21`, a atualização do teste de escudos em `50e074d` e o fechamento documental em `5ced10b`. Os commits desta rodada não alteraram o backend, as migrations, o worker ou o financeiro. A base R4 da revisão continua sendo `ee22c4df53875dff987e08fb8ba3a6cb7cd704d5`.


## Decisão 2 · SEM BLOQUEIO IDENTIFICADO

Parecer técnico favorável exclusivamente para `5ced10b809d818a9ef12ad72e183f67512a98b24`. As duas falhas de navegação do parecer 1 passaram nos repros independentes e na CI. O teste obrigatório de escudos também passou na CI. Nenhum novo achado confirmado no alcance revisado. O parecer não registra aceite pessoal.

## Checkpoints da primeira rodada

A prova independente em `be91fcd` recalculou os quatro clubes por placares confirmados no PostgreSQL. Reconciliou o agregado e o vencedor da copa sem linha nativa, abriu a competição secundária, conferiu a persistência após reiniciar API e worker e reordenou 20 clubes oficiais com os escudos trocando de linha pelo identificador correto. Passaram o avanço com consulta esportiva retida, F06/P03, a leitura de edição cruzada e o recorte de permissões e respostas tardias. O [parecer 1](parecer.md) tem os resultados e limites desse SHA.

## Escudos e cobertura obrigatória

Revisei a alteração da prova de `frontend/tests/manual/crest-scenario.ts`. O bloqueio da CI anterior vinha de um seletor global por clube que resolvia simultaneamente o escudo no cabeçalho e o da prévia. A nova prova delimita os dois contêineres, segura a consulta da prévia até reproduzir a falha de imagem no cabeçalho, libera a prévia e comprova um abort por ocorrência. As duas ocorrências devem exibir fallback sem elemento de imagem. A janela simulada de um segundo deve manter dois aborts totais. Após remoção das rotas, as duas imagens precisam carregar com o caminho de catálogo esperado. A asserção original de erro foi tornada mais específica e a nova cobertura alcança as duas ocorrências. A evidência de execução local no catálogo oficial 55435 foi produzida pelo coordenador. A rodada 2 do revisor não acessou 55428.

## Reexecução no SHA publicado

No QA `127.0.0.1:55431`, cluster `7724414933472444464`, banco `gestor_futebol_test`, proprietário `futebas_migrator`, marcador `futebas:task-004:test`, com 84 migrations e verificação feita antes da execução. A API usou 4493 e o web 4482. O comando `npm run test:e2e -- task028-sol-round2.spec.ts task028-sports.spec.ts --output C:\w\t028-perf\sol\playwright-r2` concluiu 16 aprovações em 1,3 min, zero 5xx. São 14 testes versionados da TASK-028 e duas provas independentes adicionais, disponíveis na árvore própria em `frontend/tests/e2e/task028-sol-round2.spec.ts`.

- **SOL-028-01 corrigido.** Num link de edição direta, busquei Liga e depois um termo sem resultados em entradas distintas de histórico. Antes de cada ação Voltar e Avançar, deixei outro termo aguardando debounce. Avancei o relógio do Chromium em 400 ms após a navegação. URL, campo e lista voltaram aos mesmos valores em ambos os sentidos, e os rascunhos não substituíram a entrada restaurada. O teste versionado também conferiu quantidade das requisições, foco, aba e tamanho do histórico.
- **SOL-028-02 corrigido.** Abri a segunda página de pendências com a edição, país, escopo, aba, fase, grupo e rodada selecionados, existindo um único resultado do recorte na página 1. A tela anunciou indisponibilidade da página e ofereceu retorno à última disponível. A recuperação apresentou a partida persistida, removeu a paginação desnecessária, preservou os filtros e não mostrou “Página 2 de 1”. Voltar recuperou o aviso e Avançar retornou à partida. O teste versionado exercitou os mesmos limites no calendário, na agenda da edição e no diretório.
- O recorte integral voltou a confirmar remarcação, virada de edição cruzada, copa externa, orientação, recuperação de falhas, sessão, isolamento de carreira e avanço independente da consulta. O relatório pareado de desempenho original continua sendo evidência da primeira rodada e não foi repetido com carreiras oficiais no segundo SHA.

## Integridade

As árvores originais, configurações dos agentes e bancos pessoais foram preservados. Esta rodada tocou apenas fixtures descartáveis do 55431, que foi liberado. O 55428 permaneceu como a coordenação o restaurou. A única alteração na árvore própria é a spec temporária. Não houve stage, push nem aceite pessoal.
A coordenação também registrou 46/46 E2E elegíveis em dois ambientes equivalentes à CI, QA reaproveitado 55433 em 5,9 min e novo 55436 em 6,1 min. Em cada execução, houve dois opt-ins pulados, um HTTP 5xx injetado e zero inesperados. A comparação de `50e074d` com `5ced10b` confirmou apenas documentação. Esses dois recortes são provas da coordenação.

## CI definitiva por SHA

[Verificações do workspace #126](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52377899981), [job checks 162010557512](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52377899981/job/162010557512). Consultei a conclusão e o log integral do job. O checkout registra `5ced10b809d818a9ef12ad72e183f67512a98b24`. Lint, typecheck, arquitetura, Vitest, Chromium, limpeza do banco descartável e build concluíram com sucesso. O Vitest aprovou 538, com um pulado. O Chromium aprovou 46 em 5,1 min, com dois opt-ins pulados, um 5xx injetado e zero inesperados. Os logs registram aprovação da TASK-017.1 em 81,5 s, da SOL-028-01 em 2,1 s e da SOL-028-02 em 893 ms.