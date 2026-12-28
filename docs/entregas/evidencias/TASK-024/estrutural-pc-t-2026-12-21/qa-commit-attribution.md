# TASK-024 — diagnóstico limitado de COMMIT, QA5433

**Estado de código:** HEAD `7a0ac5d3a8aafc89950292823267cfa58a662096` mais migration 0031 ainda local, aplicada somente ao QA test. O experimento não aprova nem avalia desempenho final da 0031. [Preflight](qa-commit-preflight.json) e [postflight](qa-commit-postflight.json): cluster `7719575185206327136`, owner/marcador esperados, QA test com 31 migrations, 0 contas/saves/cópias/sessões e catálogo oficial preparado; QA dev protegido com 30 migrations e 1 conta/save/digests iguais. Nenhum banco original 5432 recebeu escrita. Executado via `qa-run.ps1` privado.

**Método:** [harness](qa-commit-attribution.mjs) criou uma conta e um save oficial próprios por rodada, avançou até 31/01 antes da liquidação e materializou os 78.348 salários recorrentes em 208 passos. A inicialização já havia produzido 9.978 obrigações de TV/patrocínio. Comparou duas rodadas sequenciais: `a1` com `synchronous_commit=on` e `b1` com `off` exclusivamente no parâmetro `options` da URL de conexão de teste, sem `ALTER SYSTEM`, alteração de configuração persistente, CHECKPOINT ou reset de estatísticas. `SHOW synchronous_commit` em conexão aberta com essa mesma URL confirmou o modo antes de criar o save. Não houve prova em cada conexão individual do pool do worker. A instrumentação opt-in produziu tempos inclusivos de UoW para todo o processo, inclusive inicialização; não são exclusivos da fase recorrente.

| Medida | `a1` on | `b1` off |
| --- | ---: | ---: |
| Salários adicionados / obrigações finais `scheduled` | 78.348 / 88.326 | 78.348 / 88.326 |
| `settled` / entradas no ledger | 0 / 0 | 0 / 0 |
| Fase recorrente no cliente | 29,301 s | 49,132 s |
| 1.050 UoWs — corpo inclusivo de todo harness | 33,687 s | 51,679 s |
| 1.050 UoWs — `COMMIT` de todo harness | 4,446 s | 2,640 s |
| WAL da fase recorrente | 273.374.352 bytes | 416.915.456 bytes |
| `pg_stat_user_functions` self-time delta (flush atrasado) | 2,110 s | 2,168 s |
| Harness incluindo setup e cleanup | 68,215 s | 235,161 s |

O modo `off` coincidiu com **1,806 s menos COMMIT agregado**, mas **19,832 s mais tempo recorrente** e WAL 143,5 MB maior. As carreiras receberam seeds geradas pelo produto; embora as contagens coincidam, não são snapshot/seed idênticos. A latência do ambiente variou fortemente, sobretudo no cleanup da segunda rodada. O delta de função pode atrasar por flush e não isola cada transação. Portanto estas duas rodadas **não provam predominância causal de fsync**, nem ganho na operação inteira, nem justificam desligar confirmação síncrona em produto. Rodadas `b2/a2` foram suspensas após a anomalia, conforme limite de esforço; o banco foi devolvido limpo. `synchronous_commit=off` reduz durabilidade de transações reconhecidas em queda e é diagnóstico, não correção autorizada.

[Rodada on](qa-commit-attribution-a1.json), [perfil on](qa-commit-profile-a1.json), [rodada off](qa-commit-attribution-b1.json) e [perfil off](qa-commit-profile-b1.json) contêm as medições sanitizadas. Faltam medição isolada do `COMMIT` apenas na recorrência, `pg_stat_wal` de sync/write, `EXPLAIN` de escrita, liquidação/ledger e A/B com snapshot/seed idênticos. Nenhum mês completo ou navegador foi executado nesta prova. O próximo ensaio deve priorizar a opção estrutural revisada com oráculos financeiros, mantendo `synchronous_commit=on`.
