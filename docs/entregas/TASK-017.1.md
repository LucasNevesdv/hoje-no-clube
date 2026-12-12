# TASK-017.1 — Escudos reais por identidade de clube

**Atualização de 12/12/2026:** Lucas concedeu o [aceite técnico desta entrega](../decisoes/2026-12-12-aceite-task-017.1-e-diretrizes-task-018.md) ao autorizar a TASK-018. O registro abaixo descreve o estado na publicação; TASK-017 e guia visual seguem aguardando aceite.

PC 2 · 12/12/2026 · branch `homologação`. Integração do pacote fornecido por Lucas, sem busca ou desenho dos 21 escudos adiados. Na publicação original, os aceites da TASK-017, desta entrega e do guia visual estavam em aberto, e a TASK-018 não havia sido iniciada. O aceite posterior está registrado acima.

## Entrega e vínculo

O componente compartilhado `ClubCrest` atende resultados e confirmação de Novo jogo, vagas ocupadas, central e cabeçalho do elenco. O nome, a vaga e o ano continuam vindo do save correspondente; a escolha do formulário não altera a identidade das outras vagas. Imagens preservam transparência e proporção com espaço reservado, `object-fit: contain`, carregamento preguiçoso e decoração acessível quando o nome já está visível.

As rotas existentes `/catalog/selection/countries`, `/catalog/selection/clubs`, `/saves` e `/saves/:id` já fornecem `catalogVersion` e ID público do clube. `snapshot_v1` e `catalog_base_v2` usam a versão fixada no save. Não foi necessária migration nem duplicação de registros/imagens por carreira. `frontend/src/api/crest-api.ts` busca e compartilha uma única promessa por versão; `crest-index.ts` resolve exclusivamente versão + ID. País, divisão, nome, posição na lista e hash compartilhado não identificam clubes.

O registro compacto aponta para `/club-crests/<SHA-256 do manifesto>/index.json`. O índice contém somente a versão, o hash do acervo e ID → caminho ou `null`. Os caminhos absolutos também funcionam em rotas profundas do build. O manifesto completo, procedência e auditoria ficam em `data/catalog/crests/`; os créditos acompanham também o build em `credits.json`, sem requisição pela interface. O preparo valida antes de publicar o diretório imutável e recusa substituir uma associação já fixada por conteúdo diferente.

Estados diagnosticáveis: `available`, `pending` (ausência explícita entre os 21), `unmapped` (catálogo/ID sem associação), `loading` e `error`. Pendências não emitem requisição de imagem. Uma falha de arquivo conhecido remove a imagem quebrada, mantém monograma neutro e não inicia ciclo de novas requisições. Não há consulta externa de imagem em runtime.

## Conferência do pacote

As quatro partes foram extraídas em área temporária; ZIPs não fazem parte do commit. Todos os arquivos publicados preservam os bytes originais. `.gitattributes` impede conversão automática de finais de linha no manifesto e nos assets, conservando os hashes também em outro checkout Windows com `core.autocrlf=true`. O JSON de alimentação do catálogo não foi alterado.

| Medida | Resultado |
|---|---|
| Clubes oficiais | 3.326 IDs distintos |
| Escudos / pendências | 3.305 / 21, listas disjuntas e cobertura exata |
| Países / combinações país-divisão | 96 / 200 |
| Bytes dos WebPs | 30.782.702 |
| Índice leve | 215.445 bytes |
| Grupos com desenho compartilhado | 10; IDs e arquivos continuam separados |
| Catálogo oficial | `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987` |
| Manifesto/acervo | `095c5587f01852f3da9b0186e5d56c18ced7b4a6abbfd6c7a6db702fc3f8bf1a` |
| SHA-256 do índice | `8fe832e692a20b697c6be9a5f356ce8d56dee459ed907f50a637745705231433` |

O [inventário por país/divisão](../../data/catalog/crests/inventory.json) discrimina todas as 200 combinações. A [lista das 21 pendências](../dados/escudos-pendentes.md) conserva nome de catálogo, divisão, ID, motivo e situação PENDENTE. Faltam 10 na Segundona de Angola, 1 na Ligue 2 da Argélia, 2 na Nigeria National League e 8 na Syrian First Division; as outras 196 combinações têm cobertura completa.

Exemplos, relativos ao diretório imutável do acervo:

| Clube | clubId | Arquivo |
|---|---|---|
| Novorizontino | `c_958561530db5b3b2` | `imagens/Brasil/c_958561530db5b3b2.webp` |
| FC Bayern München | `c_0fd83f65af3938e6` | `imagens/Alemanha/c_0fd83f65af3938e6.webp` |
| Kimbacom FC | `c_0d3e36219f68c165` | `null` — pendente |

