# Revisão independente PC 2 — preparação

## Autorização vigente

Lucas substituiu o documento anterior por `FUTEBAS_PROMPT_COMPLETO_REVISAO_TASK024_E_TASK025.md` em 19/12/2026. A execução revisa/corrige a TASK-024 e somente registra seu aceite técnico condicional após satisfazer o gate funcional, de integridade, desempenho e revisão independente. Só então fica autorizada a TASK-025. TASK-026 fora do escopo; aceite visual geral permanece em aberto.

Os quatro papéis reais, versionados em `.codex/agents/`, foram lidos e convocados conforme a seção 4. Engenheiro e revisor trabalham em leitura; desenvolvedor é o único editor de produto; QA possui testes/evidências novos; coordenador controla bancos, documentação e publicação.

## Git e atribuição

- Inicial: `homologação`, `02d8a0f401971aa5f56a55a99c15f13319285745`, nenhum arquivo rastreado alterado, 26 entradas não rastreadas anteriores.
- Fetch: remoto `f891dcc0a41916b44bf2a59ce10847050281831f`; divergência `0 / 3`; ancestral comum igual ao HEAD inicial.
- `fc783ab`: implementação TASK-024 e evidências; `084a2ad`: fechamento documental; `f891dcc`: apenas `.vscode/settings.json`.
- Primeiro pull normal foi recusado porque esse último arquivo já existia sem rastreamento. Ambos tinham blob Git `1e26040b6e1cf9ff27280b4b82e063c4562a57b0`. O original foi preservado em `C:\Users\Inclu\AppData\Local\FUTEBAS-preservacao-20261219\settings-before-task024.json`; segundo pull `--ff-only` concluiu. Não houve reset, clean, rebase, exclusão ou força. As outras 25 entradas antigas permanecem intactas.
- Relatórios identificam a construção no PC T. Os commits têm autoria Git de Lucas; essa metadata não distingue qual ferramenta escreveu cada trecho. Não foi encontrada prova suficiente para atribuir linhas específicas ao DOT. Trabalho não publicado do PC T não foi revisado.
- A API do GitHub confirmou a [Actions #67](https://github.com/LucasNevesdv/hoje-no-clube/actions/runs/50282632413) do baseline remoto `f891dcc` como `completed/success`. Essa CI histórica não substitui a validação do patch desta revisão.

## Ambiente e bancos

Windows; Intel Core i5-12450H, 8 núcleos/12 processadores lógicos. Node do PATH: 24.16.0; npm do PATH: 11.13.0. O projeto exige Node 26.14.0 e npm 11.21.3. Node 26.14.0 disponível no cache foi verificado e é usado explicitamente nas execuções.

O npm 11.21.3 também foi localizado no cache e sua versão foi executada com Node 26.14.0. Não foi substituído o Node global do usuário.

`npm ci` executado com essas versões: exit 0, 212 pacotes adicionados/215 auditados em 59 s. O aviso de nova versão do npm foi renderizado como stderr pelo PowerShell; não houve atualização global nem falha do comando. [Log](npm-ci.log).

O preflight original executou transações `REPEATABLE READ READ ONLY`, sem imprimir configuração ou credenciais: [resultado](originais-preflight.json). Cluster original 5432: `7693707778594683308`; dev com 1 conta/3 saves, test com 26 contas/52 saves; 24 migrations em ambos. Owner/marcadores corretos. Catálogo oficial íntegro; a preparação de desenvolvimento inclui projeções 1 e 2. Nenhum teste foi apontado a esses bancos. Neste checkpoint não houve migrations nem escrita neles.

QA reutilizado: cluster `7719734598140723716`, porta 5435, diretório local `FUTEBAS-QA-TASK023-REV-5435`. Banco `gestor_futebol_test`, owner `futebas_migrator`, marcador `futebas:task-004:test`; 27 contas/63 saves/0 cópias **preexistentes e protegidos**. Oficial `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`, projeção 1, 78.405 atletas/3.326 clubes/8.232 partidas. Migrador oficial aplicou somente 0028/0029, passando 27→29; contagens preservadas. `pg_stat_statements`, tempos de I/O e leitura de estatísticas pelo migrator foram habilitados somente nesse cluster QA para medir a causa, sem reset dos contadores globais.

QA fresco: criado em diretório novo `FUTEBAS-QA-TASK024-FRESH-5437`, escutando apenas 127.0.0.1:5437. Cluster `7720998529297593604`; provisionador e migrador oficiais criaram roles/bancos/marcadores e aplicaram 29 migrations. Preflight: zero contas/saves/cópias. Não substitui nem apaga o banco de teste original. Execuções pesadas são reservadas por banco; o benchmark oficial também exige janela sem outra carga pesada no PC.

QA dos gates completos: diretório novo `FUTEBAS-QA-TASK024-GATES-5438`, somente 127.0.0.1:5438, cluster `7721002215889191840`. Provisionador/migrador oficiais aplicaram 0001–0030, após revisão estática da migration nova; `gestor_futebol_test`, owner/marcador corretos, zero contas/saves/cópias. [Preflight](gates-preflight.json). A migration 0030 ficou congelada após aplicação, sem reescrever 0023/0024 ou outro arquivo aplicado.

### Atualização de 19/12 — gates e originais

O inventário de 24 migrations acima é o preflight inicial, não o estado final. Depois de verificar os nomes, owners, marcadores, saves e contagens dos bancos pessoais, foram executados os comandos oficiais `npm run db:migrate:dev` e `npm run db:migrate:test`. Ambos aplicaram somente 0025–0030 e terminaram com 30 migrations. A comparação posterior confirma que contagens e digests das 41 tabelas preexistentes não mudaram; as cinco tabelas novas monitoradas estão vazias em ambos os bancos. Veja [logs das migrations](original-migrate-dev.log) e [comparação após migrations](original-integrity-migration-comparison.json). Nenhum save foi removido ou reinicializado.

No QA5438, a suíte completa passou (37 arquivos, 220 testes) e o E2E passou tanto com banco fresco quanto reutilizado (18/18 em cada execução). A comparação final dos bancos originais após a suíte também confirmou os mesmos digests e contagens de antes. A situação atual de espaço em C: é aproximadamente 22 GB livres; a pasta do cluster QA5439 do incidente continua preservada.

A verificação adicional dos originais concluiu em transações somente leitura: [41 tabelas por banco](original-integrity-before.json), com contagens e digests, sem linhas exportadas. Desenvolvimento mantém 3 saves/78.405 linhas de jogadores de snapshot; teste original mantém 52 saves/157.022 linhas. Essa massa permanece fora dos ensaios mutantes.

## Estado inicial das provas

Os resultados históricos não são tratados como execução atual. O teste oficial publicado fixava a identidade do cluster PC T, exigia contagens globais zero e regravava artefatos históricos. Está sendo adaptado antes de rodar no QA reutilizado. A matriz nova mantém casos não executados explícitos. O gate da TASK-024 está aberto; nenhuma aprovação registrada e TASK-025 não iniciada.
