# Controle QA da auditoria 757b3dc

**Revisão de referência:** 757b3dc4c6a4b82dca0ff29dfafd848982496a93 · 13/12/2026
**Evidência recebida:** [auditoria independente](../../decisoes/auditoria-independente-757b3dc.md), [pacote QA](../../entregas/evidencias/QA-757b3dc/FUTEBAS_QA_PC2_757b3dc.zip) e [protocolo permanente](../../decisoes/2026-12-13-protocolo-qa-por-task-e-60-temporadas.md).
**Registro:** os 43 achados originais permanecem rastreados. O status da evidência externa descreve a VM auditada; os 21 achados do primeiro lote foram corrigidos e validados no PC 2. Na revisão corretiva do PC 1, QA-05 foi rechecado e QA-44/QA-45 foram reproduzidos, corrigidos e validados. Os 22 achados originais ainda pendentes continuam nos lotes próprios. Nenhum achado é considerado resolvido só por estar registrado.

## Incidente inicial no Novorizontino

No PC 2, com npm run dev, o fluxo autenticado foi Meus jogos → Vaga 1 → Continuar jogo → Elenco e táticas → Escalação. A chamada GET /saves/:saveId/tactics?base=true respondeu HTTP 200, com 22 atletas e onze titulares identificados; a tela abriu sem erro. O incidente relatado não foi reproduzido e não há causa confirmada. A carreira pessoal foi somente lida, sem gravações. Nenhuma captura com dados pessoais foi mantida.

## Achados

