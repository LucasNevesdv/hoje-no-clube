# Validação ordinária no PC T

## Gravador 3ed9200

O checkout de `3ed9200adbc0c3209fab4365c010afdfee93d9f6` passou no lint, na tipagem, na arquitetura e no build. O motor reproduziu os 3.480 placares de `f1452de6`, confrontados um a um nos mesmos índices de semente de 29 cenários. O GitHub Actions passou no Vitest, no Chromium e no build desse SHA. [CI do produto](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52753495995)

No PC T, a suíte da base reutilizada passou nos 696 testes dos 93 arquivos em 277,63 s. Na primeira passagem da base nova da porta 55472, 695 passaram e o teste de persistência que confirma recibo, revisão, evento e outbox na mesma transação excedeu 5 s. A repetição focal desse arquivo passou nos dez casos em 802 ms. O limite e a cobertura foram preservados.

Na repetição integral em janela exclusiva, o cluster 55474 começou com zero contas, saves, versões de catálogo e bases de mundo, e as 88 migrations aplicadas. Às 10h11min58s de 30/12, o Vitest iniciou no mesmo SHA e passou nos 696 testes dos 93 arquivos em 243,13 s, com código de saída zero.

O Chromium passou em 53 testes na base nova da porta 55473 em 9,0 min e em outros 53 na base reutilizada da porta 55455 em 8,2 min. Em cada execução, os dois testes condicionais da TASK-024 ficaram pulados e o monitor registrou um HTTP 503 previsto, com zero HTTP 5xx inesperado. [Relatório dos testes de desempenho no mesmo SHA](finance/3ed-qa/README.md)

## Correção do primeiro preparo em b786833

No checkout de `b786833d4a7ac9dd17b3f8c627edc5005d89776d`, lint, TypeScript, arquitetura e build concluíram com código zero. A comparação de regressão do motor V3 nesse SHA reproduziu os mesmos 3.480 placares da candidata anterior, na mesma ordem, com 120 partidas em cada um de 29 cenários. [Regressão no motor](realismo/regressao-b786.json)

O Vitest passou em 93 arquivos e 695 testes por base. Na base nova da porta 55468, a suíte levou 294,84 s. Na reutilizada da porta 55456, levou 281,39 s. A base nova tinha zero contas, saves, versões de catálogo e bases de mundo no inventário inicial. As duas receberam incrementalmente a migration 0088. O teste de PostgreSQL confirmou que o bloqueio de manutenção permite a leitura de uma folha vigente e que uma folha invalidada volta a reconciliar quando o bloqueio é liberado.

No GitHub Actions do SHA de produto, o primeiro preparo dos 78.405 atletas terminou em 4.903 ms. A CI passou pela suíte, pelos 53 testes do Chromium, pela limpeza do banco descartável e pelo build. O monitor registrou um HTTP 503 previsto e zero 5xx inesperados. [CI do produto b786833](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52748913392)

O Chromium local passou em 53 testes na base nova da porta 55469 em 8,9 min e em outros 53 na reutilizada da porta 55455 em 8,4 min. Dois testes condicionais da TASK-024 ficaram pulados por execução. Cada suíte observou o HTTP 503 do teste de recuperação e zero HTTP 5xx inesperado. O navegador percorreu o cenário de escudos que havia expirado no GitHub.

## Candidata f1452de6

O checkout de cada suíte apontou para `f1452de6e777e53682280dba6c00bc701da1cd9a`. As portas 55465 e 55466 começaram com zero contas, saves, versões de catálogo e bases preparadas. As portas de reutilização foram 55456 para o Vitest e 55455 para o Chromium. O runner verificou o papel, o dono, o marcador e a identidade do cluster antes das migrations incrementais até 0087. Cada suíte usou seu próprio banco. Os cronômetros publicados de desempenho usaram outra janela.

| Verificação | Resultado |
| --- | --- |
| Lint, TypeScript, arquitetura e build | Os quatro comandos concluíram com código 0 |
| Vitest na base nova | 695 testes em 93 arquivos, 450,60 s |
| Vitest na base reutilizada, em janela exclusiva | 695 testes em 93 arquivos, 225,05 s |
| Chromium na base nova | 53 passaram, 2 condicionais da TASK-024 pulados, 10,2 min |
| Chromium na base reutilizada | 53 passaram, os mesmos 2 condicionais pulados, 9,6 min |
| Realismo no SHA da candidata | 3.480 placares coincidiram com as mesmas sementes da matriz V3 em 29 cenários |

Em cada execução Chromium, o monitor distinguiu um HTTP 503 previsto no teste de recuperação e zero HTTP 5xx inesperado. No elenco, o teste abriu a ficha, voltou ao filtro “Alex”, limpou o campo e confirmou sua atualização. As capturas mostram a mesma tela em 1.440 × 900 e em 844 × 390. [Desktop](elenco/f145-desktop.png) · [Telefone em paisagem](elenco/f145-telefone.png) · [Comparação dos 3.480 jogos](realismo/regressao-f145.json)

Na primeira execução do Vitest com a base reutilizada, 694 de 695 testes passaram. A transição entre as 24 formações excedeu o timeout de 5.000 ms na janela com quatro suítes concorrentes. A repetição focal passou nos oito casos do arquivo, com 3.130 ms para as transições. Às 09h09 de 30/12, a repetição integral em janela exclusiva passou nos 695 testes com o mesmo timeout e código de saída zero. A única exclusão do Vitest nas duas bases foi a integração HTTP/worker especializada da TASK-024.

O GitHub Actions executou a suíte, o Chromium e o build em `85d17f2`, que acrescentou evidências a `f1452de6`. [Execução completa](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52745340890)

