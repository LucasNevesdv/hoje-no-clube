import { scenario, type CalendarItem, type DemoPlayer, type NewsItem, type Notice } from '../data/scenario';

export type Destination = {
  slug: string;
  title: string;
  eyebrow: string;
  description: string;
  icon: string;
};

export const destinations: Destination[] = [
  { slug: 'calendario', title: 'Calendário', eyebrow: 'AGENDA', description: 'Jogos, fases e janelas da temporada.', icon: 'calendar' },
  { slug: 'base', title: 'Base', eyebrow: 'FORMAÇÃO', description: 'Captação, avaliação e juniores.', icon: 'users' },
  { slug: 'transferencias', title: 'Transferências', eyebrow: 'MERCADO', description: 'Propostas, alvos e negociações.', icon: 'arrow-left-right' },
  { slug: 'financeiro', title: 'Financeiro', eyebrow: 'CLUBE', description: 'Caixa, receitas e projeção.', icon: 'wallet' },
  { slug: 'estadio', title: 'Estádio', eyebrow: 'INFRAESTRUTURA', description: 'Capacidade, mando e obras.', icon: 'landmark' },
  { slug: 'bilheteria', title: 'Bilheteria', eyebrow: 'RECEITA DE JOGO', description: 'Ingressos e preços por competição.', icon: 'ticket' },
  { slug: 'trofeus', title: 'Troféus', eyebrow: 'CONQUISTAS', description: 'Galeria do clube e do dirigente.', icon: 'trophy' },
  { slug: 'estatisticas', title: 'Estatísticas', eyebrow: 'NÚMEROS', description: 'Temporada, clube e atletas.', icon: 'chart' },
  { slug: 'redes-sociais', title: 'Redes sociais', eyebrow: 'JORNAL DA SEMANA', description: 'Repercussões do mundo do save.', icon: 'message' },
  { slug: 'elenco', title: 'Elenco', eyebrow: 'VESTIÁRIO', description: 'Escalação e disponibilidade.', icon: 'shirt' },
  { slug: 'partida', title: 'Próxima partida', eyebrow: 'DIA DE JOGO', description: `Palmeiras × ${scenario.opponent.shortName}.`, icon: 'play' },
  { slug: 'funcionarios', title: 'Funcionários', eyebrow: 'COMISSÃO', description: 'Treinador e diretor de futebol.', icon: 'briefcase' },
  { slug: 'contratos', title: 'Contratos', eyebrow: 'VÍNCULOS', description: 'Salários, prazos e multas.', icon: 'file' },
  { slug: 'patrocinadores', title: 'Patrocinadores', eyebrow: 'PARCERIAS', description: 'Master, parceiros e metas.', icon: 'badge' },
  { slug: 'outras-competicoes', title: 'Outras competições', eyebrow: 'MUNDO DO SAVE', description: 'Acompanhe torneios de outras associações.', icon: 'globe' },
];

export function getNotices(enabled = true): Notice[] {
  return enabled ? scenario.alerts : [];
}

export function getCalendarItems(): CalendarItem[] {
  return [...scenario.calendar];
}

export function getWeeklyNews(): NewsItem[] {
  return scenario.news;
}

export function getSuspendedPlayers(): DemoPlayer[] {
  return scenario.players.filter((player) => player.id === 'palmeiras-marlon-freitas');
}

export function getDestination(slug: string): Destination | undefined {
  return destinations.find((destination) => destination.slug === slug);
}
