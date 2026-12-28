import type { PoolClient } from "pg";
import type { SaveContext } from "../../../save-context/domain/model.js";
import { AlignmentDataMissing, prepareSchedule, calculateStandings, simulateScore, simulateDiscipline, matchRandom,
  LEGACY_PRE_ENTRY_SPORT_VERSION, PRE_ENTRY_SPORT_VERSION, storedSportVersion, type AlignmentDefinition, type MatchResult
} from "../../domain/pre-entry-sport.js";
import { DefinitiveWorldInitializationError } from "../../domain/errors.js";

const params = (context: SaveContext) => [context.accountId, context.saveId];

export async function prepareNextDivision(client: PoolClient, context: SaveContext, sourceSha: string, cursor: string | null,
  rulesVersion: number): Promise<string | null> {
  const next = await client.query<{ division_id: string; active_season_label: string; definition: AlignmentDefinition | null }>(
    `SELECT d.division_id,d.active_season_label,c.definition FROM save_world_division_states d
     LEFT JOIN catalog_alignment_editions c ON c.source_sha256=$3 AND c.division_id=d.division_id AND c.season_label=d.active_season_label
     WHERE d.account_id=$1 AND d.save_id=$2 AND ($4::text IS NULL OR d.division_id>$4) ORDER BY d.division_id LIMIT 1`, [...params(context),sourceSha,cursor]);
  const row = next.rows[0]; if (!row) return null;
  try {
    if (!row.definition) throw new AlignmentDataMissing([`edition:${row.active_season_label}:regulation_and_calendar`]);
    const definition: AlignmentDefinition = {
      ...row.definition, sportRulesVersion: rulesVersion >= 3 ? PRE_ENTRY_SPORT_VERSION : LEGACY_PRE_ENTRY_SPORT_VERSION
    };
    const matches = prepareSchedule(definition);
    // Validate every configured sorting criterion before persisting an edition.
    for (const phase of definition.edition.phases) for (const group of phase.groups) {
      calculateStandings(group.participantClubIds ?? [], [], phase.roundRobin!, undefined, storedSportVersion(definition));
    }
    await client.query(`INSERT INTO save_world_editions(account_id,save_id,edition_id,division_id,definition) VALUES($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`, [...params(context),definition.edition.id,row.division_id,JSON.stringify(definition)]);
    for (const match of matches) await client.query(
      `INSERT INTO save_world_matches(account_id,save_id,match_id,edition_id,phase_id,group_id,round_number,match_date,home_club_id,away_club_id)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT DO NOTHING`,
      [...params(context),match.id,match.editionId,match.phaseId,match.groupId,match.round,match.date,match.home,match.away]);
    await rebuildStandings(client,context,definition);
  } catch (error) {
    if (!(error instanceof AlignmentDataMissing)) throw error;
    await client.query(`UPDATE save_world_division_states SET alignment_missing=$4::jsonb WHERE account_id=$1 AND save_id=$2 AND division_id=$3`, [...params(context),row.division_id,JSON.stringify(error.missing)]);
  }
  return row.division_id;
}

interface MatchRow {
  match_id: string; edition_id: string; phase_id: string; group_id: string; round_number: number;
  match_date: string; home_club_id: string; away_club_id: string; home_goals: number; away_goals: number;
  home_red_cards: number; away_red_cards: number; home_yellow_cards: number; away_yellow_cards: number;
}
function asResult(row: MatchRow): MatchResult {
  return { id: row.match_id, editionId: row.edition_id, phaseId: row.phase_id, groupId: row.group_id, round: row.round_number,
    date: row.match_date, home: row.home_club_id, away: row.away_club_id, homeGoals: row.home_goals, awayGoals: row.away_goals,
    homeRedCards: row.home_red_cards, awayRedCards: row.away_red_cards,
    homeYellowCards: row.home_yellow_cards, awayYellowCards: row.away_yellow_cards };
}