Na CI do próprio `f1452de6`, o Vitest passou nos 695 casos. No E2E de escudos, a importação oficial terminou em 12.604 ms e o preparo da base começou às 11h53min48s UTC. O teste atingiu 20 minutos. Ao encerrar o PostgreSQL, às 12h15min01s UTC, o servidor ainda executava `SELECT refresh_catalog_monthly_payroll($1,$2::smallint)`. O navegador encerrou com 49 casos aprovados, um timeout, três dependentes sem execução e dois condicionais pulados. Em `85d17f2`, o mesmo código preparou a base nova de 78.405 atletas em 4.032 ms. Os logs da primeira execução identificam a operação em andamento e não apresentam seu plano de execução. [Timeout no primeiro preparo](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52743601737) · [Primeiro preparo concluído](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52745340890)

A CI de `2f44584` já tinha atingido os mesmos 20 minutos no teste de escudos. Nessa execução, o log do PostgreSQL também identificou a função de folha no encerramento. O ponto comum nas duas falhas foi o primeiro preparo do catálogo oficial, antes da criação da carreira desse teste. [Segunda ocorrência no GitHub](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52742372682)

## Validação anterior

No SHA `95d665d15fa71b296aa720ab4bc7f213bed81dcd`, o Vitest executou 679 testes em 92 arquivos em cada um de dois clusters isolados. O recém-provisionado iniciou com zero contas, saves, versões de catálogo e bases preparadas. No outro, os testes encontraram uma base já preparada. No primeiro a suíte levou 425,92 s e no segundo 419,59 s. A verificação excluiu apenas o arquivo de integração HTTP/worker especializado da TASK-024. Os ensaios de latência da TASK-029 usaram outra janela.

No navegador com a base reutilizada, o Playwright concluiu 53 testes em 9,6 min. Dois testes condicionais ficaram pulados. O monitor reconheceu um HTTP 5xx previsto na injeção de falha e zero inesperados. O resultado registrado aqui corresponde ao SHA indicado. [CI do mesmo SHA concluída com sucesso](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52580289400)

Na primeira passagem do navegador sobre uma base nova, a configuração de QA iniciou a exclusão das contas sintéticas depois de cada teste. A coordenação cancelou a exclusão em cascata na porta descartável 55464 depois de mais de sete minutos na limpeza do cenário dos escudos. Essa passagem terminou com 49 testes aprovados, uma falha na limpeza, dois pulados e três sem execução no grupo serial. O monitor registrou zero 5xx inesperados. Para a repetição completa, o runner local usa a opção de retenção das contas sintéticas prevista no E2E e um novo cluster dedicado.

Uma execução anterior em `a5303f6` falhou em um E2E de elenco ao limpar o filtro “Alex” depois de voltar da ficha do jogador. A CI registrou o campo ainda preenchido após 5 s. A suíte local com a base reutilizada e a CI de `95d665d` passaram nesse cenário. A falha anterior continua registrada, sem atribuição causal a uma alteração da R4. [Execução anterior](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52579824373)

## Contraprovas da escalação e dos lançamentos

O defeito de foco no elenco voltou a ocorrer na CI de `5bfe35a`. Ao voltar da ficha de um jogador, uma resposta de elenco podia restaurar o foco na linha depois que o jogador já começara a editar o filtro “Alex”. Em `dd5f45a`, a restauração respeita o foco em um filtro. O teste Chromium reteve a resposta, focou o campo antes da conclusão e confirmou que a digitação seguinte chegou ao filtro. Astra reproduziu as duas ordens de eventos e examinou os três filtros. A CI do commit da correção passou, inclusive o Browser E2E. [Falha](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52583075775) · [Correção validada](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52737178272)

O treinador conserva a regra de preferência da formação quando sua escalação alcança 99% do melhor escore. A candidata `761291c` usa um limite superior calculado com cada atleta no máximo uma vez. Quando a preferência já satisfaz esse limite, não precisa resolver as outras atribuições. Se o limite for inconclusivo, a ordem tradicional decide o desempate. Um comparativo de 1.200 elencos contra a implementação anterior coincidiu em formação, titulares, coordenadas e funções, banco, ordem e tática. O revisor GPT-6.3 Astra fez 336 comparações adicionais e 1.740 verificações de limite, com jogadores ausentes, goleiro indisponível e notas de posição explícitas e fracionárias. Confirmou o comportamento exatamente em 99% e imediatamente abaixo.

Na `0086`, o histórico de posse e o evento da postagem conservam a identidade do save e suas datas. O teste PostgreSQL misturou dois saves num único INSERT. Rejeitou o lote inteiro quando uma linha continha o clube controlado ou data do evento divergente. Duas linhas válidas foram aceitas. O revisor reproduziu a semântica da verificação anterior em 20.736 pares mistos.

O revisor também comparou a C6 (`ee1106c`) com a versão anterior em 32 cenários, 592 lançamentos e 72 recibos. O teste do PostgreSQL feito pelo desenvolvimento cobriu os dois formatos de save, valor já aberto, override, rollback e transição. Uma contraprova do revisor encontrou um erro anterior em origens legadas de dia 31. O cursor de geração em TypeScript aguardava até 29/02/2028 para uma parcela com vencimento dia 28. A correção `8ad421e` usa o aniversário contratual já previsto na parcela e no SQL. O revisor recuperou as 40 parcelas em 28/02, nenhuma no dia 27 e nenhuma duplicação após retomada. Conferiu 48.640 combinações de datas e maturidade e outras 30.720 com origens oficiais no primeiro dia do mês.
