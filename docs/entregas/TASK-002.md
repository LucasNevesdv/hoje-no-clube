# Entrega — TASK-002: Arquitetura e decisões de fronteira

**Estado técnico:** PRONTA_PARA_REVISAO. O aceite do usuário permanece vazio no controle. A TASK-003 não foi iniciada.

## Documentos produzidos

- docs/adr/0001-arquitetura-e-contratos.md — monólito modular, responsabilidades, dependências, stack, comandos/eventos, autorização e isolamento, dinheiro, datas, transações, idempotência, recuperação, catálogo e aleatoriedade.
- docs/decisoes/TASK-002-D01-D12.md — matriz e análise individual com origem, aprovado, pendências, recomendações, exemplos, alternativas e tasks dependentes.
- docs/entregas/TASK-002.md — este relatório.

## Decisões técnicas e justificativas

- Monólito modular mantém uma fonte transacional e limites internos sem introduzir consistência distribuída antes de haver necessidade.
- Domínio e aplicação dependem de portas/contratos; adaptadores HTTP e PostgreSQL dependem desses contratos. O diagrama não cria dependência do domínio para HTTP ou banco.
- A linha Node 26 LTS, TypeScript 6, React/Vite, Fastify e PostgreSQL 18 foi checada contra versões e requisitos publicados oficialmente em 2026-12-07. Links e referências estão na ADR. Não houve instalação.
- Centavos inteiros evitam imprecisão binária; bigint/string evita perda na fronteira JSON. Data civil do jogo é separada de instante UTC de auditoria.
- Comando idempotente, revisão de save e estado/evento/outbox no mesmo commit definem a recuperação de retries e falhas transitórias.
- Catálogo imutável separado do estado de cada save impede atualização silenciosa de carreiras. Sorteio novo e repetição técnica têm identificadores e efeitos distintos.

## Contexto conferido

- AGENTS.md: uma task por execução, contexto/dependências, não avançar automaticamente, não apresentar mock como funcionalidade, não marcar aceite e parar após entregar evidências.
- docs/futebas/referencias/Jogo_Futebol_Escopo_Oficial.md e docs/futebas/FUTEBAS_Tarefas.md: escopo, direção técnica, D01–D12 e ficha integral da TASK-002.
- docs/futebas/controle/STATUS.md e docs/futebas/controle/tasks.json: TASK-001 aprovada e TASK-002 dependente dela.
- docs/decisoes/2026-12-07-aceite-task-001.md: aceite registrado; estimativas aceitas como estimativas; homônimos não devem ser unidos/excluídos somente pelo nome; pesquisa de competições nas tarefas próprias.
- docs/futebas/referencias/FUTEBAS_Regulamentos_96_Paises.md: tratado como material com regras e pendências, não configuração integral validada. A quota 4/4 ficou restrita a ligas sem movimentação própria; formatos especiais e fronteira inferior foram separados como pendências.

## Verificações realizadas

- Conferência de presença e leitura dos documentos obrigatórios e do aceite da TASK-001.
- Consulta a documentação oficial de versões/requisitos de Node.js, TypeScript, React, Vite, Fastify, PostgreSQL, node-postgres, Vitest e Playwright; fontes e versões observadas constam na ADR.
- Revisão documental do diagrama de dependências e da rotulagem de propostas funcionais, que não são atribuídas ao usuário como aprovadas.
- Nenhum teste de aplicação foi executado: a entrega é documental e não há aplicação implementada. Nenhum teste artificial foi criado.
- Nenhum JSON de dados foi alterado, pacote instalado, funcionalidade implementada, ou API, banco, migration ou estrutura executável criada.

## Roteiro de revisão

1. Revisar as fronteiras e setas da ADR; confirmar que o domínio não depende de HTTP ou banco.
2. Revisar a tabela de stack e decidir se a linha de base deve orientar a TASK-003.
3. Conferir os contratos de comando/evento, autorização, isolamento, dinheiro, datas, transações, recuperação, catálogo e aleatoriedade.
4. Comparar em D01–D12 a origem de cada regra aprovada; aceitar, ajustar ou rejeitar individualmente as recomendações.
5. Registrar decisões funcionais antes das tasks afetadas. Silêncio não equivale a aprovação; esta entrega não altera estado de dependências nem inicia a TASK-003.
6. Registrar aceite/correção em decisão posterior, mantendo o aceite do usuário vazio até instrução explícita.

