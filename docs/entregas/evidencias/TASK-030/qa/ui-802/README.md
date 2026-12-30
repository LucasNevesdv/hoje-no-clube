# Jogadores no navegador — SHA corretivo 802fcffd

**Confirmado:** 4 testes passaram, 0 falharam e 0 foram pulados em 42,1 s. HTTP 5xx: zero. Chromium 158.0.8127.18, Node 26, PostgreSQL 18.7.

Código publicado e remoto conferido: `802fcffd66c7d19416e39a9158082f0db00dccba`. Checkout isolado `C:/w/q30uf`, sem `.env`, dependências por junction. PostgreSQL real em `127.0.0.1:55477`, banco `gestor_futebol_test`, identidade `7725105350507342928`; migrations 0001–0091 em LF conferidas byte a byte pelo guard antes do teste e no inventário final. Nenhuma conexão aos bancos originais.

Comando: `npm run test:e2e -- task030-players --output <diretório privado novo>`, por `run-tests.ps1` e `ctx55477-final.ps1`, após `Confirm-Targets55477`. Entrada normal de API, frontend e um worker, portas 4450 e 5450. Credenciais e logs completos ficaram fora do Git.

Os quatro casos combinam modelos `snapshot_v1` e `catalog_base_v2` com desktop 1440 × 900 e telefone em paisagem 844 × 390, identificado com toque e modo móvel. O caminho real foi login → Meus jogos → Continuar → clube → Elenco → Escalação; houve teclado/toque, pesquisa vazia, recarga, segunda aba e mudança para retrato e retorno. Cada caso verifica lesão, suspensão na liga, elegibilidade distinta na copa e recuperação persistida com o worker real e fixture explícita aplicada pelo store da TASK-030.

Esta rodada acrescenta um titular com vínculo válido e legado `condicao_fisica: null`. API e campo indicam disponibilidade desconhecida; o campo mostra **“Condição física desconhecida”**, sem “Sem vínculo ativo” nem “Atleta transferido”. O backend rejeita sua inclusão entre titulares e reservas, além dos casos de lesão e suspensão: seis rejeições 422 por caso, com identidades e motivos exatos. A tabela canônica estrita não foi adulterada.

As 12 capturas PNG são reais, com o login mascarado. Os quatro JSON contêm respostas HTTP selecionadas, estado SQL antes/depois, contextos de competição, rejeições e configuração do navegador. O inventário final prova a remoção apenas das contas próprias da fixture, com zero contas, saves, estados de saúde, disciplina e lotes restantes; os catálogos QA preparados permanecem.

Limitação: esta rodada prova o legado com valor NULL. O achado posterior do revisor sobre **chave ausente** ainda requer regressão no próximo SHA corretivo; não é coberto por substituir o caso NULL. A projeção de efeitos é fixture QA com o store real, sem afirmar publicação ou atomicidade oficial da TASK-032. As falhas anteriores de montagem e de oráculo continuam preservadas em `../ui-a7`; não foram classificadas como defeitos do produto.

Parecer: os quatro fluxos selecionados passaram neste SHA; o gate final da TASK-030 permanece pendente de regressão de chave ausente, C20, demais oráculos e revisão independente.
