# ADR-0001 — Arquitetura e contratos de fronteira

- **Estado:** contratos técnicos registrados na TASK-002 e preservados. A organização física `backend/`/`frontend/` e a aplicação explícita de Clean Architecture foram aprovadas por Lucas nesta correção de 07/12/2026; isso não aprova nem implementa regras funcionais futuras.
- **Data:** 2026-12-07.
- **Escopo original (TASK-002):** orientar tarefas posteriores sem criar estrutura executável nem implementar módulos. A estrutura base correspondente foi entregue nas TASK-003/004.
- **Base:** escopo oficial, planejamento, aceite da TASK-001 e regulamentos complementares. Regras funcionais pendentes estão em docs/decisoes/TASK-002-D01-D12.md.

## 1. Monólito modular

O FUTEBAS começa como um monólito modular: uma aplicação e uma fonte transacional, com fronteiras internas explícitas. API e worker podem ser processos separados durante a execução, mas compartilham contratos e módulos de aplicação. Isso evita chamadas de rede e consistência distribuída antes de haver necessidade. Não é uma decisão de microserviços.

Cada módulo é dono das invariantes e escritas do seu contexto. Outros módulos usam contratos de aplicação ou reagem a eventos publicados; não escrevem diretamente nas tabelas internas de outro módulo. Regras ainda pendentes devem ser confirmadas ou adiadas na tarefa correspondente; recomendações deste documento não são requisitos aprovados.

| Módulo | Responsabilidade e propriedade principal |
|---|---|
| Identidade e saves | Identidade autenticada, autorização, ciclo de vida e revisão dos saves; limite por conta. |
| Catálogo | Validação, publicação e leitura de versões imutáveis de países, clubes, atletas e regulamentos validados. |
| Mundo e competições | Data do mundo, edições, calendários, classificação, acesso entre divisões e estado esportivo por save. |
| Elenco e contratos | Vínculos de atletas, inscrições, suspensões, contratos e propostas/transferências. |
| Partidas | Preparação e resolução de partidas, estado de aleatoriedade e eventos esportivos resultantes. |
| Finanças | Livro de lançamentos, saldos, compromissos, recebimentos, pagamentos e conciliação exata. |
| Operação do clube | Instalações, funcionários, base juvenil e uso de estádio, conforme regras validadas. |
| Política de IA | Escolhas dos clubes controlados pelo jogo; usa contratos do domínio e não contorna invariantes. |
| Consultas e relatórios | Projeções para leitura; não são fonte autoritativa de estado. |

Os nomes são limites conceituais; os módulos só ganham diretórios quando houver responsabilidade implementada. A organização física aprovada depois da TASK-003 está descrita na seção 12. Não criar pacotes vazios para antecipar módulos futuros.

## 2. Dependências

As setas representam dependência de código/contrato, não permissão para compartilhar estado mutável. O domínio é independente. A aplicação declara as portas necessárias e depende do domínio; adaptadores externos implementam as portas. A composição nos entrypoints instancia adaptadores e injeta a aplicação.

```mermaid
flowchart LR
  Web[Frontend] --> Http[Presentation HTTP]
  Http --> App[Application / casos de uso]
  Worker[Processo worker] --> App
  App --> Domain[Domain]
  App --> Ports[Portas da aplicação]
  Infrastructure[Adaptadores de infraestrutura] --> Ports
  Infrastructure --> PostgreSQL[(PostgreSQL)]
  Composition[Composition root] --> Http
  Composition --> App
  Composition --> Infrastructure
```

Restrições:

1. Domínio contém entidades, objetos de valor, erros de domínio e regras puras; pode ser importado sem ler ambiente, servidor, worker ou banco.
2. Application contém casos de uso e portas. Não importa Fastify, o driver SQL ou adaptadores concretos.
3. Repositórios e unidade de trabalho são interfaces da aplicação; a infraestrutura PostgreSQL as implementa.
4. Presentation traduz HTTP em chamadas da aplicação e resultados em respostas; controllers não executam SQL.
5. Entry points compõem dependências e injetam a aplicação em API e worker. O worker reutiliza os mesmos casos de uso.
6. Comunicação entre módulos passa por fachada/contrato ou evento publicado, sem importar repositórios concretos alheios.
7. Projeções de leitura podem ser reconstruídas e não decidem elegibilidade, caixa disponível ou resultado esportivo.

## 3. Stack de referência e compatibilidade

Versões consultadas em fontes oficiais em **2026-12-07** e então instaladas/fixadas nas TASK-003/004. O lockfile é a fonte das versões npm; o servidor PostgreSQL local verificado nesta correção é 18.6, dentro da linha principal 18 adotada.

