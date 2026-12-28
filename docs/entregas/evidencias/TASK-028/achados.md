# TASK-028 · achados e reparos

## T028-CUP-01 · resultado agregado após a prorrogação

Reproduzido em 28/12/2026 na primeira candidata de leitura, com A 2 × 1 B na ida, B 1 × 0 A na volta e B 1 × 0 A na prorrogação. A regra da fixture permite prorrogação e desativa gol fora. O oráculo de soma dá B 3 × 2 A e a função existente `resolveTwoLegTie` confirma B. A projeção esportiva devolvia agregado de 2 × 2, vencedor nulo e pendência verdadeira.

`calendar-sources.ts` guarda o placar regulamentar em `homeGoals` e `awayGoals`, com `extraTime` e `penalties` em campos distintos. A soma inicial de `sports-ties.ts` consumia apenas o placar regulamentar. O teste dirigido invocou os dois módulos pelo Node com `--import tsx` e os mesmos resultados de entrada. A consulta passou a usar a resolução canônica e a incluir os gols da prorrogação no agregado. Passaram o oráculo do Chromium para copa externa e os quatro casos unitários do arquivo `backend/tests/unit/task028-sports-ties.test.ts`. Os pênaltis seguem em campo separado.

## T028-VIS-01 · rótulo legado e legibilidade da central

A captura oficial do Fluminense em 1440×900 exibiu o rótulo `Classifica??o geral` e a cor padrão de link no conteúdo do card Calendário. O nome literal aparece na definição versionada de 2027 em `data/catalog/alignments/official-2027-v1.json`, linhas 85, 3309 e 6551. O reparo de apresentação está restrito a esse rótulo. Os estados visitado e normal do card passaram a usar a mesma cor de texto da central. A ação de avanço foi colocada junto ao contexto de data e caixa.

## Falha preexistente na publicação documental da TASK-027

A CI do aceite `077668c27e7fb54ff7157e6c3798adb0a79e4ffd` passou no Vitest e falhou no Chromium ao reabrir o elenco com o filtro de goleiro. O locator `.squad-row` obteve zero linhas e esperava uma. Resultado de navegador com 27 cenários aprovados, um com falha, dois pulados e quatro não executados por dependência da série. O relatório do monitor registrou um 5xx esperado e zero inesperado. A mudança que disparou a execução é exclusivamente documental. [GitHub Actions #124](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52370859296)

## T028-UX-01 · primeira dobra

Em 844×390, a central anterior mostrava somente a identificação e o relógio antes da rolagem. Em 1440×900, a arte do calendário competia com um nome longo de adversário, e a classificação aparecia em outra linha. O ajuste moveu Competições para a primeira linha, deu menos peso à ilustração e compactou o controle de avanço. As asserções de geometria confirmam que o botão, o adversário e parte da tabela aparecem em 844×390 com toque emulado. Em desktop a tabela mostra a linha do gestor junto das demais prévias. [Matriz e capturas do QA](qa-matriz.md)

## T028-UX-02 · painel em 667×375

A suíte ordinária do QA novo em 55433 falhou com a borda inferior de Próxima partida em 388,734 px, acima do limite de 375 px definido no cenário legado de criação por toque. O resultado inicial foi 38 aprovados, uma falha, dois opt-ins pulados e cinco casos dependentes não executados. O desenvolvedor reproduziu os 388,734 px no SHA `79d9a61` em outro QA e ajustou somente o CSS de paisagem com toque até 720 px de largura.

Com a correção, a borda inferior atingiu 365,234 px em 667×375 e 374,141 px em 844×390. O botão manteve 148×44 px, recebeu foco pelo teclado e a página registrou zero overflow horizontal. O cenário legado e o recorte C07/C08/C11 passaram 2/2 em 18,5 s no QA 55430. [Medição da geometria](c11-geometria-paisagem.json)

## Revisão independente, primeira candidata

O GPT-6.2 Sol bloqueou `be91fcd` após reproduzir SOL-028-01 e SOL-028-02 em Chromium. O recorte independente do QA também falhou nos dois estados antes da correção.

- **SOL-028-01** O endereço e a lista recuperavam a busca anterior, mas o campo preservava o texto mais recente. O campo acompanha o endereço vigente e mantém os espaços digitados e o foco na atualização feita pelo próprio debounce. Voltar antes do debounce abandona a consulta pendente. O recorte dirigido conferiu Voltar, Avançar, campo, lista, aba e quantidade de entradas no histórico.
- **SOL-028-02** O resultado de uma página sem itens ocultava o bloco de pendências e sua recuperação. A UI agora indica página fora do intervalo e oferece retorno à última disponível. O recorte dirigido conferiu fase, grupo, aba e o mesmo compromisso ao retornar. Jogos datados, agenda e diretório usam a mesma recuperação.

O desenvolvedor passou cinco cenários de navegador em 29,9 s, com os dois reparos e os casos adjacentes. O QA passou os dois recortes independentes corrigidos em 13,0 s e observou zero 5xx. A [CI #125](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52376022886) passou 538 testes Vitest e falhou no seletor legado de escudos. A primeira candidata permanece identificada no [parecer independente](sol-rodada1.md).

## SOL-028-CI · regressão da prova de escudos

Na CI #125, a busca global por um clubId encontrou tanto o escudo da identidade da carreira quanto o da prévia. A prova foi reescrita para observar as duas ocorrências separadamente. Em Chromium com o catálogo oficial, houve um aborto da mesma URL local para cada ocorrência, ambos exibiram fallback e nenhuma repetiu a solicitação no segundo controlado após a falha. Ao recarregar, as duas imagens voltaram a carregar. A verificação de recursos continuou dentro do limite, com 15 URLs WebP únicas em 61 observações. O recorte TASK-017.1 passou em 58,9 s, com zero 5xx. As capturas geradas pelos testes antigos passaram para a saída do Playwright, preservando os arquivos históricos versionados.
