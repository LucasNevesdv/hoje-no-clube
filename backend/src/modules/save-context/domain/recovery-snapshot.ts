import type { JsonValue } from "./model.js";
import { diagnoseCalendarRecovery } from "./recovery-calendar.js";
import { diagnosePlayerConsequenceRecovery } from "./recovery-player-consequences.js";
import {normalizeLineupRoles,object,validateLineup,type Lineup} from "../../tactics/domain/lineup.js";
import {hasInvalidExplicitContractDates,resolveCareerOrigin} from "../../tactics/domain/contract-dates.js";
import { calculateStandings, storedSportVersion, type AlignmentDefinition, type MatchResult } from "../../world-initialization/domain/pre-entry-sport.js";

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
    referencedCatalogClubIds?: string[];
    invalidPlayerOverrides: number;
    invalidContractOverrides: number;
    invalidClubOverrides: number;
    invalidCatalogContractDates?: number;
    invalidPlayerConsequences?: number;
  };
}

const POSTGRES_BIGINT_MAX = 9_223_372_036_854_775_807n;
const POSTGRES_BIGINT_MIN = -9_223_372_036_854_775_808n;
const financeCommandEventTypes = new Map([
  ["finance.club-transfer", "finance.club-transfer-recorded"],
  ["finance.movement-reversal", "finance.movement-reversed"],
  ["finance.infrastructure-financing", "finance.infrastructure-financing-recorded"]
]);
const compactSettlementSource = "finance.ai-summary-settlement";
const compactSettlementEvent = "finance.ai-summary-settled";
const financeEventTypes = new Set([...financeCommandEventTypes.values(), compactSettlementEvent]);
const obligationEventTypes = new Set([
  "finance.obligation-recorded", "finance.obligation-settled",
  "finance.obligation-insufficient-funds", "finance.obligation-shortfall-updated",
  "finance.obligation-alert-cleared", "finance.salary-overdue", "finance.ai-payroll-overdue"
]);

function parseStoredInteger(value: JsonValue | undefined, allowNegative: boolean, allowZero: boolean): bigint | null {
  if (typeof value !== "string") return null;
  const pattern = allowNegative ? /^-?(0|[1-9]\d*)$/ : /^(0|[1-9]\d*)$/;
  if (!pattern.test(value) || value === "-0") return null;
  try {
    const parsed = BigInt(value);
    if ((!allowZero && parsed === 0n) || parsed < POSTGRES_BIGINT_MIN || parsed > POSTGRES_BIGINT_MAX) return null;
    return parsed;
  } catch {
    return null;
  }
}

function isCalendarDate(value: JsonValue | undefined): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  if (Number(value.slice(0, 4)) < 1) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function jsonObject(value: JsonValue | undefined): SnapshotRow | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value : undefined;
}

function supportsSaveSchemaVersion(version: JsonValue | undefined): version is 1 | 2 {
  return version === 1 || version === 2;
}

export function recoveryCareerOriginDate(save: SnapshotRow, tables: RecoverySnapshot["tables"]): string | null {
  const events = (tables.events ?? []).filter(row =>
    row.event_type === "save.initialization-requested" || row.event_type === "save.initialization-completed");
  const receipts = (tables.command_receipts ?? []).filter(row =>
    row.command_type === "save.create" || row.command_type === "save.initialization-completed");
  return resolveCareerOrigin(String(save.id), events, receipts)?.date ?? null;
}

export function hasInvalidInitialRecoveryContractDates(data: unknown, originDate: string | null): boolean {
  const { startsOn, endsOn } = object(data);
  return hasInvalidExplicitContractDates(data) ||
    (startsOn == null && typeof endsOn === "string" && originDate !== null && endsOn <= originDate);
}

export function upgradeRecoveryCopy(source: RecoverySnapshot): RecoverySnapshot {
  const copy = structuredClone(source);
  if ((typeof copy.save.manager_name !== "string" || !copy.save.manager_name.trim()) && typeof copy.save.name === "string") {
    copy.save.manager_name = copy.save.name;
    copy.transformations.push("legacy-save-name-to-manager-name: preserve the player's original text; do not derive it from login");
  }
  const saveSchemaVersion = copy.save.save_schema_version;
  const knownLegacyEnvelope = copy.formatVersion === 1 &&
    (saveSchemaVersion === undefined || supportsSaveSchemaVersion(saveSchemaVersion));
  if (knownLegacyEnvelope || (copy.formatVersion === 3 && saveSchemaVersion === 1)) {
    if (copy.formatVersion === 1) copy.formatVersion = 2;
    copy.save.save_schema_version = 2;
    copy.transformations.push("known-v1-to-v2: preserve world date, contracts and history; empty sporting collections stay empty");
  }
  return copy;
}

// Older copies stored the three computed totals. New copies contain only the
// physical salary inputs. Expand them in memory for the same integrity checks.
function postingForValidation(source: SnapshotRow, issues: string[]): SnapshotRow {
  if (!Object.hasOwn(source, "player_paid_override_cents") && !Object.hasOwn(source, "staff_paid_override_cents"))
    return source;
  const paid = (override: JsonValue | undefined, total: JsonValue | undefined) => {
    const due = parseStoredInteger(total, false, true);
    if (override === null) return due;
    const partial = parseStoredInteger(override, false, true);
    return due !== null && partial !== null && partial < due ? partial : null;
  };
  const players = paid(source.player_paid_override_cents, source.player_salary_cents);
  const staff = paid(source.staff_paid_override_cents, source.staff_salary_cents);
  const tv = parseStoredInteger(source.tv_cents, false, true);
  const sponsor = parseStoredInteger(source.sponsor_cents, false, true);
  if (["paid_player_salary_cents","paid_staff_salary_cents","cash_delta_cents"].some(key => Object.hasOwn(source, key)))
    issues.push("FINANCE_AI_DAILY_POSTING_INVALID");
  return { ...source, paid_player_salary_cents: players?.toString() ?? null,
    paid_staff_salary_cents: staff?.toString() ?? null,
    cash_delta_cents: players !== null && staff !== null && tv !== null && sponsor !== null
      ? (tv + sponsor - players - staff).toString() : null };
}

