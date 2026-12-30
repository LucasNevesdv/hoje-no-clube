import type { PostgresQueryExecutor } from "../../../save-context/infrastructure/postgres/postgres-transaction.js";
import type { Pool } from "pg";
import { createOwnedJsonFactory } from "../../../../shared/owned-json.js";
import { formatDivisionDisplayName } from "../../../catalog/domain/display-names.js";
import type { SaveContext } from "../../../save-context/domain/model.js";
import {
  WorldQueryError, type WorldClubProfile, type WorldClubSearchFilters, type WorldClubSummary,
  type WorldPage, type WorldPlayerContract, type WorldPlayerProfile, type WorldPlayerSearchFilters, type WorldPlayerSummary,
  type WorldMatchPreparationData, type WorldMatchRosterPlayer, type WorldContractMembership, type WorldContractMembershipData, type WorldConsequenceSource, type WorldPotentialEstimate, type WorldRosterPlayer, type WorldRosterResult,
  type WorldStandingsResult, type WorldStateReader
} from "../../application/world-state-reader.js";
import { assignChosenClubContracts } from "../../domain/initial-contracts.js";
import { legacyHealth, projectPhysicalState } from "../../../player-health/domain/legacy-health.js";
import { recoverHealth, type HealthState } from "../../../player-health/domain/model.js";
import { validateDiscipline, type DisciplineState } from "../../../discipline/domain/model.js";
import { readDisciplineEditionContexts } from "../../../discipline/infrastructure/postgres-edition-contexts.js";
import { calculatePlayerAgeAtWorldDate } from "../../domain/player-age.js";
import { resolveCareerOrigin, resolveContractDates, contractRemaining, precontractTemporalEligibility, type CareerOrigin } from "../../../tactics/domain/contract-dates.js";
import {
  resolvePlayerContract, resolvePlayerMarketStatus, resolvePlayerState,
  type PlayerContractOverride, type PlayerStateOverride
} from "../../domain/world-state-resolution.js";

interface WorldHeader {
  source_sha256: string;
  selected_club_id: string;
  world_date: string;
  random_seed: Buffer;
  storage_model: "snapshot_v1" | "catalog_base_v2";
  world_base_version: number | null;
  rules_version: number;
  save_source_sha256: string;
  save_random_seed: Buffer | null;
  save_world_base_version: number;
  save_rules_version: number;
}

interface MatchRosterIdentityRow {
  occurrence_id: string;
  person_id: string;
  name: string;
}

/** Infrastructure query strategy. The public readers deduplicate clubs before this decision. */
export function useMatchRosterCandidates(uniqueClubIds: readonly string[], occurrenceIds?: readonly string[]): boolean {
  return occurrenceIds === undefined && uniqueClubIds.length < 1000;
}

function matchRosterPlayer(row: MatchRosterIdentityRow, state: Record<string, unknown>, clubId: string | null,
  contract: WorldMatchRosterPlayer["contract"]): WorldMatchRosterPlayer {
  return {
    occurrenceId: row.occurrence_id, personId: row.person_id, name: row.name, clubId, overall: Number(state.overall),
    primaryPosition: String(state.primaryPosition ?? ""),
    secondaryPositions: Array.isArray(state.secondaryPositions) ? state.secondaryPositions.map(String) : [],
    attributes: state.attributes, overallByPosition: state.overallByPosition,
    initialState: state.initialState, contractData: state.contractData, contract
  };
}

export class PostgresWorldStateReader implements WorldStateReader {
  constructor(private readonly pool: PostgresQueryExecutor, private readonly snapshotPool?: Pool) {}

