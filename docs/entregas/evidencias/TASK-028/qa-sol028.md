# TASK-028 · reteste dos achados do Sol

## SOL-028-01 · Histórico da busca de competições

No Chromium, em uma edição da liga anual da fixture, consultei `Liga Anual` na aba Classificação, abri Fases e resultados e consultei `sol-segunda`. O checkout destacado `be91fcd` reproduziu o descompasso após Voltar. A URL retornou a `q=Liga Anual`, e o valor efetivo do campo continuou `sol-segunda` até a asserção expirar. Nenhuma resposta 5xx ocorreu.

Na candidata corrigida, campo, aba e lista acompanharam Voltar e Avançar. Na primeira busca apareceu uma liga. Na segunda, apareceu o estado vazio. A digitação deixou o foco no campo, fez uma consulta por termo completo e conservou o tamanho do histórico. Apenas a troca de aba adicionou uma entrada. Sair da entrada antes dos 275 ms do debounce cancelou a busca transitória e preservou a busca restaurada.

## SOL-028-02 · Retorno de uma página antiga de pendências

A API devolveu uma pendência válida de rodada 4, com motivo `campo indisponível` e estado `postponed`. Ao abrir a URL antiga com `pendingPage=2`, o checkout `be91fcd` deixou de renderizar o título e a navegação das pendências, embora a primeira página tivesse essa partida. Nenhuma resposta 5xx ocorreu.

Na candidata corrigida, a área informou que a página estava fora da seleção e ofereceu Voltar à última página disponível. O comando recuperou a mesma identidade de partida, com estado Adiado sem data, e preservou edição, aba, fase, grupo e rodada.

## Execução

Chromium 158.0.8127.18, Node.js 26.14.0 e PostgreSQL 18.7 no QA isolado 55429. Os dois cenários passaram em 13,0 s na candidata corrigida, sem falhas, pulos ou 5xx de backend.

```powershell
npm run test:e2e -- frontend/tests/e2e/task028-sports.spec.ts --workers=1 --grep 'SOL-028-01|SOL-028-02'
```

## Regressão de escudos oficiais observada na CI #125

O cenário legado buscava globalmente um único escudo do Novorizontino. O hero e a prévia esportiva renderizam o mesmo clube e o mesmo caminho local, de modo que a seleção global encontrou dois elementos. O ajuste delimitou cada ocorrência pela sua função na página e verificou o `clubId` e o caminho oficial em ambas.

A base oficial de 78.405 atletas foi reutilizada no PostgreSQL 18.7, cluster QA 55435, identificador `7724449108985331588`, banco `gestor_futebol_test`. O caso preservou a cobertura de três carreiras, com modelos 1, 2 e 2. A resposta real da prévia foi retida até o hero concluir o fallback. O primeiro aborto ocorreu em 255 ms. Depois da liberação da resposta, a montagem da prévia fez o segundo aborto em 387 ms. Ambas as ocorrências exibiram o fallback neutro para `c_958561530db5b3b2`, sem solicitação adicional durante 1.000 ms de relógio controlado. Depois da recarga com a rede disponível, os dois escudos voltaram a carregar pelo mesmo caminho local e com dimensões válidas. Houve 15 URLs WebP únicas em 61 observações no cenário inteiro.

O caso passou em 52,3 s, com 58,9 s de execução total e zero 5xx. Após o restore, o catálogo ativo voltou a `54027f3487d3` e a versão oficial ficou completa, inativa e com uma projeção-base preparada. A consulta encontrou zero triggers e zero funções temporárias `task0171_legacy`. O QA terminou com duas contas e seis saves sintéticos, preservando a conta e os saves anteriores e retendo os novos dados conforme o perfil da CI. A captura bruta e o JSON do navegador ficaram no diretório local do Playwright.

```powershell
npm run test:e2e -- frontend/tests/e2e/saves.spec.ts --workers=1 --grep 'TASK-017.1: escudos oficiais'
```
