# Reconciliação de identidades do catálogo

## Diretriz aprovada após a TASK-006

Em 09/12/2026, Lucas aprovou a TASK-006 e esclareceu que os 14.120 candidatos detectados não são duplicidades confirmadas. Nomes repetidos são comuns. Não fazer revisão manual em massa, não unir pessoas pelo nome e não usar a lista como bloqueio para outras tarefas. Os registros continuam sem decisão; nenhum candidato foi marcado como investigado ou resolvido por esta orientação. A ferramenta permanece disponível para casos concretos que surjam posteriormente. Evidência: [aceite e diretriz de Lucas](../decisoes/2026-12-09-aceite-task-006-e-diretriz-identidades.md).

## Identificadores e preservação

`occurrence_id` é o ID de cada registro recebido no JSON. `person_id` é uma projeção de identidade por versão do catálogo. Cada ocorrência começa com um `person_id` exclusivo; apenas decisões persistidas `same_person` podem colocá-las sob a mesma identidade. Os IDs de ocorrência, nomes, atributos, vínculos e o arquivo JSON não são editados pela reconciliação.

A persistência está nas tabelas `identity_occurrence_assignments`, `identity_candidate_pairs`, `identity_decisions` e `identity_assignment_history`, todas vinculadas ao SHA-256 do catálogo. Decisões são append-only no fluxo da aplicação: correções criam uma nova revisão que aponta para a anterior. O reprocessamento do mesmo par não duplica ocorrências nem candidatos.

## Geração e interpretação de candidatos

A geração agrupa nomes após normalizar Unicode, acentos, caixa, pontuação e espaços, depois cria pares de ocorrência dentro de cada grupo. Também usa os 2.264 grupos de `referencias_repetidas` da auditoria existente para levantar pares com referência FC26 reutilizada, inclusive quando os nomes diferem. Essa referência pode estar errada ou ser compartilhada: é apenas outro motivo para revisão. O filtro de país ou clube mantém um candidato se uma das ocorrências corresponder ao filtro. Isso também permite enxergar a ocorrência comparada fora do país/clube filtrado.

O caso mostra os dois registros, vínculo original, origem declarada, data de nascimento, medidas, posições e sinais auxiliares como país/clube/data iguais ou referências compartilhadas. Esses campos são contexto de revisão, não confirmação. As origens da base indicam biografias e posições estimadas; nome, atributo estimado, posição e idade aproximada não podem ser marcados como evidência conclusiva. Referências externas reutilizadas também não são tratadas como prova por si só.

## Comandos

Os scripts conectam ao `gestor_futebol_dev` com `futebas_migrator`, verificam a identidade do banco e aplicam migrations pendentes. A aplicação continua lendo por `futebas_app`. O `.env` é carregado da raiz.

Gerar todos os candidatos do catálogo ativo; filtros podem limitar quais pares entram na fila:

~~~powershell
npm run identity:scan
npm run identity:scan -- --country <country-id>
npm run identity:scan -- --club <club-id>
~~~

Listar páginas e filtrar candidatos já gerados:

~~~powershell
npm run identity:candidates -- --status undecided --page 1 --page-size 25
npm run identity:candidates -- --country <country-id> --status undecided --page 1 --page-size 25
npm run identity:candidates -- --club <club-id> --status undecided --page 1 --page-size 25
~~~

`--status` aceita `undecided`, `same_person`, `different_people`, `incorrect_reference` e `pending_evidence`. `undecided` inclui pares ainda sem decisão ou marcados aguardando evidência.

Consultar um caso, consultar a identidade atual de uma ocorrência e ver o histórico de decisões:

~~~powershell
npm run identity:case -- --candidate <candidate-id>
npm run identity:result -- <occurrence-id>
npm run identity:history -- --candidate <candidate-id>
~~~

Registrar ou corrigir uma decisão usa um arquivo JSON. Exemplo de decisão de homônimos diferentes:

~~~powershell
@'
{
  "candidateId": "<candidate-id>",
  "decision": "different_people",
  "justification": "Registros primários identificam pessoas diferentes.",
  "evidence": [
    {
      "category": "identity_record",
      "source": "cadastro oficial consultado pelo revisor",
      "reference": "registro/123 e registro/456",
      "description": "Os documentos identificam duas pessoas distintas.",
      "conclusive": true
    }
  ]
}
'@ | Set-Content -Encoding utf8 .\decisao-identidade.json
npm run identity:decide -- --file .\decisao-identidade.json
~~~

Os tipos são `same_person`, `different_people`, `incorrect_reference` e `pending_evidence`. `same_person`, `different_people` e `incorrect_reference` exigem evidência conclusiva documentada. Se não houver, use `pending_evidence` com a justificativa e o que falta. `conclusive` não pode ser aplicado a evidência de nome, atributo estimado, posição ou idade aproximada.

Ao reconciliar ocorrências com clubes de origem diferentes, inclua `validLinkOccurrenceId` (uma ocorrência de cujo vínculo se tem evidência) e `linkReference` (por exemplo, a referência temporal do elenco-base v2). O comando falha sem essa escolha. A decisão guarda também o clube que constava na ocorrência escolhida. Essa escolha aparece na projeção e no histórico; não reescreve `catalog_players` nem libera jogadores. Em `incorrect_reference`, `incorrectOccurrenceId` identifica o registro cujo vínculo foi considerado incorreto e `linkReference` informa a referência examinada.

O `person_id` consultado agrupa ocorrências reconciliadas e o resultado mantém cada `occurrence_id`, `sourceLink`, decisões e escolhas de vínculo. As consultas existentes de busca de jogadores e perfil de clube também retornam `occurrenceId` e `personId`; enquanto uma versão ainda não tiver sido varrida, `personId` pode ser nulo.

## Resultado da varredura inicial

Versão `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`, em `gestor_futebol_dev`:

- 78.405 ocorrências receberam identidade inicial exclusiva.
- A detecção gerou 14.120 pares candidatos: 7.257 grupos de nome normalizado e 3.700 pares com referência FC26 reutilizada (alguns também coincidem por nome).
- A auditoria anterior lista 7.255 grupos de possíveis homônimos; a normalização da ferramenta gerou dois grupos a mais. Essa diferença de canonicalização fica registrada para revisão e não indica perda ou mudança nas 78.405 ocorrências.
- Nenhuma identidade foi unida nem ocorrência classificada como homônimo automaticamente.
- A segunda varredura após incorporar as referências da auditoria inicializou zero identidades novas e atualizou os mesmos pares sem duplicar linhas.
- Nenhuma decisão foi aplicada no banco de desenvolvimento durante a varredura. Os pares continuam armazenados como candidatos sem decisão, não como duplicidades confirmadas nem como uma fila para revisão manual em massa. A orientação aprovada não alterou esses estados.

Os testes de integração usam exclusivamente `gestor_futebol_test` e fixtures temporárias identificadas. Não executam decisões sobre o catálogo de desenvolvimento.
