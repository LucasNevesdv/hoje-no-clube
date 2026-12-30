# Persistência independente — fonte 566

**Segunda rodada: 28 verificações passaram, saída0**, dois formatos de mundo e duas contas próprias. Fonte congelada `566d51a154b85fa8db2ab0117dcf7844be0de15a`, checkout LF `C:/w/q30p566`, sem `.env`. QA55477/test, system identifier7725105350507342928, contexto93 com Confirm-Targets antes da execução e da limpeza. Nenhum clockC20, UI, Monte Carlo, tarefa024 ou acesso5432/55480.

Harness independente: `backend/tests/qa/task030-persistence-independent.mjs`, execução `node --import tsx <harness> run <diretório novo>`. Reutiliza bootstrap do catálogo pequeno e inicialização normal de carreira; as chamadas de consequências usam o store030 real e transações reais. Os subprocessos são consumidores Node da porta030, não workers oficiais032.

## Cobertura efetiva

- C01:0/1/35/45/90/120 minutos em ambos modelos, persistência/releitura JSON exata, condição não crescente, zero minutos sem desgaste, carga não decrescente e acréscimo único de origem/recibo/evento/outbox por aplicação. O estado é construído pela função pública de exposição; os oráculos independentes são conservação, monotonicidade e persistência, sem copiar coeficientes. Esta prova não reconstrói o relógio do motor; as262 verificações de participação continuam sendo a prova separada desse relógio.
- C02: três readMany consecutivos preservam hashes exatos de saves, saúde, disciplina, origens, recibos, eventos e outbox. A prova cobre leitura crua; não toda combinação de projeções/staff.
- C03: recuperação diária por sete dias igual ao intervalo; copy/load de recovery retém o estado exato. Outro Node carrega a cópia e refaz a comparação com o mesmo estado esperado, demonstrando independência de memória do processo. Não é importação destrutiva de um restore sobre uma carreira existente nem campanha anual.
- C16: Node aplica e fazCOMMIT, depois encerra com código19 sem devolver o resultado ao chamador. Node novo repete a mesma chave e conserva todos os hashes. Dois processos Node aplicam simultaneamente o mesmo envelope: um recebe aplicação e outro replay, com somente uma origem/recibo/evento/outbox adicionais. Falha injetada antes doCOMMIT provoca rollback e todos os hashes permanecem iguais. Não é kill do servidor nem publicação032.
- C17: conta alheia com save válido é rejeitada sem mudança. As duas carreiras usam gestor homônimo; atletas homônimos dos dois clubes têm IDs pessoais distintos, e as escritas/releituras mantêm o alvo pessoal. Não é fluxo de acesso cruzado na UI.
- C18: conditionBps null, objeto, negativo, acima do limite e fracionário são rejeitados sem alteração parcial. Corpus selecionado, não validação universal de todo estado de saúde/disciplina.

Os snapshots de auditoria preservam contagens e hashes de todas as tabelas citadas, revisão/data e resultados de replay. [Resultado final](attempt2/result.json) e [inventário persistido antes](attempt2/before.json). O comando final levou aproximadamente seis segundos, sem concorrer com relógio C20. A inicialização usa worker normal do projeto, enquanto os processos concorrentes testam explicitamente a UOW030.

## Integridade e falhas preservadas

A primeira rodada passou26 verificações, mas terminou com saída1 porque a limpeza encontrou FK RESTRICT do catálogo preparado. Uma tentativa corretiva de limpeza encontrou também a dependência previous_club_id; sua transação foi inteiramente revertida. Não se alteraram FKs ou permissões. [Resultado inicial](result.json) conserva o bloqueio original; [limpeza final da primeira rodada](cleanup-final.json) registra a ordem corrigida, somente pelo SHA recém-criado.

A segunda rodada reutilizou a ordem de limpeza explícita para o seu próprio catálogo: calendário/base de jogadores/base de clubes/versão preparada/jogadores/import. Removeu somente UUIDs das duas contas criadas e suas cópias de recovery, após identity recheck. Zero contas/saves antes e depois; listas de catálogos anteriores e posteriores coincidem. Nenhum dado preexistente foi apagado. Não se chamou reset nem se aplicou migration.

Limites restantes: grade completa de projeção0/1/3/7 com staff persistido, dezembro/janeiro combinado com restart/recovery e acesso cruzado pelo navegador não são demonstrados por estes28 casos. C20 continua bloqueado e não houve aceite030.
