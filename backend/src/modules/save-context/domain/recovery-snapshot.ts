import type { JsonValue } from "./model.js";
import {normalizeLineupRoles,validateLineup,type Lineup} from "../../tactics/domain/lineup.js";
import { calculateStandings, type AlignmentDefinition, type MatchResult } from "../../world-initialization/domain/pre-entry-sport.js";

export type SnapshotRow = Record<string, JsonValue>;
export interface RecoverySnapshot {
  database: string;
  formatVersion: number;
  sourceFormatVersion: number;
  transformations: string[];
  save: SnapshotRow;
  tables: Record<string, SnapshotRow[]>;
  sharedWorldBase?: {
    sourceSha256: string;
    projectionVersion: number;
    rulesVersion: number;
    playerCount: number;
    clubCount: number;
    divisionCount: number;
    calendarRowCount: number;
    editionCount: number;
    matchCount: number;
    preparedBytes: string;
    preparationMs: number;
    actualPlayerCount: number;
    actualClubCount: number;
    actualCalendarRowCount: number;
    selectedClubExists: boolean;
    invalidPlayerOverrides: number;
    invalidContractOverrides: number;
    invalidClubOverrides: number;
  };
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
  const preparedBase = world?.storage_model === "catalog_base_v2";
  if (!world || world.status !== "ready" || world.world_date !== save.world_date || world.source_sha256 !== save.catalog_version_sha256) issues.push("WORLD_STATE_INVALID");
  for (const [table, records] of Object.entries(snapshot.tables)) {
    if (table.startsWith("save_world") || table.startsWith("save_finance") || ["save_tactics","save_tactics_choices","events","command_receipts"].includes(table)) {
      if (records.some(row=>row.account_id!==save.account_id || row.save_id!==save.id)) issues.push(`CROSS_SAVE_REFERENCE:${table}`);
    }
  }
  const clubs = new Set(rows("save_world_clubs").map(row=>row.club_id));
  const players = new Map(rows("save_world_players").map(row=>[row.occurrence_id,row]));
  const catalogClubs=new Set(rows("catalog_clubs").map(row=>row.id));
  for(const row of rows("save_tactics")) {
    try {
      const confirmed=row.confirmed as Record<string,JsonValue>;
      validateLineup(normalizeLineupRoles(confirmed.lineup as unknown as Lineup));
      if(row.club_id!==save.club_id||typeof confirmed.revision!=="string"||!/^[1-9][0-9]*$/.test(confirmed.revision)||BigInt(confirmed.revision)>BigInt(String(save.revision)))issues.push("TACTICS_REFERENCE_INVALID");
    } catch {issues.push("TACTICS_LINEUP_INVALID");}
  }
  const tacticChoiceSlots=new Set<string>();
  for(const row of rows("save_tactics_choices")) {
    try {
      const choice=row.choice as Record<string,JsonValue>;
      const lineup={formation:String(choice.formation),starters:choice.starters as unknown as Lineup["starters"],reserves:[],
        rosterOrder:(choice.starters as unknown as Lineup["starters"]).map(player=>player.occurrenceId),
        tactic:{style:"balanced",posture:String(choice.posture),tempo:"balanced"}} as Lineup;
      validateLineup(normalizeLineupRoles(lineup));
      const slotKey=`${String(row.club_id)}:${String(row.slot_number)}`;
      if(tacticChoiceSlots.has(slotKey))issues.push("TACTICS_CHOICE_SLOT_DUPLICATED");tacticChoiceSlots.add(slotKey);
      if(row.club_id!==save.club_id||row.source_sha256!==save.catalog_version_sha256||!Number.isInteger(Number(row.slot_number))||Number(row.slot_number)<1||Number(row.slot_number)>3||
        typeof row.choice_name!=="string"||!row.choice_name.trim()||row.choice_name.length>80||!/^[1-9][0-9]*$/.test(String(row.revision))||BigInt(String(row.revision))>BigInt(String(save.revision)))issues.push("TACTICS_CHOICE_REFERENCE_INVALID");
    } catch {issues.push("TACTICS_CHOICE_INVALID");}
  }
  const catalogPlayers=new Set(rows("catalog_players").map(row=>row.id));
  const catalogDivisions=new Set(rows("catalog_divisions").map(row=>row.id));
  const catalogCountries=new Set(rows("catalog_countries").map(row=>row.id));
  if (!/^\d+$/.test(String(save.revision))) issues.push("REVISION_INVALID");
  if (world?.selected_club_id!==save.club_id || (preparedBase
    ? !snapshot.sharedWorldBase?.selectedClubExists
    : !clubs.has(save.club_id))) issues.push("SELECTED_CLUB_MISSING");
  if (!preparedBase && rows("catalog_clubs").some(row=>!catalogDivisions.has(row.division_id)||!catalogCountries.has(row.country_id))) issues.push("CATALOG_REFERENCE_INVALID");
  for (const [table,records] of Object.entries(snapshot.tables)) if(table.startsWith("catalog_") && records.some(row=>row.source_sha256!==save.catalog_version_sha256)) issues.push("CATALOG_VERSION_MISMATCH");
  if (!preparedBase && rows("save_world_clubs").some(row=>!catalogClubs.has(row.club_id)||!/^-?\d+$/.test(String(row.balance_cents)))) issues.push("WORLD_CLUB_INVALID");
  if ([...players.values()].some(row=>!catalogPlayers.has(row.occurrence_id)||typeof row.person_id!=="string")) issues.push("WORLD_PLAYER_INVALID");
  if (!preparedBase && (clubs.size !== rows("catalog_clubs").length || players.size !== rows("catalog_players").length)) issues.push("CATALOG_WORLD_COUNTS_INVALID");
  if (rows("catalog_import_versions")[0]?.source_sha256 !== save.catalog_version_sha256) issues.push("CATALOG_VERSION_MISSING");
  for (const player of players.values()) if (player.club_id !== null && !clubs.has(player.club_id)) issues.push("PLAYER_CLUB_MISSING");
  const contracts = rows("save_world_player_contracts");
  if(new Set(contracts.map(row=>row.occurrence_id)).size!==contracts.length)issues.push("DUPLICATE_CONTRACT");
  if (!preparedBase && contracts.length !== [...players.values()].filter(row=>row.club_id!==null).length) issues.push("CONTRACT_COUNT_INVALID");
  for (const contract of contracts) {
    if (!preparedBase && (!players.has(contract.occurrence_id) || !clubs.has(contract.club_id) || players.get(contract.occurrence_id)?.club_id !== contract.club_id)) issues.push("CONTRACT_REFERENCE_INVALID");
    if (!/^\d+$/.test(String(contract.monthly_salary_cents))) issues.push("CONTRACT_MONEY_INVALID");
  }
  if (preparedBase) {
    const base=snapshot.sharedWorldBase;
    const version=rows("catalog_world_base_versions")[0];
    if (!base || !version || base.sourceSha256!==save.catalog_version_sha256 || base.sourceSha256!==version.source_sha256 ||
      base.projectionVersion!==Number(save.world_base_version) || base.projectionVersion!==Number(world?.world_base_version) ||
      base.rulesVersion!==Number(save.rules_version) || base.rulesVersion!==Number(world?.rules_version) ||
      Number(version.player_count)!==base.playerCount || Number(version.club_count)!==base.clubCount ||
      Number(version.division_count)!==base.divisionCount || base.playerCount!==base.actualPlayerCount ||
      base.clubCount!==base.actualClubCount || base.calendarRowCount!==base.actualCalendarRowCount ||
      base.calendarRowCount!==base.divisionCount*12 || !base.selectedClubExists ||
      base.invalidPlayerOverrides!==0 || base.invalidContractOverrides!==0 || base.invalidClubOverrides!==0) issues.push("SHARED_WORLD_BASE_INVALID");
    if (rows("save_world_players").length || rows("save_world_player_contracts").length || rows("save_world_clubs").length) issues.push("PREPARED_WORLD_HAS_DUPLICATED_SNAPSHOT");
    if (rows("save_world_division_states").length!==base?.divisionCount) issues.push("WORLD_CALENDAR_COUNT_INVALID");
    for(const override of rows("save_world_player_overrides")) {
      if(typeof override.occurrence_id!=="string" || typeof override.club_override_present!=="boolean" ||
        (!override.club_override_present && override.club_id!==null) || typeof override.state_overrides!=="object" || override.state_overrides===null || Array.isArray(override.state_overrides)) issues.push("PLAYER_OVERRIDE_INVALID");
    }
    for(const override of rows("save_world_player_contract_overrides")) {
      if(typeof override.occurrence_id!=="string" || !["active","released"].includes(String(override.state))) issues.push("PLAYER_CONTRACT_OVERRIDE_INVALID");
      if(override.state==="released" && (override.club_id!==null || override.years_remaining!==null || override.monthly_salary_cents!==null)) issues.push("PLAYER_RELEASE_OVERRIDE_INVALID");
      if(override.state==="active" && (typeof override.club_id!=="string" || !Number.isInteger(Number(override.years_remaining)) || Number(override.years_remaining)<1 || Number(override.years_remaining)>4 || !/^\d+$/.test(String(override.monthly_salary_cents)))) issues.push("PLAYER_ACTIVE_CONTRACT_OVERRIDE_INVALID");
    }
  }
  const matches = rows("save_world_matches");
  const editions=new Map(rows("save_world_editions").map(row=>[row.edition_id,row.definition as unknown as AlignmentDefinition]));
  const storedSeed = String(save.random_seed ?? "standing-v1");
  const tieSeed = storedSeed.startsWith("\\x") ? storedSeed.slice(2) : storedSeed;
  const confrontations=new Set<string>();
  const ids = new Set<JsonValue>();
  for (const match of matches) {
    if (ids.has(match.match_id!) || (!preparedBase && (!clubs.has(match.home_club_id) || !clubs.has(match.away_club_id))) ||
      (preparedBase && match.source_sha256!==save.catalog_version_sha256)) issues.push("MATCH_REFERENCE_INVALID");
    ids.add(match.match_id!);
    const confrontation=JSON.stringify([match.edition_id,match.phase_id,match.group_id,match.round_number,...[match.home_club_id,match.away_club_id].map(String).sort()]);
    if(confrontations.has(confrontation))issues.push("DUPLICATE_FIXTURE");confrontations.add(confrontation);
    const group=editions.get(match.edition_id)?.edition.phases.find(phase=>phase.id===match.phase_id)?.groups.find(group=>group.id===match.group_id);
    if(!group?.participantClubIds?.includes(String(match.home_club_id))||!group.participantClubIds.includes(String(match.away_club_id)))issues.push("MATCH_EDITION_REFERENCE_INVALID");
    if (match.state === "confirmed" && (match.home_goals === null || match.away_goals === null || String(match.match_date)>=String(save.world_date))) issues.push("MATCH_RESULT_INVALID");
    if (match.state === "scheduled" && (match.home_goals!==null || match.away_goals!==null)) issues.push("SCHEDULED_MATCH_HAS_SCORE");
    if (match.state === "scheduled" && ["home_red_cards", "away_red_cards", "home_yellow_cards", "away_yellow_cards"].some(field=>Number(match[field]??0)!==0)) issues.push("SCHEDULED_MATCH_HAS_DISCIPLINE");
  }
  const commands=new Set(rows("command_receipts").map(row=>row.command_id));
  if(rows("events").some(row=>!commands.has(row.command_id)||BigInt(String(row.aggregate_revision))>BigInt(String(save.revision))))issues.push("EVENT_REFERENCE_INVALID");
  const openingsByClub = new Map<string, SnapshotRow>();
  for (const opening of rows("save_finance_openings")) {
    if (typeof opening.club_id !== "string" || openingsByClub.has(String(opening.club_id)) ||
        opening.source_sha256 !== save.catalog_version_sha256 || !/^-?\d+$/.test(String(opening.opening_balance_cents)) ||
        !["snapshot_v1", "legacy_snapshot_transition", "catalog_base_v2", "legacy_catalog_override_transition", "legacy_catalog_override"].includes(String(opening.opening_source))) {
      issues.push("FINANCE_OPENING_INVALID");
    } else {
      openingsByClub.set(String(opening.club_id), opening);
    }
  }
  const financeTransactions = rows("save_finance_transactions");
  const financeById = new Map<string, SnapshotRow>();
  const financeSources = new Set<string>();
  const financeEvents = new Set(rows("events").map(event => String(event.event_id)));
  for (const item of financeTransactions) {
    const id = String(item.transaction_id);
    const sourceIdentity = `${String(item.source_type)}\u0000${String(item.source_id)}`;
    if (financeById.has(id) || financeSources.has(sourceIdentity) ||
        !["club_transfer", "movement_reversal", "infrastructure_financing"].includes(String(item.transaction_type)) ||
        item.source_sha256 !== save.catalog_version_sha256 || !/^[1-9]\d*$/.test(String(item.amount_cents)) ||
        item.currency !== "BRL" || !/^[0-9a-f]{64}$/.test(String(item.source_fingerprint)) ||
        !commands.has(item.command_id) || !financeEvents.has(String(item.event_id))) {
      issues.push("FINANCE_TRANSACTION_INVALID");
    }
    financeById.set(id, item);
    financeSources.add(sourceIdentity);
  }
  const entriesByTransaction = new Map<string, SnapshotRow[]>();
  for (const entry of rows("save_finance_entries")) {
    const txId = String(entry.transaction_id);
    const tx = financeById.get(txId);
    const clubId = String(entry.club_id);
    const opening = openingsByClub.get(clubId);
    const sourceExists = preparedBase || catalogClubs.has(clubId);
    if (!tx || !opening || !sourceExists || entry.source_sha256 !== save.catalog_version_sha256 ||
        !["cash", "infrastructure_debt", "operational_revenue"].includes(String(entry.account_code)) ||
        !/^-?[1-9]\d*$/.test(String(entry.amount_cents))) {
      issues.push("FINANCE_ENTRY_INVALID");
    }
    const collected = entriesByTransaction.get(txId) ?? [];
    collected.push(entry);
    entriesByTransaction.set(txId, collected);
  }
  const cashDeltaByClub = new Map<string, bigint>();
  const reversals = new Set<string>();
  for (const tx of financeTransactions) {
    const id = String(tx.transaction_id);
    const txEntries = entriesByTransaction.get(id) ?? [];
    const total = txEntries.reduce((sum, entry) => sum + BigInt(String(entry.amount_cents)), 0n);
    if (txEntries.length < 2 || total !== 0n) issues.push("FINANCE_TRANSACTION_UNBALANCED");
    for (const entry of txEntries) if (entry.account_code === "cash") {
      const club = String(entry.club_id);
      cashDeltaByClub.set(club, (cashDeltaByClub.get(club) ?? 0n) + BigInt(String(entry.amount_cents)));
    }
    const amount = BigInt(String(tx.amount_cents));
    if (tx.transaction_type === "club_transfer") {
      const credits = txEntries.filter(entry => entry.account_code === "cash" && BigInt(String(entry.amount_cents)) === amount);
      const debits = txEntries.filter(entry => entry.account_code === "cash" && BigInt(String(entry.amount_cents)) === -amount);
      if (txEntries.length !== 2 || credits.length !== 1 || debits.length !== 1 ||
          credits[0]?.club_id === debits[0]?.club_id || credits[0]?.counterparty_club_id !== debits[0]?.club_id ||
          debits[0]?.counterparty_club_id !== credits[0]?.club_id) issues.push("FINANCE_TRANSFER_POSTINGS_INVALID");
    } else if (tx.transaction_type === "infrastructure_financing") {
      const cash = txEntries.filter(entry => entry.account_code === "cash" && BigInt(String(entry.amount_cents)) === amount);
      const debt = txEntries.filter(entry => entry.account_code === "infrastructure_debt" && BigInt(String(entry.amount_cents)) === -amount);
      if (txEntries.length !== 2 || cash.length !== 1 || debt.length !== 1 || cash[0]?.club_id !== debt[0]?.club_id) {
        issues.push("FINANCE_FINANCING_POSTINGS_INVALID");
      }
    } else {
      const originalId = String(tx.original_transaction_id ?? "");
      const original = financeById.get(originalId);
      if (!original || original.transaction_type === "movement_reversal" || reversals.has(originalId) ||
          BigInt(String(original.amount_cents)) !== amount) {
        issues.push("FINANCE_REVERSAL_REFERENCE_INVALID");
      } else {
        reversals.add(originalId);
        const originalEntries = entriesByTransaction.get(originalId) ?? [];
        const signature = (entries: SnapshotRow[], reverse: boolean) => entries.map(entry =>
          [String(entry.entry_number), String(entry.club_id), String(entry.account_code),
            (reverse ? -BigInt(String(entry.amount_cents)) : BigInt(String(entry.amount_cents))).toString(),
            entry.counterparty_club_id === null ? null : String(entry.counterparty_club_id)].join("|")
        ).sort().join("\n");
        if (signature(txEntries, false) !== signature(originalEntries, true)) issues.push("FINANCE_REVERSAL_POSTINGS_INVALID");
      }
    }
  }
  for (const [clubId, opening] of openingsByClub) {
    const openingCents = BigInt(String(opening.opening_balance_cents));
    const cashMovements = cashDeltaByClub.get(clubId) ?? 0n;
    if (opening.opening_source === "legacy_snapshot_transition" || opening.opening_source === "snapshot_v1") {
      const snapshotClub = rows("save_world_clubs").find(row => row.club_id === clubId);
      if (snapshotClub && BigInt(String(snapshotClub.balance_cents)) !== openingCents) issues.push("FINANCE_SNAPSHOT_OPENING_DIVERGED");
    }
    if (!Number.isSafeInteger(Number(openingCents + cashMovements)) &&
        (openingCents + cashMovements < -9_223_372_036_854_775_808n || openingCents + cashMovements > 9_223_372_036_854_775_807n)) {
      issues.push("FINANCE_BALANCE_OUT_OF_RANGE");
    }
  }
  for (const entry of rows("save_world_editions")) {
    const definition = entry.definition as unknown as AlignmentDefinition;
    for (const phase of definition.edition.phases) for (const group of phase.groups) {
      const results: MatchResult[] = matches.filter(m=>m.edition_id===entry.edition_id && m.phase_id===phase.id && m.group_id===group.id && m.state==="confirmed").map(m=>({
        id:String(m.match_id),editionId:String(m.edition_id),phaseId:String(m.phase_id),groupId:String(m.group_id),round:Number(m.round_number),date:String(m.match_date),home:String(m.home_club_id),away:String(m.away_club_id),homeGoals:Number(m.home_goals),awayGoals:Number(m.away_goals),
        homeRedCards:Number(m.home_red_cards??0),awayRedCards:Number(m.away_red_cards??0),homeYellowCards:Number(m.home_yellow_cards??0),awayYellowCards:Number(m.away_yellow_cards??0)
      }));
      const expected = calculateStandings(group.participantClubIds ?? [],results,phase.roundRobin!,tieSeed);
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
