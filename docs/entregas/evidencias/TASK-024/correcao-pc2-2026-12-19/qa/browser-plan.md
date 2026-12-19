# Plano Playwright — reabrir o mesmo save snapshot_v1

**Estado:** executado com sucesso no QA5438, após o fluxo HTTP/worker no mesmo save descartável. Nenhuma escrita ou cleanup atingiu bancos pessoais.

## Fluxo previsto

`snapshot-http-worker.mjs` criará o mesmo par de saves descartáveis, concluirá o avanço HTTP/worker, validará replay e save de controle, e então chamará `verifySnapshotCareerBrowser` **antes do cleanup**. O helper abre o frontend real Vite com `VITE_API_BASE_URL` apontando para o Fastify que está ouvindo em porta efêmera; o login ocorre pela tela e o save é reaberto pelo card `Continuar jogo`.

Por cada viewport, a navegação confirma a data longa `31 de janeiro de 2027`, abre o painel `Financeiro`, verifica `R$ 43.000,00` no resumo financeiro, recarrega a rota e confirma data e saldo. Desktop usa 1440×900 e clique; telefone em paisagem usa 844×390 e 667×375 com `hasTouch` e `tap()` nos controles. As seis capturas reais antes/depois estão na subpasta `screenshots/` do QA.

## Segurança e oráculo

- Conta, senha e cookie permanecem apenas em memória; o helper não escreve storage state, cookies, tokens, headers de autenticação ou URL com IDs no artefato.
- O relatório contém só viewport, data/caixa visíveis, contagem de erros 5xx e erros de página. Resultado: três viewports aprovados, reload preservado, zero HTTP 5xx e zero erros de página; ver [JSON sanitizado](snapshot-http-worker.json) e as [seis capturas](screenshots/).
- A API já terá validado o POST idempotente, o ledger em centavos e o save de controle; o navegador confirma leitura/reabertura do mesmo save enquanto ele ainda existe, antes da remoção por IDs próprios.
- Cleanup ocorreu no `finally` da integração HTTP/worker e o postflight voltou a zero contas/saves/cópias, preservando catálogo oficial e migrations.
