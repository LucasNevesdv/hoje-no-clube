# Agentes especializados do Codex no FUTEBAS

## Configuração

O projeto define quatro papéis em `.codex/agents/` e limita a três subagentes abertos por sessão em `.codex/config.toml`. O modelo e o nível de raciocínio são herdados do agente principal. O Codex principal continua responsável por escolher o trabalho autorizado, coordenar os resultados e entregar o relatório. A configuração foi conferida com `codex-cli 0.178.0-alpha.5`, o executável incluído na extensão Codex do VS Code deste PC.

| Agente | Uso | Edições |
| --- | --- | --- |
| `engenheiro_software` | Plano, arquitetura, contratos, persistência, desempenho e riscos. | Leitura, salvo delegação explícita. |
| `desenvolvedor` | Implementação mínima da task autorizada e testes úteis. | Responsável pelo código de produto. |
| `revisor` | Revisão independente do diff, regras, segurança e lacunas de testes. | Leitura. |
| `qa_tester` | Exploração por navegador, API e PostgreSQL, reprodução e evidências. | Testes e evidências autorizados; escrita de dados só em `gestor_futebol_test`. |

## Fluxo de uso

1. O coordenador lê `AGENTS.md`, `STATUS.md`, a ficha da task e as decisões aplicáveis. Só delega a task expressamente autorizada.
2. Quando a abordagem precisa de análise, pede ao `engenheiro_software` um plano com riscos e provas esperadas.
3. O `desenvolvedor` implementa sozinho as alterações de código de produto dentro do escopo recebido.
4. O `revisor` procura falhas no patch independentemente. O `qa_tester` inventaria e exercita os fluxos reais, buscando defeitos além dos testes existentes.
5. Achados comprovados voltam ao `desenvolvedor`; revisor e QA verificam a correção. O coordenador consolida evidências e deixa o aceite de Lucas em aberto.

Convocar somente os papéis necessários. Não executar suítes pesadas simultâneas contra o mesmo PostgreSQL. Para delegar, peça ao Codex explicitamente o nome do agente e uma investigação delimitada; no CLI, `/subagents` permite inspecionar as threads. No VS Code, o painel de agentes em segundo plano mostra a atividade quando disponível. Reiniciar a conversa ou recarregar a janela permite que uma sessão já aberta receba a configuração nova.

Os arquivos de papel orientam comportamento; **não criam sandboxes separados**. Os subagentes herdam as permissões e os servidores MCP da sessão principal. Portanto, o coordenador deve manter o acesso apropriado à task, indicar o banco de teste em trabalhos com escrita e revisar os resultados antes de publicar.

## Validação desta configuração

- `codex exec --strict-config` carregou a configuração do projeto sem erro de sintaxe.
- O esquema da ferramenta `spawn_agent` apresentou os quatro papéis personalizados: `engenheiro_software`, `desenvolvedor`, `revisor` e `qa_tester`.
- Uma sessão CLI normal, em sandbox somente leitura, chamou `spawn_agent` com `agent_type = "engenheiro_software"`, recebeu o evento de conclusão do subagente e retornou duas regras da seção 2 de `docs/adr/0001-arquitetura-e-contratos.md`, com referências às linhas 48–49. Nenhum arquivo ou banco foi alterado.
- Uma tentativa anterior com `codex exec --ephemeral` falhou ao carregar o contexto da thread filha (`no rollout found for thread id`). Ela não conta como delegação validada; a repetição em sessão normal acima concluiu.
- A mesma instalação do Codex é usada pela extensão do VS Code, mas o painel visual da extensão não foi testado nesta execução. A capacidade de invocar os outros três papéis também foi verificada pelo esquema, sem executar tarefas de produto com eles.

Esta configuração não inicia TASK-021 ou TASK-022, não modifica regras do jogo e não registra aceite em nome de Lucas.
