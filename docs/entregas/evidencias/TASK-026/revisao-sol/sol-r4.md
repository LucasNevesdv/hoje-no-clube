# Revisão independente GPT-6.2 Sol — TASK-026 R4

**Parecer de código** — sem bloqueio identificado. O coordenador solicitou o modelo `gpt-6.2-sol` ao iniciar a nova sessão do papel `revisor`, em contexto independente e com checkout limpo.

- **Base** `81e31c30512f58e7decc53bf889424b2c3f951e8`.
- **Candidata** `4500e726691374be3a983007cd0a01c9b64acad3`, confirmada em `origin/homologação` e no checkout isolado.
- **Escopo conferido** — `participants.ts`, `tie-resolution.ts`, três arquivos novos de teste e documentação de apoio.

## Provas adversariais

**R4-01.** Com ida D 4×2 E, volta E 3×1 D e prorrogação E 0×2 D, a base definiu D como campeão. A candidata devolveu `CUP_AWAY_GOALS_STAGE_PENDING`, preservou partidas, eventos e campeão e aceitou a mesma chave para um agregado inequívoco. A política anterior à prorrogação recusou o período extra e classificou E após retry sem prorrogação. A política posterior classificou D. O replay legítimo retornou vazio.

A guarda passa por `tie-resolution.ts:163`, antes da gravação do recibo em `cup-engine.ts:396`. Na composição, a tentativa roda em uma instância local antes de gravar a fase em `competition-engine.ts:299`.

**R4-02.** Uma rota de três vagas, na ordem semifinalista, campeão e semifinalista, ficava pendente na base. A candidata resolveu os três clubes uma vez cada, em três ordens de fatos, com clubes homônimos e um fato de outra edição. Cinco variações com duplicidade, quantidade insuficiente ou excedente ficaram pendentes. A seleção por multiplicidade em `participants.ts:128` foi conferida contra `validate.ts:264` e a transição interna em `competition-engine.ts:392`.

## Verificações executadas pelo revisor

- `npm ci` no checkout de revisão.
- `node node_modules/vitest/vitest.mjs run cup league pre-entry-sport --no-color`. **122 testes em 12 arquivos, zero pulos.**
- `node --import tsx --input-type=module` para as duas provas inline. O script importou a implementação da base em memória com `git show 81e31c3:<caminho>` e confrontou os dois comportamentos.
- `git diff --check 81e31c3 HEAD`, `git status --short --branch`, `git rev-parse HEAD` e `git ls-remote origin refs/heads/homologação` conferidos.

O Vitest terminou com saída 0, em 2,47 s. A prova inline também saiu com código 0. Saída sanitizada da prova:

~~~text
R4-01 baseline aceita D; R4 preserva estado, reusa chave e confirma D/E/D sob controles
R4-02 baseline pendente; R4 aceita rota intercalada em três ordens e rejeita cinco variantes inválidas
(node:25120) ExperimentalWarning: stripTypeScriptTypes is an experimental feature and might change at any time
(Use `node --trace-warnings ...` to show where the warning was created)
~~~

Na hora do parecer, a CI geral #110 ainda rodava no SHA auditado. Depois, o coordenador conferiu a conclusão com sucesso, 443 testes Vitest aprovados, 18 E2E aprovados e três cenários opcionais da TASK-024 pulados. Os workflows especializados da TASK-024 foram dispensados por escopo. A revisão foi em memória, sem conexão ao PostgreSQL local ou intervenção em saves. [Actions #110](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/52309581421)
