# TASK-028 R3 · QA funcional

As provas usam a fixture de Testland e Atlântida persistida em PostgreSQL 18.7. O worker prepara as carreiras e a API autentica o mesmo jogador que abre o menu. As copas secundária e intercontinental são sintéticas. A regressão da TASK-017.1 usa o catálogo oficial para verificar escudos. O ambiente e os resultados anteriores à correção constam da [reprodução](reproducao.md).

| Caso | Prova de saída |
| --- | --- |
| R01 | A revisão 2 moveu o jogo de 10 para 11/08/2027. Na revisão 3, com a janela de 10 a 12/08, as quantidades do domínio, leitor e GET foram 1 em agosto/2027 e 0 em setembro/2027, janeiro/2028 e agosto/2040. O Chromium mudou mês e ano pelos botões, conferiu as opções de competição e restaurou a pendência com Voltar e Avançar. |
| R02 | O oráculo enumerou os meses para cada janela antes da consulta. Uma janela terminada em 01/09 entrou em agosto e setembro. Uma iniciada em 01/09 entrou apenas em setembro. A de 31/12 a 01/01 apareceu em ambos os anos, e a de 29/02/2028 somente em fevereiro. A janela desconhecida permaneceu em todos os meses consultados para o clube correspondente. O detalhe sem período conservou as seis pendências. A consulta à tabela nativa identificou exatamente um dos seis IDs, com cinco compromissos externos. |
| R03 | Setembro teve um jogo datado e duas pendências elegíveis. Com tamanho 1, as páginas 1 e 2 retornaram IDs distintos e a terceira veio vazia com total 2. Situação e mando separaram as duas pendências. Outra competição deu total zero. Ao remarcar o jogo nativo para 01/09, ele apareceu uma vez entre os datados e saiu dos pendentes. A carreira de controle conservou a versão das linhas de save, mundo e partidas, além das contagens de publicações, eventos e outbox. |
| R04 | A final secundária e a intercontinental neutra mostraram “Jogo único” na lista e na ficha. A rodada do grupo de turno único exibiu fase e rodada. A final de dois jogos conservou “Ida” e “Volta” na agenda e no confronto. Em páginas de uma partida, o leitor preservou índice técnico, semântica e os mandos invertidos. Agregado 2 × 2, volta 1 × 0, pênaltis 5 × 4 e vencedor União Atlética. O terceiro encontro de uma fase de três turnos e a fase sem regra conservaram o índice sem rótulo de ida ou volta. |
| R05 | O menu levou às fichas da competição continental principal, da secundária sem participação do gestor, da intercontinental neutra e da liga de Atlântida. O clique no nome abriu edição e fase correspondentes. O grupo foi preservado quando aplicável. País ou região acompanharam o alcance conhecido, e a liga estrangeira manteve o país após refresh. Na intercontinental, a última resposta do diretório, a aba pressionada, a opção selecionada e o título da edição concordaram. |
| R06 | No telefone emulado, o toque em Voltar restaurou o foco no jogo da edição e a busca anterior. O giro para retrato mostrou a orientação de uso. A edição persistiu ao retornar para 740 × 360 e 844 × 390. Aberturas diretas de links antigos e de um filtro nacional conflitante chegaram à intercontinental, sem entrada extra no histórico. Um retorno apontando para outro save levou à edição do save atual. SOL-028-01, SOL-028-02, P03 e F06 cobriram busca pendente, paginação, histórico e retorno tardio. |
| R08, regressões | A campanha de escudos percorreu os clubes pelo ID, escolhas, três saves e elenco. O monitor de HTTP e de erros de página permaneceu ativo. As suítes ordinárias, a comparação de desempenho oficial e a revisão independente têm seus registros próprios na entrega principal. |

## Capturas do Chromium

- [Agosto de 2027, com a pendência](ui/r01-agosto-pendente.png) e [setembro, com jogo datado e sem pendência](ui/r01-setembro-sem-pendencia.png).
- [Final secundária em jogo único](ui/r04-final-secundaria.png) e [volta confirmada, ida, agregado e pênaltis](ui/r04-ida-volta.png).
- [Diretório continental, edição secundária e fase da ficha](ui/r05-diretorio-continental.png).
- [Alcance intercontinental em 844 × 390](ui/r06-intercontinental-844x390.png) e [edição após giro em 740 × 360](ui/r06-intercontinental-740x360.png).

As cinco capturas de desktop têm 1440 × 900. No telefone, o Chromium usou `isMobile` e `hasTouch`. A conferência visual identificou o rótulo completo na ficha, as duas pernas e a decisão na segunda captura da copa e a aba Continentais com a edição secundária selecionada no diretório.

## Execução e integridade

O produto está em `9d82e1a`. Os testes finais integram a candidata `7a8a4cd891c6b14883e377d83fc63289c518c739`. Os dois últimos cenários de exploração confirmaram que a edição sem alcance apresenta seu próprio título e nenhuma aba pressionada e que uma resposta continental retida de A pode ser liberada após B abrir a liga nacional, preservando título, opções e rota de B.

| Comando | Aprovados | Falhos | Pulados | Tempo |
| --- | ---: | ---: | ---: | ---: |
| `npm test -- task028-sports-qa task028-sports-ties competition-calendar` | 58 em 7 arquivos | 0 | 0 | 20,36 s |
| `npm run test:e2e -- task028-sports.spec.ts` | 21 | 0 | 0 | 45,7 s |
| `npm run test:e2e -- --grep 'SOL-028\|TASK-017.1\|F06\|P03'` | 7 | 0 | 0 | 2,7 min |

O filtro de regressão inclui dois casos SOL também presentes entre os 21. A TASK-017.1 passou em 2,1 minutos. Os dois processos Playwright usaram um worker cada e relataram zero 5xx do backend. O C14 injetou um 503 no navegador e uma interrupção da conexão para conferir a recuperação. Nenhum erro inesperado foi registrado.

Depois das execuções em 55437, a conferência SQL retornou 84 migrations, uma conta e três saves sintéticos retidos pela campanha de escudos, sem outros clientes ativos. O cluster começou vazio, sem restauração. O banco foi preservado e nenhum processo desta campanha se conectou aos bancos pessoais. A reprodução e o reteste usaram o catálogo sintético para os torneios internacionais. Desempenho com carga oficial e revisão independente são tratados pelo coordenador.
