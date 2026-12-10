# TASK-001 — Preparação do projeto novo e instalação do contexto

**Estado técnico:** PRONTA_PARA_REVISAO  
**Aprovação do usuário:** não registrada  
**Projeto:** `C:\Users\Suporte4\FUTEBAS`  
**Data:** 7 de dezembro de 2026

## Resultado

O contexto e os insumos foram organizados na pasta do projeto. A execução ficou restrita à TASK-001; nenhuma funcionalidade, arquitetura ou estrutura executável foi implementada. TASK-002, TASK-003, DAT e CON não foram iniciadas.

## Inventário dos insumos

Pacote de origem: `C:\Users\Suporte4\Documents\Nova pasta (3)\FUTEBAS_Arquivos_Para_Codex.zip`. Foram extraídos 19 arquivos, totalizando 155838356 bytes, preservando a estrutura e sem conflitos de destino. O arquivo ZIP permanece no local de origem. O manifesto externo e a cópia extraída têm o mesmo SHA-256; o próprio manifesto não lista seu hash.

Arquivos principais organizados:

- `docs/futebas/FUTEBAS_Tarefas.md` — documento único com protocolo, decisões, contexto e fichas das TASK, DAT e CON.
- `docs/futebas/referencias/Jogo_Futebol_Escopo_Oficial.md` e `docs/futebas/referencias/LEIA_ME_DADOS.md` — escopo e explicação dos dados.
- `docs/futebas/controle/STATUS.md`, `docs/futebas/controle/tasks.json` e `docs/futebas/controle/MODELO_ENTREGA.md` — controle e modelo de entrega.
- `data/source/` — base enriquecida, auditoria, parâmetros e lista CSV dos livres.
- `upload/futebas_paises_unificados.json` — origem preservada.
- `work_enrichment/` — scripts e referência entregues, não executados.
- `AGENTS_FUTEBAS.md`, `LEIA_PRIMEIRO.md`, `PROMPT_TASK_001.txt` e `MANIFESTO_SHA256.json` — materiais recebidos.

### Tamanhos e hashes SHA-256 conferidos antes das alterações de status

| Caminho relativo | Bytes | SHA-256 |
|---|---:|---|
| `docs/futebas/FUTEBAS_Tarefas.md` | 817797 | `32ada70f7b4e4888b41772e91a520c7811fb60058f15f22df7ca86b1e647d9a6` |
| `docs/futebas/referencias/Jogo_Futebol_Escopo_Oficial.md` | 89938 | `c3c95b45e7f64cf15c161c66a2193bb044226e6e44cbdddaa9f99b4468da0682` |
| `docs/futebas/referencias/LEIA_ME_DADOS.md` | 11539 | `41a406d64063c6333f62fa46a7b24fea15000eb65806d1e0adc486f8d5208df7` |
| `docs/futebas/controle/STATUS.md` | 7282 | `de660b0aa953ae11a5183247f873326f0dc54ebcbdb9d608faf68bdeaf8a729e` |
| `docs/futebas/controle/tasks.json` | 123299 | `08b1e10c561425ce6c3637cb282c67d067e3ddce24bc9bf046b687bccfa4ea53` |
| `docs/futebas/controle/MODELO_ENTREGA.md` | 1029 | `ef22d43b85561b25113c440273bc3106ec013301fa1b1bfb30d84e06fa05c399` |
| `AGENTS_FUTEBAS.md` | 3258 | `4e265488bdfb0054fe1becfe0f8abe25a840d5ba0468e9f497c0e72d1c79cc70` |
| `PROMPT_TASK_001.txt` | 3434 | `7d6afcba23c8a85e5475c04c993639439f65fed9e66252d666539861e488f8a2` |
| `LEIA_PRIMEIRO.md` | 1022 | `dd161bf3733bceb48a9c390a37d0155b985816afa9a9ded5e51a2d353ff084f2` |
| `upload/futebas_paises_unificados.json` | 3716900 | `1c78e1b3ca46fcb94a175394139b8bbc16d4e8f1b8f967536df7f27a8beb69d7` |
| `data/source/futebas_base_completa.json` | 138202431 | `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987` |
| `data/source/futebas_auditoria_enriquecimento.json` | 1795537 | `59f12dc735aed417f3355ff82d546fafe5df6c0d8bb7920f91f7d2e158a0fa41` |
| `data/source/futebas_parametros_preparacao.json` | 15270 | `6e670f86947612d9cf5f0bc75b37568696c936d60fdc22cfcd354ca4d64b544b` |
| `data/source/futebas_jogadores_livres.csv` | 14532 | `8ed25b9d4807b68c9facb95d0893962750ce631fa7bbd0313665df7862e45e8a` |
| `work_enrichment/preparar_base.py` | 47452 | `63f29f8acdda8e2219edde0f48d76c7ee7821775854ce4061330ef5c69a4b5b3` |
| `work_enrichment/match_reference.py` | 4844 | `11c5358c77bc2be83941cf9d25c02b41cd45ae50ec38efe1f831f7f28c2446d9` |
| `work_enrichment/validar_entrega.py` | 2782 | `004ca3c47db773a59f201157cf6c8d7f3c93de8c351fa66717c8a00b69b1043f` |
| `work_enrichment/fc26_reference.csv` | 10978051 | `cb46c2a57eff44f3c7e098a8a7e807113d0524fee3c1737c39262dcfd4e9824d` |
| `MANIFESTO_SHA256.json` | 1959 | `c3fde35b5dd0092ba55ebdd7d1e6faf770a2fdb91c691868f1e0f2829819ecf5` |

