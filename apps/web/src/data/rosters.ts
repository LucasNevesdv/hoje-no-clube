export type ClubId = 'palmeiras' | 'corinthians';
export type PlayerSituation = 'professional' | 'loaned-in' | 'loaned-out';
export type Availability = 'traveling' | 'suspended' | 'injured' | 'not-traveled' | 'not-confirmed';

export type PlayerRecord = {
  id: string;
  clubId: ClubId;
  name: string;
  position: string;
  number?: number;
  situation: PlayerSituation;
  availability: Availability;
  photo?: string;
  photoSource?: string;
  portraitStatus: 'verified' | 'not-found-in-current-package' | 'not-reviewed' | 'technical-error';
  loan?: { club: string; until: string; note?: string };
};

const palmeirasSource = 'https://www.palmeiras.com.br/elenco/';
const cbfCorinthiansSource = 'https://www.cbf.com.br/futebol-brasileiro/times/campeonato-brasileiro/serie-a/2026/20001';
const cbfSquadSource = 'https://www.cbf.com.br/futebol-brasileiro/jogos/campeonato-brasileiro/serie-a/2026/atletico-mineiro-x-corinthians/832246?view=escalacao';
const cbfProfileIds: Record<string, string> = {
  'kaue-camargo': '637364', matheuzinho: '565578', 'matheus-bidu': '502230',
  'breno-bidon': '660172', charles: '407683', 'matheus-pereira': '337270',
  guilherme: '710356', 'memphis-depay': '883905', 'pedro-raul': '502361',
  vitinho: '307245',
};

const pal = (id: string, name: string, position: string, number: number, file: string): PlayerRecord => ({
  id: `palmeiras-${id}`,
  clubId: 'palmeiras', name, position, number, situation: 'professional', availability: 'not-confirmed',
  photo: `/assets/players/palmeiras/${file}.png`, photoSource: palmeirasSource, portraitStatus: 'verified',
});

const cor = (
  id: string, name: string, position: string, number: number | undefined,
  availability: Availability, photo?: string, situation: PlayerSituation = 'professional',
  portraitStatus: PlayerRecord['portraitStatus'] = 'not-reviewed',
): PlayerRecord => ({
  id: `corinthians-${id}`, clubId: 'corinthians', name, position, number, situation, availability,
  photo: photo ? `/assets/players/corinthians/${photo}.png` : undefined,
  photoSource: photo ? cbfProfileIds[id]
    ? `https://www.cbf.com.br/futebol-brasileiro/atletas/campeonato-brasileiro/serie-a/2026/${cbfProfileIds[id]}`
    : cbfCorinthiansSource : portraitStatus === 'technical-error' ? cbfCorinthiansSource : undefined,
  portraitStatus: photo ? 'verified' : portraitStatus,
});

export const palmeirasPlayers: PlayerRecord[] = [
  pal('bruno-bertinato', 'Bruno Bertinato', 'GOL', 21, 'bruno-bertinato'),
  pal('carlos-miguel', 'Carlos Miguel', 'GOL', 1, 'carlos-miguel'),
  pal('marcelo-lomba', 'Marcelo Lomba', 'GOL', 14, 'marcelo-lomba'),
  pal('alexander-barboza', 'Alexander Barboza', 'ZAG', 2, 'alexander-barboza'),
  pal('benedetti', 'Benedetti', 'ZAG', 43, 'benedetti'),
  pal('bruno-fuchs', 'Bruno Fuchs', 'ZAG', 3, 'bruno-fuchs'),
  pal('gustavo-gomez', 'Gustavo Gómez', 'ZAG', 15, 'gustavo-gomez'),
  pal('murilo', 'Murilo', 'ZAG', 26, 'murilo'),
  pal('agustin-giay', 'Agustín Giay', 'LD', 4, 'agustin-giay'),
  pal('khellven', 'Khellven', 'LD', 12, 'khellven'),
  pal('arthur', 'Arthur', 'LE', 56, 'arthur'),
  pal('jefte', 'Jefté', 'LE', 6, 'jefte'),
  pal('joaquin-piquerez', 'Joaquín Piquerez', 'LE', 22, 'joaquin-piquerez'),
  pal('andreas-pereira', 'Andreas Pereira', 'MC', 8, 'andreas-pereira'),
  pal('emiliano-martinez', 'Emiliano Martínez', 'MC', 32, 'emiliano-martinez'),
  pal('felipe-anderson', 'Felipe Anderson', 'MC', 7, 'felipe-anderson'),
  pal('larson', 'Larson', 'MC', 48, 'larson'),
  pal('lucas-evangelista', 'Lucas Evangelista', 'MC', 30, 'lucas-evangelista'),
  pal('marlon-freitas', 'Marlon Freitas', 'VOL', 17, 'marlon-freitas'),
  pal('mauricio', 'Mauricio', 'MC', 18, 'mauricio'),
  pal('jhon-arias', 'Jhon Arias', 'ATA', 11, 'jhon-arias'),
  pal('lopez', 'López', 'ATA', 42, 'lopez'),
  pal('paulinho', 'Paulinho', 'ATA', 10, 'paulinho'),
  pal('ramon-sosa', 'Ramón Sosa', 'ATA', 19, 'ramon-sosa'),
  pal('vitor-roque', 'Vitor Roque', 'ATA', 9, 'vitor-roque'),
];

