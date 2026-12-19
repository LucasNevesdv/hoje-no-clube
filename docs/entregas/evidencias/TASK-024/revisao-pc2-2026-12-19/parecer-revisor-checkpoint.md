# Parecer independente — checkpoint PC 2

Baseline `f891dcc0a41916b44bf2a59ce10847050281831f`, com patch local da revisão de 19/12/2026. Agente `revisor`, somente leitura, sem executar testes ou escrever em banco. Síntese versionada pelo coordenador a partir do retorno do agente.

**Gate da TASK-024: BLOQUEADO.** Nenhuma nova regressão de produto foi comprovada no patch examinado. Esse resultado não substitui as provas obrigatórias pendentes.

## Confirmado por leitura de código e evidências

- Migration 0030: lookup por PK global seguido da validação explícita de conta/save; restante da função financeira de 0023 preservado. A migration 0024 não redefine essa função. Sem alteração dos privilégios existentes.
- Consumidor de inicialização: seleção restrita aos tipos de evento, mantendo filtro por save, ordenação, transação e `FOR UPDATE OF o SKIP LOCKED`. As chaves preservam a identidade conta/save.
- Elenco preparado: candidatos do clube original mais entradas por override, seguidos do filtro efetivo. Transferidos e liberados continuam removidos do clube anterior. Ausência, `NULL`, salário zero e OVR zero permanecem distintos.
- Conflito financeiro 100/101: código estruturado chega a `diagnostic` nos dois ramos. Evidências do desenvolvedor e QA mostram data/revisão/obrigação preservadas e ausência de liquidação; lease expirado não reativa esse job. Falhas transitórias continuam recuperáveis.
- A premissa herdada de `projection_version=1` no ensaio oficial foi corrigida para a base vinculada ao save. O oráculo exige 88.326 obrigações/transações e contagens/valores das três categorias obtidos do catálogo bruto, além da conciliação. Esse ensaio atualizado ainda não foi executado.
- Comparação dos originais: identidade, contagens e digests das 41 tabelas de cada banco iguais antes/depois do incidente. Build e 171 unitários passaram, conforme execução do coordenador.

## Bloqueios

1. **PC2-024-PERF-01 — S1:** baseline anual interrompido em 540,776 s sem concluir o mês. Sem medição posterior concluída nem equivalente cruzado. Planos estimados não comprovam melhora percebida pelo jogador.
2. Integração completa, E2E completo, navegador com relatório terminal e prova oficial pelo fluxo normal pendentes. A interrupção por espaço não torna essas provas dispensáveis.

## Publicação e limites

Não foi identificado bloqueio para publicar um **checkpoint explicitamente incompleto, sem aceite**. Inspeção dos textos sinalizados não encontrou credenciais persistidas: SQL de autenticação é parametrizado, scripts usam valores de execução e as conexões QA não contêm senha. Cinco capturas inspecionadas exibem fixtures QA, sem credenciais ou carreira pessoal.

Não marcar TASK-024 pronta nem registrar seu aceite condicional neste estado. TASK-025 e TASK-026 não iniciadas. Revisão não equivale a teste executado pelo revisor.

### Aditivo do coordenador — evidência posterior à revisão

Depois do parecer, os gates foram executados no QA5438: suíte completa 37/37 arquivos e 220/220 testes; E2E fresco 18/18 e reutilizado 18/18; lint, typecheck, arquitetura e build passaram. Os originais foram comparados novamente após a suíte. Em ambos os bancos, as 41 tabelas preexistentes mantêm as mesmas contagens e digests; após aplicar oficialmente as migrations 0025–0030, as 41 tabelas antigas seguem iguais e as cinco novas estão vazias. Evidências: `gate-full-vitest.log`, `gate-e2e-fresh.log`, `gate-e2e-reused.log`, `original-integrity-final-comparison.json` e `original-integrity-migration-comparison.json`.

As provas focadas `snapshot_v1` e rejeição de cópia adulterada foram delegadas ao QA após este parecer e ainda aguardam resultado. O bloqueio S1 de desempenho anual permanece independente e suficiente para manter o gate da TASK-024 aberto; este aditivo não registra aceite e não inicia a TASK-025.
