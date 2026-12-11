# Recuperação local em cópia

Execute na raiz, com as migrations de desenvolvimento aplicadas. O comando usa `MIGRATOR_DATABASE_URL`, verifica banco e papel do projeto e nunca usa a senha administrativa. Para testes, acrescente `--target=test`; isso seleciona `TEST_MIGRATOR_DATABASE_URL`.

Diagnóstico sem escrita:

```powershell
npm run save:recover -- diagnose --save-id=UUID_DO_SAVE
```

Criar uma cópia com destino identificável, sem substituir a carreira:

```powershell
npm run save:recover -- copy --save-id=UUID_DO_SAVE --destination=recuperacao-lucas-01
npm run save:recover -- read-copy --destination=recuperacao-lucas-01
```

O destino é um nome único na tabela administrativa `save_recovery_copies` do mesmo banco. `read-copy` usa o carregador de snapshots e confirma formato, referências, contratos, resultados e classificação. Sucesso termina com código 0; diagnóstico incompatível termina com 2; falha operacional termina com 1. Um destino existente não é sobrescrito.

Cada leitura usa uma única conexão e snapshot PostgreSQL `REPEATABLE READ`. A cópia conserva banco, proprietário, save, revisão e versão do catálogo de origem, além do formato original e transformações aplicadas. Dinheiro em centavos e revisões são serializados como strings decimais, preservando inteiros grandes.

São copiados os estados do mundo e as dependências imutáveis da versão do catálogo: clubes, atletas, divisões, países, estádios, treinadores, posições, identidades atribuídas e definições esportivas. Eventos e recibos confirmados são preservados para auditoria. Sessões, senhas, credenciais, vagas e outbox executável não integram a cópia. O runtime não tem acesso à área administrativa. A cópia não dispara jobs nem consome uma sexta vaga.

## O que se recupera

- **Confirmado:** nome, revisão, mundo publicado, contratos e resultados persistidos. Fechar o cliente ou reiniciar a API não altera esses fatos.
- **Derivado:** classificação calculada dos resultados confirmados. Sua projeção é conferida pelo carregador, sem somar pontos novamente.
- **Em andamento:** job, etapa, cursor e lease capturados como diagnóstico. Um mundo `building` não vira utilizável por ter sido copiado.

`catalogVersion` identifica a fonte; `revision` conta alterações confirmadas; `saveSchemaVersion` identifica o formato da carreira. A migration 0013 reconhece os registros anteriores como formato 1, com origem `legacy_known_structure`; novos saves usam formato 2. A transformação conhecida 1→2 ocorre somente na cópia e preserva data e histórico, sem inventar partidas antigas. Formatos futuros ficam diagnosticados e não recebem estado `usable`.

A área de recuperação é um snapshot administrativo que o carregador consegue ler. Não há substituição automática do original, nova carreira ativa nem exportação pública nesta entrega. A operação materializa o snapshot completo em memória; para mundos maiores, deve ser executada com memória disponível para a versão do catálogo e o estado da carreira. Backup externo e recuperação de falha do próprio disco pertencem à operação futura.
