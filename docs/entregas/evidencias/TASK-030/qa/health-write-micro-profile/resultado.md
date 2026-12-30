# CHECK e FK isolados em tabelas temporárias

O segundo experimento concluiu com saída 0, em aproximadamente 1,67 s. Guard de QA 55478 confirmado, 92 migrations LF e escopo real da amostra 2 com 11.000 estados físicos. A tentativa 1 permaneceu preservada com o erro 42P16.

Após autorização específica, o parent temporário recebeu exatamente `account_id` e `id` por `SELECT` da linha real em `public.saves`; nenhum UUID foi inventado. Ambas as tabelas foram verificadas como temporárias, no namespace da sessão, com owner e nomes exatos. PK e todos os outros CHECKs permaneceram iguais entre variantes.

| Ordem | Variante | Execução no servidor | Trigger FK | Chamadas FK |
|---|---|---:|---:|---:|
| 1 | A: todos os CHECKs e FK | 266,167 ms | 46,910 ms | 11.000 |
| 2 | B: somente CHECK estrito removido da TEMP | 82,235 ms | 46,467 ms | 11.000 |
| 3 | C: CHECK estrito presente, somente FK TEMP removida | 208,224 ms | 0 | 0 |
| 4 | A repetida | 254,445 ms | 46,618 ms | 11.000 |

A diferença A final menos B foi de **172,210 ms**; A final menos C foi de **46,221 ms**, coerente com o tempo explícito do trigger. São contrastes descritivos de uma passagem A/B/C/A, sem intervalo ou inferência de percentis. O validador estrito apresenta custo material neste isolamento; a investigação da implementação deve preservar sua semântica.

Todos os planos registraram WAL igual a zero. As tabelas TEMP ainda registraram buffers locais e escrita local: cerca de 596 blocos sujos e 595–597 escritos. A leitura pública utilizou 473 blocos exatos de heap, com o conjunto aquecido após a primeira passagem. O FK foi medido com parent TEMP de uma linha; isso não reproduz a localidade do parent permanente. O INSERT SELECT também recebe JSONB já armazenado, sem a mesma transferência e conversão dos parâmetros do INSERT persistente. Não se deve decompor diretamente os 397–455 ms anteriores usando estes números.

O bloco final executou `ROLLBACK`; ambas as tabelas ficaram ausentes. O alvo público manteve 11.000 linhas e SHA256 `2f76fa0a201c4ee0af67157eed17eab63a987caffc07aa46b74b98487eaeea8c`. Nenhum DDL/DML foi enviado a tabelas públicas, nenhuma carreira foi criada e nenhuma configuração, índice ou restrição de produto foi alterada.

Os planos completos, constraints copiadas, identidade e fingerprints estão em `attempt2.json`. Este microperfil não executa C20 e não qualifica seus limites de latência.
