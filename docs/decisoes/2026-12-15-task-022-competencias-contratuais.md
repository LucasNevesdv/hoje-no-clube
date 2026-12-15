# TASK-022 — convenções técnicas para competências contratuais

Registro de implementação em 15/12/2026, sujeito à validação de QA e revisão independente. Não altera as decisões de negócio D02/D05, não cria contratos de negociação, nem antecipa a TASK-023 ou a TASK-024.

## Folha salarial

- A responsabilidade de um vínculo efetivo ocupa o intervalo de datas mundiais **[início, fim)**. O clube anterior deixa de acumular salário na data efetiva da saída; o novo clube começa nessa data. Dívidas já constituídas permanecem vinculadas ao clube devedor.
- A competência é o mês civil da data mundial. O valor devido de cada termo é `salário mensal em centavos × dias efetivos de responsabilidade no mês ÷ dias do mês`, com aritmética inteira e arredondamento determinístico de meio centavo para cima. Termos distintos por renovação ou transferência produzem faixas separadas.
- O vencimento técnico é o último dia da competência. A folha só é constituída depois de conhecida a responsabilidade efetiva do mês, para não fixar uma obrigação imutável que uma saída posterior tornaria incorreta. O worker pode programar as receitas fixadas antes desse vencimento; dinheiro não ingressa no caixa antes da liquidação.
- A data inicial imutável da carreira limita a primeira competência. Contratos iniciais sem datas individuais são ancorados nessa origem conforme o resolvedor existente; não se usa relógio do computador ou data mundial mutável como início histórico.
- Novos termos temporais de atleta ou funcionário exigem vínculo efetivo, clube pagador, pessoa, valor, origem e vigência auditáveis. O perfil editorial de treinador e `despesas_mensais_previstas` não demonstram contratação efetiva: não autorizam despesa salarial. A infraestrutura aceita contratos de funcionários quando uma tarefa futura os fornecer.

## TV e patrocínios iniciais

- `financial_data.televisao.valor_anual` é a distribuição calibrada para o clube no catálogo oficial. Suas doze parcelas mensais constituem apenas a **primeira temporada contratada/distribuída**. O catálogo não contém termo de renovação ou parâmetros efetivos para uma divisão/porte posterior. Não se cria crédito contratual fixo para os anos seguintes; uma futura regra de atualização deverá fornecer o contrato ou a distribuição da nova temporada.
- Cada clube tem um patrocínio inicial `master` e um `comum`, com duração de dois anos e parcelas mensais no catálogo vigente. `propostas_patrocinio` são ofertas e não geram receita. A função de domínio admite periodicidade anual para contratos futuros, mas não inventa pagamentos anuais no catálogo atual.
- O valor anual é repartido em centavos com soma exata e resto atribuído de forma determinística às primeiras parcelas, quando não houver valor de parcela explícito. Não há simultaneamente crédito anual integral e créditos mensais da mesma origem. A obrigação a receber é registrada antes ou no vencimento; o caixa muda somente na liquidação.

## Escopo temporal da prova de cinco anos

A progressão de 60 competências demonstra geração, vencimento, expiração, inadimplência, idempotência, recuperação e ausência de cobrança após o fim de cada termo. Após as 12 parcelas da TV inicial e as 24 parcelas dos patrocínios iniciais, a ausência de contrato novo é **ausência de receita contratual**, não uma previsão econômica de receita zero para o jogo futuro. O relatório econômico distingue os contratos fixados das fontes futuras ainda não implementadas.
