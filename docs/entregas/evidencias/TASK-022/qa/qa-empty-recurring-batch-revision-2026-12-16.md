# QA-51 — lote recorrente vazio e revisão do save

**Estado:** CONFIRMADO no CI anterior e corrigido no PC 2; regressão validada localmente.
**Referência:** `origin/homologação` em `7a5a4e62c99717786bac525b737bdf87112d6e37`, workflow #55, job de E2E `153047244826`.

## Reprodução e causa

O workflow #55 falhou duas vezes no cenário `TASK-019: escalação pelos controles, arraste, toque, conflitos e dois modelos`, aguardando o botão **Desfazer** após **Escolha do técnico**. O contexto do navegador registrou a mensagem de conflito por carreira alterada. No mesmo cenário, o worker processou o save `ca899e03-2f51-5c61-8a4f-c9ecb5ab5fe5` às `00:49:20Z` e informou `0 obrigações geradas`; a captura de conflito ocorreu às `00:49:37Z`.

Antes da correção, `processOne` executava `executeIdempotentCommand` e avançava a revisão mesmo quando `inputs` estava vazio. Esse lote só movia o cursor técnico, mas gravava evento e alterava a revisão do save. A tela de escalação detectava corretamente a revisão nova e exigia comparação, interrompendo o passo de teste que supunha ausência de alterações concorrentes.

## Correção e cobertura

Agora um lote sem obrigações persiste apenas o cursor dentro da transação e do lock do save, retorna trabalho concluído ao worker e não cria recibo, evento, outbox ou incremento de revisão. O cursor continua copiável e retomável. Lotes com obrigações continuam usando comando idempotente, evento, outbox e nova revisão.

| Verificação após a correção | Resultado |
|---|---|
| `prepared-world.integration.test.ts`, prova de cursor parcial | 1 passou, 1 filtrado; verifica revisão/eventos inalterados no lote vazio, cópia utilizável e retomada do save original. |
| `prepared-world.integration.test.ts` completo | 2/2 passaram, 5,79 s. |
| `finance-ledger.integration.test.ts` completo | 3/3 passaram, 96,11 s. A prova percorreu 60 competências de agenda e 60 de vencimentos em `catalog_base_v2` e `snapshot_v1`; no-op batches não duplicaram lançamentos. Eventos/outbox correspondem às competências com obrigações: 48 de vencimento e 24 de agenda por save. |
| `finance-recurring-contracts.test.ts` | 6/6 passaram. |
| Vitest serial completo | 28/28 arquivos, 121/121 testes, nenhum pulado, exit 0, 296,83 s. |
| Lint, typecheck, arquitetura e build | Todos passaram, exit 0. |
| E2E Chromium `--grep='TASK-019: escalação pelos controles'` | 1/1 passou em 5,7 min com API, PostgreSQL e worker reais; sem erros de navegador. Conferiu 528 centros da fixture e 528 do catálogo oficial em 1440×900 e 844×390, incluindo o fluxo de **Escolha do técnico** e **Desfazer**. |
| GitHub Actions workflow #56, commit `66ec1ca19e4d854d834b47c438abc68bd75b8232` | Passou: Vitest 28/121; E2E 17/17 sem pulos em 2,7 min; lint, typecheck, arquitetura, limpeza do banco descartável e build também passaram. [Execução #56](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/49691794483). |

Todos os testes com banco usaram somente `gestor_futebol_test` em `127.0.0.1:5433`; não houve reset. O postflight confirmou marcador `futebas:task-004:test`, owner `futebas_migrator`, 5 contas, 12 saves, 30 cópias de recuperação, 27 obrigações e 21 transações. As evidências rastreadas antigas regravadas pelos testes foram restauradas seletivamente. Os arquivos preexistentes não rastreados de TASK-021 e `.vscode/` foram preservados. Não foi acessado o banco de desenvolvimento em 5432 nem a carreira pessoal.

O E2E completo local não foi repetido após esta correção backend; o cenário que falhava passou isoladamente no PC 2 e dentro do E2E completo do CI #56.
