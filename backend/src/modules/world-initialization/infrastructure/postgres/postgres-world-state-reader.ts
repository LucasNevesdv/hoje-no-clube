import type { Pool } from "pg";
import type { SaveContext } from "../../../save-context/domain/model.js";
import { WorldQueryError, type WorldRosterPlayer, type WorldRosterResult, type WorldStandingsResult, type WorldStateReader } from "../../application/world-state-reader.js";
import { assignChosenClubContracts } from "../../domain/initial-contracts.js";
import { calculatePlayerAgeAtWorldDate } from "../../domain/player-age.js";
import { resolvePlayerContract, resolvePlayerState, type PlayerContractOverride, type PlayerStateOverride } from "../../domain/world-state-resolution.js";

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

export class PostgresWorldStateReader implements WorldStateReader {
  constructor(private readonly pool: Pool) {}

  async getRoster(context: SaveContext, clubId: string | null): Promise<WorldRosterResult> {
    const header = await this.requireReadyWorld(context);
    if (clubId !== null) {
      const club = await this.pool.query("SELECT 1 FROM catalog_clubs WHERE source_sha256=$1 AND id=$2", [header.source_sha256, clubId]);
      if (!club.rowCount) throw new WorldQueryError("CLUB_NOT_FOUND_IN_CATALOG");
    }
    const worldBaseVersion = header.world_base_version ?? 0;
    if (header.storage_model === "catalog_base_v2") {
      return this.readPreparedRoster(context, clubId, header, worldBaseVersion);
    }
    return this.readSnapshotRoster(context, clubId, header);
  }

  async getFreeAgents(context: SaveContext): Promise<WorldRosterResult> {
    return this.getRoster(context, null);
  }

