# TASK-029 R3 · GPT-6.3 Astra, segunda rodada

O GPT-6.3 Astra conferiu o SHA publicado `022f210c5dbbf92c4399fb5a9d5b58a6593d1c46` no checkout independente. As quatro inconsistências da rodada anterior foram rejeitadas pelos novos testes. O revisor executou 68 testes focados e duas retomadas PostgreSQL V1, em `snapshot_v1` e `catalog_base_v2`. As duas recuperaram 311 eventos, placar 1 × 8 e o digest original `a5cf9df7c1f6fa769348ac6671efb8bf80f31a7e3eee4c93d1bfd676f3a90c20` em processo novo.

| Identificação | Severidade | Evidência e encaminhamento |
| --- | --- | --- |
| R3-ASTRA-05 | S1 | Em um lote de oito jogos com somente a tentativa do gestor, `startMatchDay` entregou a cronologia do gestor antes de rejeitar as tentativas ausentes. A falha na continuação da preparação também podia deixar o resultado técnico acessível. Validar a lista completa antes do despacho e condicionar a entrega pública à preparação concluída. |
| R3-ASTRA-06 | S2 | Sem contexto e sem trocas, um 23º atleta e uma recomposição de goleiro sem saída chegaram à consolidação. A reprodução usou `qaSeed(43000)`. Inferir somente as vagas iniciais possíveis e verificar a causa da recomposição. |
| R3-ASTRA-07 | S1 na prova QA | Adulterar o placar da IA para 99 manteve o resumo em 1 e passou pela leitura de `wireFacts`. Na projeção de QA, a comparação integral com a cronologia ocorria após publicar. O revisor reproduziu a aceitação no adaptador, sem gravar o pacote adulterado. Validar no limite de entrada e incluir o custo antes do commit. |
| R3-ASTRA-08 | S2 por inspeção | A prova de QA classificava o gestor em ambos os mandos, mas a busca do bloco prioritário aceitava apenas o gestor mandante. Exercitar o gestor visitante. |

Em oito jogos, o revisor mediu 16 recomendações a frio e 16 acertos a quente. Uma troca de posição invalidou uma recomendação. O consumidor pausado por 60 ms manteve dois blocos submetidos no executor de paralelismo dois. A sonda de dependência baseada nas respostas de consulta manteve a volta pendente até confirmar a ida e recuperou o placar de 2 × 0. A revisão não executou a bateria especializada da TASK-024. O parecer bloqueou a candidata e os quatro achados foram encaminhados para correção.