O Novorizontino decodifica em 120 × 116 e conserva SHA-256 `b624168bbd7b808889a32562c81fd16dd5c8b4cc66d56fc52d52576c31609927`. A verificação decodifica os 3.305 WebPs no Chromium e compara dimensões naturais, assinatura/formato e hash; confronta os 3.326 IDs e metadados com PostgreSQL oficial em leitura. O preparo foi reexecutado com o mesmo pacote: contagens, manifesto, índice e hashes idênticos. Testes em pasta temporária trocam bytes e hash e comprovam rejeição, além de detectar sobreposição e cobertura incompleta.

```powershell
npm run crests:prepare -- C:\caminho\pacote-extraido
npm run crests:verify
```

`prepare` espera `imagens/manifesto.json` e os caminhos originais. Para preencher uma pendência futuramente, conferir identidade/procedência e publicar nova versão compatível sem sobrescrever acervos antigos; atualizar inventário, registro e teste de vínculo.

## Provas executadas

As provas graváveis usam `gestor_futebol_test` e contas descartáveis. O catálogo oficial foi importado e preparado uma vez nesse banco (194.316 ms na execução isolada), sem deslocar esse trabalho para abertura da aplicação. A fixture sintética não entra na contagem de cobertura. O ensaio inicial de provisionamento dentro do E2E excedeu cinco minutos; o cenário aceita o custo da primeira preparação e reutiliza a versão pronta nas execuções seguintes.

A prova com `npm run dev` usa o catálogo de desenvolvimento e a carreira pessoal somente em leitura. O script cria e remove uma sessão de autenticação temporária, bloqueia solicitações de escrita da página e compara contagens/hashes das linhas do save, mundo, job, clubes, atletas, contratos, partidas, classificação e overrides antes/depois. O save pessoal `2b0feaad-341d-5d87-881d-fad9ed1046ad`, vaga 1, Novorizontino, gestor teste, permanece intacto. [Conferência PostgreSQL e rede](evidencias/TASK-017.1/dev-readonly.json).

| Superfície | Evidência real em desenvolvimento |
|---|---|
| Meus jogos | [Vagas e escudos](evidencias/TASK-017.1/dev-vagas.png) |
| Nova escolha | [Bayern, mantendo vaga 1 do Novorizontino](evidencias/TASK-017.1/dev-bayern-novorizontino.png) |
| Central | [Desktop](evidencias/TASK-017.1/dev-central.png) · [Telefone 844 × 390](evidencias/TASK-017.1/dev-central-telefone.png) |
| Elenco | [Desktop](evidencias/TASK-017.1/dev-elenco.png) · [Telefone 844 × 390](evidencias/TASK-017.1/dev-elenco-telefone.png) |

Teclado e toque foram exercitados na ida e volta do elenco; não houve overflow horizontal no telefone. As capturas são evidências para revisão, não exemplos aprovados do guia visual.

## Continuidade, identidade e desempenho

O cenário `TASK-017.1` em `frontend/tests/e2e/saves.spec.ts` cria três carreiras descartáveis usando as rotas reais: Novorizontino em snapshot_v1, Bayern em catalog_base_v2 e Novorizontino em catalog_base_v2. Para exercitar o caminho legado, um trigger restrito ao gestor do cenário seleciona world_model=1 antes da inserção; ele é removido ao finalizar a criação. Não altera o modo de criação da aplicação. O worker normal conclui os três mundos. Cada escudo é conferido por ID, URL e dimensões naturais positivas nas vagas, central e elenco, após recarga e troca de save.

A escolha do Bayern conserva `Vaga 1 · Novorizontino - ANO 2027` desabilitada e o nome do gestor digitado. Kimbacom FC aparece com referência nula e monograma neutro. A falha controlada da imagem conhecida do Novorizontino emite uma única tentativa e fica diagnosticada como `error`, distinta de `pending`.

A API real de classificação da Bundesliga fornece clube e pontos; a reordenação crescente por pontos conserva exatamente o mapa ID → pontos → escudo. SK Rapid Wien (`c_ed25557bae05a919`) e SK Rapid Wien II (`c_3da22baad980da21`) têm bytes iguais, mas duas identidades e URLs distintas. Uma mudança real de divisão da reserva foi exercitada em transação no PostgreSQL de teste e revertida com rollback, preservando seu escudo.

[Observações HTTP, modelos e rede](evidencias/TASK-017.1/browser.json) · [Kimbacom pendente](evidencias/TASK-017.1/pendente.png) · [Falha de rede](evidencias/TASK-017.1/falha-rede.png).

