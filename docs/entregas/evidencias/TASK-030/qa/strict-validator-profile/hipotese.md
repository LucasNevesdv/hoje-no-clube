# Hipótese prévia — validador estrito em função temporária

Antes de medir, a hipótese é que o loop `FOR bucket IN SELECT jsonb_array_elements(...)` e as extrações/conversões numéricas repetidas acrescentam custo à validação. A candidata usará iteração por índice e variáveis locais, mantendo todos os predicados, limites, tratamento de NULL e `EXCEPTION WHEN OTHERS THEN RETURN false` da referência.

Nada será alterado em `public`, em CHECKs ou migrations. A função candidata existirá somente no schema temporário de uma transação encerrada com `ROLLBACK`. O alvo real da amostra 2 será lido, com fingerprint antes/depois.

Gate anterior ao tempo: referência e candidata devem coincidir nos 11.000 estados reais e no corpus adversarial registrado, distinguindo true, false, NULL e exceção. O corpus inclui campos ausentes/null/tipos errados, limites e números enormes/fracionários, datas inválidas e bissextas, revisões fora da faixa, lesões incompletas e buckets duplicados, futuros ou negativos. Qualquer divergência será preservada e encerrará o ensaio sem benchmark.

Se o gate passar, serão medidos dois blocos A/B/B/A, sem mudar a ordem após observar resultados. A é `public.valid_player_health_state`, B é a função candidata `pg_temp`. A comparação é exploratória. Para encaminhar a candidata, busca-se redução consistente e material; redução de mediana inferior a 10% será tratada como ganho pequeno, sem propor alteração de produto com base apenas neste ensaio.

Mesmo uma candidata equivalente e mais rápida depende de revisão do desenvolvedor e de Sol e de DDL incremental autorizado. Nenhuma função pública será substituída neste experimento.