| ID | Severidade | Defeito registrado | Escopo funcional responsável | Lote e situação no PC 2 |
|---|---|---|---|---|
| QA-01 | Alta | Trocar o primeiro reserva expulsa o titular do banco | TASK-019.1 · atribuição e ordem do elenco | 1º lote · CORRIGIDO E VALIDADO |
| QA-02 | Alta | A escolha do técnico mantém o banco escolhido manualmente | TASK-019.1 · aplicação da sugestão | 1º lote · CORRIGIDO E VALIDADO |
| QA-03 | Alta | Carregar preset desatualizado repõe contundido | TASK-019.1 · revalidação de escolhas | 1º lote · CORRIGIDO E VALIDADO |
| QA-04 | Alta | Previsão de retorno libera hoje atleta ainda contundido | TASK-019.1 · disponibilidade | 1º lote · CORRIGIDO E VALIDADO |
| QA-05 | Alta | Algumas posições não recebem clique no próprio centro | TASK-019.1 · hitboxes do campo | 1º lote · CORRIGIDO E VALIDADO; rechecado no PC 1 |
| QA-06 | Média | Identificadores internos escapam para a interface | TASK-019.1 · apresentação de adversário/competição | 1º lote · CORRIGIDO E VALIDADO |
| QA-07 | Alta | Resposta perdida deixa o botão de repetição desabilitado | TASK-019.1 · retry de salvamento | 1º lote · CORRIGIDO E VALIDADO |
| QA-08 | Média | Substituir escolha salva não abre sua edição | TASK-019.1 · edição de escolha | 1º lote · CORRIGIDO E VALIDADO |
| QA-09 | Média | Arrastar titular para ajustar coordenadas também seleciona para troca | TASK-019.1 · ponteiro e clique sintético | 1º lote · CORRIGIDO E VALIDADO |
| QA-10 | Baixa | Desmarcar reserva informa que acaba de ser selecionado | TASK-019.1 · feedback de seleção | 1º lote · CORRIGIDO E VALIDADO |
| QA-11 | Média | Sair do editor descarta formação alterada sem aviso | TASK-019.1 · retenção do rascunho | 1º lote · CORRIGIDO E VALIDADO |
| QA-12 | Baixa | Salvamento do time-base é anunciado como específico da partida | TASK-019.1 · mensagem de confirmação | 1º lote · CORRIGIDO E VALIDADO |
| QA-13 | Baixa | Central anuncia titulares automáticos como confirmados | TASK-019.1 · prévia da escalação | 1º lote · CORRIGIDO E VALIDADO |
| QA-14 | Média | Vagas de zagueiro não se distinguem no 6-3-1 | TASK-019.1 · rótulos do esquema | 1º lote · CORRIGIDO E VALIDADO |
| QA-15 | Média | Teclado nos países deixa opção ativa fora da lista visível | TASK-015 · seletor de nova carreira | Próximo lote · PENDENTE |
| QA-16 | Baixa | Busca de atletas exige acento exato | TASK-017 · busca de elenco | Próximo lote · PENDENTE |
| QA-17 | Média | Histórico cria parada por letra digitada | TASK-017 · navegação e filtro | Próximo lote · PENDENTE |
| QA-18 | Baixa | Salário aparece sem identificar valor e periodicidade | TASK-017 · ficha do atleta | Próximo lote · PENDENTE |
| QA-19 | Média | Vínculo mostra um ano quando restam nove meses | TASK-017 e regras de contrato | Próximo lote · PENDENTE |
| QA-20 | Média | Comparação entre abas esconde diferença que causou conflito | TASK-019.1 · comparação de revisão | 1º lote · CORRIGIDO E VALIDADO |
| QA-21 | Média | Escolher país atual limpa divisão e invalida criação | TASK-015 · seletor de nova carreira | Próximo lote · PENDENTE |
| QA-22 | Baixa | Nome em branco permite ação aparentemente válida e silenciosa | TASK-015 · formulário de save | Próximo lote · PENDENTE |
| QA-23 | Média | Diálogo de exclusão permite foco de teclado em ações de fundo | TASK-015 · confirmação e foco | Próximo lote · PENDENTE |
| QA-24 | Alta | Estorno retira dinheiro de clube com caixa zerado | TASK-020 · livro financeiro | PC 1 · CORRIGIDO E VALIDADO em PostgreSQL real |
| QA-25 | Alta | Saldo e extrato podem mostrar instantes diferentes | TASK-020 · leitura transacional | PC 1 · CORRIGIDO E VALIDADO em PostgreSQL real |
| QA-26 | Alta | Recuperação aceita abertura financeira de clube inexistente | TASK-020 · integridade de cópia | PC 1 · CORRIGIDO E VALIDADO em snapshot_v1 e catalog_base_v2 |
| QA-27 | Média | Recuperação aceita lançamentos irmãos com mesmo número | TASK-020 · integridade de cópia | PC 1 · CORRIGIDO E VALIDADO em snapshot descartável |
| QA-28 | Alta | Recuperação aceita movimento de 2099 realizado em 2027 | TASK-020 · integridade temporal | PC 1 · CORRIGIDO E VALIDADO em snapshot descartável |
| QA-29 | Média | Centavos ilegíveis interrompem diagnóstico de cópia | TASK-020 · diagnóstico de recuperação | PC 1 · CORRIGIDO E VALIDADO com 10 entradas malformadas |
| QA-30 | Alta | Escalação legada válida de onze reaparece com dez titulares | TASK-019.1 · hidratação legado | 1º lote · CORRIGIDO E VALIDADO |
| QA-31 | Alta | Contrato permite duas ocupações ou papel incompatível na vaga | TASK-019.1 · domínio de formação | 1º lote · CORRIGIDO E VALIDADO |
| QA-32 | Média | Cliente e domínio aceitam limites laterais diferentes | TASK-019.1 · coordenadas do campo | 1º lote · CORRIGIDO E VALIDADO |
| QA-33 | Alta | Escalação parcialmente legada ignora composição das sublinhas | TASK-019.1 · normalização de vagas | 1º lote · CORRIGIDO E VALIDADO |
| QA-34 | Média | Técnico prefere seis defensores sem especialistas apesar de encaixe melhor | TASK-019.1 · seleção automática | 1º lote · CORRIGIDO E VALIDADO |
| QA-35 | Média | Término anterior ao início é apresentado como período efetivo | Regras de contrato e vigência | Próximo lote · PENDENTE |
| QA-36 | Alta | Ida e volta aceitam mesmo mandante nos dois jogos | DAT/CON · validação do calendário | Lote calendário · PENDENTE |
| QA-37 | Alta | Preparação aceita seis rodadas do grupo no mesmo dia | DAT/CON · validação de rodadas | Lote calendário · PENDENTE |
| QA-38 | Alta | Partida de 2040 é aceita em edição anual de 2027 | DAT/CON · validação temporal | Lote calendário · PENDENTE |
| QA-39 | Média | Jogo de grupo inexistente some sem diagnóstico | DAT/CON · consistência do calendário | Lote calendário · PENDENTE |
| QA-40 | Alta | Turno único gerado põe clube jogando tudo fora | DAT/CON · gerador de calendário | Lote calendário · PENDENTE |
| QA-41 | Alta | Confronto direto incompleto separa clubes indevidamente | DAT/CON · classificação | Lote calendário · PENDENTE |
| QA-42 | Alta | Desempate muda ordem expressa dos critérios | DAT/CON · classificação | Lote calendário · PENDENTE |
| QA-43 | Alta | Suíte E2E perde dez cenários em banco recém-provisionado | Harness Playwright/fixture E2E | 1º lote · CORRIGIDO E VALIDADO |
| QA-44 | Alta | Rascunho antigo sobrescreve revisão de outra aba ao reabrir o editor | TASK-019.1 · cache e revisão de origem | PC 1 · CORRIGIDO E VALIDADO |
| QA-45 | Alta | Escolha do técnico aplica recomendação desatualizada após mudança de elegibilidade | TASK-019.1 · atualização da recomendação e elegibilidade | PC 1 · CORRIGIDO E VALIDADO |
| QA-46 | Alta | Liquidações interclubes válidas são recusadas pela validação das pernas do ledger | TASK-021 · obrigações entre clubes | PC 1 · REPRODUZIDO, CORRIGIDO EM 0024 E VALIDADO NO PostgreSQL |