  private async snapshot<T>(context: SaveContext, run: (reader: PostgresWorldStateReader) => Promise<T>): Promise<T> {
    if (!this.snapshotPool) return run(this);
    const client = await this.snapshotPool.connect();
    try {
      await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const blocked = await client.query<{ active: boolean }>(`SELECT EXISTS(SELECT 1 FROM save_world_advance_jobs
        WHERE account_id=$1 AND save_id=$2 AND processing_date IS NOT NULL AND status IN ('accepted','running','recoverable','diagnostic')) AS active`,
        [context.accountId,context.saveId]);
      if (blocked.rows[0]?.active) throw new WorldQueryError("CAREER_CALENDAR_PROCESSING");
      const value = await run(new PostgresWorldStateReader(client));
      await client.query("COMMIT");
      return value;
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally { client.release(); }
  }

  async getRoster(context: SaveContext, clubId: string | null): Promise<WorldRosterResult> {
    if (this.snapshotPool) return this.snapshot(context, reader => reader.getRoster(context, clubId));
    const header = await this.requireReadyWorld(context);
    if (clubId !== null) {
      const club = await this.pool.query("SELECT 1 FROM catalog_clubs WHERE source_sha256=$1 AND id=$2", [header.source_sha256, clubId]);
      if (!club.rowCount) throw new WorldQueryError("CLUB_NOT_FOUND_IN_CATALOG");
    }
    const worldBaseVersion = header.world_base_version ?? 0;
    const origin = await this.readCareerOrigin(context);
    return {
      saveId: context.saveId, clubId, worldDate: header.world_date, catalogVersion: header.source_sha256,
      worldBaseVersion, rulesVersion: header.rules_version,
      players: await this.applyPlayerConsequences(context, await this.readRosterPlayers(context, clubId, header, origin), header.world_date, origin)
    };
  }

  /** Reads only the requested clubs and their rosters. The caller keeps this read in a single save snapshot. */
  async getMatchPreparationData(context: SaveContext, requestedClubIds: readonly string[]): Promise<WorldMatchPreparationData> {
    if (this.snapshotPool) return this.snapshot(context, reader => reader.getMatchPreparationData(context, requestedClubIds));
    const clubIds = [...new Set(requestedClubIds)];
    const header = await this.requireReadyWorld(context);
    const origin = await this.readCareerOrigin(context);
    const { rows } = await this.pool.query<{
      id: string; name: string; coach_name: string | null; coach_style: string | null; coach_formation: string | null;
    }>(`SELECT club.id,club.name,coach.name AS coach_name,coach.preferred_style AS coach_style,coach.preferred_formation AS coach_formation
       FROM catalog_clubs club
       JOIN catalog_countries country ON country.source_sha256=club.source_sha256 AND country.id=club.country_id
       JOIN catalog_divisions division ON division.source_sha256=club.source_sha256 AND division.id=club.division_id
       LEFT JOIN catalog_coaches coach ON coach.source_sha256=club.source_sha256 AND coach.club_id=club.id
       WHERE club.source_sha256=$1 AND club.id=ANY($2::text[])`, [header.source_sha256, clubIds]);
    const clubs = new Map(rows.map(row => [row.id, {
      id: row.id, name: row.name, coachStyle: row.coach_name === null ? null : String(row.coach_style),
      coachFormation: row.coach_name === null ? null : String(row.coach_formation), players: [] as WorldMatchRosterPlayer[]
    }]));
    if (clubIds.some(id => !clubs.has(id))) throw new WorldQueryError("CLUB_NOT_FOUND_IN_CATALOG");
    const players = header.storage_model === "catalog_base_v2" ?
      await this.readPreparedMatchPlayers(context, clubIds, header) : await this.readSnapshotMatchPlayers(context, clubIds);
    const ownership = createOwnedJsonFactory();
    const consequenceSourceMap = new Map<string, WorldConsequenceSource>();
    for (const player of await this.applyPlayerConsequences(context, players, header.world_date, origin, consequenceSourceMap)) clubs.get(player.clubId!)!.players.push(ownership.record(player));
    for (const [id, club] of clubs) clubs.set(id, ownership.record({ ...club, players: ownership.array(club.players) }));
    return { worldDate: header.world_date, origin, clubs, consequenceSourceMap };
  }

  /** Contract facts have no health projection date; safe to read after effects for a later fixture were committed. */
  async getContractMembershipData(context: SaveContext, requestedClubIds: readonly string[], occurrenceIds?: readonly string[]): Promise<WorldContractMembershipData> {
    if (this.snapshotPool) return this.snapshot(context, reader => reader.getContractMembershipData(context, requestedClubIds, occurrenceIds));
    const clubIds = [...new Set(requestedClubIds)];
    const header = await this.requireReadyWorld(context);
    const origin = await this.readCareerOrigin(context);
    const clubs = await this.pool.query<{ id: string }>("SELECT id FROM catalog_clubs WHERE source_sha256=$1 AND id=ANY($2::text[])", [header.source_sha256, clubIds]);
    const known = new Set(clubs.rows.map(row => row.id));
    if (clubIds.some(id => !known.has(id))) throw new WorldQueryError("CLUB_NOT_FOUND_IN_CATALOG");
    const players = header.storage_model === "catalog_base_v2"
      ? await this.readPreparedMatchPlayers(context, clubIds, header, "membership", occurrenceIds)
      : await this.readSnapshotMatchPlayers(context, clubIds, "membership", occurrenceIds);
    return { origin, players: new Map(players.map(player => [player.occurrenceId, player])) };
  }

  private async readSnapshotMatchPlayers(context: SaveContext, clubIds: string[]): Promise<WorldMatchRosterPlayer[]>;
  private async readSnapshotMatchPlayers(context: SaveContext, clubIds: string[], projection: "membership", occurrenceIds?: readonly string[]): Promise<WorldContractMembership[]>;
  private async readSnapshotMatchPlayers(context: SaveContext, clubIds: string[], projection: "match" | "membership" = "match", occurrenceIds?: readonly string[]): Promise<WorldContractMembership[]> {
    const ownership = projection === "match" ? createOwnedJsonFactory() : undefined;
    const { rows } = await this.pool.query<MatchRosterIdentityRow & {
      club_id: string; profile: Record<string, unknown>; profile_json: string | null; contract_years: number | null;
      salary_cents: string | null; assignment_kind: string | null;
    }>(`SELECT p.occurrence_id,p.person_id::text,${projection === "match" ? "c.name," : ""}p.club_id,k.years_remaining AS contract_years,
         k.monthly_salary_cents::text AS salary_cents,k.assignment_kind,
         ${projection === "membership" ? "jsonb_build_object('contractData',p.base_state->'contractData')" : `jsonb_build_object('overall',p.base_state->'overall','primaryPosition',p.base_state->'primaryPosition',
           'secondaryPositions',p.base_state->'secondaryPositions','attributes',p.base_state->'attributes',
           'overallByPosition',p.base_state->'overallByPosition','initialState',p.base_state->'initialState',
           'contractData',p.base_state->'contractData')`} ${projection === "match" ? "::text AS profile_json" : "AS profile"}
       FROM save_world_players p
       JOIN catalog_players c ON c.source_sha256=p.source_sha256 AND c.id=p.occurrence_id
       LEFT JOIN save_world_player_contracts k ON k.account_id=p.account_id AND k.save_id=p.save_id AND k.occurrence_id=p.occurrence_id
       WHERE p.account_id=$1 AND p.save_id=$2 AND p.club_id=ANY($3::text[])
         ${occurrenceIds === undefined ? "" : "AND p.occurrence_id=ANY($4::text[])"} ORDER BY p.occurrence_id`,
    [context.accountId, context.saveId, clubIds, ...(occurrenceIds === undefined ? [] : [occurrenceIds])]);
    return rows.map(row => {
      requireContractSalary(row.salary_cents);
      const contract = {
        yearsRemaining: requireContractNumber(row.contract_years), assignmentKind: requireAssignmentKind(row.assignment_kind)
      };
      return projection === "membership" ? { occurrenceId: row.occurrence_id, personId: row.person_id,
        clubId: row.club_id, contractData: row.profile.contractData, contract } : matchRosterPlayer(row, ownership!.json<Record<string, unknown>>(row.profile_json), row.club_id, contract);
    });
  }

  private async readPreparedMatchPlayers(context: SaveContext, clubIds: string[], header: WorldHeader): Promise<WorldMatchRosterPlayer[]>;
  private async readPreparedMatchPlayers(context: SaveContext, clubIds: string[], header: WorldHeader, projection: "membership", occurrenceIds?: readonly string[]): Promise<WorldContractMembership[]>;
  private async readPreparedMatchPlayers(context: SaveContext, clubIds: string[], header: WorldHeader, projection: "match" | "membership" = "match", occurrenceIds?: readonly string[]): Promise<WorldContractMembership[]> {
    const ownership = projection === "match" ? createOwnedJsonFactory() : undefined;
    const source = header.source_sha256;
    const version = header.world_base_version ?? 0;
    const seed = header.random_seed.toString("hex");
    const chosenRows = await this.pool.query<{ occurrence_id: string }>(
      `SELECT occurrence_id FROM catalog_world_player_base WHERE source_sha256=$1 AND projection_version=$2
       AND original_club_id=$3 ORDER BY occurrence_id`, [source, version, header.selected_club_id]
    );
    const chosenAssignments = new Map(assignChosenClubContracts(seed, header.selected_club_id, chosenRows.rows.map(row => row.occurrence_id))
      .map(assignment => [assignment.occurrenceId, assignment]));
    // Small unfiltered rosters need the indexed candidate set. Large batches and explicit occurrence lookups
    // avoid its redundant materialization; the effective-club WHERE remains authoritative in both paths.
    const useCandidates = useMatchRosterCandidates(clubIds, occurrenceIds);
    const { rows } = await this.pool.query<MatchRosterIdentityRow & {
      original_club_id: string | null; club_id: string; overall: number; primary_position: string; secondary_positions: string[];
      attributes: unknown; overall_by_position: unknown; initial_state: unknown; contract_data: unknown;
      secondary_positions_json: string | null; attributes_json: string | null; overall_by_position_json: string | null;
      initial_state_json: string | null; contract_data_json: string | null; state_overrides_json: string | null;
      state_overrides: Record<string, unknown> | null;
      initial_monthly_salary: string | null; contract_state: "active" | "released" | null; contract_club_id: string | null;
      contract_years: number | null; contract_salary: string | null;
    }>(`${useCandidates ? `WITH roster_candidates AS MATERIALIZED (
         SELECT occurrence_id FROM catalog_world_player_base
           WHERE source_sha256=$3 AND projection_version=$4 AND original_club_id=ANY($5::text[])
         UNION
         SELECT occurrence_id FROM save_world_player_overrides
           WHERE account_id=$1 AND save_id=$2 AND club_override_present AND club_id=ANY($5::text[])
       )` : ""}
       SELECT base.occurrence_id,base.person_id::text,base.original_club_id,${projection === "match" ? "p.name," : ""}
         CASE WHEN COALESCE(o.club_override_present,false) THEN o.club_id ELSE base.original_club_id END AS club_id,
         ${projection === "match" ? "p.overall,p.primary_position,to_json(p.secondary_positions)::text AS secondary_positions_json,p.attributes::text AS attributes_json,p.overall_by_position::text AS overall_by_position_json,p.initial_state::text AS initial_state_json,p.contract_data::text AS contract_data_json" : "p.contract_data"},
         p.financial_data->>'salario_mensal' AS initial_monthly_salary,
         ${projection === "match" ? "o.state_overrides::text AS state_overrides_json" : "CASE WHEN o.state_overrides ? 'contractData' THEN jsonb_build_object('contractData',o.state_overrides->'contractData') ELSE '{}'::jsonb END AS state_overrides"},
         co.state AS contract_state,co.club_id AS contract_club_id,co.years_remaining AS contract_years,co.monthly_salary_cents::text AS contract_salary
       FROM catalog_world_player_base base
       ${useCandidates ? "JOIN roster_candidates candidates ON candidates.occurrence_id=base.occurrence_id" : ""}
       JOIN catalog_players p ON p.source_sha256=base.source_sha256 AND p.id=base.occurrence_id
       LEFT JOIN save_world_player_overrides o ON o.account_id=$1 AND o.save_id=$2 AND o.occurrence_id=base.occurrence_id
       LEFT JOIN save_world_player_contract_overrides co ON co.account_id=$1 AND co.save_id=$2 AND co.occurrence_id=base.occurrence_id
       WHERE base.source_sha256=$3 AND base.projection_version=$4
         AND CASE WHEN COALESCE(o.club_override_present,false) THEN o.club_id=ANY($5::text[]) ELSE base.original_club_id=ANY($5::text[]) END
         ${occurrenceIds === undefined ? "" : "AND base.occurrence_id=ANY($6::text[])"}
       ORDER BY base.occurrence_id`, [context.accountId, context.saveId, source, version, clubIds, ...(occurrenceIds === undefined ? [] : [occurrenceIds])]);
    return rows.map(row => {
      const contract = resolvePlayerContract({
        seed, selectedClubId: header.selected_club_id, occurrenceId: row.occurrence_id,
        originalClubId: row.original_club_id, currentClubId: row.club_id,
        initialMonthlySalaryCents: moneyCents(row.initial_monthly_salary), selectedClubAssignment: chosenAssignments.get(row.occurrence_id),
        override: row.contract_state ? { state: row.contract_state, clubId: row.contract_club_id,
          yearsRemaining: row.contract_years, monthlySalaryCents: row.contract_salary } : null
      });
      if (contract?.clubId !== row.club_id) throw new WorldQueryError("ROSTER_CONTRACT_STATE_INVALID");
      const baseState = projection === "membership" ? { contractData: row.contract_data } : {
        overall: row.overall, primaryPosition: row.primary_position, secondaryPositions: ownership!.json(row.secondary_positions_json),
        attributes: ownership!.json(row.attributes_json), overallByPosition: ownership!.json(row.overall_by_position_json), initialState: ownership!.json(row.initial_state_json),
        contractData: ownership!.json(row.contract_data_json)
      };
      const overrides = projection === "match" ? ownership!.json<Record<string, unknown> | null>(row.state_overrides_json) : row.state_overrides;
      const state = resolvePlayerState(baseState, row.club_id, { clubOverridePresent: false, clubId: row.club_id, stateOverrides: overrides ?? {} });
      const resolved = { yearsRemaining: contract.yearsRemaining, assignmentKind: contract.assignmentKind };
      return projection === "membership" ? { occurrenceId: row.occurrence_id, personId: row.person_id,
        clubId: row.club_id, contractData: state.contractData, contract: resolved } : matchRosterPlayer(row, state, row.club_id, resolved);
    });
  }

  /** One indexed overlay query for all relevant people/occurrences, independent of match count. */
  private async applyPlayerConsequences<T extends { occurrenceId: string; personId: string; initialState: unknown }>(
    context: SaveContext, players: T[], on: string, origin: CareerOrigin | null,
    source?: Map<string, WorldConsequenceSource>): Promise<T[]> {
    if (!players.length) return players;
    const rows = await this.pool.query<{ occurrence_id: string; health: HealthState | null; discipline: DisciplineState[] }>(`SELECT p.occurrence_id,h.state AS health,
      COALESCE(jsonb_agg(d.state) FILTER(WHERE d.occurrence_id IS NOT NULL),'[]'::jsonb) AS discipline
      FROM jsonb_to_recordset($3::jsonb) AS p(occurrence_id text,person_id uuid)
      LEFT JOIN save_player_health h ON h.account_id=$1 AND h.save_id=$2 AND h.person_id=p.person_id
      LEFT JOIN save_player_discipline d ON d.account_id=$1 AND d.save_id=$2 AND d.occurrence_id=p.occurrence_id
      GROUP BY p.occurrence_id,h.state`, [context.accountId, context.saveId,
      JSON.stringify(players.map(player => ({ occurrence_id: player.occurrenceId, person_id: player.personId })))]);
    const byOccurrence = new Map(rows.rows.map(row => [row.occurrence_id, row]));
    const editionRequests = players.flatMap(player => {
      const raw = player.initialState && typeof player.initialState === "object" && !Array.isArray(player.initialState) ? player.initialState as Record<string, unknown> : {};
      const legacy = Array.isArray(raw.suspensions) ? raw.suspensions : [];
      return [...legacy, ...byOccurrence.get(player.occurrenceId)?.discipline ?? []].flatMap(item => {
        if (!item || typeof item !== "object") return [];
        const state = item as Record<string, unknown>;
        return typeof state.competitionId === "string" && typeof state.editionId === "string" && typeof state.remainingMatches === "number" && state.remainingMatches > 0
          ? [{ competitionId: state.competitionId, editionId: state.editionId }] : [];
      });
    });
    const editionContexts = await readDisciplineEditionContexts(this.pool, context, editionRequests, on);
    const contextsByEdition = new Map(editionContexts.map(item => [JSON.stringify([item.competitionId, item.editionId]), item]));
    return players.map(player => {
      const stored = byOccurrence.get(player.occurrenceId);
      source?.set(player.occurrenceId, { initialState: player.initialState, health: stored?.health, discipline: stored?.discipline ?? [] });
      let health = stored?.health ?? undefined;
      const raw = player.initialState && typeof player.initialState === "object" && !Array.isArray(player.initialState) ? player.initialState as Record<string, unknown> : {};
      if (player.initialState === null || (player.initialState !== undefined && (typeof player.initialState !== "object" || Array.isArray(player.initialState)))) return player;
      const knownCondition = typeof raw.condicao_fisica === "number" && Number.isFinite(raw.condicao_fisica) && raw.condicao_fisica >= 0 && raw.condicao_fisica <= 100;
      const knownInjury = raw.lesionado === undefined || typeof raw.lesionado === "boolean";
      if (!health && knownCondition && knownInjury) {
        health = recoverHealth(legacyHealth(player.personId, player.initialState, origin?.date ?? on), on);
      }
      const initialState = projectPhysicalState(player.initialState, health, on);
      if (health) initialState.healthSource = stored?.health ? "persisted" : "legacy_condition";
      const relevantContexts = new Map((Array.isArray(raw.suspensions) ? raw.suspensions : []).concat(stored?.discipline ?? []).flatMap(item => {
        if (!item || typeof item !== "object") return [];
        const state = item as Record<string, unknown>;
        const id = JSON.stringify([state.competitionId, state.editionId]);
        const context = contextsByEdition.get(id);
        return context ? [[id, context] as const] : [];
      }));
      if (relevantContexts.size) initialState.disciplineEditionContexts = [...relevantContexts.values()];
      if (stored?.discipline.length) {
        const authoritative = new Map(stored.discipline.map(state => { validateDiscipline(state); return [JSON.stringify([state.competitionId, state.editionId]), state] as const; }));
        const prior = Array.isArray(initialState.suspensions) ? initialState.suspensions.filter(item => {
          if (!item || typeof item !== "object") return true;
          const state = item as Record<string, unknown>;
          return !authoritative.has(JSON.stringify([state.competitionId, state.editionId]));
        }) : [];
        if (initialState.suspensions === undefined || Array.isArray(initialState.suspensions)) initialState.suspensions = [...prior, ...stored.discipline.map(state => ({ competitionId: state.competitionId, editionId: state.editionId,
          remainingMatches: state.remainingMatches, effectiveFrom: state.effectiveFrom }))];
        initialState.discipline = stored.discipline;
      }
      return { ...player, initialState };
    });
  }

  async getFreeAgents(context: SaveContext): Promise<WorldRosterResult> {
    if (this.snapshotPool) return this.snapshot(context, reader => reader.getFreeAgents(context));
    return this.getRoster(context, null);
  }

  async getStandings(context: SaveContext, divisionId: string): Promise<WorldStandingsResult> {
    if (this.snapshotPool) return this.snapshot(context, reader => reader.getStandings(context, divisionId));
    const header = await this.requireReadyWorld(context);
    const division = await this.pool.query<{ temporal_state: string; alignment_missing: string[] | null }>(
      `SELECT temporal_state, alignment_missing FROM save_world_division_states
       WHERE account_id=$1 AND save_id=$2 AND division_id=$3`, [context.accountId, context.saveId, divisionId]
    );
    const state = division.rows[0];
    if (!state) throw new WorldQueryError("DIVISION_NOT_FOUND_IN_CAREER");
    const editionRows = await this.pool.query<{ edition_id: string }>(
      `SELECT edition_id FROM save_world_editions WHERE account_id=$1 AND save_id=$2
       AND division_id=$3 ORDER BY edition_id`, [context.accountId, context.saveId, divisionId]
    );
    const missing = state.alignment_missing ?? [];
    if (!editionRows.rows.length) {
      return {
        saveId: context.saveId, divisionId, worldDate: header.world_date,
        available: false,
        reason: state.temporal_state === "unconfigured" ? "calendar_unconfigured" : "alignment_data_missing",
        missing, tables: []
      };
    }
    const editions = editionRows.rows.map((row) => row.edition_id);
    const standings = await this.pool.query<{ edition_id: string; phase_id: string; group_id: string; table_rows: unknown[] }>(
      `SELECT edition_id,phase_id,group_id,table_rows FROM save_world_standings
       WHERE account_id=$1 AND save_id=$2 AND edition_id=ANY($3::text[])
       ORDER BY edition_id,phase_id,group_id`, [context.accountId, context.saveId, editions]
    );
    const tables = standings.rows.map((row) => ({
      editionId: row.edition_id, phaseId: row.phase_id, groupId: row.group_id, rows: row.table_rows
    }));
    if (!tables.length) throw new WorldQueryError("CAREER_STANDINGS_NOT_READY");
    return { saveId: context.saveId, divisionId, worldDate: header.world_date, available: true, reason: null, missing: [], tables };
  }

  async searchClubs(context: SaveContext, filters: WorldClubSearchFilters): Promise<WorldPage<WorldClubSummary>> {
    if (this.snapshotPool) return this.snapshot(context, reader => reader.searchClubs(context, filters));
    const paging = normalizePagination(filters.page, filters.pageSize);
    const header = await this.requireReadyWorld(context);
    const values: unknown[] = [header.source_sha256];
    const clauses = ["club.source_sha256 = $1"];
    const add = (sql: (placeholder: string) => string, value: unknown): void => {
      values.push(value);
      clauses.push(sql(`$${values.length}`));
    };
    if (filters.countryId) add((p) => `club.country_id = ${p}`, filters.countryId);
    if (filters.divisionId) add((p) => `club.division_id = ${p}`, filters.divisionId);
    if (filters.name?.trim()) {
      const escaped = filters.name.trim().replace(/[!%_]/g, "!$&");
      add((p) => `lower(club.name) LIKE '%' || lower(${p}) || '%' ESCAPE '!'`, escaped);
    }
    const from = `FROM catalog_clubs club
      JOIN catalog_countries country ON country.source_sha256=club.source_sha256 AND country.id=club.country_id
      JOIN catalog_divisions division ON division.source_sha256=club.source_sha256 AND division.id=club.division_id
      WHERE ${clauses.join(" AND ")}`;
    const count = await this.pool.query<{ total: string }>(`SELECT count(*) AS total ${from}`, values);
    const pageValues = [...values, paging.pageSize, (paging.page - 1) * paging.pageSize];
    const rows = await this.pool.query<{
      id: string; name: string; country_id: string; country_name: string; division_id: string; division_name: string;
    }>(
      `SELECT club.id,club.name,club.country_id,country.name AS country_name,
         club.division_id,division.name AS division_name ${from}
       ORDER BY lower(club.name),club.id LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      pageValues
    );
    return {
      ...worldPageHeader(context, header),
      items: rows.rows.map(mapClubSummary),
      ...paging,
      total: countFromRow(count.rows[0]?.total ?? 0)
    };
  }

  async getClubProfile(context: SaveContext, clubId: string): Promise<WorldClubProfile> {
    if (this.snapshotPool) return this.snapshot(context, reader => reader.getClubProfile(context, clubId));
    const header = await this.requireReadyWorld(context);
    const result = await this.pool.query<{
      id: string; name: string; country_id: string; country_name: string; division_id: string; division_name: string;
      coach_name: string | null; coach_overall: number | null; coach_stars: number | null; coach_style: string | null;
      coach_formation: string | null; coach_attributes: unknown; stadium_name: string | null;
      stadium_capacity: number | null; stadium_comfort: number | null; stadium_occupancy: number | null;
    }>(
      `SELECT club.id,club.name,club.country_id,country.name AS country_name,
         club.division_id,division.name AS division_name,
         coach.name AS coach_name,coach.overall AS coach_overall,coach.stars AS coach_stars,
         coach.preferred_style AS coach_style,coach.preferred_formation AS coach_formation,coach.attributes AS coach_attributes,
         stadium.name AS stadium_name,stadium.estimated_capacity AS stadium_capacity,
         stadium.comfort AS stadium_comfort,stadium.estimated_base_occupancy AS stadium_occupancy
       FROM catalog_clubs club
       JOIN catalog_countries country ON country.source_sha256=club.source_sha256 AND country.id=club.country_id
       JOIN catalog_divisions division ON division.source_sha256=club.source_sha256 AND division.id=club.division_id
       LEFT JOIN catalog_coaches coach ON coach.source_sha256=club.source_sha256 AND coach.club_id=club.id
       LEFT JOIN catalog_stadiums stadium ON stadium.source_sha256=club.source_sha256 AND stadium.club_id=club.id
       WHERE club.source_sha256=$1 AND club.id=$2`, [header.source_sha256, clubId]
    );
    const row = result.rows[0];
    if (!row) throw new WorldQueryError("CLUB_NOT_FOUND_IN_CATALOG");
    return {
      ...mapClubSummary(row), saveId: context.saveId, worldDate: header.world_date, catalogVersion: header.source_sha256,
      coach: row.coach_name === null ? null : {
        name: row.coach_name, overall: Number(row.coach_overall), stars: Number(row.coach_stars),
        preferredStyle: String(row.coach_style), preferredFormation: String(row.coach_formation), attributes: row.coach_attributes
      },
      stadium: row.stadium_name === null ? null : {
        name: row.stadium_name, estimatedCapacity: Number(row.stadium_capacity),
        comfort: row.stadium_comfort === null ? null : Number(row.stadium_comfort),
        estimatedBaseOccupancy: row.stadium_occupancy === null ? null : Number(row.stadium_occupancy)
      }
    };
  }

  async searchPlayers(context: SaveContext, filters: WorldPlayerSearchFilters): Promise<WorldPage<WorldPlayerSummary>> {
    if (this.snapshotPool) return this.snapshot(context, reader => reader.searchPlayers(context, filters));
    const paging = normalizePagination(filters.page, filters.pageSize);
    validatePlayerRanges(filters);
    const header = await this.requireReadyWorld(context);
    const cte = effectivePlayerCte(header.storage_model);
    const values: unknown[] = [context.accountId, context.saveId, header.source_sha256,
      header.world_base_version ?? 0, header.world_date];
    const clauses = ["TRUE"];
    const add = (sql: (placeholder: string) => string, value: unknown): void => {
      values.push(value);
      clauses.push(sql(`$${values.length}`));
    };
    if (filters.countryId) add((p) => `club.country_id = ${p}`, filters.countryId);
    if (filters.clubId) add((p) => `players.current_club_id = ${p}`, filters.clubId);
    if (filters.occurrenceIds) add((p) => `players.occurrence_id = ANY(${p}::text[])`, filters.occurrenceIds);
    if (filters.name?.trim()) {
      const escaped = filters.name.trim().replace(/[!%_]/g, "!$&");
      const foldedName = (sql: string) => String.raw`lower(regexp_replace(normalize(${sql}, NFD), U&'[\0300-\036F]', '', 'g'))`;
      add((p) => `${foldedName("players.name")} LIKE ${foldedName(p)} || '%' ESCAPE '!'`, escaped);
    }
    if (filters.position) {
      add((p) => `(players.primary_position = ${p} OR players.secondary_positions @> ARRAY[${p}]::text[])`, filters.position);
    }
    if (filters.minimumOverall !== undefined) add((p) => `players.overall >= ${p}`, filters.minimumOverall);
    if (filters.maximumOverall !== undefined) add((p) => `players.overall <= ${p}`, filters.maximumOverall);
    if (filters.minimumAge !== undefined) add((p) => `players.age_years >= ${p}`, filters.minimumAge);
    if (filters.maximumAge !== undefined) add((p) => `players.age_years <= ${p}`, filters.maximumAge);
    if (filters.marketStatus) add((p) => `players.market_status = ${p}`, filters.marketStatus);
    const from = `${cte}
      SELECT players.occurrence_id,players.person_id,players.name,players.current_club_id,
        players.age_years,players.age_basis,players.primary_position,players.overall,players.market_status,
        players.market_status_override,club.name AS club_name,club.country_id, country.name AS country_name,
        club.division_id,division.name AS division_name
      FROM effective_players players
      LEFT JOIN catalog_clubs club ON club.source_sha256=$3 AND club.id=players.current_club_id
      LEFT JOIN catalog_countries country ON country.source_sha256=club.source_sha256 AND country.id=club.country_id
      LEFT JOIN catalog_divisions division ON division.source_sha256=club.source_sha256 AND division.id=club.division_id
      WHERE ${clauses.join(" AND ")}`;
    const count = await this.pool.query<{ total: string }>(`SELECT count(*) AS total FROM (${from}) matched`, values);
    const pageValues = [...values, paging.pageSize, (paging.page - 1) * paging.pageSize];
    const rows = await this.pool.query<{
      occurrence_id: string; person_id: string; name: string; current_club_id: string | null;
      age_years: number | null; age_basis: string; primary_position: string; overall: number; market_status: string;
      market_status_override: unknown; club_name: string | null; country_id: string | null; country_name: string | null;
      division_id: string | null; division_name: string | null;
    }>(
      `${from} ORDER BY lower(players.name),players.occurrence_id LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      pageValues
    );
    const contracts = await this.readPageContracts(context, header, rows.rows);
    return {
      ...worldPageHeader(context, header),
      items: rows.rows.map((row) => {
        if (!contracts.has(row.occurrence_id)) throw new WorldQueryError("PLAYER_NOT_FOUND_IN_CAREER");
        return { ...mapPlayerSummary(row), contract: contracts.get(row.occurrence_id) ?? null };
      }),
      ...paging,
      total: countFromRow(count.rows[0]?.total ?? 0)
    };
  }

  private async readPageContracts(context: SaveContext, header: WorldHeader,
    page: ReadonlyArray<{ occurrence_id: string; current_club_id: string | null; age_years: number | null }>): Promise<Map<string, WorldPlayerContract | null>> {
    if (!page.length) return new Map();
    const occurrenceIds = page.map(row => row.occurrence_id);
    const scoped = await this.pool.query<{
      occurrence_id: string; original_club_id: string | null; current_club_id: string | null;
      initial_monthly_salary: string | null; contract_data: unknown;
      contract_years: number | null; salary_cents: string | null; assignment_kind: string | null;
      contract_override_state: "active" | "released" | null; override_club_id: string | null;
      override_years: number | null; override_salary: string | null;
    }>(`${effectivePlayerCte(header.storage_model, true)}
      SELECT occurrence_id,original_club_id,current_club_id,initial_monthly_salary,contract_data,
        contract_years,salary_cents,assignment_kind,contract_override_state,override_club_id,override_years,override_salary
      FROM effective_players WHERE occurrence_id=ANY($6::text[])`,
    [context.accountId,context.saveId,header.source_sha256,header.world_base_version ?? 0,header.world_date,occurrenceIds]);
    const origin = page.some(row => row.current_club_id !== null) ? await this.readCareerOrigin(context) : null;
    const selected = header.storage_model === "catalog_base_v2" && scoped.rows.some(row =>
      row.original_club_id === header.selected_club_id && row.current_club_id === header.selected_club_id);
    const selectedRows = selected ? await this.pool.query<{ occurrence_id: string }>(
      `SELECT occurrence_id FROM catalog_world_player_base WHERE source_sha256=$1 AND projection_version=$2
       AND original_club_id=$3 ORDER BY occurrence_id`,
      [header.source_sha256,header.world_base_version,header.selected_club_id]) : { rows: [] };
    const assignments = new Map(assignChosenClubContracts(header.random_seed.toString("hex"),
      header.selected_club_id,selectedRows.rows.map(row => row.occurrence_id))
      .map(assignment => [assignment.occurrenceId,assignment]));
    const ages = new Map(page.map(row => [row.occurrence_id,row.age_years]));
    const contracts = new Map<string, WorldPlayerContract | null>();
    for (const row of scoped.rows) {
      let contract: { clubId: string; yearsRemaining: number; monthlySalaryCents: string; assignmentKind: string } | null;
      try {
        contract = header.storage_model === "snapshot_v1"
          ? row.current_club_id === null ? assertNoContract(row) : {
            clubId: row.current_club_id, yearsRemaining: requireContractNumber(row.contract_years),
            monthlySalaryCents: requireContractSalary(row.salary_cents), assignmentKind: requireAssignmentKind(row.assignment_kind)
          }
          : resolvePlayerContract({ seed: header.random_seed.toString("hex"), selectedClubId: header.selected_club_id,
            occurrenceId: row.occurrence_id, originalClubId: row.original_club_id, currentClubId: row.current_club_id,
            initialMonthlySalaryCents: row.initial_monthly_salary === null ? "0" : moneyCents(row.initial_monthly_salary),
            selectedClubAssignment: assignments.get(row.occurrence_id), override: row.contract_override_state ? {
              state: row.contract_override_state, clubId: row.override_club_id,
              yearsRemaining: row.override_years, monthlySalaryCents: row.override_salary
            } : null });
      } catch (error) { throw new WorldQueryError(error instanceof Error ? error.message : "PLAYER_CONTRACT_STATE_INVALID"); }
      if ((contract?.clubId ?? null) !== row.current_club_id) throw new WorldQueryError("ROSTER_CONTRACT_STATE_INVALID");
      contracts.set(row.occurrence_id, contract ? { ...contract,
        ...this.contractTemporal(row.contract_data,contract,origin,header.world_date,ages.get(row.occurrence_id) ?? null) } : null);
    }
    return contracts;
  }

  async getPlayerProfile(context: SaveContext, occurrenceId: string): Promise<WorldPlayerProfile> {
    if (this.snapshotPool) return this.snapshot(context, reader => reader.getPlayerProfile(context, occurrenceId));
    const header = await this.requireReadyWorld(context);
    const careerOrigin = await this.readCareerOrigin(context);
    const cte = effectivePlayerCte(header.storage_model);
    const result = await this.pool.query<{
      occurrence_id: string; person_id: string; name: string; current_club_id: string | null;
      age_years: number | null; age_basis: string; primary_position: string; secondary_positions: string[]; overall: number;
      market_status: string; market_status_override: unknown; attributes: unknown; summary_attributes: unknown;
      overall_by_position: unknown; potential: unknown; initial_monthly_salary: string | null;
      contract_years: number | null; salary_cents: string | null; assignment_kind: string | null; contract_data: unknown;
      contract_override_state: "active" | "released" | null; override_club_id: string | null;
      override_years: number | null; override_salary: string | null;
      club_name: string | null; country_id: string | null; country_name: string | null;
      division_id: string | null; division_name: string | null;
    }>(
      `${cte}
       SELECT players.occurrence_id,players.person_id,players.name,players.current_club_id,
         players.age_years,players.age_basis,players.primary_position,players.secondary_positions,players.overall,
         players.market_status,players.market_status_override,players.attributes,players.summary_attributes,
         players.overall_by_position,players.potential,players.initial_monthly_salary,
         players.contract_years,players.salary_cents,players.assignment_kind,players.contract_data,
         players.contract_override_state,players.override_club_id,players.override_years,players.override_salary,
         club.name AS club_name,club.country_id,country.name AS country_name,club.division_id,division.name AS division_name
       FROM effective_players players
       LEFT JOIN catalog_clubs club ON club.source_sha256=$3 AND club.id=players.current_club_id
       LEFT JOIN catalog_countries country ON country.source_sha256=club.source_sha256 AND country.id=club.country_id
       LEFT JOIN catalog_divisions division ON division.source_sha256=club.source_sha256 AND division.id=club.division_id
       WHERE players.occurrence_id=$6`,
      [context.accountId, context.saveId, header.source_sha256, header.world_base_version ?? 0, header.world_date, occurrenceId]
    );
    const row = result.rows[0];
    if (!row) throw new WorldQueryError("PLAYER_NOT_FOUND_IN_CAREER");
    let contract: Omit<NonNullable<WorldPlayerProfile["contract"]>, "remaining" | "precontractEligible"> | null;
    if (header.storage_model === "snapshot_v1") {
      contract = row.current_club_id === null ? assertNoContract(row) : {
        clubId: row.current_club_id, yearsRemaining: requireContractNumber(row.contract_years),
        monthlySalaryCents: requireContractSalary(row.salary_cents), assignmentKind: requireAssignmentKind(row.assignment_kind)
      };
    } else {
      let selectedClubAssignment: ReturnType<typeof assignChosenClubContracts>[number] | undefined;
      if (row.current_club_id === header.selected_club_id) {
        const chosenRows = await this.pool.query<{ occurrence_id: string }>(
          `SELECT occurrence_id FROM catalog_world_player_base WHERE source_sha256=$1 AND projection_version=$2
           AND original_club_id=$3 ORDER BY occurrence_id`, [header.source_sha256, header.world_base_version, header.selected_club_id]
        );
        selectedClubAssignment = assignChosenClubContracts(header.random_seed.toString("hex"), header.selected_club_id,
          chosenRows.rows.map((chosen) => chosen.occurrence_id)).find((assignment) => assignment.occurrenceId === occurrenceId);
      }
      const salary = row.initial_monthly_salary === null ? "0" : moneyCents(row.initial_monthly_salary);
      const override: PlayerContractOverride | null = row.contract_override_state ? {
        state: row.contract_override_state, clubId: row.override_club_id,
        yearsRemaining: row.override_years, monthlySalaryCents: row.override_salary
      } : null;
      try {
        const resolved = resolvePlayerContract({
          seed: header.random_seed.toString("hex"), selectedClubId: header.selected_club_id,
          occurrenceId, originalClubId: await this.readOriginalClubId(header, occurrenceId),
          currentClubId: row.current_club_id, initialMonthlySalaryCents: salary,
          selectedClubAssignment, override
        });
        contract = resolved ? { ...resolved } : null;
      } catch (error) {
        throw new WorldQueryError(error instanceof Error ? error.message : "PLAYER_CONTRACT_STATE_INVALID");
      }
    }
    if ((contract?.clubId ?? null) !== row.current_club_id) throw new WorldQueryError("ROSTER_CONTRACT_STATE_INVALID");
    let temporalContract: WorldPlayerProfile["contract"] = null;
    if (contract) {
      const dates = resolveContractDates(row.contract_data, contract, careerOrigin);
      const remaining = contractRemaining(header.world_date, dates.startsOn, dates.endsOn);
      temporalContract = { ...contract, remaining, precontractEligible: precontractTemporalEligibility(row.age_years, remaining) };
    }
    const club = mapPlayerClub(row);
    let marketStatus;
    try { marketStatus = resolvePlayerMarketStatus(row.current_club_id, row.market_status_override); }
    catch { throw new WorldQueryError("PLAYER_MARKET_STATUS_INVALID"); }
    return {
      saveId: context.saveId, worldDate: header.world_date, catalogVersion: header.source_sha256,
      worldBaseVersion: header.world_base_version ?? 0, rulesVersion: header.rules_version,
      occurrenceId: row.occurrence_id, personId: row.person_id, name: row.name, club,
      ageYears: row.age_years, ageBasis: row.age_basis, primaryPosition: row.primary_position,
      secondaryPositions: row.secondary_positions.map(String), overall: row.overall, marketStatus,
      attributes: row.attributes, summaryAttributes: row.summary_attributes, overallByPosition: row.overall_by_position,
      potential: potentialEstimate(row.potential), contract: temporalContract,
      history: {
        preCareer: { status: "unknown", reason: "O catálogo não tem estatísticas históricas individuais verificadas para esta ocorrência; resultados de clubes não demonstram participações ou gols do atleta." },
        career: { status: "unknown", reason: "O save ainda não persiste participações nem estatísticas individuais confirmadas por atleta." }
      }
    };
  }

  private async readOriginalClubId(header: WorldHeader, occurrenceId: string): Promise<string | null> {
    const result = await this.pool.query<{ original_club_id: string | null }>(
      `SELECT original_club_id FROM catalog_world_player_base
       WHERE source_sha256=$1 AND projection_version=$2 AND occurrence_id=$3`,
      [header.source_sha256, header.world_base_version, occurrenceId]
    );
    if (!result.rowCount) throw new WorldQueryError("PLAYER_NOT_FOUND_IN_CAREER");
    return result.rows[0]!.original_club_id;
  }

  private readRosterPlayers(context: SaveContext, clubId: string | null, header: WorldHeader, origin: CareerOrigin | null) {
    return header.storage_model === "catalog_base_v2" ? this.readPreparedRoster(context, clubId, header, origin) :
      this.readSnapshotRoster(context, clubId, header, origin);
  }

  private async readSnapshotRoster(context: SaveContext, clubId: string | null, header: WorldHeader,
    careerOrigin: CareerOrigin | null): Promise<WorldRosterPlayer[]> {
    const rows = await this.pool.query<{
      occurrence_id: string; person_id: string; name: string; birth_date: string | null; base_age_2026: number | null;
      base_state: Record<string, unknown>; club_id: string | null; contract_years: number | null; salary_cents: string | null; assignment_kind: string | null;
    }>(
      `SELECT p.occurrence_id,p.person_id::text,c.name,
        CASE WHEN p.base_state ? 'birthDate' THEN NULLIF(p.base_state->>'birthDate','')::date ELSE c.birth_date END::text AS birth_date,
        CASE WHEN p.base_state ? 'baseAge2026' THEN NULLIF(p.base_state->>'baseAge2026','')::integer ELSE c.base_age_2026 END AS base_age_2026,
        p.base_state,p.club_id,
        k.years_remaining AS contract_years,k.monthly_salary_cents::text AS salary_cents,k.assignment_kind
       FROM save_world_players p
       JOIN catalog_players c ON c.source_sha256=p.source_sha256 AND c.id=p.occurrence_id
       LEFT JOIN save_world_player_contracts k ON k.account_id=p.account_id AND k.save_id=p.save_id AND k.occurrence_id=p.occurrence_id
       WHERE p.account_id=$1 AND p.save_id=$2 AND p.club_id IS NOT DISTINCT FROM $3 ORDER BY p.occurrence_id`,
      [context.accountId, context.saveId, clubId]
    );
    return rows.rows.map((row) => {
      const age = calculatePlayerAgeAtWorldDate(row.birth_date, row.base_age_2026, header.world_date);
      return {
        occurrenceId: row.occurrence_id, personId: row.person_id, name: row.name, clubId: row.club_id,
        ageYears: age.ageYears, ageBasis: age.basis, overall: Number(row.base_state.overall),
        primaryPosition: String(row.base_state.primaryPosition ?? ""),
        secondaryPositions: Array.isArray(row.base_state.secondaryPositions) ? row.base_state.secondaryPositions.map(String) : [],
        attributes: row.base_state.attributes, summaryAttributes: row.base_state.summaryAttributes,
        overallByPosition: row.base_state.overallByPosition, potential: row.base_state.potential,
        profile: row.base_state.profile, initialState: row.base_state.initialState,
        financialData: row.base_state.financialData, contractData: row.base_state.contractData,
        contract: row.club_id === null ? assertNoContract(row) : {
          yearsRemaining: requireContractNumber(row.contract_years), monthlySalaryCents: requireContractSalary(row.salary_cents),
          assignmentKind: requireAssignmentKind(row.assignment_kind),
          ...this.contractTemporal(row.base_state.contractData, { yearsRemaining: requireContractNumber(row.contract_years), assignmentKind: requireAssignmentKind(row.assignment_kind) }, careerOrigin, header.world_date, age.ageYears)
        }
      };
    });
  }

  private async readPreparedRoster(context: SaveContext, clubId: string | null, header: WorldHeader,
    careerOrigin: CareerOrigin | null): Promise<WorldRosterPlayer[]> {
    const worldBaseVersion = header.world_base_version ?? 0;
    const source = header.source_sha256;
    const seed = header.random_seed.toString("hex");
    const chosenRows = await this.pool.query<{ occurrence_id: string }>(
      `SELECT occurrence_id FROM catalog_world_player_base WHERE source_sha256=$1 AND projection_version=$2
       AND original_club_id=$3 ORDER BY occurrence_id`, [source, worldBaseVersion, header.selected_club_id]
    );
    const chosenAssignments = new Map(assignChosenClubContracts(seed, header.selected_club_id, chosenRows.rows.map((row) => row.occurrence_id))
      .map((assignment) => [assignment.occurrenceId, assignment]));
    const result = await this.pool.query<{
      occurrence_id: string; person_id: string; original_club_id: string | null; name: string; birth_date: string | null;
      base_age_2026: number | null; overall: number; primary_position: string; secondary_positions: string[];
      attributes: unknown; summary_attributes: unknown; overall_by_position: unknown; potential: unknown; profile: unknown;
      initial_state: unknown; financial_data: Record<string, unknown>; initial_monthly_salary: string | null; contract_data: unknown;
      club_override_present: boolean; overridden_club_id: string | null; state_overrides: Record<string, unknown> | null;
      contract_override_state: "active" | "released" | null; override_club_id: string | null;
      override_years: number | null; override_salary: string | null;
    }>(
      `WITH roster_candidates AS MATERIALIZED (
         SELECT occurrence_id FROM catalog_world_player_base
          WHERE source_sha256=$3 AND projection_version=$4
            AND ${clubId === null ? "original_club_id IS NULL" : "original_club_id=$5"}
         UNION
         SELECT occurrence_id FROM save_world_player_overrides
          WHERE account_id=$1 AND save_id=$2 AND club_override_present
            AND ${clubId === null ? "club_id IS NULL" : "club_id=$5"}
       )
       SELECT base.occurrence_id,base.person_id::text,base.original_club_id,p.name,p.birth_date::text,p.base_age_2026,
        p.overall,p.primary_position,p.secondary_positions,p.attributes,p.summary_attributes,p.overall_by_position,p.potential,
        p.profile,p.initial_state,p.financial_data,p.financial_data->>'salario_mensal' AS initial_monthly_salary,p.contract_data,
        COALESCE(o.club_override_present,false) AS club_override_present,o.club_id AS overridden_club_id,o.state_overrides,
        co.state AS contract_override_state,co.club_id AS override_club_id,co.years_remaining AS override_years,
        co.monthly_salary_cents::text AS override_salary
       FROM catalog_world_player_base base
       JOIN roster_candidates candidates ON candidates.occurrence_id=base.occurrence_id
       JOIN catalog_players p ON p.source_sha256=base.source_sha256 AND p.id=base.occurrence_id
       LEFT JOIN save_world_player_overrides o ON o.account_id=$1 AND o.save_id=$2 AND o.occurrence_id=base.occurrence_id
       LEFT JOIN save_world_player_contract_overrides co ON co.account_id=$1 AND co.save_id=$2 AND co.occurrence_id=base.occurrence_id
       WHERE base.source_sha256=$3 AND base.projection_version=$4
         AND CASE WHEN COALESCE(o.club_override_present,false) THEN o.club_id IS NOT DISTINCT FROM $5 ELSE base.original_club_id IS NOT DISTINCT FROM $5 END
       ORDER BY base.occurrence_id`,
      [context.accountId, context.saveId, source, worldBaseVersion, clubId]
    );
    return result.rows.map((row): WorldRosterPlayer => {
      const initialSalary = moneyCents(row.initial_monthly_salary);
      const initialState = {
        birthDate: row.birth_date, baseAge2026: row.base_age_2026, overall: row.overall,
        primaryPosition: row.primary_position, secondaryPositions: row.secondary_positions,
        attributes: row.attributes, summaryAttributes: row.summary_attributes,
        overallByPosition: row.overall_by_position, potential: row.potential, profile: row.profile,
        initialState: row.initial_state, financialData: row.financial_data, contractData: row.contract_data
      };
      const patch: PlayerStateOverride = {
        clubOverridePresent: row.club_override_present,
        clubId: row.overridden_club_id,
        stateOverrides: row.state_overrides ?? {}
      };
      const currentState = resolvePlayerState(initialState, row.original_club_id, patch);
      const age = calculatePlayerAgeAtWorldDate(
        nullableBirthDate(currentState.birthDate), nullableBaseAge2026(currentState.baseAge2026), header.world_date
      );
      const contractOverride: PlayerContractOverride | null = row.contract_override_state ? {
        state: row.contract_override_state, clubId: row.override_club_id,
        yearsRemaining: row.override_years, monthlySalaryCents: row.override_salary
      } : null;
      const contract = resolvePlayerContract({
        seed, selectedClubId: header.selected_club_id, occurrenceId: row.occurrence_id,
        originalClubId: row.original_club_id, currentClubId: currentState.clubId as string | null,
        initialMonthlySalaryCents: initialSalary,
        selectedClubAssignment: chosenAssignments.get(row.occurrence_id), override: contractOverride
      });
      if ((contract?.clubId ?? null) !== currentState.clubId || currentState.clubId !== clubId) {
        throw new WorldQueryError("ROSTER_CONTRACT_STATE_INVALID");
      }
      return {
        occurrenceId: row.occurrence_id, personId: row.person_id, name: row.name, clubId: currentState.clubId as string | null,
        ageYears: age.ageYears, ageBasis: age.basis, overall: Number(currentState.overall),
        primaryPosition: String(currentState.primaryPosition ?? ""),
        secondaryPositions: Array.isArray(currentState.secondaryPositions) ? currentState.secondaryPositions.map(String) : [],
        attributes: currentState.attributes, summaryAttributes: currentState.summaryAttributes,
        overallByPosition: currentState.overallByPosition, potential: currentState.potential,
        profile: currentState.profile, initialState: currentState.initialState,
        financialData: currentState.financialData, contractData: currentState.contractData,
        contract: contract ? { yearsRemaining: contract.yearsRemaining, monthlySalaryCents: contract.monthlySalaryCents, assignmentKind: contract.assignmentKind,
          ...this.contractTemporal(currentState.contractData, contract, careerOrigin, header.world_date, age.ageYears) } : null
      };
    });
  }

  private async requireReadyWorld(context: SaveContext): Promise<WorldHeader> {
    const result = await this.pool.query<WorldHeader>(
      `SELECT w.source_sha256,w.selected_club_id,w.world_date::text,w.random_seed,w.storage_model,w.world_base_version,w.rules_version,
         s.catalog_version_sha256 AS save_source_sha256,s.random_seed AS save_random_seed,
         s.world_base_version AS save_world_base_version,s.rules_version AS save_rules_version
       FROM saves s JOIN save_worlds w ON w.account_id=s.account_id AND w.save_id=s.id
       WHERE s.account_id=$1 AND s.id=$2 AND s.lifecycle_state='ready' AND w.status='ready'`,
      [context.accountId, context.saveId]
    );
    const header = result.rows[0];
    if (!header) throw new WorldQueryError("CAREER_WORLD_NOT_READY");
    if (header.source_sha256 !== header.save_source_sha256 || !header.random_seed.equals(header.save_random_seed ?? Buffer.alloc(0)) ||
        (header.storage_model === "catalog_base_v2" &&
          (header.world_base_version !== header.save_world_base_version || header.rules_version !== header.save_rules_version))) {
      throw new WorldQueryError("CAREER_WORLD_REFERENCE_MISMATCH");
    }
    return header;
  }

  private contractTemporal(data: unknown, contract: { yearsRemaining: number; assignmentKind: string }, origin: CareerOrigin | null, worldDate: string, ageYears: number | null) {
    const dates = resolveContractDates(data, contract, origin);
    const remaining = contractRemaining(worldDate, dates.startsOn, dates.endsOn);
    return { remaining, precontractEligible: precontractTemporalEligibility(ageYears, remaining) };
  }

  private async readCareerOrigin(context: SaveContext): Promise<CareerOrigin | null> {
    const events = await this.pool.query<Record<string, unknown>>(`SELECT event_id,event_type,effective_game_date::text,payload,aggregate_revision::text
      FROM events WHERE account_id=$1 AND save_id=$2 AND event_type IN ('save.initialization-requested','save.initialization-completed')
      ORDER BY aggregate_revision,event_index`, [context.accountId, context.saveId]);
    const receipts = await this.pool.query<Record<string, unknown>>(`SELECT command_id,command_type,expected_revision::text,result FROM command_receipts
      WHERE account_id=$1 AND save_id=$2 AND command_type IN ('save.create','save.initialization-completed')
      ORDER BY expected_revision,recorded_at`, [context.accountId, context.saveId]);
    return resolveCareerOrigin(context.saveId, events.rows, receipts.rows);
  }
}

function moneyCents(value: unknown): string {
  if (typeof value !== "string" && typeof value !== "number") throw new WorldQueryError("PLAYER_SALARY_MISSING");
  const text = String(value);
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) throw new WorldQueryError("PLAYER_SALARY_INVALID");
  const [whole, fraction = ""] = text.split(".");
  return (BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"))).toString();
}

function normalizePagination(page: number | undefined, pageSize: number | undefined): { page: number; pageSize: number } {
  const normalizedPage = page ?? 1;
  const normalizedSize = pageSize ?? 25;
  if (!Number.isInteger(normalizedPage) || normalizedPage < 1 || !Number.isInteger(normalizedSize) || normalizedSize < 1 || normalizedSize > 100) {
    throw new WorldQueryError("INVALID_PAGINATION");
  }
  return { page: normalizedPage, pageSize: normalizedSize };
}

function validatePlayerRanges(filters: WorldPlayerSearchFilters): void {
  if (filters.minimumOverall !== undefined && filters.maximumOverall !== undefined && filters.minimumOverall > filters.maximumOverall) {
    throw new WorldQueryError("INVALID_PLAYER_FILTER_RANGE");
  }
  if (filters.minimumAge !== undefined && filters.maximumAge !== undefined && filters.minimumAge > filters.maximumAge) {
    throw new WorldQueryError("INVALID_PLAYER_FILTER_RANGE");
  }
}

function worldPageHeader(context: SaveContext, header: WorldHeader) {
  return {
    saveId: context.saveId, worldDate: header.world_date, catalogVersion: header.source_sha256,
    worldBaseVersion: header.world_base_version ?? 0, rulesVersion: header.rules_version
  };
}

function mapClubSummary(row: {
  id: string; name: string; country_id: string; country_name: string; division_id: string; division_name: string;
}): WorldClubSummary {
  return {
    id: row.id, name: row.name, countryId: row.country_id, countryName: row.country_name,
    divisionId: row.division_id, divisionName: formatDivisionDisplayName(row.division_name)
  };
}

function mapPlayerClub(row: {
  current_club_id: string | null; club_name: string | null; country_id: string | null; country_name: string | null;
  division_id: string | null; division_name: string | null;
}): WorldPlayerSummary["club"] {
  if (row.current_club_id === null) return null;
  return {
    id: row.current_club_id, name: requireString(row.club_name), countryId: requireString(row.country_id),
    countryName: requireString(row.country_name), divisionId: requireString(row.division_id),
    divisionName: formatDivisionDisplayName(requireString(row.division_name))
  };
}

function mapPlayerSummary(row: {
  occurrence_id: string; person_id: string; name: string; current_club_id: string | null;
  age_years: number | null; age_basis: string; primary_position: string; overall: number; market_status_override: unknown;
  club_name: string | null; country_id: string | null; country_name: string | null;
  division_id: string | null; division_name: string | null;
}): Omit<WorldPlayerSummary, "contract"> {
  let marketStatus;
  try { marketStatus = resolvePlayerMarketStatus(row.current_club_id, row.market_status_override); }
  catch { throw new WorldQueryError("PLAYER_MARKET_STATUS_INVALID"); }
  const club = mapPlayerClub(row);
  return {
    occurrenceId: row.occurrence_id, personId: row.person_id, name: row.name, club,
    ageYears: row.age_years, ageBasis: row.age_basis, primaryPosition: row.primary_position,
    overall: Number(row.overall), marketStatus
  };
}

function requireString(value: string | null): string {
  if (value === null) throw new WorldQueryError("CAREER_CLUB_REFERENCE_INVALID");
  return value;
}

function nullableBirthDate(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") throw new WorldQueryError("PLAYER_BIRTH_DATE_INVALID");
  return value;
}

function nullableBaseAge2026(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "number" || !Number.isInteger(value)) throw new WorldQueryError("PLAYER_BASE_AGE_INVALID");
  return value;
}

