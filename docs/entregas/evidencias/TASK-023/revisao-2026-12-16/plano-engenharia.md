# Plano aprovado pelo coordenador — revisão TASK-023

Baseline: `a1fe9aaaad423e43c996768188002451843ed998`. O engenheiro atuou somente em leitura, sem testes ou banco, e confirmou os quatro caminhos estáticos da revisão. A reprodução de execução é responsabilidade do QA, antes da edição do produto.

## Decisões

1. Extrair a carga e a geração de compromissos recorrentes da TASK-022 para compartilhamento entre worker e projeção. Carregar a fotografia contratual efetiva uma vez por consulta e gerar competências em memória. Não materializar obrigações futuras em GET nem copiar fórmulas.
2. Combinar obrigações persistidas abertas com compromissos contratuais ausentes. A consulta de identidades inclui os liquidados. Usar a identidade econômica existente `(sourceType, sourceId, installmentNumber)` por conta/save; os hashes já contêm clube/termo/competência. Persistido prevalece; divergência de valor na mesma identidade exige diagnóstico. Homônimos permanecem separados.
3. Fonte salarial: snapshots/base preparada, overrides, termos datados e cortes. Reusar origem da carreira, resolvedores de datas, `salaryForCompetence` e `initialRevenueForCompetence`. TV e patrocínio iniciais usam o catálogo fixado; não há writer comercial substituto neste módulo. Nenhuma renovação fictícia.
4. Leitura limitada ao clube e sujeitos pertinentes. Seleções indexáveis para elenco original, chegadas por overrides e termos datados; preservar a lista original imutável usada no sorteio inicial. Trajetória completa somente dos sujeitos selecionados. `summary` continua sem projeção anual. Uma UoW `REPEATABLE READ READ ONLY` para o painel.
5. Simulação informativa no backend com a mesma regra salarial `[início,fim)` e arredondamento da folha real. Retirar a fórmula concorrente do frontend. Inputs/outputs em centavos e datas; nenhuma escrita econômica.
6. Integrar ao comando `pay-category` existente. A resposta já contém saldo inicial/final, pagos, pendências, primeiro impagável e categorias remanescentes. UI mantém chave, save, categoria e corpo da tentativa incerta para retry; conflito exige atualizar e confirmar novamente. Bloquear envio acidental concorrente; backend continua autoridade. Reconsultar painel/card após confirmação.
7. Totalizar por categoria antes de paginar, pelas contas `operational_revenue` e `operational_expense`; resolver estorno pela natureza e categoria do original. Separar transferência, financiamento e Outros; conciliar cash e infrastructure_debt. UUID técnico permanece no HTTP, sem ser descrição principal na tela.

## Alternativas rejeitadas

- Criar as doze competências no banco para exibir previsão: gera efeitos indevidos, fixa folha antes de conhecer responsabilidade e altera recovery.
- Implementar fórmulas separadas no projetor/simulador: cria divergência de datas, parcelas e centavos com o worker.

## Provas e limites

- Janeiro: 20 mi de caixa + 30 mi de TV + 18 mi de patrocínio − 36 mi de salários = 32 mi no ano. O baseline pode mostrar 20 mi (nenhuma obrigação) ou 24 mi (apenas receitas de janeiro materializadas).
- Materialização não deve mudar a previsão sem decisão econômica nova. Liquidação move o dinheiro para caixa e remove o futuro correspondente uma única vez.
- Cobrir dois formatos, julho, dezembro, fevereiro bissexto, fim/renovação/transferência, proporcionalidade, pagamento anual, homônimos, obrigações já pagas ou futuras materializadas, vencidos e reprocessamento.
- D02: Ana 60, Bruno 50, Carlos 10, caixa 100 → só Ana paga, caixa 40; zero/exato/suficiente, outra categoria, duas abas, retry após resposta perdida, troca de save e sessão expirada.
- Não existe writer de empréstimos com responsabilidade salarial compartilhada. A migration 0026 impede termos simultâneos do mesmo sujeito, inclusive em clubes diferentes. Consumir os termos/obrigações efetivamente representados; não criar writers/rateios de outra task.

Ordem: QA baseline → desenvolvedor (único editor de produto) → revisão independente → QA adversarial e gates finais. Revisão e QA podem pedir correção ao mesmo desenvolvedor; o coordenador controla exclusividade de edição e do banco. TASK-024 e aceite de Lucas permanecem fora da execução.
