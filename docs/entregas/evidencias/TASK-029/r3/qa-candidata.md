# QA independente R3 — evidência da candidata

PC T, Node.js 26.14.0, código de trabalho sobre `ae00d0d18262f18439fb0071159b865ccbf87d72`. As seções A a C usam testes de domínio em memória. A seção D inclui PostgreSQL descartável. Os perfis oficiais vêm da exportação local de QA do catálogo `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987` em 2027-08-01. O ensaio usa os elencos, a formação e a tática exportados, com local neutro em todas as orientações.

## A e B — regras esportivas e integridade do pacote

| Prova | Evidência |
| --- | --- |
| Remoção do goleiro no minuto 10, 100 partidas | 378 chutes no alvo, todos com goleiro, 151 gols e 227 defesas. Mesmo conjunto de sementes do baseline com 402 chutes no alvo, todos gols e sem goleiro. |
| Limites de tempo e escalação | Minutos 1, 10, 45, 46, 90, 91 e 120. Os dois lados, com e sem banco, mantiveram o goleiro esperado. |
| Efeitos da recomposição | Reserva sem substituir segue fora. Substituto explícito assume sua vaga. Melhor perfil efetivo em campo assume o papel. O empate usa a identidade estável. Saída subsequente refaz a escolha. As alterações do mesmo minuto são aplicadas antes da escolha. |
| Atuação e serialização | Improvisado fora das ações de linha. Goleiro funcional nos chutes e nos pênaltis. Ordem e identidade preservadas no round-trip dos eventos. O v1 mantém a leitura histórica de ausência de goleiro. |
| Pacotes adulterados v1/v2 | Mutações isoladas de placar, relógio, período, chance inexistente ou antiga, duração, desfecho, tipo, atleta fora do índice, duplicado, vazio, assistência própria, evento ausente e tupla com campo excedente. Goleiro da própria equipe na defesa e vencedor incompatível no contexto de copa. |
| Investigação da candidata inicial | Foram reproduzidos três casos com contexto congelado. O decoder aceitava tornar o goleiro recuperador de linha, omitir a recomposição aos 90 sem um chute posterior, ou trocar arbitrariamente o atleta escolhido. Os três testes passaram após a correção. |

Comando `npm test -- backend/tests/unit/match-simulation-r3-qa.test.ts --disableConsoleIntercept`. A primeira candidata teve 41 aprovados e 2 reprovados após a adição de duas sondas. A sonda posterior da escolha arbitrária também reprovou antes da correção. O comando final com A, B e D de contrato passou 46/46, com 0 pulados, em 1,73 s reportados pelo Vitest.

## C — diagonal da força e catálogo

Cada linha simula 512 partidas. A série independente de QA foi fixada antes da avaliação, com índices 24.000–24.511. O placar médio e V/E/D são da perspectiva mandante. O controle 60 × 60 preservou exatamente a distribuição nas séries original e de QA. Os hashes dos placares e eventos coincidiram entre v1 e v2 em cada um dos três controles equilibrados (60 × 60 original e QA, 85 × 85 original).

| Série uniforme | Início | V/E/D v2 | Gols M × V v1 → v2 | Dois dígitos v1 → v2 |
| --- | ---: | ---: | ---: | ---: |
| 60 × 60 | 0 | 204/135/173 | 1,299 × 1,207 → 1,299 × 1,207 | 0 → 0 |
| 85 × 85 | 0 | 198/119/195 | 1,631 × 1,598 → 1,631 × 1,598 | 0 → 0 |
| 85 × 80 | 0 | 313/92/107 | 2,359 × 1,080 → 2,250 × 1,160 | 0 → 0 |
| 85 × 75 | 0 | 402/75/35 | 3,240 × 0,658 → 2,723 × 0,756 | 2 → 0 |
| 85 × 65 | 0 | 468/40/4 | 5,508 × 0,201 → 3,574 × 0,451 | 17 → 3 |
| 85 × 55 | 0 | 498/13/1 | 9,059 × 0,037 → 4,252 × 0,330 | 213 → 6 |
| 85 × 45 | 0 | 501/9/2 | 13,820 × 0,000 → 4,717 × 0,238 | 466 → 7 |
| 85 × 35 | 0 | 502/10/0 | 20,045 × 0,000 → 5,121 × 0,178 | 510 → 11 |
| 35 × 85 | 0 | 1/6/505 | 0,004 × 20,066 → 0,156 × 5,199 | 512 → 15 |
| 85 × 35 | 9.000 | 505/7/0 | 20,363 × 0,000 → 5,010 × 0,105 | 512 → 14 |
| 85 × 35 | 24.000 | 506/5/1 | 19,947 × 0,000 → 5,045 × 0,164 | 512 → 12 |
| 85 × 65 | 24.000 | 462/34/16 | 5,408 × 0,193 → 3,533 × 0,471 | 17 → 3 |
| 60 × 60 | 24.000 | 173/130/209 | 1,184 × 1,354 → 1,184 × 1,354 | 0 → 0 |

