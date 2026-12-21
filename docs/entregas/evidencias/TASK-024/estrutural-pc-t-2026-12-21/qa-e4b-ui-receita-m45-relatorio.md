# TASK-024 — QA UI de receita IA, m45

Status: **BLOQUEADO para telefone; desktop e integridade financeira reproduzidos.** Duas rodadas em QA isolado `127.0.0.1:5433/gestor_futebol_test`, cluster `7719575185206327136`, marcador `futebas:task-004:test`, 45 migrations, catálogo oficial 78.405 jogadores. Conta e save próprios; pré e pós de cada rodada: 0 contas, 0 saves, 0 cópias, queue/arm 0. Nenhuma escrita na porta 5432; nenhuma suíte oficial pesada.

## Rodada 1

- Fluxo normal 2027-01-30→31: grupo de receita IA liquidado, 3 detalhes (1 TV, 2 patrocínios), soma de centavos igual ao cabeçalho; ledger de 2 partidas e soma zero. Clube controlado manteve 3 obrigações individuais (1 TV, 2 patrocínios).
- API autenticada: overview 200 com o crédito agrupado uma vez; GET anônimo dos detalhes 401. Navegador desktop: menu→Financeiro→clube IA→extrato→detalhe com 3 receitas, retorno ao clube controlado. Capturas reais `qa-e4b-ui-revenue/diagnostic-after-ai.png` e `desktop.png`.
- Falha de automação no primeiro telefone: `locator.tap` expirou em 30 s; a etapa exata não foi registrada nessa rodada. Logo, telefone **não aprovado**.

## Rodada 2

- Oráculos PostgreSQL novamente positivos: grupo IA de 3 origens/categorias, ledger conciliado e controlado individual.
- A tela não apresentou o disclosure de receita dentro de 10 s após selecionar IA. O teste parou antes do GET explícito e não registrou resposta HTTP da tela. `qa-e4b-ui-revenue/result.json` contém o resultado final, a falha e o pós-clean.
- O timeout é **não explicado**. Não há prova de defeito em SQL, API ou frontend; tampouco há prova de que o telefone funciona com receita IA.

Próximo teste discriminante, após janela exclusiva: servidor isolado, sessão autenticada sequencial, tempos/status de cada GET e stage logs no navegador; capturas 1440×900, 844×390 e 667×375. Nenhuma terceira fixture foi criada nesta rodada.
