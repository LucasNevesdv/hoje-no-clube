# Restauração do catálogo ativo após E2E — PC T, 22/12/2026

O E2E amplo roda em modo de fixture para cobrir os testes de saves. O wrapper do servidor deve restaurar a versão que estava ativa ao iniciar; o postflight encontrou a fixture ativa (`54027f3487d332f25db6923aa5611d18053f18b7adc6dd266ed7dd156825d26c`), então a publicação foi suspensa para restabelecer o estado oficial no QA.

Antes de alterar o apontador, o script verificou no cluster `7722108184948354668`, porta 5434, banco `gestor_futebol_test`, owner `futebas_migrator` e marcador `futebas:task-004:test`: zero contas, saves, cópias e jobs; SHA oficial completo e contagens exatas (96 países, 200 divisões, 3.326 clubes, 78.405 jogadores, 8.232 templates). Não removeu nem reimportou dados. Em uma transação, desativou a versão ativa e ativou `d57a1f7585961cfac7444b9881f57eb3af210dd6c8150f5f47596d4696f31987`.

A verificação posterior confirmou uma única versão ativa, o SHA oficial e os mesmos dados/contagens, além de zero contas/saves/cópias/jobs. O `pg_hba.conf` foi restaurado ao SHA256 `31D448B0A1AC990CEFCEDAF037BACE7EF9ADD9A3A57B5442A0F0FE3241621647`. Resultado estruturado: [qa-final-postflight.json](qa-final-postflight.json).