export const palmeirasLoanedOut: PlayerRecord[] = [
  { id: 'palmeiras-aranha', clubId: 'palmeiras', name: 'Aranha', position: 'GOL', situation: 'loaned-out', availability: 'not-confirmed', portraitStatus: 'not-reviewed', loan: { club: 'Moreirense', until: '30 jun 2027' } },
  { id: 'palmeiras-bruno-rodrigues', clubId: 'palmeiras', name: 'Bruno Rodrigues', position: 'ATA', situation: 'loaned-out', availability: 'not-confirmed', portraitStatus: 'not-reviewed', loan: { club: 'Cruzeiro', until: '31 dez 2026' } },
  { id: 'palmeiras-caio-paulista', clubId: 'palmeiras', name: 'Caio Paulista', position: 'LE', situation: 'loaned-out', availability: 'not-confirmed', portraitStatus: 'not-reviewed', loan: { club: 'Grêmio', until: '31 dez 2026' } },
  { id: 'palmeiras-gilberto', clubId: 'palmeiras', name: 'Gilberto', position: 'LD', situation: 'loaned-out', availability: 'not-confirmed', portraitStatus: 'not-reviewed', loan: { club: 'Athletico-PR', until: '31 dez 2026' } },
  { id: 'palmeiras-luighi', clubId: 'palmeiras', name: 'Luighi', position: 'ATA', situation: 'loaned-out', availability: 'not-confirmed', portraitStatus: 'not-reviewed', loan: { club: 'New York City FC', until: '31 dez 2026' } },
  { id: 'palmeiras-micael', clubId: 'palmeiras', name: 'Micael', position: 'ZAG', situation: 'loaned-out', availability: 'not-confirmed', portraitStatus: 'not-reviewed', loan: { club: 'Inter Miami', until: '31 dez 2026' } },
  { id: 'palmeiras-raphael-veiga', clubId: 'palmeiras', name: 'Raphael Veiga', position: 'MC', situation: 'loaned-out', availability: 'not-confirmed', portraitStatus: 'not-reviewed', loan: { club: 'América-MEX', until: '31 dez 2026' } },
  { id: 'palmeiras-romulo', clubId: 'palmeiras', name: 'Rômulo', position: 'MC', situation: 'loaned-out', availability: 'not-confirmed', portraitStatus: 'not-reviewed', loan: { club: 'Novorizontino', until: '31 dez 2026' } },
  { id: 'palmeiras-sorriso', clubId: 'palmeiras', name: 'Sorriso', position: 'ATA', situation: 'loaned-out', availability: 'not-confirmed', portraitStatus: 'not-reviewed', loan: { club: 'Al Fateh', until: '30 jun 2027' } },
];