| Camada | Referência | Compatibilidade e motivo |
|---|---|---|
| Runtime | Node.js 26.14.0 LTS | Linha LTS atual; suporte previsto até abril de 2029. |
| Linguagem | TypeScript 6.0.3 | Versão estável compatível com as ferramentas selecionadas. A instalação pelo lockfile, checagem de tipos e builds foram verificadas nas TASK-003/004; alteração da versão exige revisão técnica própria. |
| Web | React 19.3.0 e Vite 8.4 | Versões estáveis consultadas; Vite 8.4 requer Node >=20.19 ou >=22.12, compatível com Node 26. |
| API | Fastify 5.12.8 | Fastify 5 suporta Node 20 ou superior. |
| Persistência | PostgreSQL 18.x e pg 8.23.1 | PostgreSQL 18 é linha suportada; local verificado em 18.6. `pg` 8 suporta Node 26 e transações com uma conexão dedicada. |
| Verificações | Vitest 5.1 e Playwright 1.65 | Vitest requer Node >=22.12 e Vite compatível; Playwright lista Node 26 entre runtimes suportados. Ambos estão fixados no lockfile. |

Fontes oficiais:

- [Node.js — versões e suporte](https://nodejs.org/en/about/previous-releases) e [Node 26.14.0](https://nodejs.org/en/blog/release/v26.14.0).
- [TypeScript — versões publicadas](https://github.com/microsoft/TypeScript/releases) e [TypeScript 7.0](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/).
- [React — versões](https://react.dev/versions) e [React 19.3](https://react.dev/blog/2026/09/09/react-19-3).
- [Vite — lançamentos](https://vite.dev/releases) e [guia/requisitos](https://vite.dev/guide/).
- [Fastify — versão](https://fastify.dev/benchmarks/) e [migração para Fastify 5/requisitos](https://fastify.dev/docs/latest/Guides/Migration-Guide-V5/).
- [PostgreSQL — suporte](https://www.postgresql.org/support/versioning/), [node-postgres — pacote](https://github.com/brianc/node-postgres/blob/master/packages/pg/package.json) e [transações](https://node-postgres.com/features/transactions).
- [Vitest 5.1](https://vitest.dev/blog/vitest-5-1), [requisitos Vitest](https://vitest.dev/guide/) e [requisitos Playwright](https://playwright.dev/docs/intro).

As combinações foram instaladas e verificadas localmente com o lockfile na TASK-003/004. A seleção de versões não aprova dependências para funcionalidades futuras.

## 4. Contrato de comando

Um comando expressa uma intenção de mudança. O envelope conceitual inclui:

| Campo | Regra |
|---|---|
| commandId | Identificador único da tentativa lógica, atribuído no limite confiável. |
| accountId e saveId | Contexto autenticado e save alvo; accountId é derivado da sessão no servidor, nunca confiado ao corpo da requisição. |
| idempotencyKey | Identifica retries técnicos da mesma intenção e é único em conta + save. |
| expectedRevision | Revisão observada do save para recusar atualização baseada em estado obsoleto. |
| actor | Identidade e permissões verificadas pelo servidor. |
| requestedAt | Horário UTC de auditoria da solicitação. |
| effectiveGameDate | Data do mundo opcional quando o efeito é agendado. |
| schemaVersion e payload | Versão explícita do contrato e dados tipados da intenção. |

A aplicação autentica o ator, comprova que a conta possui o save, valida revisão e invariantes do domínio antes de aceitar o comando. Falhas de autorização, conflito de revisão, regra inválida e erro transitório são resultados distintos. A camada web não calcula efeitos autoritativos.

## 5. Contrato de evento

Evento descreve um fato já aceito. O envelope inclui eventId, eventType, schemaVersion, accountId, saveId, agregado e sequência/revisão, effectiveGameDate quando aplicável, recordedAt em UTC, correlationId, causationId e payload. recordedAt registra quando o sistema gravou; data de jogo registra quando o fato vale na carreira.

Eventos só são publicados depois de as invariantes passarem. Estado mutável, evento, saída pendente da outbox e recibo idempotente do comando são gravados atomicamente. Envio posterior pode ocorrer mais de uma vez; consumidores deduplicam por eventId. A outbox é entrega, não event sourcing integral: estado transacional segue como fonte autoritativa até decisão explícita posterior.

## 6. Autorização e isolamento conta/save

1. Autenticação identifica a conta; leitura e comando resolvem contexto no servidor.
2. Cada save exige verificação de propriedade; conhecer ou alterar saveId não concede acesso.
3. O limite de cinco saves por conta é validado atomicamente, inclusive sob pedidos simultâneos.
4. Toda linha mutável pertence a save_id; chaves e referências cruzadas usam account_id + save_id ou chave equivalente que permita verificar isolamento.
5. Consultas de estado sempre filtram pela conta e save autorizados. Catálogo compartilhado é leitura para saves.
6. O usuário de runtime do banco não é dono das tabelas nem superusuário. Row-Level Security do PostgreSQL pode ser defesa adicional, com políticas testadas e FORCE ROW LEVEL SECURITY quando aplicável; não substitui autorização de aplicação, pois donos/superusuários podem contorná-la.

### 6.1 Autenticação no servidor

A conta é identificada por login normalizado e credencial armazenada separadamente da tabela `accounts`. Senhas são derivadas com scrypt, salt aleatório por conta e comparação de digest em tempo constante; texto puro nunca é persistido. O comando local de criação usa o papel `futebas_migrator` somente em `gestor_futebol_dev` e solicita a senha em terminal oculto.

Após login válido, o servidor gera um token opaco aleatório de 256 bits. Somente o SHA-256 do token é persistido em `auth_sessions`; o valor original existe apenas no cookie `HttpOnly`, `SameSite=Strict`, com expiração. O atributo `Secure` acompanha requisições HTTPS e é omitido no HTTP local. Logout define `revoked_at` no servidor, tornando inválida a reutilização do cookie.

Login limita tentativas por hash de login normalizado e endereço cliente, sem persistir endereço ou login bruto na fila de limitação. Respostas para login inexistente e senha incorreta são idênticas. Toda rota mutável exige `Origin` igual à origem configurada em `AUTH_ALLOWED_ORIGIN`; cookies `SameSite=Strict` são uma camada adicional contra CSRF.

O contexto `accountId` é obtido exclusivamente da sessão carregada do banco. `requireSaveAccess` consulta a propriedade do save usando essa identidade e `saveId`; negações não revelam se um save alheio existe. Rotas futuras devem usar `requireSaveAccess`; sua variante de mutação também aplica a validação de origem. Login e logout usam a mesma validação de origem.

## 7. Dinheiro exato

Persistir dinheiro como centavos inteiros em BIGINT e usar bigint no domínio TypeScript. PostgreSQL NUMERIC também é exato, mas para a moeda com duas casas o centavo é a unidade indivisível. Não usar float, double precision ou number JavaScript como valor autoritativo. JSON não representa bigint: serializar centavos como string decimal e converter explicitamente na borda.

Valores de origem em reais são analisados como texto decimal e convertidos uma vez para centavos por regra de arredondamento explícita. Não reconverter saldo entre operações. Apresentação divide centavos por 100 sem alterar valor contabilizado. A futura importação deve registrar regra e divergências; esta tarefa não reescreve os JSONs.

## 8. Datas do jogo e horários de auditoria

Data do mundo (WorldDate) é data civil sem fuso, representada por DATE. Auditoria, recebimento HTTP e timestamps técnicos são instantes UTC (TIMESTAMPTZ). Lógica do mundo não usa relógio local, fuso do navegador ou horário de verão. Eventos no mesmo dia do jogo seguem ordem de negócio explícita, não timestamp acidental.

Calendários anuais e cruzados são dados da edição/carreira; data do jogo não muda por conversão de fuso. Regras abertas sobre partidas, janelas e transição continuam nas decisões funcionais e tarefas correspondentes.

## 9. Transações, idempotência e recuperação

- Cada comando mutável é uma transação curta. Usar a mesma conexão PostgreSQL entre BEGIN, consultas, COMMIT e ROLLBACK; não dividir transação entre conexões do pool.
- Linha de base: READ COMMITTED com revisão otimista, restrições únicas e locks explícitos de recursos disputados. SERIALIZABLE pode ser usado para invariantes específicas se a tarefa documentar o conflito e repetir a transação inteira com limite.
- No mesmo commit gravam-se estado, revisão, eventos confirmados, outbox e recibo. Falha antes do commit deixa tudo sem efeito; falha da resposta após commit é recuperada pelo recibo.
- Chave única (account_id, save_id, idempotency_key) guarda hash do pedido e resposta. Mesma chave e pedido retorna o resultado anterior; mesma chave e payload diferente retorna conflito.
- Worker entrega outbox pelo menos uma vez; consumidor deduplica duravelmente por eventId. Processos longos usam lotes e checkpoints, sem transação de temporada inteira.
- Recuperação operacional futura inclui backups, retenção, restauração ensaiada, retomada idempotente e migrações versionadas com reversão/recuperação. Isso deve ser detalhado nas tarefas de persistência/operação; não é declarado implementado aqui.

## 10. Catálogo versionado e estado de save

Catálogo publicado é imutável e identificado por versão/hash. Um save aponta à versão usada na criação; atualizações não alteram silenciosamente clubes, regras ou histórico de uma carreira. Elenco, finanças, calendário, partidas e decisões são estado mutável particionado por save, não catálogo.

Correções geram nova versão. Migração de save, se necessária, é operação explícita e versionada, com validação prévia, contagem de afetados, backup/recuperação e registro auditável. Compatibilidade entre snapshots é definida nas tarefas de catálogo/importação e persistência.

## 11. Aleatoriedade e retries

Nova ação legítima que requer sorteio recebe identificador novo e semente imprevisível gerada pelo CSPRNG do runtime (crypto.randomBytes no Node.js). Semente, algoritmo/versão e contador/estado necessário são persistidos com o resultado para auditoria e recuperação. Nova partida confirmada não pode ser rerrolada por retry técnico.

Retry técnico mantém idempotencyKey/operação e retorna o resultado gravado, inclusive a mesma semente; retomada de cálculo prossegue do estado persistido. Nova tentativa intencional permitida pelo domínio requer novo comando, autorização e identificador; não é inferida de timeout ou refresh. Sementes fixas são somente para testes determinísticos futuros, nunca congelam partidas novas.

## 12. Organização física aprovada

Lucas aprovou a organização `backend/` e `frontend/` com Clean Architecture para a reorganização das TASK-003/004. Ela concretiza as fronteiras acima e preserva o monólito modular. A aprovação é estrutural e não autoriza funcionalidades das tasks seguintes.

```text
backend/
  src/
    modules/save-context/
      domain/                 modelos e validação pura
      application/            casos de uso e portas
      infrastructure/postgres/ pool, unidade de trabalho, repositórios e adaptadores
    presentation/http/        configuração HTTP e healthcheck
    shared/                   configuração central e composição
    workers/                  entrypoint separado do worker
  migrations/
  tests/
  scripts/
  package.json
frontend/
  src/                        interface React/Vite
  tests/                      teste de navegador
  package.json
```

O módulo existente é `save-context`, que contém somente a persistência de contas, saves, revisões, comandos, eventos e outbox já implementada. Outros módulos não ganham pastas até terem código autorizado. `backend/src/modules/save-context/application/ports.ts` define contratos sem SQL; adaptadores PostgreSQL os implementam em `infrastructure/postgres/`. A unidade de trabalho mantém uma única conexão entre `BEGIN`, consultas, `COMMIT` e `ROLLBACK`.

`backend/src/main.ts` compõe a API; `backend/src/workers/main.ts` é um processo independente que usa a mesma composição e os mesmos casos de uso, sem duplicar regras. `backend/src/presentation/http/` não importa infraestrutura e mantém o healthcheck sem SQL. `backend/src/shared/composition.ts` é o ponto externo que instancia pool/adaptadores e injeta a aplicação. `frontend/src/` não importa backend, banco nem credenciais.

O único arquivo local de ambiente é `.env` na raiz do workspace. Comandos da raiz carregam esse arquivo explicitamente; o Vite não carrega arquivos `.env`. `DATABASE_ADMIN_URL` é consumida apenas pelo provisionador. Migrations usam `futebas_migrator`; runtime usa `futebas_app`; os testes validam e limpam somente `gestor_futebol_test`.

## 13. Relação com as decisões de produto

As regras funcionais D01–D12 foram aprovadas por Lucas na revisão de 07/12/2026. A fonte operativa é docs/decisoes/2026-12-07-decisoes-finais-revisao-task-002.md e seu resumo é docs/decisoes/TASK-002-D01-D12.md. A análise inicial de propostas foi preservada em docs/decisoes/2026-12-07-task-002-propostas-iniciais.md e não prevalece quando diverge dessas decisões.

O que resta executar são pesquisa/cadastro de regulamentos e participantes, calibração econômica delegada ao assistente e implementação pelas tasks indicadas. Esta ADR define fronteiras e contratos técnicos; não implementa nenhum desses sistemas nem substitui os detalhes aprovados. A TASK-002 foi aceita conforme docs/decisoes/2026-12-07-aceite-task-002.md; isso não presume aceite de task posterior.
