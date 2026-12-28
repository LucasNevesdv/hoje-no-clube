# TASK-027 · retomada da R4 no PC T

- Estado `EM_ANDAMENTO`, base remota `5e03be463740fa3586412786afe5b77814fb1823`, worktree de integração `C:\w\t027r4`.
- A agenda perdeu estado em outro processo na base. O recorte durável passou 8/8 após o reaproveitamento dos planos SQL. No restart físico, o leitor offline falhou por indisponibilidade e outro leitor recuperou a revisão 2 e a remarcação depois da volta. Os dois formatos de carreira legada e suas cópias foram conferidos. [Durabilidade](qa-durabilidade.md)
- O financeiro reproduziu 12 HTTP 500 em três cenários. O recorte nativo passou 26/26 e o Chromium financeiro passou cinco provas com zero 5xx. Duas injeções controladas foram detectadas pelo observador e devolveram código 1 no ensaio temporário. [Antes](financeiro-antes.md) · [Reteste](financeiro-reteste.md)
- Os 16 IDs históricos têm casos individuais. As 17 provas esportivas geraram 15 falhas na R3 e passaram na R4. No navegador, seis defeitos foram reproduzidos e dois IDs já atendiam ao comportamento esperado. A primeira suíte integrada encontrou o papel acessível do modal de exclusão ausente e a correção passou no caso QA-23 dedicado. [Matriz](qa16.json) · [Provas do QA](qa-baseline.md)
- No PC T, quatro meses oficiais cruzados preservaram os limites do relógio. Medianas da R4 de 42,06 ms no dia comum, 2,260 s no fechamento e 43,21 ms na virada. [Medições](desempenho.md)
- Próximos gates desta revisão em andamento: conclusão das suítes ordinárias em QA, publicação da candidata e verificação do mesmo SHA pela CI e pelo GPT-6.2 Sol.
- Aceite da TASK-026 preservado. Aceite pessoal da TASK-027 em aberto. TASK-028 `NAO_INICIADA`.
