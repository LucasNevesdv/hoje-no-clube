# Complemento da TASK-012 — PC 2

Data: 11/12/2026. Estado: APROVADA. Aceite de Lucas registrado conforme autorização expressa condicionada aos critérios no roteiro do PC 2. O relatório original `TASK-012.md` permanece como evidência histórica da versão anterior.

## Implementação

As funções puras distinguem ano da fonte, entrada em 2027 e edição de cada divisão. Julho é uma convenção identificada quando o mês cruzado falta; agosto informado é respeitado. Uma data conhecida de encerramento identifica o intervalo entre edições.

O worker passa por `prepare_schedule` e `simulate_past` antes de verificar e publicar. Entradas esportivas ficam vinculadas à versão do catálogo em `catalog_alignment_editions`, usando o contrato `CompetitionEdition`. A fixture própria fornece oito clubes, duas ligas e edições explícitas; a fixture pequena continua com três clubes e cinco ocorrências.

Calendários datados são preservados. Na ausência deles, pontos corridos com participantes, turnos e período de fase explícitos usam rotação determinística, folga para número ímpar e mandos invertidos no returno. Grupos são processados separadamente. O modelo de placar recebe força média do elenco materializado, mando e um gerador derivado da semente e identidade da partida. A versão do resultado é persistida.

Resultados e cursor são gravados na mesma transação. A classificação é substituída pela reconstrução dos resultados confirmados, sem incrementos cumulativos. A verificação compara calendário e classificação, procura confrontos duplicados e resultados fora do corte. Confirmação de lote, publicação e falha exigem o lease vigente.

## Evidências do PostgreSQL de teste

Com a semente sintética `ab` repetida 32 vezes:

| Entrada | Edição alinhada | Partida passada | Classificação do mandante | Partida futura |
|---|---|---|---|---|
| 01/01/2027 | cruzada 2026/27 | 01/07/2026, alignment-1-0 0 × 1 alignment-1-3 | J2, V0, E0, D2, GP2, GC4, SG−2, P0 | 01/02/2027, alignment-1-2 × alignment-1-1, agendada e sem placar |
| 01/07/2027 | anual 2027 | 01/01/2027, alignment-0-0 0 × 3 alignment-0-3 | J2, V0, E0, D2, GP1, GC5, SG−4, P0 | 01/08/2027, alignment-0-2 × alignment-0-1, agendada e sem placar |

No segundo save, a edição escolhida é 2027/28. A divisão cruzada da fixture não tem mês: a criação confirmou 01/07/2027 e `game_convention`. Ambos os exemplos têm duas partidas no próprio dia de entrada ainda agendadas.

A prova interrompe um processo real depois do primeiro resultado confirmado e durante o lote seguinte, mantendo o claim persistido. Outro processo aguarda a expiração normal de 60 segundos e termina o save. A execução observada durou aproximadamente 71 segundos e produziu exatamente os mesmos jogos, placares e pontos do controle. Os tamanhos de lote foram 1, 3 e 500. O outro save permaneceu idêntico. Os testes anteriores continuam cobrindo isolamento de saldo, evolução, contratos e catálogo.

## Ambiente e verificações

PC 2: PostgreSQL 18.6, porta 5432; Node 26.14.0 e npm 11.21.3 instalados em `%LOCALAPPDATA%\Futebas\tooling\node-v26.14.0-win-x64`. O PATH do terminal de validação usa essa instalação. `npm ci` completou sem vulnerabilidades reportadas.

Os bancos vazios criados por Lucas foram adotados pelo provisionador após a conferência de identidade e ausência de objetos. Migrations 0001–0011 aplicadas nos dois; catálogo oficial importado exclusivamente em desenvolvimento. Hash confirmado: `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`; 96 países, 200 divisões/grupos, 3.326 clubes, 78.348 vinculados e 57 livres.

A linha de base executou os sete testes antigos antes das mudanças: a asserção cruzada esperava 2026-07-01, e `resolveSelectedWorldDate` lançava `CALENDAR_START_MONTH_MISSING`. Após a correção, esses testes passaram. A migration 0012 foi aplicada nos dois bancos. Os quatro testes novos de domínio passaram, incluindo distribuição, 0×0, grupos, folgas e agosto. Lint e fronteiras arquiteturais passaram. A suíte focada completa passou: 12 testes em quatro arquivos. Typecheck e git diff --check também passaram.

## Limites concretos

O catálogo oficial ainda não contém edições esportivas alimentadas. A inicialização registra as lacunas por divisão/edição; não gera tabelas fictícias para esses dados. DAT/CON precisam fornecer e validar os contratos antes da abertura pública. O adaptador atual suporta pontos corridos e ordenação por pontos, vitórias, saldo e gols; formatos ou critérios que exigem dados adicionais são diagnosticados como ausentes. O empate integral nesses critérios recebe ordem técnica estável, sem declarar um desempate esportivo definitivo.

Jobs da versão 1 que já estavam construindo um mundo conservam o snapshot e o caminho antigo. Não são recalculados nem publicados retroativamente com resultados novos. A revisão da TASK-013 e a TASK-014 não fazem parte deste complemento.
