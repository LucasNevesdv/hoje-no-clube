const explicitDivisionNames: Readonly<Record<string, string>> = {
  betway_premiership: "Betway Premiership",
  motsepe_foundation_championship: "Motsepe Foundation Championship",
  kategoria_e_pare: "Kategoria e Parë",
  kategoria_superiore: "Kategoria Superiore",
  "2_bundesliga": "2. Bundesliga",
  "3_liga": "3. Liga",
  "2_liga": "2. Liga",
  saudi_pro_league: "Saudi Pro League",
  yelo_league: "Yelo League",
  serie_a: "Série A",
  serie_b: "Série B",
  serie_c: "Série C",
  serie_d: "Série D",
  primeira_divisao: "Primeira Divisão",
  segunda_divisao: "Segunda Divisão",
  primera_b_metropolitana: "Primera B Metropolitana",
  primera_division: "Primera División",
  primera_nacional: "Primera Nacional",
  torneo_federal_a: "Torneo Federal A",
  first_league_2_divisao: "First League · 2ª Divisão",
  premier_league_1_divisao: "Premier League · 1ª Divisão",
  a_league_men: "A-League Men",
  australian_championship: "Australian Championship",
  liga_de_ascenso_primera_b: "Liga de Ascenso · Primera B",
  liga_de_primera: "Liga de Primera",
  primeira_divisao_cypriot_first_division: "Primeira Divisão · Cypriot First Division",
  segunda_divisao_cypriot_second_division: "Segunda Divisão · Cypriot Second Division",
  k_league_1: "K League 1",
  k_league_2: "K League 2",
  league_one: "League One",
  league_two: "League Two",
  nifl_championship: "NIFL Championship",
  nifl_premiership: "NIFL Premiership",
  besta_deild_karla_1_divisao: "Besta deild karla · 1ª Divisão",
  lengjudeild_karla_1_deild_2_divisao: "Lengjudeild karla · 1. deild / 2ª Divisão",
  j1_league: "J1 League",
  j2_league: "J2 League",
  cymru_premier: "Cymru Premier",
  erovnuli_liga: "Erovnuli Liga",
  erovnuli_liga_2: "Erovnuli Liga 2",
  azadegan_league: "Azadegan League",
  persian_gulf_pro_league: "Persian Gulf Pro League",
  iraq_stars_league: "Iraq Stars League",
  iraqi_premier_division_league: "Iraqi Premier Division League",
  indian_football_league: "Indian Football League",
  indian_super_league: "Indian Super League",
  super_league_greece: "Super League Greece",
  super_league_greece_2: "Super League Greece 2",
  nemzeti_bajnoksag_i: "Nemzeti Bajnokság I",
  nemzeti_bajnoksag_ii: "Nemzeti Bajnokság II",
  philippines_football_league: "Philippines Football League",
  thai_league_1: "Thai League 1",
  thai_league_2: "Thai League 2",
  uzbekistan_pro_league: "Uzbekistan Pro League",
  uzbekistan_super_league: "Uzbekistan Super League",
  uae_first_division_league: "UAE First Division League",
  uae_pro_league: "UAE Pro League",
  china_league_one: "China League One",
  chinese_super_league: "Chinese Super League",
  qatar_stars_league: "Qatar Stars League",
  qatar_stars_league_2: "Qatar Stars League 2",
  nigeria_national_league: "Nigeria National League",
  nigeria_premier_football_league: "Nigeria Premier Football League",
  syrian_first_division: "Syrian First Division",
  syrian_premier_league: "Syrian Premier League",
  lebanese_premier_league: "Lebanese Premier League",
  lebanese_second_division: "Lebanese Second Division",
  jordanian_first_division_league: "Jordanian First Division League",
  jordanian_pro_league: "Jordanian Pro League",
  kuwaiti_division_one: "Kuwaiti Division One",
  kuwaiti_premier_league: "Kuwaiti Premier League",
  botola_pro: "Botola Pro",
  botola_pro_2: "Botola Pro 2",
  "1_divisao_meistriliiga": "Meistriliiga",
  "2_divisao_esiliiga": "Esiliiga",
  super_lig: "Süper Lig",
  tff_1_lig: "TFF 1. Lig",
  persha_liga: "Persha Liha",
  premier_liga: "Premier Liha",
  "1_divisao": "1ª Divisão",
  "2_divisao": "2ª Divisão",
  bundesliga: "Bundesliga",
  girabola: "Girabola",
  segundona: "Segundona",
  mls: "MLS",
  championship: "Championship",
  superliga: "Superliga",
  allsvenskan: "Allsvenskan",
  superettan: "Superettan",
  "division profesional (serie a)": "División Profesional · Serie A",
  "prva liga fbih (2a divisao - federacao)": "Prva Liga FBiH · 2ª Divisão (Federação)",
  "prva liga rs (2a divisao - republika srpska)": "Prva Liga RS · 2ª Divisão (República Srpska)",
  "wwin liga bih (1a divisao)": "WWin Liga BiH (1ª Divisão)",
  "league of ireland premier division (1a divisao)": "League of Ireland Premier Division (1ª Divisão)",
  "league of ireland first division (2a divisao)": "League of Ireland First Division (2ª Divisão)",
  "primera division": "Primera División",
  "division intermedia": "División Intermedia",
  segunda_division: "Segunda División",
  usl_championship: "USL Championship",
  "3f_superliga_1a_divisao": "3F Superliga · 1ª Divisão",
  "betinialiga_1st_division_2a_divisao": "BetiniaLiga · 1st Division · 2ª Divisão",
  liga_leumit_2a_divisao: "Liga Leumit · 2ª Divisão",
  ligat_haal_1a_divisao: "Ligat HaAl · 1ª Divisão",
  bgl_ligue_1_divisao: "BGL Ligue · 1ª Divisão",
  ehrenpromotion_2_divisao: "Ehrenpromotion · 2ª Divisão",
  prva_mfl_1_divisao: "Prva MFL · 1ª Divisão",
  vtora_mfl_2_divisao: "Vtora MFL · 2ª Divisão"
};