  async getStandings(context: SaveContext, divisionId: string): Promise<WorldStandingsResult> {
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

  private async readSnapshotRoster(context: SaveContext, clubId: string | null, header: WorldHeader): Promise<WorldRosterResult> {
    const rows = await this.pool.query<{
      occurrence_id: string; person_id: string; name: string; age_years: number | null; age_basis: string;
      base_state: Record<string, unknown>; club_id: string | null; contract_years: number | null; salary_cents: string | null; assignment_kind: string | null;
    }>(
      `SELECT p.occurrence_id,p.person_id::text,c.name,p.age_years,p.age_basis,p.base_state,p.club_id,
        k.years_remaining AS contract_years,k.monthly_salary_cents::text AS salary_cents,k.assignment_kind
       FROM save_world_players p
       JOIN catalog_players c ON c.source_sha256=p.source_sha256 AND c.id=p.occurrence_id
       LEFT JOIN save_world_player_contracts k ON k.account_id=p.account_id AND k.save_id=p.save_id AND k.occurrence_id=p.occurrence_id
       WHERE p.account_id=$1 AND p.save_id=$2 AND p.club_id IS NOT DISTINCT FROM $3 ORDER BY p.occurrence_id`,
      [context.accountId, context.saveId, clubId]
    );
    return {
      saveId: context.saveId, clubId, worldDate: header.world_date, catalogVersion: header.source_sha256,
      worldBaseVersion: header.world_base_version ?? 0, rulesVersion: header.rules_version,
      players: rows.rows.map((row) => ({
        occurrenceId: row.occurrence_id, personId: row.person_id, name: row.name, clubId: row.club_id,
        ageYears: row.age_years, ageBasis: row.age_basis, overall: Number(row.base_state.overall),
        primaryPosition: String(row.base_state.primaryPosition ?? ""),
        secondaryPositions: Array.isArray(row.base_state.secondaryPositions) ? row.base_state.secondaryPositions.map(String) : [],
        attributes: row.base_state.attributes, summaryAttributes: row.base_state.summaryAttributes,
        overallByPosition: row.base_state.overallByPosition, potential: row.base_state.potential,
        profile: row.base_state.profile, initialState: row.base_state.initialState,
        financialData: row.base_state.financialData, contractData: row.base_state.contractData,
        contract: row.club_id === null ? assertNoContract(row) : {
          yearsRemaining: requireContractNumber(row.contract_years), monthlySalaryCents: requireContractSalary(row.salary_cents),
          assignmentKind: requireAssignmentKind(row.assignment_kind)
        }
      }))
    };
  }

  private async readPreparedRoster(context: SaveContext, clubId: string | null, header: WorldHeader, worldBaseVersion: number): Promise<WorldRosterResult> {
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
      `SELECT base.occurrence_id,base.person_id::text,base.original_club_id,p.name,p.birth_date::text,p.base_age_2026,
        p.overall,p.primary_position,p.secondary_positions,p.attributes,p.summary_attributes,p.overall_by_position,p.potential,
        p.profile,p.initial_state,p.financial_data,p.financial_data->>'salario_mensal' AS initial_monthly_salary,p.contract_data,
        COALESCE(o.club_override_present,false) AS club_override_present,o.club_id AS overridden_club_id,o.state_overrides,
        co.state AS contract_override_state,co.club_id AS override_club_id,co.years_remaining AS override_years,
        co.monthly_salary_cents::text AS override_salary
       FROM catalog_world_player_base base
       JOIN catalog_players p ON p.source_sha256=base.source_sha256 AND p.id=base.occurrence_id
       LEFT JOIN save_world_player_overrides o ON o.account_id=$1 AND o.save_id=$2 AND o.occurrence_id=base.occurrence_id
       LEFT JOIN save_world_player_contract_overrides co ON co.account_id=$1 AND co.save_id=$2 AND co.occurrence_id=base.occurrence_id
       WHERE base.source_sha256=$3 AND base.projection_version=$4
         AND CASE WHEN COALESCE(o.club_override_present,false) THEN o.club_id IS NOT DISTINCT FROM $5 ELSE base.original_club_id IS NOT DISTINCT FROM $5 END
       ORDER BY base.occurrence_id`,
      [context.accountId, context.saveId, source, worldBaseVersion, clubId]
    );
    const players = result.rows.map((row): WorldRosterPlayer => {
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
      const age = calculatePlayerAgeAtWorldDate(row.birth_date, row.base_age_2026, header.world_date);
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
      if ((contract?.clubId ?? null) !== currentState.clubId || currentState.clubId !== clubId) throw new WorldQueryError("ROSTER_CONTRACT_STATE_INVALID");
      return {
        occurrenceId: row.occurrence_id, personId: row.person_id, name: row.name, clubId: currentState.clubId as string | null,
        ageYears: age.ageYears, ageBasis: age.basis, overall: Number(currentState.overall),
        primaryPosition: String(currentState.primaryPosition ?? ""),
        secondaryPositions: Array.isArray(currentState.secondaryPositions) ? currentState.secondaryPositions.map(String) : [],
        attributes: currentState.attributes, summaryAttributes: currentState.summaryAttributes,
        overallByPosition: currentState.overallByPosition, potential: currentState.potential,
        profile: currentState.profile, initialState: currentState.initialState,
        financialData: currentState.financialData, contractData: currentState.contractData,
        contract: contract ? { yearsRemaining: contract.yearsRemaining, monthlySalaryCents: contract.monthlySalaryCents, assignmentKind: contract.assignmentKind } : null
      };
    });
    return {
      saveId: context.saveId, clubId, worldDate: header.world_date, catalogVersion: source,
      worldBaseVersion, rulesVersion: header.rules_version, players
    };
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
}

function moneyCents(value: unknown): string {
  if (typeof value !== "string" && typeof value !== "number") throw new WorldQueryError("PLAYER_SALARY_MISSING");
  const text = String(value);
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) throw new WorldQueryError("PLAYER_SALARY_INVALID");
  const [whole, fraction = ""] = text.split(".");
  return (BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"))).toString();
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