Após encerrar os serviços do E2E, o script `frontend/tests/manual/crest-restart-proof.ts` inicia outra API e outro frontend, servindo o build em 4173. Uma nova sessão de navegador abre diretamente `/career/:id/squad`, consulta o clube pela API daquele save, confirma a imagem e o elenco e recarrega. As mesmas três carreiras passam, inclusive com o catálogo ativo de teste novamente diferente do catálogo fixado nelas. A conta descartável e seu arquivo local de sessão são removidos ao terminar. [Prova de reinício/build](evidencias/TASK-017.1/restart-build.json) · [Captura da rota profunda](evidencias/TASK-017.1/build-rota-profunda.png).

Tempos medidos no Chromium local, catálogo oficial já preparado, contas descartáveis no banco de teste: no ensaio focado, Iniciar jogo até a central do Bayern levou **2.969 ms**; Continuar jogo até a central com escudo carregado levou **293 ms** (snapshot Novorizontino), **209 ms** (base preparada Novorizontino) e **139 ms** (base preparada Bayern). As medições finais estão nos JSONs vinculados e na tabela de verificações. A preparação dos assets não acontece no login, Novo jogo ou npm run dev.

## Verificações finais e publicação

| Comando/prova | Resultado |
|---|---|
| `npm run lint` | Passou |
| `npm run typecheck` | Passou |
| `npm run verify:architecture` | Passou |
| `npm test` | 19 arquivos, 80 testes passaram, 140,60 s |
| Testes focados dos escudos | 2 passaram, incluindo bytes compartilhados e corrupção detectada |
| `npm run build` | Backend e frontend passaram; arquivos locais e créditos presentes |
| `npm run crests:prepare -- <pacote-extraído>` | Reexecução idempotente, mesmos hashes/contagens |
| `npm run crests:verify` | 3.305 imagens decodificadas, 21 pendências exatas; uma execução medida em 13,81 s |
| `npm run test:e2e` | 13 passaram, nenhum pulado, 2,7 min; inclui orientação e toque em 667 × 375 e 844 × 390 |
| Reinício e rota profunda no build | 3 carreiras passaram; 802 / 959 / 1.485 ms para abrir o elenco e recarregar |
| `npm run dev` + Chromium | Passou; carreira pessoal preservada, central utilizável em 410 ms na conferência final |
| Bytes no Git / outro checkout Windows | 3.309 assets e metadados idênticos aos arquivos locais; manifesto, índice, WebP, registro e pendências idênticos após `checkout-index` com `core.autocrlf=true` ([hashes](evidencias/TASK-017.1/git-byte-check.json)) |

A execução usa Windows, PostgreSQL local e Node v24.16.0 disponível neste PC. As falhas encontradas e corrigidas foram: importação JSON no executor Node sem atributo de tipo; busca do índice fora do adaptador HTTP indicada pelo verificador de arquitetura; seletores/colunas dos scripts de prova; e tamanho fixo de 64 px que deslocava o primeiro card no telefone de 667 × 375. O escudo agora acompanha o cabeçalho responsivo (64 px no desktop e 40 px no telefone em paisagem); o critério de primeira dobra do E2E foi mantido. A primeira publicação da pasta de assets encontrou bloqueio do Vite no Windows; interromper os serviços permitiu publicar e repetir o preparo com os mesmos bytes. A preparação inicial do catálogo de teste foi medida separadamente do clique.

Na execução E2E final, a criação do Bayern levou **2.950 ms**. As aberturas da central foram **155 / 90 / 166 ms**, na ordem snapshot Novorizontino / base preparada Novorizontino / base preparada Bayern. No desenvolvimento, a primeira conferência mediu **482 ms** e a final, com o cabeçalho corrigido e sem outra suíte em execução, **410 ms**. A rede registrou somente os escudos pertinentes: 2 URLs distintas no percurso E2E e 3 no painel da conta pessoal (Novorizontino, Bayern e Salzburg), todas locais. Do painel até a central houve uma única busca do índice; o acervo inteiro não foi baixado. Os 21 pendentes não geraram requisição de imagem.

**Estado:** TASK-017.1 PRONTA_PARA_REVISAO, aceite de Lucas em aberto. TASK-017 permanece PRONTA_PARA_REVISAO; guia aguardando aceite visual; TASK-018 NAO_INICIADA.

Implementação publicada por push normal em `origin/homologação`: **`f8361c6b16cebc9c17b742a748bebaa1adefa693`**. `git rev-parse HEAD` e `git ls-remote origin refs/heads/homologação` retornaram o mesmo hash após o push. O commit posterior deste registro é exclusivamente documental. A árvore permanece na homologação, sem ZIPs, credenciais, bancos ou saves pessoais no commit.