No 85 × 35 de QA, o visitante ficou sem chutar em 387/512 partidas v1 e 10/512 partidas v2. Na candidata, o visitante teve 30.056 posses, 15.582 progressões, 2.960 chances, 1.978 chutes, 533 no alvo e 84 gols. Probabilidade de chance bruta média 18,63%, 0/15.582 no piso. Conversão bruta de chute no alvo 14,93%, 36/533 no piso. O funil mediu as probabilidades antes das limitações nos dois lados e preservou a distribuição completa no JSON gerado pelo comando.

| Clubes oficiais, campo neutro | V/E/D v1 → v2 | Gols M × V v1 → v2 | Dois dígitos v1 → v2 |
| --- | ---: | ---: | ---: |
| FC Bayern München × Mirassol | 443/39/30 → 381/74/57 | 3,916 × 0,928 → 2,783 × 1,045 | 2 → 0 |
| Mirassol × FC Bayern München | 34/38/440 → 65/89/358 | 1,002 × 4,016 → 1,074 × 2,680 | 4 → 1 |
| Real Madrid × Real Madrid Castilla | 505/4/3 → 438/54/20 | 5,063 × 0,211 → 2,533 × 0,326 | 18 → 0 |
| Real Madrid Castilla × Real Madrid | 1/10/501 → 26/72/414 | 0,166 × 4,900 → 0,352 × 2,352 | 8 → 0 |
| Manchester City × Rotherham United | 505/6/1 → 415/66/31 | 4,939 × 0,264 → 2,596 × 0,549 | 9 → 0 |
| Rotherham United × Manchester City | 2/6/504 → 29/73/410 | 0,248 × 4,791 → 0,463 × 2,473 | 9 → 0 |

O cenário uniforme extremo mantém goleadas ocasionais e favoritismo consistente. A amostra mede a sensibilidade relativa do motor, sem estabelecer uma frequência real de gols no futebol. O funil calcula em memória e as durações deste script incluem coleta de diagnóstico e geração de relatório. As medições de lote e as metas do calendário pertencem à evidência de desempenho.

Reprodução com a versão antiga, a candidata e o mesmo perfil oficial local. O quarto argumento é opcional e contém `catalog`, `date` e `teams` da exportação de QA. Comandos executados a partir da raiz do worktree da candidata.

```powershell
node --import tsx backend/tests/qa/match-simulation-r3-qa-funnel.ts C:/w/t029 C:/w/t029r3-qa-baseline-c-official.json C:/w/t029-runs/perfis-oficiais.local.json
node --import tsx backend/tests/qa/match-simulation-r3-qa-funnel.ts C:/w/t029r3 C:/w/t029r3-qa-current-c-official.json C:/w/t029-runs/perfis-oficiais.local.json
```

## D — preparação agrupada

No contrato em memória, três partidas com três clubes acionaram duas leituras agrupadas e reproduziram a preparação individual. A suspensão foi aplicada apenas na edição de origem, o vínculo foi excluído na data exata do vencimento e a tática confirmada foi recuperada apenas no save correto. O lote vazio e a agenda inválida não abriram acesso ao repositório.

Na sonda PostgreSQL foram verificadas duas carreiras próprias e descartáveis, `snapshot_v1` e `catalog_base_v2`, em PostgreSQL 18.7, `127.0.0.1:55450/gestor_futebol_test`, cluster `futebas_t029r3qa55450`, identificador `7724720926588629420`. O banco foi criado vazio nesta sessão. Antes das escritas, foram conferidos proprietário `futebas_migrator`, marcador `futebas:task-004:test`, papel de runtime `futebas_app`, 84 migrations até `0084` e zero contas, saves ou conexões externas no banco. O catálogo da sonda era sintético e fisicamente separado do oficial e das bases preservadas. Não houve reset.

- A preparação agrupada retornou exatamente os times obtidos na preparação individual, inclusive ao inverter a ordem das partidas nos dois modelos. Usar o ID de outra conta foi rejeitado.
- No modelo preparado, o atleta transferido sumiu da origem e entrou na escalação do destino. O liberado sumiu das escalações e apareceu entre os livres. As duas ocorrências continuaram no clube original na outra carreira.
- A nova leitura captou a tática que o técnico confirmou em uma carreira, enquanto a outra reteve sua própria escalação.
- O carregamento durante um avanço marcado em execução retornou conflito e preservou a contagem de linhas. Assim que o job foi marcado concluído, o carregamento pôde ser repetido e entregou os mesmos times.
- Houve 2 contas, 2 saves, 4 eventos, 4 itens de outbox e 4 recibos após criar as carreiras. As leituras iniciais mantiveram esses números. A confirmação da tática acrescentou um evento, um item de outbox e um recibo. Ao final, o teardown apagou apenas as duas contas criadas pela sonda, com zero contas, saves, eventos, itens de outbox, recibos e partidas no banco.

Comando da sonda local, após preparar um banco descartável e exportar as variáveis de conexão de teste. A execução levou 2,55 s de parede. A identidade e o estado vazio são conferidos antes da criação das fixtures.

```powershell
node --import tsx backend/tests/qa/match-simulation-r3-qa-postgres.ts 55450 futebas_t029r3qa55450
```

A validação deste relatório é focada nos módulos de partida e preparação; o avanço mundial e os testes de interface da aplicação têm evidências próprias.
