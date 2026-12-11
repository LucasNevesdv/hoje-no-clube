import type { JsonValue } from "./model.js";
import { calculateStandings, type AlignmentDefinition, type MatchResult } from "../../world-initialization/domain/pre-entry-sport.js";

export type SnapshotRow = Record<string, JsonValue>;
export interface RecoverySnapshot {
  database: string;
  formatVersion: number;
  sourceFormatVersion: number;
  transformations: string[];
  save: SnapshotRow;
  tables: Record<string, SnapshotRow[]>;
}

export function upgradeRecoveryCopy(source: RecoverySnapshot): RecoverySnapshot {
  const copy = structuredClone(source);
  if ((typeof copy.save.manager_name !== "string" || !copy.save.manager_name.trim()) && typeof copy.save.name === "string") {
    copy.save.manager_name = copy.save.name;
    copy.transformations.push("legacy-save-name-to-manager-name: preserve the player's original text; do not derive it from login");
  }
  if (copy.formatVersion === 1) {
    copy.formatVersion = 2;
    copy.save.save_schema_version = 2;
    copy.transformations.push("known-v1-to-v2: preserve world date, contracts and history; empty sporting collections stay empty");
  }
  return copy;
}

export function diagnoseSnapshot(snapshot: RecoverySnapshot): string[] {
  if (![1,2].includes(snapshot.formatVersion)) return [`UNSUPPORTED_SAVE_FORMAT: formato ${snapshot.formatVersion}; original preservado.`];
  const issues: string[] = [];
  const rows = (table: string) => snapshot.tables[table] ?? [];
  const save = snapshot.save;
  if (save.lifecycle_state !== "ready") issues.push("WORLD_IN_PROGRESS: uma construção ou falha não é uma carreira pronta.");
  if (save.lifecycle_state !== null && (typeof save.manager_name !== "string" || !save.manager_name.trim())) issues.push("MANAGER_NAME_MISSING");
  const world = rows("save_worlds")[0];
  if (!world || world.status !== "ready" || world.world_date !== save.world_date || world.source_sha256 !== save.catalog_version_sha256) issues.push("WORLD_STATE_INVALID");
  for (const [table, records] of Object.entries(snapshot.tables)) {
    if (table.startsWith("save_world") || ["events","command_receipts"].includes(table)) {
      if (records.some(row=>row.account_id!==save.account_id || row.save_id!==save.id)) issues.push(`CROSS_SAVE_REFERENCE:${table}`);
    }
  }
  const clubs = new Set(rows("save_world_clubs").map(row=>row.club_id));
  const players = new Map(rows("save_world_players").map(row=>[row.occurrence_id,row]));
  const catalogClubs=new Set(rows("catalog_clubs").map(row=>row.id));
  const catalogPlayers=new Set(rows("catalog_players").map(row=>row.id));
  const catalogDivisions=new Set(rows("catalog_divisions").map(row=>row.id));
  const catalogCountries=new Set(rows("catalog_countries").map(row=>row.id));
  if (!/^\d+$/.test(String(save.revision))) issues.push("REVISION_INVALID");
  if (!clubs.has(save.club_id) || world?.selected_club_id!==save.club_id) issues.push("SELECTED_CLUB_MISSING");
  if (rows("catalog_clubs").some(row=>!catalogDivisions.has(row.division_id)||!catalogCountries.has(row.country_id))) issues.push("CATALOG_REFERENCE_INVALID");
  for (const [table,records] of Object.entries(snapshot.tables)) if(table.startsWith("catalog_") && records.some(row=>row.source_sha256!==save.catalog_version_sha256)) issues.push("CATALOG_VERSION_MISMATCH");
  if (rows("save_world_clubs").some(row=>!catalogClubs.has(row.club_id)||!/^-?\d+$/.test(String(row.balance_cents)))) issues.push("WORLD_CLUB_INVALID");
  if ([...players.values()].some(row=>!catalogPlayers.has(row.occurrence_id)||typeof row.person_id!=="string")) issues.push("WORLD_PLAYER_INVALID");
  if (clubs.size !== rows("catalog_clubs").length || players.size !== rows("catalog_players").length) issues.push("CATALOG_WORLD_COUNTS_INVALID");
  if (rows("catalog_import_versions")[0]?.source_sha256 !== save.catalog_version_sha256) issues.push("CATALOG_VERSION_MISSING");
  for (const player of players.values()) if (player.club_id !== null && !clubs.has(player.club_id)) issues.push("PLAYER_CLUB_MISSING");
  const contracts = rows("save_world_player_contracts");
  if(new Set(contracts.map(row=>row.occurrence_id)).size!==contracts.length)issues.push("DUPLICATE_CONTRACT");
  if (contracts.length !== [...players.values()].filter(row=>row.club_id!==null).length) issues.push("CONTRACT_COUNT_INVALID");
  for (const contract of contracts) {
    if (!players.has(contract.occurrence_id) || !clubs.has(contract.club_id) || players.get(contract.occurrence_id)?.club_id !== contract.club_id) issues.push("CONTRACT_REFERENCE_INVALID");
    if (!/^\d+$/.test(String(contract.monthly_salary_cents))) issues.push("CONTRACT_MONEY_INVALID");
  }
  const matches = rows("save_world_matches");
  const editions=new Map(rows("save_world_editions").map(row=>[row.edition_id,row.definition as unknown as AlignmentDefinition]));
  const confrontations=new Set<string>();
  const ids = new Set<JsonValue>();
  for (const match of matches) {
    if (ids.has(match.match_id!) || !clubs.has(match.home_club_id) || !clubs.has(match.away_club_id)) issues.push("MATCH_REFERENCE_INVALID");
    ids.add(match.match_id!);
    const confrontation=JSON.stringify([match.edition_id,match.phase_id,match.group_id,match.round_number,...[match.home_club_id,match.away_club_id].map(String).sort()]);
    if(confrontations.has(confrontation))issues.push("DUPLICATE_FIXTURE");confrontations.add(confrontation);
    const group=editions.get(match.edition_id)?.edition.phases.find(phase=>phase.id===match.phase_id)?.groups.find(group=>group.id===match.group_id);
    if(!group?.participantClubIds?.includes(String(match.home_club_id))||!group.participantClubIds.includes(String(match.away_club_id)))issues.push("MATCH_EDITION_REFERENCE_INVALID");
    if (match.state === "confirmed" && (match.home_goals === null || match.away_goals === null || String(match.match_date)>=String(save.world_date))) issues.push("MATCH_RESULT_INVALID");
    if (match.state === "scheduled" && (match.home_goals!==null || match.away_goals!==null)) issues.push("SCHEDULED_MATCH_HAS_SCORE");
  }
  const commands=new Set(rows("command_receipts").map(row=>row.command_id));
  if(rows("events").some(row=>!commands.has(row.command_id)||BigInt(String(row.aggregate_revision))>BigInt(String(save.revision))))issues.push("EVENT_REFERENCE_INVALID");
  for (const entry of rows("save_world_editions")) {
    const definition = entry.definition as unknown as AlignmentDefinition;
    for (const phase of definition.edition.phases) for (const group of phase.groups) {
      const results: MatchResult[] = matches.filter(m=>m.edition_id===entry.edition_id && m.phase_id===phase.id && m.group_id===group.id && m.state==="confirmed").map(m=>({
        id:String(m.match_id),editionId:String(m.edition_id),phaseId:String(m.phase_id),groupId:String(m.group_id),round:Number(m.round_number),date:String(m.match_date),home:String(m.home_club_id),away:String(m.away_club_id),homeGoals:Number(m.home_goals),awayGoals:Number(m.away_goals)
      }));
      const expected = calculateStandings(group.participantClubIds ?? [],results,phase.roundRobin!);
      const stored = rows("save_world_standings").find(row=>row.edition_id===entry.edition_id && row.phase_id===phase.id && row.group_id===group.id);
      const actual = stored?.table_rows as unknown as Array<Record<string,unknown>> | undefined;
      if (!actual || actual.length!==expected.length || expected.some((row,i)=>Object.entries(row).some(([key,value])=>actual[i]?.[key]!==value))) issues.push("STANDINGS_DIVERGED");
    }
  }
  return [...new Set(issues)];
}

/** The same decoder validates an original snapshot and a stored recovery copy. */
export function loadSaveSnapshot(snapshot: RecoverySnapshot): RecoverySnapshot {
  const issues = diagnoseSnapshot(snapshot);
  if (issues.length) throw new Error(issues.join("; "));
  return snapshot;
}