## Perguntas funcionais pendentes e impacto

| ID | Pergunta | Recomendação registrada | Tarefas afetadas |
|---|---|---|---|
| D01 | Segundo amarelo, reset e transição de edição? | Uma suspensão por expulsão; reset após cumprir; novo ciclo por edição salvo regra específica. | TASK-030, TASK-066 |
| D02 | Prioridade, rateio, saldo e consequência quando falta caixa? | Sem crédito implícito; folha antes de dívidas; rateio em centavos; saldo vencido sem sanção inventada. | TASK-021, TASK-022, TASK-059 |
| D03 | Estado inicial, seleção especial dos quatro e reposição abaixo da última divisão? | Snapshot pesquisado por save, sem inventar tabela; pesquisar formato; avaliar pool externo persistente. | TASK-012, TASK-027, TASK-063, TASK-066; DAT/CON |
| D04 | Quando salvar, como nomear/excluir e tratar inicialização/conflitos? | Persistir comando confirmado; ações explícitas e revisão por save. | TASK-011–014 |
| D05 | Como contar empréstimos, retornos e operações simultâneas? | Limitar pelo estado efetivo e impedir elenco acima de 50. | TASK-039, TASK-040 |
| D06 | Base/pagamento de cláusulas e bônus; transferência fora da janela? | Taxa principal recebida, proporcional a parcelas; acordo fora da janela só registra em abertura futura. | TASK-037–041 |
| D07 | O que ocorre sem comprador elegível? | Encerrar com motivo e sem mudar atleta, caixa ou limites. | TASK-042 |
| D08 | Quantidade, duração e rescisão de staff? | Uma vaga por função; duração e fórmula de rescisão ainda pendentes. | TASK-046; D02 |
| D09 | Quanto dura relatório/candidato? | Snapshot mensal; candidato acionável até relatório seguinte. | TASK-048 |
| D10 | Como dividir propriedade, uso e agenda de estádio? | Estádio separado do clube, com acordo de uso por data. | TASK-027, TASK-058 |
| D11 | Renovação, saída e default têm quais efeitos? | Sem renovação automática; obrigações permanecem; sem penalidade não contratada. | TASK-059, TASK-061; D02 |
| D12 | Quantas ofertas, quando repetir busca e como tratar escassez? | Até três elegíveis, mostrar menos quando houver menos; sem avanço automático do calendário. | TASK-063 |

Esta entrega foi inicialmente registrada como pronta para revisão. O registro histórico da revisão e do aceite de Lucas em 07/12/2026 está abaixo.

---

## Registro histórico — revisão e aceite de Lucas em 07/12/2026

O conteúdo de evidências original acima foi preservado. Na revisão subsequente, Lucas aprovou as decisões do anexo docs/decisoes/2026-12-07-decisoes-finais-revisao-task-002.md. Portanto, as recomendações originalmente não aprovadas não são mais o estado operativo quando conflitam com o anexo.

- Cópia integral do anexo conferida por SHA-256: 93378A4EE7E4C560D99209BB3DB69B8F08E1EDAE4FA3A733E6EB23263282A180.
- Documento operativo D01–D12 atualizado; cópia da análise inicial preservada em docs/decisoes/2026-12-07-task-002-propostas-iniciais.md.
- Escopo, planejamento e referências atualizados para distinguir regras aprovadas de pesquisa, calibração e implementação restantes.
- Critérios documentais da TASK-002 conferidos novamente; aceite de Lucas registrado em docs/decisoes/2026-12-07-aceite-task-002.md.
- Estado final da TASK-002: **APROVADA** em STATUS.md e tasks.json.
- O aceite desta task não é transferido à TASK-003.