export const corinthiansPlayers: PlayerRecord[] = [
  cor('hugo-souza', 'Hugo Souza', 'GOL', 1, 'traveling'),
  cor('felipe-longo', 'Felipe Longo', 'GOL', 40, 'traveling'),
  cor('kaue-camargo', 'Kauê Camargo', 'GOL', 51, 'traveling', undefined, 'professional', 'technical-error'),
  cor('matheuzinho', 'Matheuzinho', 'LD', 2, 'traveling', 'matheuzinho'),
  cor('pedro-milans', 'Pedro Milans', 'LD', 20, 'traveling'),
  cor('matheus-bidu', 'Matheus Bidu', 'LE', 21, 'traveling', undefined, 'professional', 'technical-error'),
  cor('fabrizio-angileri', 'Fabrizio Angileri', 'LE', 26, 'traveling'),
  cor('gustavo-henrique', 'Gustavo Henrique', 'ZAG', 13, 'traveling'),
  cor('andre-ramalho', 'André Ramalho', 'ZAG', 5, 'traveling'),
  cor('joao-pedro-tchoca', 'João Pedro Tchoca', 'ZAG', 4, 'traveling'),
  cor('raniele', 'Raniele', 'VOL', 14, 'traveling'),
  cor('andre-luiz', 'André Luiz', 'MC', 49, 'traveling'),
  cor('alex-santana', 'Alex Santana', 'MC', 80, 'traveling'),
  cor('breno-bidon', 'Breno Bidon', 'MC', 7, 'traveling', undefined, 'professional', 'technical-error'),
  cor('rodrigo-garro', 'Rodrigo Garro', 'MC', 8, 'traveling'),
  cor('charles', 'Charles', 'VOL', 35, 'traveling', 'charles'),
  cor('matheus-pereira', 'Matheus Pereira', 'MC', 23, 'traveling', 'matheus-pereira', 'loaned-in'),
  cor('kaio-cesar', 'Kaio César', 'ATA', 37, 'traveling', undefined, 'loaned-in'),
  cor('guilherme', 'Guilherme', 'ATA', 56, 'traveling', undefined, 'professional', 'technical-error'),
  cor('memphis-depay', 'Memphis Depay', 'ATA', 10, 'traveling', 'memphis-depay'),
  cor('pedro-raul', 'Pedro Raul', 'ATA', 18, 'traveling', 'pedro-raul'),
  cor('jesse-lingard', 'Jesse Lingard', 'ATA', 77, 'traveling'),
  cor('vitinho', 'Vitinho', 'ATA', 11, 'traveling', 'vitinho'),
  cor('dieguinho', 'Dieguinho', 'ATA', 61, 'traveling'),
  cor('yuri-alberto', 'Yuri Alberto', 'ATA', 9, 'suspended'),
  cor('andre-carrillo', 'André Carrillo', 'MC', 19, 'suspended', undefined, 'professional', 'technical-error'),
  cor('gabriel-paulista', 'Gabriel Paulista', 'ZAG', 3, 'injured'),
  cor('allan', 'Allan', 'VOL', 29, 'not-traveled', undefined, 'loaned-in'),
  cor('hugo-farias', 'Hugo', 'LE', 46, 'not-traveled', undefined, 'professional', 'technical-error'),
  cor('zakaria-labyad', 'Zakaria Labyad', 'MEI', 52, 'injured'),
  cor('kayke', 'Kayke', 'ATA', undefined, 'injured', undefined, 'professional', 'technical-error'),
  cor('bahia', 'Luiz Gustavo Lemos Carvalho (Bahia)', 'N/D', 54, 'not-confirmed', undefined, 'professional', 'technical-error'),
  cor('nicollas-melo', 'Nícollas Melo', 'N/D', undefined, 'not-confirmed', undefined, 'professional', 'technical-error'),
  cor('yago', 'Yago', 'N/D', undefined, 'not-confirmed', 'yago'),
  cor('joao-vitor', 'João Vitor', 'N/D', undefined, 'not-confirmed'),
  cor('iago-machado', 'Iago Machado', 'N/D', undefined, 'not-confirmed'),
  cor('gustavo-milani', 'Gustavo Milani', 'N/D', undefined, 'not-confirmed'),
  cor('luiz-fernando', 'Luiz Fernando', 'N/D', undefined, 'not-confirmed'),
  cor('matheus-correa', 'Matheus Corrêa', 'N/D', undefined, 'not-confirmed'),
];

export const corinthiansLoanedOut: PlayerRecord[] = [
  { id: 'corinthians-matheus-donelli', clubId: 'corinthians', name: 'Matheus Donelli', position: 'GOL', situation: 'loaned-out', availability: 'not-confirmed', portraitStatus: 'not-reviewed', loan: { club: 'Shabab Al-Ahli', until: '31 dez 2026' } },
  { id: 'corinthians-caca', clubId: 'corinthians', name: 'Cacá', position: 'ZAG', situation: 'loaned-out', availability: 'not-confirmed', portraitStatus: 'not-reviewed', loan: { club: 'Vitória', until: '31 dez 2026', note: 'metas de compra atingidas; venda encaminhada, condicionada à permanência do Vitória na Série A' } },
  { id: 'corinthians-felix-torres', clubId: 'corinthians', name: 'Félix Torres', position: 'ZAG', situation: 'loaned-out', availability: 'not-confirmed', portraitStatus: 'not-reviewed', loan: { club: 'Internacional', until: '31 dez 2026' } },
  { id: 'corinthians-diego-palacios', clubId: 'corinthians', name: 'Diego Palacios', position: 'LE', situation: 'loaned-out', availability: 'not-confirmed', portraitStatus: 'not-reviewed', loan: { club: 'Universidad Católica', until: '31 dez 2026' } },
  { id: 'corinthians-ryan-gustavo', clubId: 'corinthians', name: 'Ryan Gustavo', position: 'VOL', situation: 'loaned-out', availability: 'not-confirmed', portraitStatus: 'not-reviewed', loan: { club: 'Fortaleza', until: '31 dez 2026' } },
];

export const allPlayers = [...palmeirasPlayers, ...palmeirasLoanedOut, ...corinthiansPlayers, ...corinthiansLoanedOut];
export const rosterSources = {
  palmeiras: [palmeirasSource],
  corinthians: [
    cbfCorinthiansSource,
    cbfSquadSource,
    'https://ge.globo.com/futebol/times/corinthians/noticia/2026/11/24/com-garro-corinthians-chega-a-belo-horizonte-para-jogo-contra-o-atletico-mg-veja-relacionados.ghtml',
    'https://ge.globo.com/google/amp/futebol/times/corinthians/noticia/2026/10/28/stabile-buscara-candidatos-a-presidencia-do-corinthians-para-debater-renovacoes-no-elenco.ghtml',
    'https://ge.globo.com/futebol/times/corinthians/noticia/2026/11/19/corinthians-quer-manter-kaio-cesar-e-faz-reunioes-por-renovacao-mas-aguarda-novo-presidente.ghtml',
    'https://centraldotimao.com.br/noticias/confira-como-estao-os-atletas-emprestados-pelo-corinthians/',
  ],
  asOf: '2026-11-26',
} as const;