export function diagnoseSnapshot(snapshot: RecoverySnapshot): string[] {
  if (![1,2,3].includes(snapshot.formatVersion)) return [`UNSUPPORTED_SAVE_FORMAT: formato ${snapshot.formatVersion}; original preservado.`];
  if (!supportsSaveSchemaVersion(snapshot.sourceFormatVersion)) {
    return [`UNSUPPORTED_SAVE_FORMAT: versão de origem ${snapshot.sourceFormatVersion}; original preservado.`];
  }
  const save = snapshot.save;
  const saveSchemaVersion = save.save_schema_version;
  if ((snapshot.formatVersion === 3 || saveSchemaVersion !== undefined) && !supportsSaveSchemaVersion(saveSchemaVersion)) {
    return [`UNSUPPORTED_SAVE_FORMAT: versão da carreira ${String(saveSchemaVersion)}; original preservado.`];
  }
  const issues: string[] = [];
  const rows = (table: string) => snapshot.tables[table] ?? [];
  if (save.lifecycle_state !== "ready") issues.push("WORLD_IN_PROGRESS: uma construção ou falha não é uma carreira pronta.");
  if (save.lifecycle_state !== null && (typeof save.manager_name !== "string" || !save.manager_name.trim())) issues.push("MANAGER_NAME_MISSING");
  const world = rows("save_worlds")[0];
  const preparedBase = world?.storage_model === "catalog_base_v2";
  if (!world || world.status !== "ready" || world.world_date !== save.world_date || world.source_sha256 !== save.catalog_version_sha256) issues.push("WORLD_STATE_INVALID");
  for (const [table, records] of Object.entries(snapshot.tables)) {
    if (table.startsWith("save_world") || table.startsWith("save_finance") ||
        ["save_tactics","save_tactics_choices","save_contract_expiry_alerts","events","command_receipts","event_outbox"].includes(table)) {
      if (records.some(row=>row.account_id!==save.account_id || row.save_id!==save.id)) issues.push(`CROSS_SAVE_REFERENCE:${table}`);
    }
  }
  const clubs = new Set(rows("save_world_clubs").map(row=>row.club_id));
  const players = new Map(rows("save_world_players").map(row=>[row.occurrence_id,row]));
  const catalogClubs=new Set(rows("catalog_clubs").map(row=>row.id));
  const referencedCatalogClubIds = new Set(snapshot.sharedWorldBase?.referencedCatalogClubIds ?? []);
  const hasFinanceClubEvidence = !preparedBase || Array.isArray(snapshot.sharedWorldBase?.referencedCatalogClubIds);
  const hasCatalogClub = (clubId: string) => preparedBase
    ? hasFinanceClubEvidence && referencedCatalogClubIds.has(clubId)
    : catalogClubs.has(clubId);
  const currentClubId = String(save.current_club_id ?? save.club_id);
  const controlEpoch = Number(save.control_epoch ?? 0);
  const controlHistory = rows("save_controlled_club_history");
  const controlByEpoch = new Map<number,string>();
  if (!Number.isSafeInteger(controlEpoch) || controlEpoch < 0 || !hasCatalogClub(currentClubId))
    issues.push("CURRENT_CLUB_INVALID");
  for (const row of controlHistory) {
    const epoch = Number(row.epoch);
    const club = String(row.club_id);
    if (!Number.isSafeInteger(epoch) || epoch < 0 || controlByEpoch.has(epoch) || !hasCatalogClub(club) ||
      (epoch === 0 && (club !== world?.selected_club_id || row.command_id !== null)) ||
      (epoch > 0 && typeof row.command_id !== "string")) issues.push("CONTROL_HISTORY_INVALID");
    controlByEpoch.set(epoch, club);
  }
  if (controlHistory.length > 0 || controlEpoch > 0 || currentClubId !== save.club_id) {
    if (controlByEpoch.size !== controlEpoch + 1 || controlByEpoch.get(0) !== save.club_id ||
      controlByEpoch.get(controlEpoch) !== currentClubId ||
      Array.from({length: Math.min(controlEpoch + 1, 10000)}, (_, epoch) => epoch).some(epoch => !controlByEpoch.has(epoch)))
      issues.push("CONTROL_HISTORY_INVALID");
  }
  const controlledAtGroup = (group: SnapshotRow): string | undefined =>
    controlByEpoch.get(Number(group.control_epoch ?? 0)) ??
    (group.control_epoch === undefined && controlHistory.length === 0 ? String(save.club_id) : undefined);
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
  const catalogPlayerById=new Map(rows("catalog_players").map(row=>[row.id,row]));
  const catalogPlayers=new Set(catalogPlayerById.keys());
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
  const contractedPlayers = new Set(contracts.map(row=>row.occurrence_id));
  if(contractedPlayers.size!==contracts.length)issues.push("DUPLICATE_CONTRACT");
  if (!preparedBase && contracts.length !== [...players.values()].filter(row=>row.club_id!==null).length) issues.push("CONTRACT_COUNT_INVALID");
  for (const contract of contracts) {
    if (!preparedBase && (!players.has(contract.occurrence_id) || !clubs.has(contract.club_id) || players.get(contract.occurrence_id)?.club_id !== contract.club_id)) issues.push("CONTRACT_REFERENCE_INVALID");
    if (!/^\d+$/.test(String(contract.monthly_salary_cents))) issues.push("CONTRACT_MONEY_INVALID");
  }
  if (!preparedBase) {
    const originDate = recoveryCareerOriginDate(save, snapshot.tables);
    for (const [id, player] of players) {
      const catalogPlayer = catalogPlayerById.get(id);
      const baseState = object(player.base_state);
      const dates = Object.hasOwn(baseState, "contractData") ? baseState.contractData : catalogPlayer?.contract_data;
      // The legacy payroll reads this initial term even after the current contract has been removed.
      if (catalogPlayer?.club_id != null ? hasInvalidInitialRecoveryContractDates(dates, originDate) :
        contractedPlayers.has(id) && hasInvalidExplicitContractDates(dates)) issues.push("CONTRACT_DATES_INVALID");
    }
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
    const invalidCatalogDates = base?.invalidCatalogContractDates;
    if (invalidCatalogDates !== undefined) {
      if (!Number.isSafeInteger(invalidCatalogDates) || invalidCatalogDates < 0) issues.push("SHARED_WORLD_BASE_INVALID");
      else if (invalidCatalogDates > 0) issues.push("CONTRACT_DATES_INVALID");
    }
    if (rows("save_world_players").length || rows("save_world_player_contracts").length || rows("save_world_clubs").length) issues.push("PREPARED_WORLD_HAS_DUPLICATED_SNAPSHOT");
    if (rows("save_world_division_states").length!==base?.divisionCount) issues.push("WORLD_CALENDAR_COUNT_INVALID");
    for(const override of rows("save_world_player_overrides")) {
      if (hasInvalidExplicitContractDates(object(override.state_overrides).contractData)) issues.push("CONTRACT_DATES_INVALID");
      if(typeof override.occurrence_id!=="string" || typeof override.club_override_present!=="boolean" ||
        (!override.club_override_present && override.club_id!==null) ||
        (override.club_override_present && override.club_id!==null && (typeof override.club_id!=="string" || !hasCatalogClub(override.club_id))) ||
        typeof override.state_overrides!=="object" || override.state_overrides===null || Array.isArray(override.state_overrides)) issues.push("PLAYER_OVERRIDE_INVALID");
    }
    for(const override of rows("save_world_player_contract_overrides")) {
      if(typeof override.occurrence_id!=="string" || !["active","released"].includes(String(override.state)) ||
        (override.state==="active" && (typeof override.club_id!=="string" || !hasCatalogClub(override.club_id)))) issues.push("PLAYER_CONTRACT_OVERRIDE_INVALID");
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
  const commandRows = rows("command_receipts");
  const eventRows = rows("events");
  const commands=new Set(commandRows.map(row=>row.command_id));
  if(eventRows.some(row=>!commands.has(row.command_id)||BigInt(String(row.aggregate_revision))>BigInt(String(save.revision))))issues.push("EVENT_REFERENCE_INVALID");
  const openingsByClub = new Map<string, SnapshotRow>();
  for (const opening of rows("save_finance_openings")) {
    const openingAmount = parseStoredInteger(opening.opening_balance_cents, true, true);
    const clubId = String(opening.club_id ?? "");
    if (openingAmount === null) issues.push("FINANCE_MONEY_VALUE_INVALID");
    if (typeof opening.club_id !== "string" || openingsByClub.has(String(opening.club_id)) ||
        !hasCatalogClub(clubId) || opening.source_sha256 !== save.catalog_version_sha256 || openingAmount === null ||
        !["snapshot_v1", "legacy_snapshot_transition", "catalog_base_v2", "legacy_catalog_override_transition", "legacy_catalog_override"].includes(String(opening.opening_source))) {
      issues.push("FINANCE_OPENING_INVALID");
    } else {
      openingsByClub.set(String(opening.club_id), opening);
    }
  }
  const financeTransactions = rows("save_finance_transactions");
  const eventsById = new Map(eventRows.map(event => [String(event.event_id), event]));
  const commandsById = new Map(commandRows.map(command => [String(command.command_id), command]));
  const outboxEventIds = new Set(rows("event_outbox").map(row => String(row.event_id)));
  const aiDailyPostingKeys = new Map<string, SnapshotRow>();
  for (const source of rows("save_finance_ai_daily_postings")) {
    const posting = postingForValidation(source, issues);
    const key = `${String(posting.club_id)}\u0000${String(posting.competence)}\u0000${String(posting.due_date)}`;
    const event = eventsById.get(String(posting.event_id));
    const tv = parseStoredInteger(posting.tv_cents, false, true);
    const sponsor = parseStoredInteger(posting.sponsor_cents, false, true);
    const players = parseStoredInteger(posting.player_salary_cents, false, true);
    const staff = parseStoredInteger(posting.staff_salary_cents, false, true);
    const paidPlayers = parseStoredInteger(posting.paid_player_salary_cents, false, true);
    const paidStaff = parseStoredInteger(posting.paid_staff_salary_cents, false, true);
    const cashDelta = parseStoredInteger(posting.cash_delta_cents, true, true);
    const counts = [posting.tv_count, posting.sponsor_count, posting.player_salary_count, posting.staff_salary_count];
    if (aiDailyPostingKeys.has(key) || posting.source_sha256 !== save.catalog_version_sha256 ||
        !hasCatalogClub(String(posting.club_id)) || !openingsByClub.has(String(posting.club_id)) ||
        !isCalendarDate(posting.competence) || !String(posting.competence).endsWith("-01") ||
        !isCalendarDate(posting.due_date) || String(posting.due_date).slice(0, 7) !== String(posting.competence).slice(0, 7) ||
        !isCalendarDate(posting.posted_game_date) || String(posting.posted_game_date) < String(posting.due_date) ||
        [tv, sponsor, players, staff, paidPlayers, paidStaff, cashDelta].some(value => value === null) ||
        (paidPlayers !== null && players !== null && paidPlayers > players) ||
        (paidStaff !== null && staff !== null && paidStaff > staff) ||
        counts.some(value => typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) ||
        (tv !== null && sponsor !== null && paidPlayers !== null && paidStaff !== null && cashDelta !== null &&
          cashDelta !== tv + sponsor - paidPlayers - paidStaff) ||
        event?.event_type !== "finance.ai-monthly-posted" || event.effective_game_date !== posting.posted_game_date ||
        !outboxEventIds.has(String(posting.event_id))) {
      issues.push("FINANCE_AI_DAILY_POSTING_INVALID");
    }
    aiDailyPostingKeys.set(key, posting);
  }
  const aiLateSettlementTotals = new Map<string, bigint>();
  const aiLateSettlementKeys = new Set<string>();
  for (const settlement of rows("save_finance_ai_late_settlements")) {
    const postingKey = `${String(settlement.club_id)}\u0000${String(settlement.competence)}\u0000${String(settlement.due_date)}`;
    const category = String(settlement.category);
    const key = `${postingKey}\u0000${category}\u0000${String(settlement.payment_date)}`;
    const posting = aiDailyPostingKeys.get(postingKey);
    const event = eventsById.get(String(settlement.event_id));
    const amount = parseStoredInteger(settlement.amount_cents, false, false);
    if (!posting || aiLateSettlementKeys.has(key) || !["salario_jogadores", "salario_funcionarios"].includes(category) ||
        !isCalendarDate(settlement.payment_date) || String(settlement.payment_date) <= String(settlement.due_date) ||
        amount === null || event?.event_type !== "finance.ai-late-settled" || event.effective_game_date !== settlement.payment_date ||
        !outboxEventIds.has(String(settlement.event_id))) {
      issues.push("FINANCE_AI_LATE_SETTLEMENT_INVALID");
    }
    aiLateSettlementKeys.add(key);
    aiLateSettlementTotals.set(`${postingKey}\u0000${category}`, (aiLateSettlementTotals.get(`${postingKey}\u0000${category}`) ?? 0n) + (amount ?? 0n));
  }
  for (const [key, totalLate] of aiLateSettlementTotals) {
    const [clubId, competence, dueDate, category] = key.split("\u0000");
    const posting = aiDailyPostingKeys.get(`${clubId}\u0000${competence}\u0000${dueDate}`);
    const gross = parseStoredInteger(category === "salario_jogadores" ? posting?.player_salary_cents : posting?.staff_salary_cents, false, true);
    const paid = parseStoredInteger(category === "salario_jogadores" ? posting?.paid_player_salary_cents : posting?.paid_staff_salary_cents, false, true);
    if (gross === null || paid === null || totalLate > gross - paid) issues.push("FINANCE_AI_LATE_SETTLEMENT_OVERPAID");
  }
  const journalKey = (sourceKind: string, clubId: unknown, competence: unknown,
    dueDate: unknown, paymentDate: unknown, category: unknown, eventId: unknown) =>
    JSON.stringify([sourceKind,clubId,competence,dueDate,paymentDate,category,eventId]);
  const journalTablePresent = Object.hasOwn(snapshot.tables,"save_finance_ai_journal_entries");
  const journalExpected = new Map<string,{cash:bigint;offsetCode:string}>();
  const usesPhysicalJournal = (fact: SnapshotRow) => {
    const version = fact.journal_version;
    if (Object.hasOwn(fact, "journal_cents")) issues.push("FINANCE_AI_JOURNAL_ENTRY_INVALID");
    if (version === 1) return true;
    // V2 derives its legs from the source amounts reconciled above. The
    // physical entry map may contain pairs only for version-one facts.
    if (version !== 0 && version !== 2 && (journalTablePresent || version !== undefined))
      issues.push("FINANCE_AI_JOURNAL_VERSION_INVALID");
    return false;
  };
  for (const posting of aiDailyPostingKeys.values()) {
    if (!usesPhysicalJournal(posting)) continue;
    for (const [category,raw,sign] of [
      ["direitos_tv",posting.tv_cents,1n],["patrocinio",posting.sponsor_cents,1n],
      ["salario_jogadores",posting.paid_player_salary_cents,-1n],
      ["salario_funcionarios",posting.paid_staff_salary_cents,-1n]
    ] as const) {
      const amount = parseStoredInteger(raw,false,true);
      if (amount === null) { issues.push("FINANCE_AI_JOURNAL_AMOUNT_INVALID"); continue; }
      if (amount === 0n) continue;
      journalExpected.set(journalKey("due",posting.club_id,posting.competence,posting.due_date,
        posting.posted_game_date,category,posting.event_id),
        { cash:amount*sign,offsetCode:sign>0n?"operational_revenue":"operational_expense" });
    }
  }
  for (const settlement of rows("save_finance_ai_late_settlements")) {
    if (!usesPhysicalJournal(settlement)) continue;
    const amount = parseStoredInteger(settlement.amount_cents,false,false);
    if (amount === null) { issues.push("FINANCE_AI_JOURNAL_AMOUNT_INVALID"); continue; }
    journalExpected.set(journalKey("late",settlement.club_id,settlement.competence,settlement.due_date,
      settlement.payment_date,settlement.category,settlement.event_id),
      { cash:-amount,offsetCode:"operational_expense" });
  }
  const journalActual = new Map<string,Map<number,SnapshotRow>>();
  if (rows("save_finance_ai_effective_journal").length) issues.push("FINANCE_AI_JOURNAL_ENTRY_INVALID");
  for (const entry of rows("save_finance_ai_journal_entries")) {
    const key = journalKey(String(entry.source_kind),entry.club_id,entry.competence,entry.due_date,
      entry.payment_date,entry.category,entry.event_id);
    const number = typeof entry.entry_number === "number" && Number.isInteger(entry.entry_number)
      ? entry.entry_number : NaN;
    const expected = journalExpected.get(key);
    const amount = parseStoredInteger(entry.amount_cents,true,false);
    const existing = journalActual.get(key) ?? new Map<number,SnapshotRow>();
    if (!expected || ![1,2].includes(number) || existing.has(number) || amount === null ||
        entry.account_code !== (number===1?"cash":expected.offsetCode) ||
        amount !== (number===1?expected.cash:-expected.cash) ||
        !outboxEventIds.has(String(entry.event_id)))
      issues.push("FINANCE_AI_JOURNAL_ENTRY_INVALID");
    existing.set(number,entry);
    journalActual.set(key,existing);
  }
  for (const key of journalExpected.keys())
    if (journalActual.get(key)?.size !== 2) issues.push("FINANCE_AI_JOURNAL_PAIR_MISSING");
  const worldDate = typeof save.world_date === "string" ? save.world_date : "";
  const contractAlertKeys = new Set<string>();
  for (const alert of rows("save_contract_expiry_alerts")) {
    const key = `${String(alert.occurrence_id)}:${String(alert.term_key)}`;
    const threshold = alert.threshold_date, endsOn = alert.ends_on, created = alert.created_game_date;
    if (typeof alert.occurrence_id !== "string" || !alert.occurrence_id ||
        typeof alert.term_key !== "string" || !/^[a-f0-9]{64}$/.test(alert.term_key) ||
        !isCalendarDate(threshold) || !isCalendarDate(endsOn) || !isCalendarDate(created) ||
        threshold >= endsOn || created < threshold || created >= endsOn || created > worldDate ||
        typeof alert.active !== "boolean" || (alert.active && endsOn <= worldDate) || contractAlertKeys.has(key)) {
      issues.push("CONTRACT_ALERT_INVALID");
    }
    contractAlertKeys.add(key);
  }
  const recurringBatchEvents = new Map(eventRows.filter(event => event.event_type === "finance.recurring-batch-recorded")
    .map(event => [String(event.command_id), event]));
  for (const event of recurringBatchEvents.values()) {
    const payload = event.payload && typeof event.payload === "object" && !Array.isArray(event.payload)
      ? event.payload as Record<string, JsonValue> : null;
    if (commandsById.get(String(event.command_id))?.command_type !== "finance.recurring-batch" ||
        !outboxEventIds.has(String(event.event_id)) || event.event_index !== 0 ||
        !["schedule", "due"].includes(String(payload?.stage)) ||
        !isCalendarDate(payload?.competence) || String(payload?.competence).slice(8) !== "01" ||
        !Number.isInteger(payload?.count) || Number(payload?.count) < 0 ||
        (payload?.cursor !== null && !hasCatalogClub(String(payload?.cursor)))) {
      issues.push("FINANCE_RECURRING_BATCH_EVENT_INVALID");
    }
  }
  const salaryTerms = rows("save_finance_salary_terms");
  const salaryTermKeys = new Set<string>();
  const salaryTermsBySubject = new Map<string, SnapshotRow[]>();
  for (const term of salaryTerms) {
    const key = `${String(term.kind)}\u0000${String(term.subject_id)}`;
    const termId = String(term.term_id);
    if (!termId || salaryTermKeys.has(termId) || !["player", "staff"].includes(String(term.kind)) ||
        typeof term.subject_id !== "string" || !term.subject_id.trim() ||
        typeof term.subject_name !== "string" || !term.subject_name.trim() ||
        !hasCatalogClub(String(term.club_id)) || !isCalendarDate(term.starts_on) ||
        !isCalendarDate(term.ends_on) || String(term.starts_on) >= String(term.ends_on) ||
        parseStoredInteger(term.monthly_salary_cents, false, true) === null ||
        typeof term.source_type !== "string" || !term.source_type.trim() ||
        typeof term.source_id !== "string" || !term.source_id.trim() ||
        (term.kind === "player" && !preparedBase && !players.has(term.subject_id))) {
      issues.push("FINANCE_SALARY_TERM_INVALID");
    }
    salaryTermKeys.add(termId);
    const subjectTerms = salaryTermsBySubject.get(key) ?? [];
    subjectTerms.push(term);
    salaryTermsBySubject.set(key, subjectTerms);
  }
  for (const terms of salaryTermsBySubject.values()) {
    terms.sort((a, b) => String(a.starts_on).localeCompare(String(b.starts_on)));
    for (let index = 1; index < terms.length; index += 1) {
      if (String(terms[index - 1]!.ends_on) > String(terms[index]!.starts_on)) {
        issues.push("FINANCE_SALARY_TERM_OVERLAP");
      }
    }
  }
  const salaryCutKeys = new Set<string>();
  for (const cut of rows("save_finance_salary_cuts")) {
    const key = `${String(cut.kind)}\u0000${String(cut.subject_id)}\u0000${String(cut.effective_on)}`;
    if (salaryCutKeys.has(key) || !["player", "staff"].includes(String(cut.kind)) ||
        typeof cut.subject_id !== "string" || !cut.subject_id.trim() ||
        !isCalendarDate(cut.effective_on) || typeof cut.source_type !== "string" ||
        !cut.source_type.trim() || typeof cut.source_id !== "string" || !cut.source_id.trim()) {
      issues.push("FINANCE_SALARY_CUT_INVALID");
    }
    salaryCutKeys.add(key);
  }
  for (const table of ["save_finance_recurring_progress", "save_finance_recurring_schedule_progress"]) {
    const progress = rows(table);
    if (progress.length > 1) issues.push("FINANCE_RECURRING_PROGRESS_INVALID");
    for (const item of progress) {
      if (!isCalendarDate(item.competence) || String(item.competence).slice(8) !== "01" ||
          String(item.competence) > worldDate.slice(0, 7) + "-01" ||
          typeof item.completed !== "boolean" ||
          (item.cursor_club_id !== null && !hasCatalogClub(String(item.cursor_club_id)))) {
        issues.push("FINANCE_RECURRING_PROGRESS_INVALID");
      }
    }
  }
  const obligations = rows("save_finance_obligations");
  const obligationCreationEventIds = new Set(obligations.map(row => String(row.created_event_id)));
  const obligationById = new Map<string, SnapshotRow>();
  const obligationOrigins = new Set<string>();
  const obligationSettlementIds = new Set<string>();
  const obligationEventIds = new Set<string>();
  for (const obligation of obligations) {
    const id = String(obligation.obligation_id ?? "");
    const origin = `${String(obligation.source_type)}\u0000${String(obligation.source_id)}\u0000${String(obligation.installment_number)}`;
    const amount = parseStoredInteger(obligation.amount_cents, false, false);
    const createdDate = obligation.created_game_date;
    const dueDate = obligation.due_date;
    const createdEvent = eventsById.get(String(obligation.created_event_id));
    const createdCommand = commandsById.get(String(createdEvent?.command_id));
    const recurringCreation = createdCommand?.command_type === "finance.recurring-batch" &&
      ["salary.player", "salary.staff", "salary.ai-payroll-group", "tv.initial-catalog", "sponsor.initial-catalog",
        "revenue.ai-catalog-group"].includes(String(obligation.source_type)) &&
      obligation.created_by_type === "system" && obligation.created_by_id === "worker:finance-recurring" &&
      createdEvent?.correlation_id === createdEvent?.command_id &&
      recurringBatchEvents.has(String(createdEvent?.command_id)) &&
      (recurringBatchEvents.get(String(createdEvent?.command_id))?.payload as Record<string, JsonValue> | undefined)?.competence ===
        `${String(dueDate).slice(0, 7)}-01` &&
      (recurringBatchEvents.get(String(createdEvent?.command_id))?.payload as Record<string, JsonValue> | undefined)?.stage ===
        (String(obligation.source_type).startsWith("salary.") ? "due" : "schedule");
    const createdPayload = createdEvent?.payload && typeof createdEvent.payload === "object" && !Array.isArray(createdEvent.payload)
      ? createdEvent.payload as Record<string, JsonValue> : null;
    const settled = obligation.state === "settled";
    const settlementId = String(obligation.settlement_transaction_id ?? "");
    const settlementEventId = String(obligation.settlement_event_id ?? "");
    if (!id || obligationById.has(id) || obligationOrigins.has(origin) || amount === null ||
        obligation.source_sha256 !== save.catalog_version_sha256 || !hasCatalogClub(String(obligation.club_id)) ||
        !openingsByClub.has(String(obligation.club_id)) || obligation.currency !== "BRL" ||
        !["payable", "receivable"].includes(String(obligation.direction)) ||
        !["club", "person", "organization"].includes(String(obligation.counterparty_type)) ||
        ((obligation.counterparty_type === "club") !== (typeof obligation.counterparty_id === "string")) ||
        (obligation.counterparty_type === "club" && (!hasCatalogClub(String(obligation.counterparty_id)) || !openingsByClub.has(String(obligation.counterparty_id)))) ||
        !isCalendarDate(createdDate) || !isCalendarDate(dueDate) || !isCalendarDate(save.world_date) ||
        createdDate > worldDate || (dueDate < createdDate && !recurringCreation) || !["scheduled", "overdue", "settled"].includes(String(obligation.state)) ||
        createdEvent?.event_type !== "finance.obligation-recorded" || createdEvent.effective_game_date !== createdDate ||
        !outboxEventIds.has(String(obligation.created_event_id)) ||
        (createdCommand?.command_type !== "finance.obligation-create" && !recurringCreation) ||
        createdPayload?.obligationId !== id || createdPayload.amountCents !== String(obligation.amount_cents) ||
        createdPayload.sourceType !== obligation.source_type || createdPayload.sourceId !== obligation.source_id ||
        createdPayload.direction !== obligation.direction || createdPayload.clubId !== obligation.club_id ||
        createdPayload.dueDate !== dueDate || createdPayload.currency !== obligation.currency ||
        String(createdPayload.installmentNumber) !== String(obligation.installment_number) ||
        (settled && (!settlementId || !settlementEventId || !isCalendarDate(obligation.settled_game_date) || obligation.settled_game_date > worldDate)) ||
        (settled && (!['account', 'system'].includes(String(obligation.settled_by_type)) || typeof obligation.settled_by_id !== 'string' || !obligation.settled_at)) ||
        (!settled && (obligation.settled_game_date !== null || obligation.settlement_transaction_id !== null || obligation.settlement_event_id !== null ||
          obligation.settled_by_type !== null || obligation.settled_by_id !== null || obligation.settled_at !== null))) {
      issues.push("FINANCE_OBLIGATION_INVALID");
    }
    if (settled) {
      if (obligationSettlementIds.has(settlementId) || obligationEventIds.has(settlementEventId)) issues.push("FINANCE_OBLIGATION_SETTLEMENT_DUPLICATED");
      obligationSettlementIds.add(settlementId);
      obligationEventIds.add(settlementEventId);
    }
    obligationById.set(id, obligation);
    obligationOrigins.add(origin);
  }
  const payrollGroups = rows("save_finance_ai_payroll_groups");
  const payrollDetails = rows("save_finance_ai_payroll_details");
  const payrollById = new Map<string, SnapshotRow>();
  const payrollBusinessKeys = new Set<string>();
  const payrollDetailsByGroup = new Map<string, { count: number; sum: bigint }>();
  for (const group of payrollGroups) {
    const id = String(group.group_obligation_id ?? "");
    const obligation = obligationById.get(id);
    const amount = parseStoredInteger(group.expected_amount_cents, false, false);
    const count = group.expected_count;
    const competence = group.competence;
    const due = group.due_date;
    const businessKey = `${String(group.club_id)}\u0000${String(group.category)}\u0000${String(competence)}`;
    const expectedDue = isCalendarDate(competence)
      ? new Date(Date.parse(`${competence.slice(0, 7)}-01T00:00:00Z`) +
          32 * 86_400_000).toISOString().slice(0, 7) : "";
    const monthEnd = expectedDue ? new Date(Date.parse(`${expectedDue}-01T00:00:00Z`) -
      86_400_000).toISOString().slice(0, 10) : "";
    if (!id || payrollById.has(id) || payrollBusinessKeys.has(businessKey) ||
        group.source_sha256 !== save.catalog_version_sha256 ||
        !hasCatalogClub(String(group.club_id)) || !openingsByClub.has(String(group.club_id)) ||
        group.club_id === controlledAtGroup(group) || !controlledAtGroup(group) ||
        !["salario_jogadores", "salario_funcionarios"].includes(String(group.category)) ||
        !isCalendarDate(competence) || !competence.endsWith("-01") ||
        !isCalendarDate(due) || due !== monthEnd ||
        typeof count !== "number" || !Number.isSafeInteger(count) || count < 1 || amount === null ||
        !obligation || obligation.source_type !== "salary.ai-payroll-group" ||
        obligation.direction !== "payable" || obligation.counterparty_type !== "organization" ||
        obligation.club_id !== group.club_id || obligation.category !== group.category ||
        obligation.due_date !== due || obligation.amount_cents !== group.expected_amount_cents) {
      issues.push("FINANCE_AI_PAYROLL_GROUP_INVALID");
    }
    payrollById.set(id, group);
    payrollBusinessKeys.add(businessKey);
  }
  const detailOrigins = new Set<string>();
  for (const detail of payrollDetails) {
    const id = String(detail.group_obligation_id ?? "");
    const group = payrollById.get(id);
    const sourceType = String(detail.source_type ?? "");
    const origin = `${sourceType}\u0000${String(detail.source_id)}\u0000${String(detail.installment_number)}`;
    const amount = parseStoredInteger(detail.amount_cents, false, false);
    if (!group || detailOrigins.has(origin) || obligationOrigins.has(origin) || amount === null ||
        !["salary.player", "salary.staff"].includes(sourceType) ||
        (sourceType === "salary.player" ? "salario_jogadores" : "salario_funcionarios") !== detail.category ||
        detail.club_id !== group.club_id || detail.category !== group.category ||
        detail.due_date !== group.due_date ||
        typeof detail.source_id !== "string" || !detail.source_id ||
        typeof detail.beneficiary_id !== "string" || !detail.beneficiary_id ||
        typeof detail.beneficiary_name !== "string" || !detail.beneficiary_name ||
        typeof detail.origin_fingerprint !== "string" || !/^[0-9a-f]{64}$/.test(detail.origin_fingerprint) ||
        typeof detail.installment_number !== "number" || !Number.isSafeInteger(detail.installment_number) ||
        detail.installment_number < 1) issues.push("FINANCE_AI_PAYROLL_DETAIL_INVALID");
    detailOrigins.add(origin);
    const totals = payrollDetailsByGroup.get(id) ?? { count: 0, sum: 0n };
    totals.count += 1;
    totals.sum += amount ?? 0n;
    payrollDetailsByGroup.set(id, totals);
  }
  for (const [id, group] of payrollById) {
    const totals = payrollDetailsByGroup.get(id);
    const detailsMode = group.details_mode ?? "individual";
    const storedCount = group.inserted_detail_count;
    const storedAmount = group.inserted_detail_amount_cents;
    const hasCount = storedCount !== undefined && storedCount !== null;
    const hasAmount = storedAmount !== undefined && storedAmount !== null;
    if ((detailsMode !== "individual" && detailsMode !== "aggregate") ||
        (detailsMode === "individual" && (!totals || totals.count !== group.expected_count ||
          totals.sum.toString() !== String(group.expected_amount_cents))) ||
        (detailsMode === "aggregate" && totals !== undefined) || hasCount !== hasAmount ||
        (hasCount && (typeof storedCount !== "number" || !Number.isSafeInteger(storedCount) ||
          storedCount !== (totals?.count ?? 0) ||
          parseStoredInteger(storedAmount, false, true) !== (totals?.sum ?? 0n))))
      issues.push("FINANCE_AI_PAYROLL_RECONCILIATION_INVALID");
  }
  for (const obligation of obligations) {
    if (obligation.source_type === "salary.ai-payroll-group" &&
        !payrollById.has(String(obligation.obligation_id)))
      issues.push("FINANCE_AI_PAYROLL_GROUP_MISSING");
  }
  const revenueGroups = rows("save_finance_ai_revenue_groups");
  const revenueDetails = rows("save_finance_ai_revenue_details");
  const revenueById = new Map<string, SnapshotRow>();
  const revenueBusinessKeys = new Set<string>();
  const revenueDetailsByGroup = new Map<string, { count: number; sum: bigint }>();
  const revenueDetailOrigins = new Set<string>();
  for (const group of revenueGroups) {
    const id = String(group.group_obligation_id ?? "");
    const obligation = obligationById.get(id);
    const amount = parseStoredInteger(group.expected_amount_cents, false, false);
    const count = group.expected_count;
    const competence = group.competence;
    const due = group.due_date;
    const businessKey = `${String(group.club_id)}\u0000${String(competence)}\u0000${String(due)}`;
    if (!id || revenueById.has(id) || revenueBusinessKeys.has(businessKey) ||
        group.source_sha256 !== save.catalog_version_sha256 ||
        !hasCatalogClub(String(group.club_id)) || !openingsByClub.has(String(group.club_id)) ||
        group.club_id === controlledAtGroup(group) || !controlledAtGroup(group) ||
        !isCalendarDate(competence) || !competence.endsWith("-01") ||
        !isCalendarDate(due) || String(due).slice(0, 7) !== String(competence).slice(0, 7) ||
        typeof count !== "number" || !Number.isSafeInteger(count) || count < 1 || amount === null ||
        !obligation || obligation.source_type !== "revenue.ai-catalog-group" ||
        obligation.direction !== "receivable" || obligation.counterparty_type !== "organization" ||
        obligation.club_id !== group.club_id || obligation.category !== "receitas_ia" ||
        obligation.due_date !== due || obligation.amount_cents !== group.expected_amount_cents) {
      issues.push("FINANCE_AI_REVENUE_GROUP_INVALID");
    }
    revenueById.set(id, group);
    revenueBusinessKeys.add(businessKey);
  }
  for (const detail of revenueDetails) {
    const id = String(detail.group_obligation_id ?? "");
    const group = revenueById.get(id);
    const sourceType = String(detail.source_type ?? "");
    const origin = `${sourceType}\u0000${String(detail.source_id)}\u0000${String(detail.installment_number)}`;
    const amount = parseStoredInteger(detail.amount_cents, false, false);
    if (!group || revenueDetailOrigins.has(origin) || obligationOrigins.has(origin) || amount === null ||
        !["tv.initial-catalog", "sponsor.initial-catalog"].includes(sourceType) ||
        (sourceType === "tv.initial-catalog" ? "direitos_tv" : "patrocinio") !== detail.category ||
        detail.club_id !== group.club_id || detail.due_date !== group.due_date ||
        typeof detail.source_id !== "string" || !detail.source_id ||
        typeof detail.counterparty_name !== "string" || !detail.counterparty_name.trim() ||
        typeof detail.origin_fingerprint !== "string" || !/^[0-9a-f]{64}$/.test(detail.origin_fingerprint) ||
        typeof detail.installment_number !== "number" || !Number.isSafeInteger(detail.installment_number) ||
        detail.installment_number < 1) issues.push("FINANCE_AI_REVENUE_DETAIL_INVALID");
    revenueDetailOrigins.add(origin);
    const totals = revenueDetailsByGroup.get(id) ?? { count: 0, sum: 0n };
    totals.count += 1;
    totals.sum += amount ?? 0n;
    revenueDetailsByGroup.set(id, totals);
  }
  for (const [id, group] of revenueById) {
    const totals = revenueDetailsByGroup.get(id);
    const detailsMode = group.details_mode ?? "individual";
    const storedCount = group.inserted_detail_count;
    const storedAmount = group.inserted_detail_amount_cents;
    const hasCount = storedCount !== undefined && storedCount !== null;
    const hasAmount = storedAmount !== undefined && storedAmount !== null;
    if ((detailsMode !== "individual" && detailsMode !== "aggregate") ||
        (detailsMode === "individual" && (!totals || totals.count !== group.expected_count ||
          totals.sum.toString() !== String(group.expected_amount_cents))) ||
        (detailsMode === "aggregate" && totals !== undefined) || hasCount !== hasAmount ||
        (hasCount && (typeof storedCount !== "number" || !Number.isSafeInteger(storedCount) ||
          storedCount !== (totals?.count ?? 0) ||
          parseStoredInteger(storedAmount, false, true) !== (totals?.sum ?? 0n))))
      issues.push("FINANCE_AI_REVENUE_RECONCILIATION_INVALID");
  }
  for (const obligation of obligations) {
    if (obligation.source_type === "revenue.ai-catalog-group" &&
        !revenueById.has(String(obligation.obligation_id)))
      issues.push("FINANCE_AI_REVENUE_GROUP_MISSING");
  }
  const salaryOverdueObligationIds = new Set<string>();
  const aiPayrollOverdueIds = new Set<string>();
  for (const event of eventRows) {
    if (!obligationEventTypes.has(String(event.event_type))) continue;
    const payload = event.payload && typeof event.payload === "object" && !Array.isArray(event.payload)
      ? event.payload as Record<string, JsonValue> : null;
    if (event.event_type === "finance.obligation-recorded") {
      if (!obligationCreationEventIds.has(String(event.event_id))) issues.push("FINANCE_OBLIGATION_EVENT_ORPHANED");
    } else if (event.event_type === "finance.obligation-settled") {
      const obligation = typeof payload?.obligationId === "string" ? obligationById.get(payload.obligationId) : undefined;
      if (!obligation || obligation.settlement_event_id !== event.event_id || payload?.transactionId !== obligation.settlement_transaction_id) {
        issues.push("FINANCE_OBLIGATION_EVENT_ORPHANED");
      }
      if (!outboxEventIds.has(String(event.event_id))) issues.push("FINANCE_OBLIGATION_OUTBOX_MISSING");
    } else if (event.event_type === "finance.ai-payroll-overdue") {
      const id = String(payload?.obligationId ?? "");
      const obligation = obligationById.get(id);
      const group = payrollById.get(id);
      const due = obligation?.due_date;
      const effective = event.effective_game_date;
      const elapsed = isCalendarDate(due) && isCalendarDate(effective)
        ? Math.floor((Date.parse(`${effective}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) / 86_400_000) : -1;
      if (!group || !obligation || aiPayrollOverdueIds.has(id) ||
          obligation.source_type !== "salary.ai-payroll-group" ||
          !["overdue", "settled"].includes(String(obligation.state)) ||
          payload?.clubId !== obligation.club_id || payload?.category !== obligation.category ||
          payload?.memberCount !== group.expected_count ||
          payload?.amountCents !== String(obligation.amount_cents) || payload?.dueDate !== due ||
          payload?.competence !== String(due).slice(0, 7) || payload?.daysLate !== elapsed ||
          payload?.state !== "overdue" || elapsed < 0 ||
          !["finance.obligations-process-due", "finance.obligations-process-due-step"].includes(
            String(commandsById.get(String(event.command_id))?.command_type)))
        issues.push("FINANCE_AI_PAYROLL_OVERDUE_EVENT_INVALID");
      aiPayrollOverdueIds.add(id);
      if (!outboxEventIds.has(String(event.event_id))) issues.push("FINANCE_OBLIGATION_OUTBOX_MISSING");
    } else if (event.event_type === "finance.salary-overdue") {
      const id = String(payload?.obligationId ?? "");
      const obligation = obligationById.get(id);
      const due = obligation?.due_date;
      const effective = event.effective_game_date;
      const elapsed = isCalendarDate(due) && isCalendarDate(effective)
        ? Math.floor((Date.parse(`${effective}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) / 86_400_000) : -1;
      if (!obligation || salaryOverdueObligationIds.has(id) ||
          !["salary.player", "salary.staff"].includes(String(obligation.source_type)) ||
          !["overdue", "settled"].includes(String(obligation.state)) ||
          payload?.clubId !== obligation.club_id || payload?.subjectId !== obligation.beneficiary_id ||
          payload?.subjectKind !== (obligation.source_type === "salary.player" ? "player" : "staff") ||
          payload?.amountCents !== String(obligation.amount_cents) || payload?.dueDate !== due ||
          payload?.competence !== String(due).slice(0, 7) || payload?.daysLate !== elapsed ||
          payload?.state !== "overdue" || elapsed < 0 ||
          !["finance.obligations-process-due", "finance.obligations-process-due-step"].includes(
            String(commandsById.get(String(event.command_id))?.command_type))) {
        issues.push("FINANCE_SALARY_OVERDUE_EVENT_INVALID");
      }
      salaryOverdueObligationIds.add(id);
      if (!outboxEventIds.has(String(event.event_id))) issues.push("FINANCE_OBLIGATION_OUTBOX_MISSING");
    } else if (!outboxEventIds.has(String(event.event_id))) {
      issues.push("FINANCE_OBLIGATION_OUTBOX_MISSING");
    }
  }
  for (const alert of rows("save_finance_obligation_alerts")) {
    const due = parseStoredInteger(alert.due_cents, false, true);
    const cash = parseStoredInteger(alert.cash_cents, false, true);
    const shortfall = parseStoredInteger(alert.shortfall_cents, false, true);
    const event = eventsById.get(String(alert.event_id));
    const validAlertEvent = alert.state === "cleared"
      ? event?.event_type === "finance.obligation-alert-cleared"
      : ["finance.obligation-insufficient-funds", "finance.obligation-shortfall-updated"].includes(String(event?.event_type));
    if (due === null || cash === null || shortfall === null || !hasCatalogClub(String(alert.club_id)) ||
        !openingsByClub.has(String(alert.club_id)) || !isCalendarDate(alert.game_date) || alert.game_date > worldDate ||
        !["open", "cleared"].includes(String(alert.state)) || !validAlertEvent || !outboxEventIds.has(String(alert.event_id)) ||
        (alert.state === "open" && (due <= 0n || shortfall !== (due > cash ? due - cash : 0n))) ||
        (alert.state === "cleared" && (due !== 0n || shortfall !== 0n))) {
      issues.push("FINANCE_OBLIGATION_ALERT_INVALID");
    }
  }
  const financeById = new Map<string, SnapshotRow>();
  const financeSources = new Set<string>();
  const financeEventIds = new Set<string>();
  const compactSettlementClubs = new Map<string,string>();
  for (const item of financeTransactions) {
    const id = String(item.transaction_id);
    const sourceIdentity = `${String(item.source_type)}\u0000${String(item.source_id)}`;
    const amount = parseStoredInteger(item.amount_cents, false, false);
    const event = eventsById.get(String(item.event_id));
    const command = commandsById.get(String(item.command_id));
    const isObligationSettlement = item.transaction_type === "obligation_payment" || item.transaction_type === "obligation_receipt";
    const isCompactSettlement = item.source_type === compactSettlementSource;
    const expectedEventType = isCompactSettlement ? compactSettlementEvent :
      isObligationSettlement ? "finance.obligation-settled" : financeCommandEventTypes.get(String(command?.command_type));
    const eventPayload = jsonObject(event?.payload);
    let sourceCoherent = isObligationSettlement
      ? item.source_type === "finance.obligation-settlement" && item.source_id === String(eventPayload?.obligationId) &&
        String(eventPayload?.amountCents) === String(item.amount_cents)
      : item.transaction_type === "movement_reversal"
      ? item.source_type === "system.reversal" && item.source_id === item.original_transaction_id &&
        eventPayload?.originalTransactionId === item.original_transaction_id
      : eventPayload?.sourceType === item.source_type && eventPayload?.sourceId === item.source_id;
    const validCommandType = isCompactSettlement ? command?.command_type === "finance.obligations-pay-category" : isObligationSettlement
      ? ["finance.obligations-process-due", "finance.obligations-process-due-step", "finance.obligations-pay-category"].includes(String(command?.command_type))
      : Boolean(expectedEventType);
    if (isCompactSettlement) {
      const club = eventPayload?.clubId;
      const due = eventPayload?.dueDate;
      const category = eventPayload?.category;
      sourceCoherent = false;
      if (typeof club === "string" && isCalendarDate(due) &&
          (category === "salario_jogadores" || category === "salario_funcionarios")) {
        const competence = due.slice(0, 7) + "-01";
        const postingKey = `${club}\u0000${competence}\u0000${due}`;
        const posting = aiDailyPostingKeys.get(postingKey);
        const players = category === "salario_jogadores";
        const gross = parseStoredInteger(players ? posting?.player_salary_cents : posting?.staff_salary_cents, false, true);
        const paidAtDue = parseStoredInteger(players ? posting?.paid_player_salary_cents : posting?.paid_staff_salary_cents, false, true);
        const paidLate = aiLateSettlementTotals.get(`${postingKey}\u0000${category}`) ?? 0n;
        const receipt = jsonObject(command?.result);
        const receiptPayments = Array.isArray(receipt?.paid) ? receipt.paid.map(jsonObject)
          .filter(payment => payment?.transactionId === id) : [];
        sourceCoherent = item.transaction_type === "obligation_payment" && item.original_transaction_id === null &&
          item.source_id === JSON.stringify([club, competence, due, category]) &&
          isCalendarDate(item.game_date) && item.game_date > due && isCalendarDate(posting?.posted_game_date) &&
          item.game_date >= posting.posted_game_date && gross !== null && paidAtDue !== null &&
          amount === gross - paidAtDue - paidLate && eventPayload?.amountCents === item.amount_cents &&
          outboxEventIds.has(String(item.event_id)) && receipt?.clubId === club && receipt.category === category &&
          receipt.revision === event?.aggregate_revision && receiptPayments.length === 1 &&
          receiptPayments[0]?.eventId === item.event_id && receiptPayments[0]?.amountCents === item.amount_cents;
        if (sourceCoherent) compactSettlementClubs.set(id, club);
      }
    }
    if (amount === null) issues.push("FINANCE_MONEY_VALUE_INVALID");
    if (financeById.has(id) || financeSources.has(sourceIdentity) ||
        !["club_transfer", "movement_reversal", "infrastructure_financing", "obligation_payment", "obligation_receipt"].includes(String(item.transaction_type)) ||
        item.source_sha256 !== save.catalog_version_sha256 || amount === null ||
        item.currency !== "BRL" || !/^[0-9a-f]{64}$/.test(String(item.source_fingerprint)) ||
        !command || !validCommandType || !event ||
        event.event_type !== expectedEventType || event.command_id !== item.command_id ||
        event.effective_game_date !== item.game_date || eventPayload?.transactionId !== id ||
        !sourceCoherent ||
        (typeof eventPayload?.amountCents === "string" && eventPayload.amountCents !== String(item.amount_cents))) {
      issues.push("FINANCE_TRANSACTION_INVALID");
    }
    if (!isCalendarDate(item.game_date) || !isCalendarDate(save.world_date) ||
        String(item.game_date) > String(save.world_date) || (event && event.effective_game_date !== item.game_date)) {
      issues.push("FINANCE_GAME_DATE_INVALID");
    }
    financeById.set(id, item);
    financeSources.add(sourceIdentity);
    financeEventIds.add(String(item.event_id));
  }
  const financeTransactionIds = new Set(financeTransactions.map(item => String(item.transaction_id)));
  for (const event of eventRows) {
    if (financeEventTypes.has(String(event.event_type)) && !financeEventIds.has(String(event.event_id))) {
      issues.push("FINANCE_EVENT_ORPHANED");
    }
  }
  for (const command of commandRows) {
    if (!financeCommandEventTypes.has(String(command.command_type))) continue;
    const result = command.result && typeof command.result === "object" && !Array.isArray(command.result)
      ? command.result as Record<string, JsonValue>
      : null;
    const transactionId = typeof result?.transactionId === "string" ? result.transactionId : null;
    if (!transactionId || !financeTransactionIds.has(transactionId)) {
      issues.push("FINANCE_RECEIPT_ORPHANED");
    }
    if (transactionId && financeById.has(transactionId) && typeof result?.gameDate === "string" &&
        result.gameDate !== financeById.get(transactionId)?.game_date) {
      issues.push("FINANCE_RECEIPT_DIVERGED");
    }
    const transaction = transactionId ? financeById.get(transactionId) : undefined;
    if (transaction && (result?.sourceType !== transaction.source_type || result?.sourceId !== transaction.source_id ||
        result?.amountCents !== String(transaction.amount_cents))) {
      issues.push("FINANCE_RECEIPT_DIVERGED");
    }
  }
  const entriesByTransaction = new Map<string, SnapshotRow[]>();
  const validEntryAmounts = new Map<SnapshotRow, bigint>();
  for (const entry of rows("save_finance_entries")) {
    const txId = String(entry.transaction_id);
    const tx = financeById.get(txId);
    const clubId = String(entry.club_id);
    const opening = openingsByClub.get(clubId);
    const amount = parseStoredInteger(entry.amount_cents, true, false);
    if (amount === null) issues.push("FINANCE_MONEY_VALUE_INVALID");
    if (!tx || !opening || !hasCatalogClub(clubId) || entry.source_sha256 !== save.catalog_version_sha256 ||
        !["cash", "infrastructure_debt", "operational_revenue", "operational_expense"].includes(String(entry.account_code)) ||
        amount === null || !Number.isInteger(Number(entry.entry_number)) || Number(entry.entry_number) < 1 || Number(entry.entry_number) > 20 ||
        (entry.counterparty_club_id !== null && !hasCatalogClub(String(entry.counterparty_club_id)))) {
      issues.push("FINANCE_ENTRY_INVALID");
    }
    if (amount !== null) validEntryAmounts.set(entry, amount);
    const collected = entriesByTransaction.get(txId) ?? [];
    collected.push(entry);
    entriesByTransaction.set(txId, collected);
  }
  const cashDeltaByClub = new Map<string, bigint>();
  const reversals = new Set<string>();
  for (const tx of financeTransactions) {
    const id = String(tx.transaction_id);
    const txEntries = entriesByTransaction.get(id) ?? [];
    const entryNumbers = txEntries.map(entry => Number(entry.entry_number)).sort((left, right) => left - right);
    if (entryNumbers.some((number, index) => number !== index + 1)) issues.push("FINANCE_ENTRY_SEQUENCE_INVALID");
    const entryAmounts = txEntries.map(entry => validEntryAmounts.get(entry)).filter((amount): amount is bigint => amount !== undefined);
    const total = entryAmounts.reduce((sum, amount) => sum + amount, 0n);
    if (entryAmounts.length !== txEntries.length) issues.push("FINANCE_MONEY_VALUE_INVALID");
    if (txEntries.length < 2 || total !== 0n) issues.push("FINANCE_TRANSACTION_UNBALANCED");
    for (const entry of txEntries) if (entry.account_code === "cash" && validEntryAmounts.has(entry)) {
      const club = String(entry.club_id);
      cashDeltaByClub.set(club, (cashDeltaByClub.get(club) ?? 0n) + validEntryAmounts.get(entry)!);
    }
    const amount = parseStoredInteger(tx.amount_cents, false, false);
    if (amount === null) continue;
    if (tx.transaction_type === "club_transfer") {
      const credits = txEntries.filter(entry => entry.account_code === "cash" && validEntryAmounts.get(entry) === amount);
      const debits = txEntries.filter(entry => entry.account_code === "cash" && validEntryAmounts.get(entry) === -amount);
      if (txEntries.length !== 2 || credits.length !== 1 || debits.length !== 1 ||
          credits[0]?.club_id === debits[0]?.club_id || credits[0]?.counterparty_club_id !== debits[0]?.club_id ||
          debits[0]?.counterparty_club_id !== credits[0]?.club_id) issues.push("FINANCE_TRANSFER_POSTINGS_INVALID");
    } else if (tx.transaction_type === "infrastructure_financing") {
      const cash = txEntries.filter(entry => entry.account_code === "cash" && validEntryAmounts.get(entry) === amount);
      const debt = txEntries.filter(entry => entry.account_code === "infrastructure_debt" && validEntryAmounts.get(entry) === -amount);
      if (txEntries.length !== 2 || cash.length !== 1 || debt.length !== 1 || cash[0]?.club_id !== debt[0]?.club_id) {
        issues.push("FINANCE_FINANCING_POSTINGS_INVALID");
      }
    } else if (tx.source_type === compactSettlementSource) {
      const club = compactSettlementClubs.get(id);
      const validLeg = (number: number, code: string, cents: bigint) => txEntries.some(entry =>
        entry.entry_number === number && entry.account_code === code && entry.club_id === club &&
        entry.counterparty_club_id === null && validEntryAmounts.get(entry) === cents);
      if (!club || txEntries.length !== 2 || !validLeg(1, "cash", -amount) || !validLeg(2, "operational_expense", amount))
        issues.push("FINANCE_AI_SUMMARY_POSTINGS_INVALID");
    } else if (tx.transaction_type === "obligation_payment" || tx.transaction_type === "obligation_receipt") {
      const obligationId = String(tx.source_id);
      const obligation = obligationById.get(obligationId);
      const payment = tx.transaction_type === "obligation_payment";
      const clubDebt = obligation?.counterparty_type === "club";
      const payerClubId = payment ? obligation?.club_id : clubDebt ? obligation?.counterparty_id : null;
      const recipientClubId = payment ? (clubDebt ? obligation?.counterparty_id : null) : obligation?.club_id;
      const cashDebits = txEntries.filter(entry => entry.account_code === "cash" && validEntryAmounts.get(entry) === -amount);
      const cashCredits = txEntries.filter(entry => entry.account_code === "cash" && validEntryAmounts.get(entry) === amount);
      const expense = txEntries.filter(entry => entry.account_code === "operational_expense" && validEntryAmounts.get(entry) === amount);
      const revenue = txEntries.filter(entry => entry.account_code === "operational_revenue" && validEntryAmounts.get(entry) === -amount);
      const postingValid = !obligation || (payment === (obligation.direction === "payable") &&
        (clubDebt
          ? txEntries.length === 2 && cashDebits.length === 1 && cashCredits.length === 1 &&
            cashDebits[0]?.club_id === payerClubId && cashCredits[0]?.club_id === recipientClubId &&
            cashDebits[0]?.counterparty_club_id === recipientClubId && cashCredits[0]?.counterparty_club_id === payerClubId
          : txEntries.length === 2 &&
            (payment
              ? cashDebits.length === 1 && expense.length === 1 && cashDebits[0]?.club_id === obligation.club_id && expense[0]?.club_id === obligation.club_id
              : cashCredits.length === 1 && revenue.length === 1 && cashCredits[0]?.club_id === obligation.club_id && revenue[0]?.club_id === obligation.club_id)));
      if (!obligation || obligation.state !== "settled" || obligation.settlement_transaction_id !== id ||
          obligation.amount_cents !== String(tx.amount_cents) || obligation.settled_game_date !== tx.game_date ||
          obligation.settlement_event_id !== tx.event_id || !postingValid) {
        issues.push("FINANCE_OBLIGATION_POSTINGS_INVALID");
      }
    } else {
      const originalId = String(tx.original_transaction_id ?? "");
      const original = financeById.get(originalId);
      if (!original || original.transaction_type === "movement_reversal" || reversals.has(originalId) ||
          parseStoredInteger(original.amount_cents, false, false) !== amount) {
        issues.push("FINANCE_REVERSAL_REFERENCE_INVALID");
      } else {
        reversals.add(originalId);
        const originalEntries = entriesByTransaction.get(originalId) ?? [];
        const signature = (entries: SnapshotRow[], reverse: boolean) => entries.map(entry => {
          const entryAmount = validEntryAmounts.get(entry);
          return entryAmount === undefined ? "INVALID" : [String(entry.entry_number), String(entry.club_id), String(entry.account_code),
            (reverse ? -entryAmount : entryAmount).toString(),
            entry.counterparty_club_id === null ? null : String(entry.counterparty_club_id)].join("|");
        }).sort().join("\n");
        if (signature(txEntries, false) !== signature(originalEntries, true)) issues.push("FINANCE_REVERSAL_POSTINGS_INVALID");
      }
    }
  }
  for (const [clubId, opening] of openingsByClub) {
    const openingCents = parseStoredInteger(opening.opening_balance_cents, true, true);
    if (openingCents === null) continue;
    const cashMovements = cashDeltaByClub.get(clubId) ?? 0n;
    if (opening.opening_source === "legacy_snapshot_transition" || opening.opening_source === "snapshot_v1") {
      const snapshotClub = rows("save_world_clubs").find(row => row.club_id === clubId);
      const snapshotBalance = snapshotClub ? parseStoredInteger(snapshotClub.balance_cents, true, true) : null;
      if (snapshotClub && snapshotBalance !== openingCents) issues.push("FINANCE_SNAPSHOT_OPENING_DIVERGED");
    }
    if (openingCents + cashMovements < POSTGRES_BIGINT_MIN || openingCents + cashMovements > POSTGRES_BIGINT_MAX) {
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
      const expected = calculateStandings(group.participantClubIds ?? [],results,phase.roundRobin!,tieSeed,storedSportVersion(definition));
      const stored = rows("save_world_standings").find(row=>row.edition_id===entry.edition_id && row.phase_id===phase.id && row.group_id===group.id);
      const actual = stored?.table_rows as unknown as Array<Record<string,unknown>> | undefined;
      if (!actual || actual.length!==expected.length || expected.some((row,i)=>Object.entries(row).some(([key,value])=>actual[i]?.[key]!==value))) issues.push("STANDINGS_DIVERGED");
    }
  }
  issues.push(...diagnoseCalendarRecovery(snapshot.formatVersion, save, snapshot.tables, hasCatalogClub));
  issues.push(...diagnosePlayerConsequenceRecovery(snapshot));
  return [...new Set(issues)];
}

/** The same decoder validates an original snapshot and a stored recovery copy. */
export function loadSaveSnapshot(snapshot: RecoverySnapshot): RecoverySnapshot {
  const issues = diagnoseSnapshot(snapshot);
  if (issues.length) throw new Error(issues.join("; "));
  return snapshot;
}
