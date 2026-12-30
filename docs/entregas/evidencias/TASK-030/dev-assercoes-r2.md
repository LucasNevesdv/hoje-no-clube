# TASK-030 — correções após revisão de a7b4b20

Base de produto: `a7b4b2021c558b4af1ed81f29b377d7e566b55b0`. O editor não fez commit nem push. A candidata foi sobreposta em `C:/w/t030-candidate`, sem `.env`, e executada somente após `Confirm-Targets` do contexto privado QA55476.

## Falhas mantidas e justificativas

A primeira rodada das três integrações terminou com **38 aprovados e 5 falhos**. As cinco falhas foram estas; nenhuma foi pulada:

| Casos | Antes | Correção e prova posterior |
|---|---|---|
| Lote, snapshot_v1 | Esperava 13 consultas, mediu 19 | A verificação autoritativa de contrato passou a reutilizar seis consultas do leitor de mundo em lote. O teste agora exige exatamente 19, compara um jogo com 128 sob rollback e verifica ausência da consulta de edições quando não há suspensão pendente. |
| Lote, catalog_base_v2 | Esperava 13, mediu 20 | O leitor preparado usa uma consulta adicional para as atribuições contratuais iniciais. A mesma prova exige exatamente 20 e igualdade entre um jogo e 128. Não foi admitida consulta por partida, clube ou pessoa. |
| C18, ambos modelos | Elemento inválido produzia `discipline_state_invalid`, enquanto lista inválida produzia `player_effects_legacy_discipline_invalid` | A fronteira de leitura normaliza ambos para o segundo diagnóstico. A tática retorna `eligibility_unknown`, mantém o JSON inválido observável e não inclui o atleta no input congelado. |
| DTO, catalog_base_v2 | O objeto esperado omitia `moral:70` | A fusão parcial deve preservar a moral fornecida pelo catálogo de QA. O teste afirma explicitamente 70 neste modelo, os campos de saúde derivados, o contexto de edição ativo, a igualdade do JSON persistido antes/depois, a revisão imutável e zero linhas de saúde criadas pela leitura. |

A asserção unitária antiga, sem contexto de edição, esperava uma suspensão confirmada. O contrato corrigido retorna `discipline_edition_unknown`; foram acrescentados controles separados para edição ativa e encerrada, sem excluir o caso antigo.

## Defeitos corrigidos

- Codec agregado aceitava cartão `blue`. Agora valida score/decisão, soma de autores, enums, lados, IDs, relógio, sequência, segundo amarelo, exposição e correspondência entre lesão e efeito físico. Com input congelado também confere identidade e perfil; sem ele não reconstrói horários de gols nem causas de falta ausentes do agregado.
- Troca injetada após retirada natural causava `TypeError`. A reprodução exata do Sol e fronteiras de goleiro/segundo amarelo agora produzem `match_change_stale`, com contexto de tentativa e confronto, em ambos os modos.
- A combinação de duas retiradas injetadas, duas naturais e uma nova instrução aos 90 podia terminar com seis jogadores. A primeira fronteira da família declarada `task030/minimum-after-injection/{0..255}` foi o índice16, seed `8f77b089dd08549ab74513c64cf3a225` (17 tentativas, nenhum diagnóstico anterior); antes retornava4×0. A V4 agora emite o mesmo diagnóstico de mínimo ausente após a instrução, sem placar final, nos dois modos. Não se alteraram sorteios ou limites das versões antigas.
- Um retry sob nova chave não registrava essa chave. O alias agora recebe recibo na mesma transação, sem alterar origem, revisão ou efeitos; outra carga sob a chave é rejeitada. Concorrência, rollback e cópia de recuperação foram testados.
- Vínculo expirado podia consumir suspensão. Builder e store usam o mesmo resolvedor de vigência da escalação. Vínculo expirado preserva a pena; data desconhecida produz diagnóstico; lesionado com vínculo ativo continua cumprindo a suspensão pertinente.
- Edição encerrada podia impedir a escalação base. A leitura usa a janela oficial da edição e compromissos pendentes, sem ano global ou zeramento de histórico. Adiamento, fase pendente e conflito impedem declarar encerramento.

## Resultados da revalidação

- **47/47 integrações**, sem falhas ou pulos: `player-consequences.integration.test.ts`, `tactics.integration.test.ts`, `match-simulation-qa.integration.test.ts`, em QA55476, 13:15 de 30/12/2026.
- **34/34 unitários focados**, incluindo codec agregado, retiradas físicas, contexto de edição, táticas e consequências, às 13:16.
- Lint focal, typecheck e verificação de arquitetura passaram.
- Replay independente V1/V2/V3: **192/192**, mantendo `outputsSha256=885815ea59c7bafed52de0650121a4d82386e33ffd3380571834a9741bf1d6f2`.
- Comparação contra o V4 anterior às otimizações: **1.000/1.000**, com eventos e fatos comuns preservados.

Não são resultados desta nota: desempenho de clique com persistência mundial, revisão final do Sol, CI do próximo SHA ou aceite de Lucas. As consultas contratuais adicionais precisam entrar na medição C20; não foram escondidas da contagem.

## Texto de disponibilidade na UI

A extensão mínima autorizada alterou somente `lineup-draft.ts` e `tactics-field.tsx`: motivos `health_*` e `discipline_*` têm mensagens em português e o fallback é “Disponibilidade não confirmada”. Nenhuma regra autoritativa foi criada no cliente. Os testes focais renderizam o componente real e rejeitam “Sem vínculo ativo” e “Atleta transferido” para estes estados desconhecidos.

Na primeira execução, os dez casos de renderização falharam porque o ambiente Node não tinha `window`. O teste passou a fornecer somente as dimensões de viewport necessárias à renderização; não se alterou produto para contornar isso. A repetição passou **18/18 casos** (10 rótulos e 8 testes anteriores do editor). A prova em Chromium, desktop e paisagem, pertence ao QA e ainda não é contabilizada nesta nota.

## Fechamento com reporters em arquivo

A rodada de 34 unitários acima foi preservada. Após acrescentar a regressão do mínimo combinado, o grupo final passou **35/35**, sem falhas ou pulos. Para fechar a lacuna dos logs anteriores, repetiram-se somente os mesmos grupos aprovados usando o reporter JSON:

- [47 integrações](dev-r2-logs/integration-47.json), QA55476, candidato sem `.env` e identidade verificada.
- [35 unitários backend](dev-r2-logs/unit-backend-35.json).
- [18 unitários frontend](dev-r2-logs/unit-frontend-18.json).
- [Lint focal](dev-r2-logs/lint.txt), [typecheck](dev-r2-logs/typecheck.txt), [arquitetura](dev-r2-logs/architecture.txt), todos com exit code0.

Os reporters finais foram executados sobre os arquivos congelados para a candidata corretiva; sua repetição foi solicitada para evidência auditável, não para substituir as falhas anteriormente registradas. Eles não são uma medição de latência.