## Evidência e fechamento

- O relatório externo registra 43 achados na revisão do hash indicado. Os resultados da VM não são apresentados como reprodução no PC 2.
- QA-05 foi reproduzido nesta instalação antes do ajuste final: ao conferir o centro renderizado dos marcadores, a tela recebia o clique de outra vaga em 4-4-2 no desktop e em 6-3-1 no telefone deitado. A causa estava no distribuidor visual: ele reservava as posições-base dos marcadores ainda não posicionados e, sem espaço no raio fixo de 144 px, mantinha um marcador sobreposto. O layout agora distribui considerando os marcadores já colocados, amplia a busca visual dentro do campo e usa cartões compactos de 46×52 px em paisagem. Os 528 centros foram verificados pelo `elementFromPoint` após a correção: 264 em 1440×900 e 264 em 844×390.
- No PC 1, o misclick inicial de QA-05 não se reproduziu com os 528 centros já cobertos nem com os dois zagueiros legados coincidentes. A revisão corretiva confirmou por Chromium todos os 528 centros com 22 atletas oficiais do KF Teuta, em 24 formações e nos viewports 1440×900 e 844×390; os quatro casos dos zagueiros coincidentes atingiram a vaga indicada, preservaram as coordenadas e puderam ser escolhidos por nome via teclado. O resultado e a captura estão em `docs/entregas/evidencias/TASK-019.1/browser.json` e `qa05-elenco-oficial-22-matriz-844x390.png`. O relatório não apresenta o defeito original como reproduzido no PC 1.
- QA-44 foi reproduzido antes da correção alternando duas abas, salvando revisão 6 na aba B enquanto a aba A retinha um rascunho baseado na revisão 5 e reabrindo o editor. A reentrada agora mantém a revisão de origem, apresenta conflito/comparação e exige escolha explícita antes de gravar. A evidência pós-correção confirma que o servidor ficou em 3-6-1 e não foi sobrescrito pelo rascunho 6-3-1; retry após resposta perdida reutilizou chave e corpo, com um recibo e evento.
- QA-45 foi reproduzido ao tornar contundido um jogador que permanecia na recomendação carregada. A API fresca o excluía, mas a UI antiga ainda o aplicava. A ação agora atualiza a recomendação antes de aplicar; falha de GET preserva o rascunho e oferece retry, e desfazer volta a validar a elegibilidade. O teste com API e PostgreSQL reais confirmou que o atleta impedido não retorna à formação.
- As outras falhas do primeiro lote são defeitos relatados na auditoria independente. Nesta execução, os fluxos corrigidos foram verificados por Chromium, API, PostgreSQL e testes de domínio; somente QA-05 foi observado falhando nesta instalação antes da correção final. O incidente do Novorizontino foi novamente percorrido por leitura e não se reproduziu; nenhuma causa foi atribuída.
- Registro da execução anterior da suíte no desenvolvimento: 17/17, sem pulos, com banco recém-provisionado (6,0 min) e reutilizado (4,7 min). Os tempos e as contagens da revisão corretiva final no PC 1 estão abaixo e os supersedem.
- Registro histórico: a primeira tentativa completa no PC 1 ficou sem progresso visível após os casos iniciais e foi interrompida para identificar a etapa ativa. Não foi contada como suíte aprovada. A investigação posterior distinguiu o teste 17, que atingia o timeout durante as matrizes obrigatórias, do cascade lento de `DELETE FROM accounts` no `afterEach` quando já havia carreiras do catálogo oficial.
- Resultado final da revisão corretiva PC 1, com Node 26.14.0/npm 11.21.3 e PostgreSQL 18.6: a preparação oficial em banco novo executava a junção de 78.405 ocorrências antes do autoanalyze; `INSERT INTO catalog_world_player_base ... SELECT ... FROM catalog_players JOIN identity_occurrence_assignments` ficou ativa por 729 s, sem espera ou bloqueador. O setup agora analisa explicitamente as duas tabelas antes da preparação; o mesmo preparo terminou em 12,704 s no banco novo e 0,220 s no reutilizado. `npm run test:e2e` passou em Chromium, API e PostgreSQL reais: 17/17 sem pulos em banco novo (6,9 min) e 17/17 sem pulos em banco reutilizado (5,1 min). TASK-019 levou 151,0 s e 140,9 s, respectivamente; os tempos de todos os cenários estão em `e2e-runs.json`. A limpeza terminal protegida deixou `gestor_futebol_test` com 0 contas, 0 saves, 0 catálogos completos e nenhuma sessão; `gestor_futebol_dev` manteve o catálogo SHA oficial, contagens e 0 contas/0 saves. Ver detalhes e snapshots em [TASK-019.1](../../entregas/TASK-019.1.md).
- As trocas de jogadores agora são por dois cliques: campo↔campo, campo↔banco e banco↔banco; não há setas para ordenar ou trocar. O movimento de posição continua separado e ajusta coordenadas dentro do setor; a função pode mudar sem alterar coordenadas. No banco de teste, a resposta perdida após commit foi tentada novamente com a mesma chave: um recibo, um evento e a revisão permaneceu 4. As duas abas mostram formação e titular divergentes antes da recusa da gravação obsoleta.
- QA-15–19, QA-21–23, QA-35 e QA-36–42 (16 achados) continuam documentados e pendentes nos lotes responsáveis; QA-24–29 foram corrigidos nesta revisão de TASK-020.
- Em todas as tasks seguintes, aplicar o protocolo permanente [versionado](../../decisoes/2026-12-13-protocolo-qa-por-task-e-60-temporadas.md). A TASK-075 exige ao menos 15 carreiras independentes em 15 países, quatro temporadas completas por clube e início da quinta, reconciliando as 60 temporadas-clube.