export async function simulatePastBatch(client: PoolClient, context: SaveContext, seed: string, batchSize: number): Promise<string | null> {
  const matches = await client.query<MatchRow>(
    `SELECT m.*,m.match_date::text FROM save_world_matches m JOIN save_worlds w USING(account_id,save_id)
     WHERE m.account_id=$1 AND m.save_id=$2 AND m.state='scheduled' AND m.match_date<w.world_date
     ORDER BY m.match_date,m.match_id LIMIT $3`, [...params(context),batchSize]);
  if (!matches.rows.length) return null;
  const model = await client.query<{ storage_model: string; source_sha256: string; world_base_version: number }>(
    "SELECT storage_model,source_sha256,world_base_version FROM save_worlds WHERE account_id=$1 AND save_id=$2", params(context));
  const world = model.rows[0];
  if (!world) throw new DefinitiveWorldInitializationError("WORLD_SNAPSHOT_MISSING", "O snapshot do mundo não foi persistido.");
  const strength = world.storage_model === "catalog_base_v2"
    ? await client.query<{ club_id: string; strength: string }>(
      `SELECT base.original_club_id AS club_id,avg(player.overall)::text AS strength
       FROM catalog_world_player_base base JOIN catalog_players player
         ON player.source_sha256=base.source_sha256 AND player.id=base.occurrence_id
       WHERE base.source_sha256=$1 AND base.projection_version=$2 AND base.original_club_id IS NOT NULL
       GROUP BY base.original_club_id`, [world.source_sha256,world.world_base_version])
    : await client.query<{ club_id: string; strength: string }>(
      `SELECT club_id,avg((base_state->>'overall')::numeric)::text AS strength
       FROM save_world_players WHERE account_id=$1 AND save_id=$2 AND club_id IS NOT NULL GROUP BY club_id`, params(context));
  const byClub = new Map(strength.rows.map((row) => [row.club_id,Number(row.strength)]));
  const results: Array<{ match_id: string; home_goals: number; away_goals: number; home_red_cards: number; away_red_cards: number; home_yellow_cards: number; away_yellow_cards: number }> = [];
  for (const match of matches.rows) {
    const home = byClub.get(match.home_club_id); const away = byClub.get(match.away_club_id);
    if (home === undefined || away === undefined) throw new DefinitiveWorldInitializationError("CLUB_STRENGTH_MISSING", "Faltam atributos materializados de um participante.");
    const random = matchRandom(seed,match.match_id);
    const score = simulateScore(home,away,0.25,random);
    const discipline = simulateDiscipline(random);
    results.push({match_id:match.match_id,home_goals:score.homeGoals,away_goals:score.awayGoals,
      home_red_cards:discipline.homeRedCards,away_red_cards:discipline.awayRedCards,
      home_yellow_cards:discipline.homeYellowCards,away_yellow_cards:discipline.awayYellowCards});
  }
  const updated=await client.query(
    `UPDATE save_world_matches m SET state='confirmed',home_goals=r.home_goals,away_goals=r.away_goals,
       home_red_cards=r.home_red_cards,away_red_cards=r.away_red_cards,
       home_yellow_cards=r.home_yellow_cards,away_yellow_cards=r.away_yellow_cards,result_origin='pre_entry_simulation_v1'
     FROM jsonb_to_recordset($3::jsonb) AS r(match_id text,home_goals integer,away_goals integer,home_red_cards integer,away_red_cards integer,home_yellow_cards integer,away_yellow_cards integer)
     WHERE m.account_id=$1 AND m.save_id=$2 AND m.match_id=r.match_id AND m.state='scheduled'`,
    [...params(context),JSON.stringify(results)]
  );
  if(updated.rowCount!==results.length) throw new Error("PRE_ENTRY_BATCH_WRITE_DIVERGED");
  const affected = [...new Set(matches.rows.map((row) => row.edition_id))];
  const editions = await client.query<{ definition: AlignmentDefinition; division_id: string }>(`SELECT definition,division_id FROM save_world_editions WHERE account_id=$1 AND save_id=$2 AND edition_id=ANY($3::text[])`, [...params(context),affected]);
  for (const edition of editions.rows) {
    await rebuildStandings(client,context,edition.definition);
    await client.query(`UPDATE save_world_division_states SET history_origin='simulated',played_matches=(SELECT count(*) FROM save_world_matches WHERE account_id=$1 AND save_id=$2 AND edition_id=$4 AND state='confirmed') WHERE account_id=$1 AND save_id=$2 AND division_id=$3`, [...params(context),edition.division_id,edition.definition.edition.id]);
  }
  const last = matches.rows.at(-1)!;
  return JSON.stringify([last.match_date,last.match_id]);
}

