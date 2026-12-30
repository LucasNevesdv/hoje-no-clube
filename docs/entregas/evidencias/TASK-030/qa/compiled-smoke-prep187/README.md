# C20 — preparação do modo compilado equivalente à R4

Mudança exclusivamente de QA, sem nova simulação ou escrita em PostgreSQL. `task030-c20-smoke.ts` mantém TSX como padrão e aceita `FUTEBAS_QA_COMPILED_PROJECTION=1`, o mesmo flag da referência R4. Nesse modo, usa `dist/qa-match-clock/tests/qa/match-simulation-r3-qa-publication.js` com `execArgv: []`. O entry deve existir antes de ler o perfil, gravar entrada ou criar child. Sementes, escopos, expected SHA, relógios, reconciliação e auditoria permanecem nos mesmos caminhos.

O resultado e a entrada agora identificam `projectionRuntime` como `tsx` ou `compiled-node`, preservando separadamente o runtime do driver. No modo compilado, a proveniência inclui hashes de todos os JS/JSON/maps emitidos e das configurações TypeScript; a comparação antes/depois também os protege. O recibo de compilação pode ser informado por `TASK030_C20_COMPILE_PROOF`; quando fornecido, SHA de fonte, digest dos artefatos e saída zero são conferidos. Sem recibo, o relatório declara explicitamente sua ausência e ainda registra os hashes, sem inventar duração de build.

## Verificação executada

Checkout isolado LF `C:/w/q30uf-93`, fonte de produto `1871dc16a1d27f05793ca915de245f847691d427`, sem `.env`, com overlay somente dos dois harness QA alterados. Node26.14.0; dependências por junction. Nenhum alvo foi criado e nenhum child de publicação foi iniciado.

- `npx tsc -p backend/tsconfig.qa-match-clock.json`: saída0, **3.475,807 ms**, medidos como preparação separada. Produziu86 arquivos JS/JSON/map consumidos pelo registro de proveniência.
- `npx tsc --noEmit`: saída0 na árvore isolada. A tentativa inicial usou por engano `-p backend/tsconfig.json`, caminho inexistente, e terminou comTS5058; depois foi executado o comando correto da raiz. Não era falha de tipos de produto.
- Lint dos dois harness passou.
- Três controles baratos passaram: compilado ausente rejeita antes de perfil/git/output; compilado existente valida os hashes/recibo antes de rejeitar perfil inexistente; caminho TSX padrão chega à mesma rejeição de perfil sem depender do flag compilado. São falhas esperadas de preflight, não três simulações aprovadas. Nenhum deles criou arquivo de entrada/resultado ou abriu o processamento de banco.

[Recibo completo e hashes](compile-receipt.json); [controles de preflight](preflight-controls.json). Digest dos artefatos/configs: `e3e5cb36c6a5e1943e9416ff38d2242f0556992fb6a2f0869bbf8e953a37eef4`.

## Próxima execução, ainda não autorizada neste passo

O gerador `task030-c20-clock-plan.mjs` inclui o flag compilado nos requisitos de ambiente e registra o comando R4 acima como preparação anterior ao clique. Não modifica o runner da R4 nem seu guard de porta. No futuro candidato congelado, compilar novamente e produzir recibo novo; o recibo187 não pode atestar outro SHA.

Os dois relógios do smoke continuam separados: `spawnToDoneMs` inclui lançamento/imports do processo e `executeToDoneMs` começa após o sinal ready. O segundo não recebe rótulo de execução aquecida só por excluir startup. Build não entra em nenhum desses relógios e não é subtraído de amostras antigas. Os replays TSX anteriores continuam intactos; nenhum ganho foi medido ou atribuído a esta mudança de configuração.

Não foram executados: smoke compilado500/1.663, alvo novo, avanço API/browser ou suíte024. C20 permanece bloqueado. A compilação e o preflight não demonstram equivalência esportiva em execução compilada nem atendimento do teto de1.500 ms; essas provas aguardam candidato final e janela autorizada.