**Implementação e evidências publicadas em `origin/homologação`:** `0d648cf2e46c2412486fe64fc1564a429b017ae0`.
- A homologação TASK-075 exige 15 carreiras independentes, 15 países, quatro temporadas completas por clube e início da quinta, com conciliação esportiva, financeira, datas e títulos em cada carreira.

## Revisão corretiva da TASK-020 no PC 1 — 14/12/2026

- QA-24–29 foram reproduzidos antes da alteração e corrigidos; os resultados pré/pós estão em `docs/entregas/evidencias/TASK-020/qa-baseline.json` e `qa-postfix.json`. Também foi validada a integridade nos dois sentidos entre movimento, evento e recibo; cabeçalho e partidas órfãos agora impedem a recuperação.
- A primeira execução E2E com a checagem de finanças falhou no cenário 7: a rota financeira respondia 404 porque o harness `auth-e2e-server.ts` não injetava `financeApplication`; o GET do save respondia 200 e a rota de paginação inválida também 404. O grupo serial pulava as dez cenas restantes. Corrigido o argumento de composição no harness; não houve alteração na API de produção.
- A duração longa foi identificada na cena 17, `lineupEditorScenario`: duas matrizes de 24 formações, em 1440×900 e 844×390, cobrindo a fixture de 50 jogadores e o elenco oficial de 22. Foram 1.056 alvos centrais. O cenário levou 328,5 s no banco recém-preparado e 446,9 s no reutilizado; o log mostra progresso por etapa e a conclusão. A importação/preparo oficial do cenário 15 durou 84,6 s em banco novo e 10,7 s em reutilizado. Não foi um lock/consulta pendente: a suíte terminou com código 0 nos dois ciclos.
- `npm run test:e2e`: 17/17, zero pulados, em banco novo (10,3 min) e reutilizado (11,3 min). Vitest: 26 arquivos/108 testes; lint, typecheck, arquitetura e builds passaram. Ver relatório e logs integrais em `docs/entregas/TASK-020.md` e `docs/entregas/evidencias/TASK-020/`.
- Após os testes, somente `gestor_futebol_test` foi limpo pelo reset protegido e ficou com zero contas, saves, sessões e catálogos completos, com as 22 migrations reaplicadas. `gestor_futebol_dev` manteve o SHA oficial, contagens do catálogo e zero contas/saves locais; `.env` permaneceu inalterado. TASK-020 está `PRONTA_PARA_REVISAO`, aceite em aberto; TASK-021 não iniciada.