async function standings(client: PoolClient, context: SaveContext, definition: AlignmentDefinition) {
  const seedResult = await client.query<{ random_seed: Buffer }>("SELECT random_seed FROM save_worlds WHERE account_id=$1 AND save_id=$2", params(context));
  const tieSeed = seedResult.rows[0]?.random_seed.toString("hex") ?? "standing-v1";
  const results = await client.query<MatchRow>(`SELECT m.*,m.match_date::text FROM save_world_matches m WHERE account_id=$1 AND save_id=$2 AND edition_id=$3 AND state='confirmed' ORDER BY m.match_date,m.match_id`, [...params(context),definition.edition.id]);
  return definition.edition.phases.flatMap((phase) => phase.groups.map((group) => ({
    phaseId: phase.id, groupId: group.id,
    rows: calculateStandings(group.participantClubIds ?? [],results.rows.filter((row) => row.phase_id === phase.id && row.group_id === group.id).map(asResult),phase.roundRobin!,tieSeed,storedSportVersion(definition))
  })));
}
export async function rebuildStandings(client: PoolClient, context: SaveContext, definition: AlignmentDefinition): Promise<void> {
  for (const table of await standings(client,context,definition)) await client.query(
    `INSERT INTO save_world_standings(account_id,save_id,edition_id,phase_id,group_id,table_rows) VALUES($1,$2,$3,$4,$5,$6)
     ON CONFLICT(account_id,save_id,edition_id,phase_id,group_id) DO UPDATE SET table_rows=excluded.table_rows`,
    [...params(context),definition.edition.id,table.phaseId,table.groupId,JSON.stringify(table.rows)]);
}
export async function verifyAlignment(client: PoolClient, context: SaveContext): Promise<void> {
  const duplicate = await client.query(`SELECT 1 FROM save_world_matches WHERE account_id=$1 AND save_id=$2 GROUP BY edition_id,phase_id,group_id,round_number,LEAST(home_club_id,away_club_id),GREATEST(home_club_id,away_club_id) HAVING count(*)>1 LIMIT 1`,params(context));
  if (duplicate.rowCount) throw new DefinitiveWorldInitializationError("DUPLICATE_FIXTURE", "Um confronto aparece duas vezes na mesma rodada.");
  const invalid = await client.query(`SELECT 1 FROM save_world_matches m JOIN save_worlds w USING(account_id,save_id) WHERE m.account_id=$1 AND m.save_id=$2 AND ((m.match_date>=w.world_date AND m.state='confirmed') OR (m.match_date<w.world_date AND m.state='scheduled')) LIMIT 1`,params(context));
  if (invalid.rowCount) throw new DefinitiveWorldInitializationError("MATCH_CUTOFF_INVALID", "Há uma partida com estado incompatível com a data de entrada.");
  const editions = await client.query<{ definition: AlignmentDefinition }>(`SELECT definition FROM save_world_editions WHERE account_id=$1 AND save_id=$2`,params(context));
  for (const { definition } of editions.rows) {
    const expected = prepareSchedule(definition, storedSportVersion(definition));
    const stored = await client.query<MatchRow>(`SELECT m.*,m.match_date::text FROM save_world_matches m WHERE account_id=$1 AND save_id=$2 AND edition_id=$3`, [...params(context),definition.edition.id]);
    if (stored.rows.length !== expected.length || expected.some(match=>!stored.rows.some(row=>row.match_id===match.id && row.match_date===match.date && row.home_club_id===match.home && row.away_club_id===match.away))) throw new DefinitiveWorldInitializationError("SCHEDULE_DIVERGED", "O calendário persistido diverge da edição configurada.");
    for (const table of await standings(client,context,definition)) {
      const equal = await client.query(`SELECT 1 FROM save_world_standings WHERE account_id=$1 AND save_id=$2 AND edition_id=$3 AND phase_id=$4 AND group_id=$5 AND table_rows=$6::jsonb`, [...params(context),definition.edition.id,table.phaseId,table.groupId,JSON.stringify(table.rows)]);
      if (equal.rowCount !== 1) throw new DefinitiveWorldInitializationError("STANDINGS_DIVERGED", "A classificação diverge dos resultados confirmados.");
    }
  }
}
