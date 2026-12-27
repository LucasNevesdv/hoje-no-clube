# TASK-024 · Fechamento em até cinco segundos

Em 27/12/2026, Lucas reduziu para **5.000 ms** o limite de cada fechamento e virada mensal com efeito financeiro. Cada dia comum mantém o limite de **1.500 ms**, inclusive o primeiro clique e a virada sem processamento mensal.

A aferição começa no clique ou toque real e termina quando a data está confirmada no PostgreSQL e a central permite a próxima ação com a data, a revisão e o caixa correspondentes. Cada avanço deve atender ao seu limite. O runner isolado usa o catálogo completo e o worker normal.

O clube do gestor mantém lançamentos individuais. Para a IA, os totais por clube, competência, categoria e vencimento são suficientes. O valor de uma receita ou de um salário pago fica no fato financeiro que o originou. A apresentação da contrapartida usa esse mesmo valor. Ao assumir outro clube, o detalhamento individual começa na posse e as dívidas anteriores mantêm seu saldo agregado.