const tokenLabels: Readonly<Record<string, string>> = {
  a: "A", b: "B", c: "C", d: "D", e: "e",
  serie: "Série", divisao: "Divisão", primeira: "Primeira", segunda: "Segunda",
  terceira: "Terceira", quarta: "Quarta", quinta: "Quinta", sexta: "Sexta",
  setima: "Sétima", oitava: "Oitava", nona: "Nona", decima: "Décima",
  de: "de", da: "da", do: "do", das: "das", dos: "dos",
  liga: "Liga", division: "Division", divisional: "Divisional", league: "League",
  premier: "Premier", championship: "Championship", national: "National", super: "Super",
  first: "First", second: "Second", third: "Third", fourth: "Fourth",
  pro: "Pro", one: "One", two: "Two", three: "Three", men: "Men",
  fc: "FC", uae: "UAE", nifl: "NIFL", j1: "J1", j2: "J2", k: "K",
  ligue: "Ligue", bundesliga: "Bundesliga", seriea: "Série A",
  bgl: "BGL", mfl: "MFL", usl: "USL", "1a": "1ª", "2a": "2ª",
  grupo: "Grupo", grupos: "grupos"
};

/** Keep readable source names and translate common technical catalogue keys for the UI. */
export function formatDivisionDisplayName(name: string): string {
  const normalized = name.trim();
  if (!normalized) return normalized;
  const explicit = explicitDivisionNames[normalized.toLocaleLowerCase("en-US")];
  if (explicit) return explicit;
  if (!/[_/]/.test(normalized)) return normalized;
  return normalized.split("/").map((segment) => {
    const cleanSegment = segment.trim();
    const segmentOverride = explicitDivisionNames[cleanSegment.toLocaleLowerCase("en-US")];
    if (segmentOverride) return segmentOverride;
    if (cleanSegment.toLocaleLowerCase("en-US") === "grupos") return "";
    return cleanSegment.split("_").map((token) => {
      const lower = token.toLocaleLowerCase("en-US");
      const mapped = tokenLabels[lower];
      if (mapped) return mapped;
      if (/^\d+$/.test(token)) return token;
      return token.charAt(0).toLocaleUpperCase("pt-BR") + token.slice(1);
    }).join(" ");
  }).filter(Boolean).join(" · ");
}
