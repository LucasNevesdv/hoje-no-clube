# TASK-027 R4 · superfícies de regressão

Inventário de entrada a partir de `frontend/src/app.tsx`, `frontend/src/features/saves/saves-screen.tsx` e das rotas registradas em `backend/src/presentation/http/`. A tabela delimita ações existentes e indica as provas que precisam ser conferidas no candidato.

| Superfície entregue | Entradas e ações | Estados e fronteiras a conferir |
| --- | --- | --- |
| Sessão e orientação | Login, verificação e encerramento de sessão. Retomar tela, recarregar e girar telefone. | Credencial inválida, expiração, outra conta, erro retomável, retrato e paisagem. |
| Meus saves e nova carreira | Listar cinco vagas, criar, pesquisar liga e clube, continuar, renomear, excluir, cancelar e tentar novamente a inicialização. API em `/saves` e `/catalog/selection/`. | País atual e outro país, foco em lista longa, Enter com nome vazio, corrida entre abas pela vaga, limite de cinco, exclusão cancelada e confirmada em QA, entrada anual e cruzada. |
| Central | Abrir a carreira autenticada, mudar de carreira, atualizar detalhes, ler saldo e próximo compromisso, continuar o dia e retomar job. API em `/saves/:saveId/world-time`. | Save ausente ou de outra conta, base incompatível, erro recuperável, resposta antiga após troca de save, clique repetido e data atual. |
| Elenco e ficha | Busca, filtros, paginação, ordenação, ficha por ocorrência e retorno. A API de mundo também consulta atletas livres, clubes, tabela e elenco. | Vazio, nomes NFC/NFD e homônimos, links diretos, histórico, valor/periodicidade, duração e vigência, teclado e toque. |
| Táticas | Escalação, recomendação, formação, escolhas salvas, rascunho, retorno e recarga. API em `/saves/:saveId/tactics`. | 24 formações, banco de 15, troca por toque, suspensão por competição, save conflitante, revisão obsoleta e desistência. |
| Financeiro | Prévia, menu da central, resumo e visão completa, extrato paginado, prazos, parcelas, pagamentos e simulação. API em `/saves/:saveId/finance/clubs/:clubId/`. | Caixa zero e centavos, atraso de resposta, mês e ano, erro conhecido, nova tentativa, trilha de rede, diferenças entre contas e entre formatos do save. |
| Agenda e recuperação | Publicar, remarcar, adiar e ler pelo serviço de aplicação. Copiar, diagnosticar e carregar cópia pelo contrato de recuperação já existente. | Processos separados, revisão, replay, falha após commit, exclusão, dados legados, retomada e restart do PostgreSQL isolado. A interface do calendário e a simulação de partidas pertencem a tarefas posteriores. |

Os painéis informativos sem ação entregue ficam identificados como tais. As provas P01–P14 e F01–F09, o [registro das reproduções](qa-baseline.md) e a [matriz QA-16](qa16.json) distinguem o inventário do que foi executado com evidência.