## Arquivos criados ou atualizados

- Criado `AGENTS.md` a partir de `AGENTS_FUTEBAS.md`, preservando o conteúdo original e explicitando uma task por execução, leitura de contexto e dependências, proibição de avanço automático, tratamento de mocks, ausência de aprovação em nome do usuário e entrega de evidências seguida de parada.
- Criado `README.md` com o propósito, documentos, dados e estado real do projeto, sem comandos de aplicação.
- Criado este relatório em `docs/entregas/TASK-001.md`.
- Atualizada somente TASK-001 para `PRONTA_PARA_REVISAO` em `docs/futebas/controle/STATUS.md` e `docs/futebas/controle/tasks.json`. Os campos de aceite continuam em branco; as outras 178 tasks permanecem `NAO_INICIADA`.
- Os JSONs da base, auditoria e parâmetros e demais insumos foram preservados sem alteração.

## Verificações e resultados

- Antes da extração, os 18 arquivos cobertos pelo manifesto conferiram com seus hashes SHA-256; nenhuma divergência. Os hashes dos três anexos de instrução e a cópia do manifesto dentro do ZIP também conferiram.
- A extração criou 19 arquivos e registrou zero conflitos ou sobrescritas. Após a extração, os 18 hashes do manifesto conferiram novamente.
- O JSON da base foi lido em modo somente leitura: formato `futebas-paises-enriquecidos-v2`, 96 países, 200 grupos/divisões, 3.326 clubes, 78.348 atletas vinculados e 57 livres (78.405 ocorrências no total). O arquivo original, a auditoria e os parâmetros estão nos caminhos listados acima.
- `tasks.json` foi validado como JSON: 179 itens no início, todos `NAO_INICIADA`. Após a atualização, somente TASK-001 está `PRONTA_PARA_REVISAO`; as outras 178 continuam `NAO_INICIADA`.
- Foram lidos o protocolo, contexto, decisões pendentes e ficha TASK-001 no documento único; o escopo oficial completo; o leia-me dos dados; e as instruções FUTEBAS. Não havia `AGENTS.md` na raiz do projeto nem nas pastas-pai.
- Git já estava configurado na raiz, branch `homologação`, sem remoto. Antes desta execução, o status do Git já listava 89 caminhos excluídos; isso foi mantido. Nenhum commit, remoto, PR ou deploy foi criado.
- Testes de aplicação não foram executados: ainda não há aplicação. Também não foram instaladas dependências nem executados scripts de preparação de dados.

## Limitações e pendências mantidas

Os atributos incluem estimativas; IDs de ocorrência e nomes repetidos não comprovam identidades únicas; e a pesquisa de formatos, participantes e calendários das competições permanece pendente conforme `LEIA_ME_DADOS.md` e o escopo oficial. Os dados-base não foram corrigidos ou regenerados. Essas limitações não foram tratadas como resolvidas.

A TASK-002 e as demais tasks seguem não iniciadas. A revisão e eventual aprovação pertencem ao usuário.

## Roteiro de conferência

1. Conferir `README.md` e `AGENTS.md` na raiz.
2. Abrir `docs/futebas/FUTEBAS_Tarefas.md`, os dois documentos em `docs/futebas/referencias/` e os controles em `docs/futebas/controle/`.
3. Comparar a tabela de hashes acima com `MANIFESTO_SHA256.json`; a tabela registra os valores de origem conferidos antes da atualização de status.
4. Conferir o formato e os totais diretamente em `data/source/futebas_base_completa.json` e validar que `upload/futebas_paises_unificados.json` foi mantido.
5. Verificar que apenas TASK-001 mudou de estado nos controles e que o campo de aceite permanece vazio.