## TASK-021 — Obrigações, vencimentos e inadimplência · PC 1 · 14/12/2026

- Inventário: a central abre pelo menu e mostra apenas um resumo financeiro; ainda não existe interface de agenda/pagamento de obrigações. Essa tela permanece FUTURA na TASK-023. Nesta task, a agenda e a escolha explícita de categoria foram verificadas pela API real a partir de Chromium com sessão ativa, mais integração PostgreSQL; não apresento a captura da central como se fosse uma tela de obrigações.
- QA funcional com API e PostgreSQL 18.6 em `gestor_futebol_test`: D02 caixa 100 pagou Ana 60, parou em Bruno 50 e preservou Bruno/Carlos e a categoria seguinte, caixa 40; caixa exato 110 liquidou Ana/Bruno e deixou 0; caixa 109 liquidou apenas Ana e manteve 49, sem rateio. Cobertos 0/1 centavo, homônimos por ID estável, parcelas de mesmo valor, máximo bigint futuro, vencimento pela data mundial, recebível sem antecipação, atraso, recuperação v1/v2, isolamento, retry, corrida de worker e rollback entre pernas do ledger. Detalhes e contagens em `docs/entregas/evidencias/TASK-021/qa-functional.json`.
- Browser/HTTP: sessão real consultou agenda (200), consultou página inválida (400), pediu pagamento sem saldo suficiente (200, sem débito), repetiu a mesma chave (200, marcado como replay) e reconciliou saldo de 100 centavos sem lançamentos. Evidência: `finance-browser.json`; capturas da central atual em 1440×900 e 844×390.
- Regressão: `npm run test:e2e` completou 17/17 no Chromium em banco novo e 17/17 em banco reutilizado, sem cenários pulados; o E2E antigo cobre os fluxos de jogo existentes e não representa uma interface de obrigações, que ainda não existe. Vitest posterior passou em 27 arquivos/113 testes. A trilha integral está nos três arquivos `e2e-*.ndjson` e `vitest-postgres.ndjson`.
- QA-46 foi reproduzido com worker e PostgreSQL reais: a verificação `validate_save_finance_transaction` avaliava a perna positiva como se também fosse débito (e a negativa como crédito), rejeitando uma liquidação interclubes íntegra e revertendo a transação inteira. A migração incremental `0024_validate_interclub_obligations.sql` restringe cada validação ao sinal de sua perna; o teste de pagamento e recebimento entre dois clubes passou, conferindo os dois lançamentos simétricos, saldo e reprocessamento sem duplicação. Um primeiro teste de limite também alocou por engano slot já usado por outro cenário na conta descartável; era isolamento da fixture do teste, ajustado para slot próprio e repetido com sucesso.
- Os achados QA-15–19, QA-21–23, QA-35 e QA-36–42 (16 no total) continuam pendentes nos respectivos lotes. QA-24–29 permanecem corrigidos; nenhum deles foi reaberto.
- Baseline e estado final dos bancos, owners, markers, migrações, hashes e contagens estão em `qa-baseline.json` e `database-final.json`. O desenvolvimento reteve o SHA do catálogo oficial, 96 países, 200 divisões, 3.326 clubes, 78.405 ocorrências e zero contas/saves; o banco de teste terminou preparado com fixture pequena, zero contas/saves e zero obrigações/alertas. O hash do `.env` não mudou e `.env` permaneceu ignorado pelo Git.
