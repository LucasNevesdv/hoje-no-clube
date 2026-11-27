export type Club = {
  id: string;
  name: string;
  shortName: string;
  crest: string;
  colors: { primary: string; secondary: string };
};

export type DemoPlayer = {
  id: string;
  name: string;
  position: string;
  number?: number;
  photo?: string;
  status: 'titular' | 'reserva' | 'observado';
  provenance: 'real-photo' | 'generated-demo';
};

export type Notice = {
  id: string;
  title: string;
  detail: string;
  kind: 'suspension' | 'market';
  to: string;
};

export type NewsItem = {
  id: string;
  source: 'partida' | 'jogador' | 'coletiva';
  time: string;
  title: string;
  excerpt: string;
  subject: string;
  mood?: { label: string; amount: number };
};

export type CalendarItem = {
  id: string;
  date: string;
  competition: string;
  stage: string;
  opponent?: string;
  venue?: string;
  state: 'confirmed' | 'awaiting-opponent' | 'eliminated';
  opensMatch: boolean;
};

export const controlledClub: Club = {
  id: 'palmeiras',
  name: 'Sociedade Esportiva Palmeiras',
  shortName: 'Palmeiras',
  crest: '/assets/clubs/palmeiras.svg',
  colors: { primary: '#16844b', secondary: '#f4f0db' },
};

export const nextOpponent: Club = {
  id: 'corinthians',
  name: 'Sport Club Corinthians Paulista',
  shortName: 'Corinthians',
  crest: '/assets/clubs/corinthians-2026.png',
  colors: { primary: '#ed1c2e', secondary: '#ffffff' },
};

export const scenario = {
  provenance: 'Cenário local determinístico para demonstração da T01. Partidas, estatísticas, operações, calendário e efeitos de moral abaixo são sintéticos.',
  dateIso: '2026-03-18',
  dateLabel: 'Quarta-feira, 18 de março de 2026',
  shortDate: '18 MAR 2026',
  club: controlledClub,
  opponent: nextOpponent,
  match: {
    dateLabel: 'Sábado, 21 de março · 18:30',
    competition: 'Campeonato Brasileiro · Rodada 8',
    venue: 'Allianz Parque',
    homeClubId: controlledClub.id,
    restDays: 3,
    kickoff: '18:30',
    deterministicScore: '2 — 1',
  },
  alerts: [
    {
      id: 'suspension-caio',
      title: 'Titular suspenso',
      detail: 'Caio Nascimento · 3º cartão amarelo',
      kind: 'suspension',
      to: '/elenco?view=escalacao',
    },
    {
      id: 'offer-expiry',
      title: 'Proposta vence hoje',
      detail: 'R$ 8,4 mi por Lucas Esteves · análise pendente',
      kind: 'market',
      to: '/transferencias',
    },
  ] satisfies Notice[],
  players: [
    {
      id: 'caio-nascimento',
      name: 'Caio Nascimento',
      position: 'VOL',
      number: 8,
      status: 'titular',
      provenance: 'generated-demo',
    },
    {
      id: 'rafael-dias',
      name: 'Raphinha',
      position: 'PD',
      status: 'observado',
      photo: '/assets/players/raphinha.jpg',
      provenance: 'real-photo',
    },
    {
      id: 'mateus-silva',
      name: 'Mateus Silva',
      position: 'GOL',
      number: 1,
      status: 'titular',
      provenance: 'generated-demo',
    },
  ] satisfies DemoPlayer[],
  calendar: [
    {
      id: 'brasileirao-round-8',
      date: 'Sáb, 21 mar · 18:30',
      competition: 'Campeonato Brasileiro',
      stage: 'Rodada 8',
      opponent: nextOpponent.shortName,
      venue: 'Allianz Parque',
      state: 'confirmed',
      opensMatch: true,
    },
    {
      id: 'copa-do-brasil-quarterfinal',
      date: 'Qua, 8 abr · janela da fase',
      competition: 'Copa do Brasil',
      stage: 'Quartas de final',
      opponent: 'Adversário a definir',
      state: 'awaiting-opponent',
      opensMatch: false,
    },
    {
      id: 'paulistao-final',
      date: 'Dom, 29 mar · janela da fase',
      competition: 'Campeonato Paulista',
      stage: 'Final',
      opponent: 'Clube eliminado',
      state: 'eliminated',
      opensMatch: false,
    },
  ] satisfies CalendarItem[],
  news: [
    {
      id: 'win-over-santos',
      source: 'partida',
      time: 'Seg, 16 mar · 09:20',
      title: 'Vitória na Vila aumenta a confiança para a semana',
      excerpt: 'O Palmeiras venceu por 2 a 0 e chega ao clássico com três dias de recuperação.',
      subject: 'Palmeiras 2 × 0 Santos',
      mood: { label: 'Moral do grupo', amount: 2 },
    },
    {
      id: 'caio-interview',
      source: 'jogador',
      time: 'Ter, 17 mar · 14:05',
      title: 'Caio Nascimento fala sobre a disputa por espaço',
      excerpt: 'O volante destacou a preparação do elenco e a importância da concentração no clássico.',
      subject: 'Caio Nascimento',
      mood: { label: 'Confiança', amount: 1 },
    },
    {
      id: 'press-conference',
      source: 'coletiva',
      time: 'Qua, 18 mar · 11:40',
      title: 'Treinador pede equilíbrio no Choque-Rei',
      excerpt: 'Na coletiva, o técnico ressaltou a recuperação física e a atenção às bolas paradas.',
      subject: 'Coletiva pré-jogo',
    },
  ] satisfies NewsItem[],
} as const;

export const matchTimeline = [
  { minute: '12’', event: 'Gol · Palmeiras', player: 'Atacante da demonstração' },
  { minute: '39’', event: 'Gol · Corinthians', player: 'Atacante da demonstração' },
  { minute: '74’', event: 'Gol · Palmeiras', player: 'Atacante da demonstração' },
] as const;