function potentialEstimate(value: unknown): WorldPotentialEstimate {
  if (!isObject(value)) {
    return { status: "unknown", minimum: null, maximum: null, dynamic: null, confidence: null, reason: "O catálogo não informa uma estimativa de potencial." };
  }
  const intervalValue = isObject(value.intervalo) ? value.intervalo : isObject(value.interval) ? value.interval : null;
  const minimum = intervalValue && isFiniteNumber(intervalValue.min) ? intervalValue.min : null;
  const maximum = intervalValue && isFiniteNumber(intervalValue.max) ? intervalValue.max : null;
  if (minimum === null || maximum === null || minimum > maximum) {
    return { status: "unknown", minimum: null, maximum: null, dynamic: null, confidence: null, reason: "A fonte não fornece um intervalo de potencial válido." };
  }
  const dynamicValue = value.dinamico ?? value.dynamic;
  const confidenceValue = value.confianca ?? value.confidence;
  return {
    status: "known", minimum, maximum,
    dynamic: typeof dynamicValue === "boolean" ? dynamicValue : null,
    confidence: isFiniteNumber(confidenceValue) ? confidenceValue : null
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function countFromRow(value: string | number): number {
  const count = Number(value);
  if (!Number.isSafeInteger(count) || count < 0) throw new WorldQueryError("QUERY_COUNT_INVALID");
  return count;
}

function effectivePlayerCte(storageModel: WorldHeader["storage_model"], pageContractsOnly = false): string {
  const snapshot = storageModel === "snapshot_v1";
  const source = snapshot
    ? `SELECT snapshot.occurrence_id,snapshot.person_id::text AS person_id,player.name,
         snapshot.club_id AS current_club_id,snapshot.club_id AS original_club_id,
         CASE WHEN snapshot.base_state ? 'birthDate' THEN NULLIF(snapshot.base_state->>'birthDate','')::date ELSE player.birth_date END AS birth_date,
         CASE WHEN snapshot.base_state ? 'baseAge2026' THEN NULLIF(snapshot.base_state->>'baseAge2026','')::integer ELSE player.base_age_2026 END AS base_age_2026,
         CASE WHEN snapshot.base_state ? 'overall' THEN COALESCE((snapshot.base_state->>'overall')::integer,0) ELSE player.overall END AS overall,
         CASE WHEN snapshot.base_state ? 'primaryPosition' THEN snapshot.base_state->>'primaryPosition' ELSE player.primary_position END AS primary_position,
         CASE WHEN jsonb_typeof(snapshot.base_state->'secondaryPositions')='array'
           THEN ARRAY(SELECT jsonb_array_elements_text(snapshot.base_state->'secondaryPositions')) ELSE player.secondary_positions END AS secondary_positions,
         snapshot.base_state->>'marketStatus' AS market_status_override,
         CASE WHEN snapshot.base_state ? 'attributes' THEN snapshot.base_state->'attributes' ELSE player.attributes END AS attributes,
         CASE WHEN snapshot.base_state ? 'summaryAttributes' THEN snapshot.base_state->'summaryAttributes' ELSE player.summary_attributes END AS summary_attributes,
         CASE WHEN snapshot.base_state ? 'overallByPosition' THEN snapshot.base_state->'overallByPosition' ELSE player.overall_by_position END AS overall_by_position,
         CASE WHEN snapshot.base_state ? 'potential' THEN snapshot.base_state->'potential' ELSE player.potential END AS potential,
         player.financial_data->>'salario_mensal' AS initial_monthly_salary,
         CASE WHEN snapshot.base_state ? 'contractData' THEN snapshot.base_state->'contractData' ELSE player.contract_data END AS contract_data,
         contract.years_remaining AS contract_years,contract.monthly_salary_cents::text AS salary_cents,
         contract.assignment_kind,NULL::text AS contract_override_state,NULL::text AS override_club_id,
         NULL::smallint AS override_years,NULL::text AS override_salary
       FROM save_world_players snapshot
       JOIN catalog_players player ON player.source_sha256=snapshot.source_sha256 AND player.id=snapshot.occurrence_id
       LEFT JOIN save_world_player_contracts contract
         ON contract.account_id=snapshot.account_id AND contract.save_id=snapshot.save_id AND contract.occurrence_id=snapshot.occurrence_id
       WHERE snapshot.account_id=$1 AND snapshot.save_id=$2 AND snapshot.source_sha256=$3 AND $4::smallint IS NOT NULL
         ${pageContractsOnly ? "AND snapshot.occurrence_id=ANY($6::text[])" : ""}`
    : `SELECT base.occurrence_id,base.person_id::text AS person_id,player.name,
         CASE WHEN COALESCE(override.club_override_present,false) THEN override.club_id ELSE base.original_club_id END AS current_club_id,
         base.original_club_id,
         CASE WHEN COALESCE(override.state_overrides,'{}'::jsonb) ? 'birthDate' THEN NULLIF(override.state_overrides->>'birthDate','')::date ELSE player.birth_date END AS birth_date,
         CASE WHEN COALESCE(override.state_overrides,'{}'::jsonb) ? 'baseAge2026' THEN NULLIF(override.state_overrides->>'baseAge2026','')::integer ELSE player.base_age_2026 END AS base_age_2026,
         CASE WHEN COALESCE(override.state_overrides,'{}'::jsonb) ? 'overall'
           THEN COALESCE((override.state_overrides->>'overall')::integer,0) ELSE player.overall END AS overall,
         CASE WHEN COALESCE(override.state_overrides,'{}'::jsonb) ? 'primaryPosition'
           THEN override.state_overrides->>'primaryPosition' ELSE player.primary_position END AS primary_position,
         CASE WHEN jsonb_typeof(override.state_overrides->'secondaryPositions')='array'
           THEN ARRAY(SELECT jsonb_array_elements_text(override.state_overrides->'secondaryPositions')) ELSE player.secondary_positions END AS secondary_positions,
         override.state_overrides->>'marketStatus' AS market_status_override,
         CASE WHEN COALESCE(override.state_overrides,'{}'::jsonb) ? 'attributes' THEN override.state_overrides->'attributes' ELSE player.attributes END AS attributes,
         CASE WHEN COALESCE(override.state_overrides,'{}'::jsonb) ? 'summaryAttributes' THEN override.state_overrides->'summaryAttributes' ELSE player.summary_attributes END AS summary_attributes,
         CASE WHEN COALESCE(override.state_overrides,'{}'::jsonb) ? 'overallByPosition' THEN override.state_overrides->'overallByPosition' ELSE player.overall_by_position END AS overall_by_position,
         CASE WHEN COALESCE(override.state_overrides,'{}'::jsonb) ? 'potential' THEN override.state_overrides->'potential' ELSE player.potential END AS potential,
         player.financial_data->>'salario_mensal' AS initial_monthly_salary,
         CASE WHEN COALESCE(override.state_overrides,'{}'::jsonb) ? 'contractData' THEN override.state_overrides->'contractData' ELSE player.contract_data END AS contract_data,
         NULL::smallint AS contract_years,NULL::text AS salary_cents,NULL::text AS assignment_kind,
         contract_override.state AS contract_override_state,contract_override.club_id AS override_club_id,
         contract_override.years_remaining AS override_years,contract_override.monthly_salary_cents::text AS override_salary
       FROM catalog_world_player_base base
       JOIN catalog_players player ON player.source_sha256=base.source_sha256 AND player.id=base.occurrence_id
       LEFT JOIN save_world_player_overrides override
         ON override.account_id=$1 AND override.save_id=$2 AND override.occurrence_id=base.occurrence_id
       LEFT JOIN save_world_player_contract_overrides contract_override
         ON contract_override.account_id=$1 AND contract_override.save_id=$2 AND contract_override.occurrence_id=base.occurrence_id
       WHERE base.source_sha256=$3 AND base.projection_version=$4
         ${pageContractsOnly ? "AND base.occurrence_id=ANY($6::text[])" : ""}`;
  return `WITH player_source AS (${source}), effective_players AS (
    SELECT source.*,
      CASE
        WHEN source.birth_date IS NOT NULL AND source.birth_date > $5::date THEN NULL
        WHEN source.birth_date IS NOT NULL THEN
          EXTRACT(YEAR FROM $5::date)::integer - EXTRACT(YEAR FROM source.birth_date)::integer
            - CASE WHEN to_char($5::date,'MMDD') < to_char(source.birth_date,'MMDD') THEN 1 ELSE 0 END
        WHEN source.base_age_2026 IS NOT NULL AND source.base_age_2026 >= 0
          THEN source.base_age_2026 + EXTRACT(YEAR FROM $5::date)::integer - 2026
        ELSE NULL
      END AS age_years,
      CASE
        WHEN source.birth_date IS NOT NULL AND source.birth_date <= $5::date THEN 'birth_date'
        WHEN source.birth_date IS NOT NULL THEN 'unknown'
        WHEN source.base_age_2026 IS NOT NULL AND source.base_age_2026 >= 0 THEN 'base_age_2026_estimate'
        ELSE 'unknown'
      END AS age_basis,
      CASE
        WHEN source.current_club_id IS NULL THEN 'free'
        WHEN source.market_status_override IS NULL OR source.market_status_override='contracted' THEN 'contracted'
        ELSE source.market_status_override
      END AS market_status
    FROM player_source source
  )`;
}

function requireContractNumber(value: number | null): number {
  if (value === null) throw new WorldQueryError("ROSTER_CONTRACT_STATE_INVALID");
  return value;
}

function requireContractSalary(value: string | null): string {
  if (value === null) throw new WorldQueryError("ROSTER_CONTRACT_STATE_INVALID");
  return value;
}

function requireAssignmentKind(value: string | null): string {
  if (value === null) throw new WorldQueryError("ROSTER_CONTRACT_STATE_INVALID");
  return value;
}

function assertNoContract(row: { contract_years: number | null; salary_cents: string | null; assignment_kind: string | null }): null {
  if (row.contract_years !== null || row.salary_cents !== null || row.assignment_kind !== null) {
    throw new WorldQueryError("FREE_PLAYER_HAS_CONTRACT");
  }
  return null;
}
