import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import type { SaveContext } from "../../../save-context/domain/model.js";
import type { SaveInitializationTransitions, WorkerOptions, WorkerStepResult, WorldInitializationWorkStore } from "../../application/ports.js";
import { calculatePlayerAgeAtWorldDate } from "../../domain/player-age.js";
import {
  assignChosenClubContracts,
  drawOtherClubContractYears
} from "../../domain/initial-contracts.js";
import {
  describeDivisionCalendar,
  divisionTemporalState,
  resolveSelectedWorldDate
} from "../../domain/world-calendar.js";
import { DefinitiveWorldInitializationError } from "../../domain/errors.js";
import { prepareNextDivision, rebuildStandings, simulatePastBatch, verifyAlignment } from "./pre-entry-alignment-store.js";

type Stage = "world" | "clubs" | "players" | "chosen_contracts" | "other_contracts" | "prepare_schedule" | "simulate_past" | "verify" | "publish" | "done";
type Job = {
  account_id: string; save_id: string; source_sha256: string; selected_club_id: string;
  requested_event_id: string; random_seed: Buffer; stage: Stage; cursor_id: string | null;
  lifecycle_state: string; revision: string; world_date: string | null; lease_owner: string;
  initialization_version: number;
  world_base_version: number;
  rules_version: number;
  world_model: number;
};

const BATCH_SIZE = 5000;
const LEASE_SECONDS = 60;

export class PostgresWorldInitializationStore implements WorldInitializationWorkStore {
  constructor(private readonly pool: Pool, private readonly transitions: SaveInitializationTransitions) {}

  async runStep(options: WorkerOptions = {}): Promise<WorkerStepResult> {
    if (options.batchSize !== undefined && (!Number.isInteger(options.batchSize) || options.batchSize < 1 || options.batchSize > 5000)) throw new Error("INVALID_BATCH_SIZE");
    const job = await this.inTransaction(async (client) => {
      await this.consumeRequest(client, options.saveId);
      return this.claimJob(client, options.saveId);
    });
    if (!job) return { claimed: false };
    if (job.lifecycle_state !== "initializing") {
      await this.settleTerminal(job);
      return { claimed: true, saveId: job.save_id, stage: job.stage, terminal: "ignored" };
    }
    try {
      const completed = await this.performStage(job, options.batchSize ?? BATCH_SIZE);
      if (completed === "publish") return { claimed: true, saveId: job.save_id, stage: "publish", terminal: "ready" };
      return { claimed: true, saveId: job.save_id, stage: job.stage };
    } catch (error) {
      if (error instanceof DefinitiveWorldInitializationError) {
        await this.failJob(job, error.code);
        return { claimed: true, saveId: job.save_id, stage: job.stage, terminal: "failed" };
      }
      await this.releaseForRetry(job);
      throw error;
    }
  }

  private async consumeRequest(client: PoolClient, saveId?: string): Promise<void> {
    const eventResult = await client.query<{ event_id: string; account_id: string; save_id: string; event_type: string; lifecycle_state: string | null }>(
      `WITH initialization_events AS MATERIALIZED (
         SELECT event_id,event_type FROM events
         WHERE event_type IN ('save.initialization-requested', 'save.initialization-retried')
           AND ($1::uuid IS NULL OR save_id=$1)
       )
       SELECT o.event_id, o.account_id, o.save_id, e.event_type, s.lifecycle_state
       FROM initialization_events e
       JOIN event_outbox o ON e.event_id = o.event_id
       LEFT JOIN saves s ON s.account_id = o.account_id AND s.id = o.save_id
       WHERE o.dispatched_at IS NULL
         AND e.event_type IN ('save.initialization-requested', 'save.initialization-retried')
         AND ($1::uuid IS NULL OR o.save_id = $1)
       ORDER BY o.queued_at, o.event_id
       FOR UPDATE OF o SKIP LOCKED LIMIT 1`, [saveId ?? null]
    );
    const event = eventResult.rows[0];
    if (!event) return;
    if (event.lifecycle_state === "initializing") {
      const retry = event.event_type === "save.initialization-retried";
      if (retry) {
        await client.query(
          `UPDATE save_world_initializations SET status = 'pending', stage = 'world', cursor_id = NULL,
             failure_code = NULL, lease_owner = NULL, lease_expires_at = NULL, updated_at = clock_timestamp()
           WHERE account_id = $1 AND save_id = $2 AND status = 'failed'`, [event.account_id, event.save_id]
        );
      }
      await client.query(
        `INSERT INTO save_world_initializations
          (account_id, save_id, source_sha256, selected_club_id, requested_event_id, random_seed)
         SELECT s.account_id, s.id, s.catalog_version_sha256, s.club_id, $3, s.random_seed
         FROM saves s
         WHERE s.account_id = $1 AND s.id = $2 AND s.lifecycle_state = 'initializing'
         ON CONFLICT (account_id, save_id) DO NOTHING`,
        [event.account_id, event.save_id, event.event_id]
      );
    }
    await client.query("UPDATE event_outbox SET dispatched_at = clock_timestamp(), attempts = attempts + 1 WHERE event_id = $1", [event.event_id]);
  }

  private async claimJob(client: PoolClient, saveId?: string): Promise<Job | null> {
    const owner = randomUUID();
    const result = await client.query<Job>(
      `WITH candidate AS (
         SELECT j.account_id, j.save_id
         FROM save_world_initializations j
         JOIN saves s ON s.account_id = j.account_id AND s.id = j.save_id
         WHERE ($1::uuid IS NULL OR j.save_id = $1)
           AND s.lifecycle_state IN ('initializing', 'ready', 'failed', 'deleted')
           AND (j.status = 'pending' OR (j.status = 'running' AND j.lease_expires_at < clock_timestamp()))
         ORDER BY j.created_at, j.save_id
         FOR UPDATE OF j SKIP LOCKED LIMIT 1
       )
       UPDATE save_world_initializations j
       SET status = 'running', lease_owner = $2,
           lease_expires_at = clock_timestamp() + ($3 * interval '1 second'),
           attempts = attempts + 1, updated_at = clock_timestamp()
       FROM candidate c, saves s
       WHERE j.account_id = c.account_id AND j.save_id = c.save_id
         AND s.account_id = j.account_id AND s.id = j.save_id
       RETURNING j.account_id, j.save_id, j.source_sha256, j.selected_club_id,
         j.requested_event_id, j.random_seed, j.stage, j.cursor_id,
         s.lifecycle_state, s.revision::text, s.world_date::text, j.lease_owner, j.initialization_version,
         s.world_base_version, s.rules_version, s.world_model`,
      [saveId ?? null, owner, LEASE_SECONDS]
    );
    return result.rows[0] ?? null;
  }

  private async performStage(job: Job, batchSize: number): Promise<"continue" | "publish"> {
    if (job.stage === "world") return job.world_model === 2 ? this.initializePreparedWorld(job) : this.initializeWorld(job);
    if (job.stage === "clubs") return this.copyClubs(job, batchSize);
    if (job.stage === "players") return this.copyPlayers(job, batchSize);
    if (job.stage === "chosen_contracts") return this.createChosenContracts(job);
    if (job.stage === "other_contracts") return this.createOtherContracts(job, batchSize);
    if (job.stage === "prepare_schedule" || job.stage === "simulate_past") {
      await this.inTransaction(async (client) => {
        if (job.stage === "prepare_schedule") {
          const cursor = await prepareNextDivision(client, jobContext(job), job.source_sha256, job.cursor_id, job.rules_version);
          await this.advance(client, job, cursor === null ? "simulate_past" : "prepare_schedule", cursor);
        } else {
          const cursor = await simulatePastBatch(client, jobContext(job), job.random_seed.toString("hex"), batchSize);
          await this.advance(client, job, cursor === null ? "verify" : "simulate_past", cursor);
        }
      });
      return "continue";
    }
    if (job.stage === "verify") return this.verifyWorld(job);
    if (job.stage === "publish") return this.publishWorld(job);
    await this.settleTerminal(job);
    return "continue";
  }

  private async initializePreparedWorld(job: Job): Promise<"continue"> {
    await this.inTransaction(async (client) => {
      if (job.world_model !== 2 || job.world_base_version < 1 || job.rules_version < 1 || !job.world_date) {
        throw new DefinitiveWorldInitializationError("WORLD_CREATION_METADATA_INVALID", "A versão da base, das regras ou a data mundial não foi persistida na criação.");
      }
      const base = await client.query<{
        player_count: number; club_count: number; division_count: number; calendar_row_count: number;
      }>(
        `SELECT player_count, club_count, division_count, calendar_row_count
         FROM catalog_world_base_versions WHERE source_sha256=$1 AND projection_version=$2 AND rules_version=$3`,
        [job.source_sha256, job.world_base_version, job.rules_version]
      );
      const prepared = base.rows[0];
      if (!prepared || prepared.player_count < 1 || prepared.club_count < 1 || prepared.division_count < 1 ||
          prepared.calendar_row_count !== prepared.division_count * 12) {
        throw new DefinitiveWorldInitializationError("WORLD_BASE_INCOMPLETE", "A projeção publicada não contém jogadores, clubes e calendários completos.");
      }
      const defaultCalendar = await client.query<{ world_date: string }>(
        `SELECT t.world_date::text FROM catalog_clubs c
         JOIN catalog_world_calendar_templates t ON t.source_sha256=c.source_sha256
          AND t.projection_version=$3 AND t.division_id=c.division_id AND t.is_default
         WHERE c.source_sha256=$1 AND c.id=$2`, [job.source_sha256, job.selected_club_id, job.world_base_version]
      );
      if (defaultCalendar.rows[0]?.world_date !== job.world_date) {
        throw new DefinitiveWorldInitializationError("WORLD_CALENDAR_DEFAULT_MISMATCH", "A data persistida não corresponde ao calendário de entrada do clube.");
      }
      await client.query(
        `INSERT INTO save_worlds
          (account_id, save_id, source_sha256, selected_club_id, world_date, world_date_precision, random_seed,
           status, storage_model, world_base_version, rules_version)
         VALUES ($1,$2,$3,$4,$5,'month_anchor',$6,'building','catalog_base_v2',$7,$8)
         ON CONFLICT (account_id, save_id) DO NOTHING`,
        [job.account_id, job.save_id, job.source_sha256, job.selected_club_id, job.world_date,
          job.random_seed, job.world_base_version, job.rules_version]
      );
      const calendars = await client.query(
        `INSERT INTO save_world_division_states
          (account_id,save_id,division_id,source_sha256,competition_season,calendar_type,season_start_date,
           world_date,temporal_state,active_season_label,season_end_date,start_month_origin,alignment_missing)
         SELECT $1,$2,division_id,source_sha256,competition_season,calendar_type,season_start_date,world_date,
           temporal_state,active_season_label,season_end_date,start_month_origin,alignment_missing
         FROM catalog_world_calendar_templates
         WHERE source_sha256=$3 AND projection_version=$4 AND world_date=$5
         ON CONFLICT (account_id,save_id,division_id) DO NOTHING`,
        [job.account_id, job.save_id, job.source_sha256, job.world_base_version, job.world_date]
      );
      if (calendars.rowCount !== prepared.division_count) {
        throw new DefinitiveWorldInitializationError("WORLD_CALENDAR_TEMPLATE_MISSING", "A estrutura preparada não contém o calendário de todas as divisões para a data mundial.");
      }
      await client.query(
        `INSERT INTO save_world_editions(account_id,save_id,edition_id,division_id,definition)
         SELECT $1,$2,edition_id,division_id,definition FROM catalog_world_edition_templates
         WHERE source_sha256=$3 AND projection_version=$4 AND world_date=$5
         ON CONFLICT (account_id,save_id,edition_id) DO NOTHING`,
        [job.account_id, job.save_id, job.source_sha256, job.world_base_version, job.world_date]
      );
      await client.query(
        `INSERT INTO save_world_matches
          (account_id,save_id,match_id,edition_id,phase_id,group_id,round_number,match_date,home_club_id,away_club_id,source_sha256)
         SELECT $1,$2,match_id,edition_id,phase_id,group_id,round_number,match_date,home_club_id,away_club_id,source_sha256
         FROM catalog_world_match_templates
         WHERE source_sha256=$3 AND projection_version=$4 AND world_date=$5
         ON CONFLICT (account_id,save_id,match_id) DO NOTHING`,
        [job.account_id, job.save_id, job.source_sha256, job.world_base_version, job.world_date]
      );
      const editions = await client.query<{ definition: import("../../domain/pre-entry-sport.js").AlignmentDefinition }>(
        `SELECT definition FROM save_world_editions WHERE account_id=$1 AND save_id=$2`, [job.account_id, job.save_id]
      );
      for (const { definition } of editions.rows) await rebuildStandings(client, jobContext(job), definition);
      await this.advance(client, job, "simulate_past", null);
    });
    return "continue";
  }

  private async initializeWorld(job: Job): Promise<"continue"> {
    await this.inTransaction(async (client) => {
      const saveResult = await client.query<{ season: unknown; extra_fields: Record<string, unknown> }>(
        `SELECT d.competition_season AS season, d.extra_fields
         FROM catalog_clubs c JOIN catalog_divisions d
           ON d.source_sha256 = c.source_sha256 AND d.id = c.division_id
         WHERE c.source_sha256 = $1 AND c.id = $2`, [job.source_sha256, job.selected_club_id]
      );
      const selected = saveResult.rows[0];
      if (!selected) throw new DefinitiveWorldInitializationError("SELECTED_CLUB_MISSING", "O clube escolhido não existe na versão gravada no save.");
      let worldDate: string;
      try {
        const existing = await client.query<{ world_date: string }>("SELECT world_date::text FROM save_worlds WHERE account_id=$1 AND save_id=$2", [job.account_id,job.save_id]);
        worldDate = existing.rows[0]?.world_date ?? resolveSelectedWorldDate({ competitionSeason: selected.season, extraFields: selected.extra_fields });
      } catch (error) {
        const code = error instanceof Error && [
          "CALENDAR_START_MONTH_MISSING",
          "CALENDAR_START_MONTH_INVALID",
          "CALENDAR_SEASON_INVALID",
          "CALENDAR_METADATA_INVALID",
          "CALENDAR_TYPE_UNSUPPORTED"
        ].includes(error.message) ? error.message : "CALENDAR_TYPE_UNSUPPORTED";
        throw new DefinitiveWorldInitializationError(code, "O catálogo não contém um calendário suficiente para datar o save.");
      }
      await client.query(
        `INSERT INTO save_worlds
          (account_id, save_id, source_sha256, selected_club_id, world_date, world_date_precision, random_seed, status)
         VALUES ($1, $2, $3, $4, $5, 'month_anchor', $6, 'building')
         ON CONFLICT (account_id, save_id) DO NOTHING`,
        [job.account_id, job.save_id, job.source_sha256, job.selected_club_id, worldDate, job.random_seed]
      );
      const divisions = await client.query<{ id: string; competition_season: unknown; extra_fields: Record<string, unknown> }>(
        `SELECT id, competition_season, extra_fields FROM catalog_divisions WHERE source_sha256 = $1 ORDER BY id`, [job.source_sha256]
      );
      let rows: Array<{
        division_id: string;
        source_sha256: string;
        competition_season: string;
        calendar_type: string;
        season_start_date: string | null;
        world_date: string;
        temporal_state: string;
        active_season_label: string | null;
        season_end_date: string | null;
        start_month_origin: string;
      }>;
      try {
        rows = divisions.rows.map((division) => {
          const reference = { competitionSeason: division.competition_season, extraFields: division.extra_fields };
          const calendar = describeDivisionCalendar(reference, worldDate);
          const state = divisionTemporalState(reference, worldDate);
          return {
            division_id: division.id,
            source_sha256: job.source_sha256,
            competition_season: String(division.competition_season).trim(),
            calendar_type: calendar.type,
            season_start_date: state.calendar.startDate,
            world_date: worldDate,
            temporal_state: state.temporalState,
            active_season_label: calendar.seasonLabel,
            season_end_date: calendar.endDate,
            start_month_origin: calendar.monthOrigin
          };
        });
      } catch (error) {
        const code = error instanceof Error && [
          "CALENDAR_START_MONTH_MISSING",
          "CALENDAR_START_MONTH_INVALID",
          "CALENDAR_SEASON_INVALID",
          "CALENDAR_METADATA_INVALID",
          "CALENDAR_TYPE_UNSUPPORTED"
        ].includes(error.message) ? error.message : "CALENDAR_TYPE_UNSUPPORTED";
        throw new DefinitiveWorldInitializationError(code, "O catálogo contém uma divisão com dados de calendário inválidos.");
      }
      await client.query(
        `INSERT INTO save_world_division_states
          (account_id, save_id, division_id, source_sha256, competition_season, calendar_type, season_start_date, world_date, temporal_state, active_season_label, season_end_date, start_month_origin)
         SELECT $1, $2, division_id, source_sha256, competition_season, calendar_type, season_start_date::date, world_date::date, temporal_state, active_season_label, season_end_date::date, start_month_origin
         FROM jsonb_to_recordset($3::jsonb) AS x(division_id text, source_sha256 text, competition_season text, calendar_type text, season_start_date text, world_date text, temporal_state text, active_season_label text, season_end_date text, start_month_origin text)
         ON CONFLICT (account_id, save_id, division_id) DO NOTHING`,
        [job.account_id, job.save_id, JSON.stringify(rows)]
      );
      await this.advance(client, job, "clubs", null);
    });
    return "continue";
  }

  private async copyClubs(job: Job, batchSize: number): Promise<"continue"> {
    await this.inTransaction(async (client) => {
      const rows = await client.query<{ id: string; financial_data: Record<string, unknown> }>(
        `SELECT id, financial_data FROM catalog_clubs
         WHERE source_sha256 = $1 AND ($2::text IS NULL OR id > $2)
         ORDER BY id LIMIT $3`, [job.source_sha256, job.cursor_id, batchSize]
      );
      if (rows.rows.length === 0) { await this.advance(client, job, "players", null); return null; }
      const clubs = rows.rows.map((row) => ({ club_id: row.id, source_sha256: job.source_sha256, balance_cents: moneyCents(row.financial_data.caixa_inicial, "club balance") }));
      await client.query(
        `INSERT INTO save_world_clubs (account_id, save_id, club_id, source_sha256, balance_cents)
         SELECT $1, $2, club_id, source_sha256, balance_cents FROM jsonb_to_recordset($3::jsonb)
           AS x(club_id text, source_sha256 text, balance_cents bigint)
         ON CONFLICT (account_id, save_id, club_id) DO NOTHING`,
        [job.account_id, job.save_id, JSON.stringify(clubs)]
      );
      await this.advance(client, job, "clubs", rows.rows.at(-1)!.id);
      return rows.rows.length;
    });
    return "continue";
  }

  private async copyPlayers(job: Job, batchSize: number): Promise<"continue"> {
    await this.inTransaction(async (client) => {
      const rows = await client.query<{
        id: string; person_id: string | null; club_id: string | null; is_free: boolean; birth_date: string | null;
        base_age_2026: number | null; initial_state: unknown; attributes: unknown; summary_attributes: unknown;
        overall_by_position: unknown; potential: unknown; profile: unknown; financial_data: Record<string, unknown>;
        contract_data: unknown; primary_position: string; secondary_positions: string[]; overall: number;
      }>(
        `SELECT p.id, identity.person_id, p.club_id, p.is_free, p.birth_date::text, p.base_age_2026,
          p.initial_state, p.attributes, p.summary_attributes, p.overall_by_position, p.potential,
          p.profile, p.financial_data, p.contract_data, p.primary_position, p.secondary_positions, p.overall
         FROM catalog_players p
         LEFT JOIN identity_occurrence_assignments identity
           ON identity.source_sha256 = p.source_sha256 AND identity.occurrence_id = p.id
         WHERE p.source_sha256 = $1 AND ($2::text IS NULL OR p.id > $2)
         ORDER BY p.id LIMIT $3`, [job.source_sha256, job.cursor_id, batchSize]
      );
      if (rows.rows.length === 0) { await this.advance(client, job, "chosen_contracts", null); return; }
      const worldDateResult = await client.query<{ world_date: string }>("SELECT world_date::text FROM save_worlds WHERE account_id = $1 AND save_id = $2", [job.account_id, job.save_id]);
      const worldDate = worldDateResult.rows[0]?.world_date;
      if (!worldDate) throw new DefinitiveWorldInitializationError("WORLD_SNAPSHOT_MISSING", "O snapshot do mundo não foi persistido.");
      const mapped = rows.rows.map((row) => {
        if (!row.person_id) throw new DefinitiveWorldInitializationError("IDENTITY_ASSIGNMENT_MISSING", "Uma ocorrência do catálogo não possui identidade atribuída.");
        const age = calculatePlayerAgeAtWorldDate(row.birth_date, row.base_age_2026, worldDate);
        return {
          occurrence_id: row.id, source_sha256: job.source_sha256, person_id: row.person_id,
          club_id: row.is_free ? null : row.club_id, age_years: age.ageYears, age_basis: age.basis,
          base_state: {
            birthDate: row.birth_date, baseAge2026: row.base_age_2026, overall: row.overall,
            primaryPosition: row.primary_position, secondaryPositions: row.secondary_positions,
            attributes: row.attributes, summaryAttributes: row.summary_attributes,
            overallByPosition: row.overall_by_position, potential: row.potential, profile: row.profile,
            initialState: row.initial_state, financialData: row.financial_data, contractData: row.contract_data
          }, evolution_state: {}
        };
      });
      await client.query(
        `INSERT INTO save_world_players
          (account_id, save_id, occurrence_id, source_sha256, person_id, club_id, age_years, age_basis, base_state, evolution_state)
         SELECT $1, $2, occurrence_id, source_sha256, person_id, club_id, age_years, age_basis, base_state, evolution_state
         FROM jsonb_to_recordset($3::jsonb) AS x(occurrence_id text, source_sha256 text, person_id uuid,
           club_id text, age_years integer, age_basis text, base_state jsonb, evolution_state jsonb)
         ON CONFLICT (account_id, save_id, occurrence_id) DO NOTHING`,
        [job.account_id, job.save_id, JSON.stringify(mapped)]
      );
      await this.advance(client, job, "players", rows.rows.at(-1)!.id);
    });
    return "continue";
  }

  private async createChosenContracts(job: Job): Promise<"continue"> {
    await this.inTransaction(async (client) => {
      const result = await client.query<{ occurrence_id: string; salary: unknown }>(
        `SELECT p.id AS occurrence_id, p.financial_data->>'salario_mensal' AS salary
         FROM catalog_players p
         WHERE p.source_sha256 = $1 AND p.club_id = $2 AND NOT p.is_free ORDER BY p.id`,
        [job.source_sha256, job.selected_club_id]
      );
      const assignments = assignChosenClubContracts(job.random_seed.toString("hex"), job.selected_club_id, result.rows.map((row) => row.occurrence_id));
      const salaryByOccurrence = new Map(result.rows.map((row) => [row.occurrence_id, moneyCents(row.salary, "player salary")]));
      const contracts = assignments.map((assignment) => ({
        occurrence_id: assignment.occurrenceId, club_id: job.selected_club_id,
        years_remaining: assignment.yearsRemaining, monthly_salary_cents: salaryByOccurrence.get(assignment.occurrenceId),
        assignment_kind: assignment.assignmentKind
      }));
      await client.query(
        `INSERT INTO save_world_player_contracts
          (account_id, save_id, occurrence_id, club_id, years_remaining, monthly_salary_cents, assignment_kind)
         SELECT $1, $2, occurrence_id, club_id, years_remaining, monthly_salary_cents, assignment_kind
         FROM jsonb_to_recordset($3::jsonb) AS x(occurrence_id text, club_id text, years_remaining smallint, monthly_salary_cents bigint, assignment_kind text)
         ON CONFLICT (account_id, save_id, occurrence_id) DO NOTHING`,
        [job.account_id, job.save_id, JSON.stringify(contracts)]
      );
      await this.advance(client, job, "other_contracts", null);
    });
    return "continue";
  }

  private async createOtherContracts(job: Job, batchSize: number): Promise<"continue"> {
    await this.inTransaction(async (client) => {
      const players = await client.query<{ occurrence_id: string; club_id: string; salary: unknown }>(
        `SELECT p.id AS occurrence_id, p.club_id, p.financial_data->>'salario_mensal' AS salary
         FROM catalog_players p
         WHERE p.source_sha256 = $1 AND p.club_id IS NOT NULL AND p.club_id <> $2
           AND NOT p.is_free AND ($3::text IS NULL OR p.id > $3)
         ORDER BY p.id LIMIT $4`, [job.source_sha256, job.selected_club_id, job.cursor_id, batchSize]
      );
      if (players.rows.length === 0) { await this.advance(client, job, job.initialization_version >= 2 ? "prepare_schedule" : "verify", null); return; }
      const contracts = players.rows.map((player) => ({
        occurrence_id: player.occurrence_id, club_id: player.club_id,
        years_remaining: drawOtherClubContractYears(job.random_seed.toString("hex"), player.club_id, player.occurrence_id),
        monthly_salary_cents: moneyCents(player.salary, "player salary"), assignment_kind: "other-club-draw"
      }));
      await client.query(
        `INSERT INTO save_world_player_contracts
          (account_id, save_id, occurrence_id, club_id, years_remaining, monthly_salary_cents, assignment_kind)
         SELECT $1, $2, occurrence_id, club_id, years_remaining, monthly_salary_cents, assignment_kind
         FROM jsonb_to_recordset($3::jsonb) AS x(occurrence_id text, club_id text, years_remaining smallint, monthly_salary_cents bigint, assignment_kind text)
         ON CONFLICT (account_id, save_id, occurrence_id) DO NOTHING`,
        [job.account_id, job.save_id, JSON.stringify(contracts)]
      );
      await this.advance(client, job, "other_contracts", players.rows.at(-1)!.occurrence_id);
    });
    return "continue";
  }

  private async verifyWorld(job: Job): Promise<"continue"> {
    await this.inTransaction(async (client) => {
      if (job.initialization_version >= 2) await verifyAlignment(client, jobContext(job));
      if (job.world_model === 2) {
        const integrity = await client.query<{
          prepared_players: string; catalog_players: string; prepared_clubs: string; catalog_clubs: string;
          prepared_divisions: string; catalog_divisions: string; calendar_states: string;
          base_player_rows: string; copied_player_rows: string; copied_contract_rows: string; copied_club_rows: string;
          template_editions: string; saved_editions: string; template_matches: string; saved_matches: string;
          world_status: string | null; world_date: string | null; world_seed: Buffer | null; save_seed: Buffer | null;
          world_base_version: number | null; rules_version: number | null;
        }>(
          `SELECT
             (SELECT player_count::text FROM catalog_world_base_versions WHERE source_sha256=$1 AND projection_version=$4) prepared_players,
             (SELECT count(*)::text FROM catalog_players WHERE source_sha256=$1) catalog_players,
             (SELECT club_count::text FROM catalog_world_base_versions WHERE source_sha256=$1 AND projection_version=$4) prepared_clubs,
             (SELECT count(*)::text FROM catalog_clubs WHERE source_sha256=$1) catalog_clubs,
             (SELECT division_count::text FROM catalog_world_base_versions WHERE source_sha256=$1 AND projection_version=$4) prepared_divisions,
             (SELECT count(*)::text FROM catalog_divisions WHERE source_sha256=$1) catalog_divisions,
             (SELECT count(*)::text FROM save_world_division_states WHERE account_id=$2 AND save_id=$3 AND world_date=$5) calendar_states,
             (SELECT count(*)::text FROM catalog_world_player_base WHERE source_sha256=$1 AND projection_version=$4) base_player_rows,
             (SELECT count(*)::text FROM save_world_players WHERE account_id=$2 AND save_id=$3) copied_player_rows,
             (SELECT count(*)::text FROM save_world_player_contracts WHERE account_id=$2 AND save_id=$3) copied_contract_rows,
             (SELECT count(*)::text FROM save_world_clubs WHERE account_id=$2 AND save_id=$3) copied_club_rows,
             (SELECT count(*)::text FROM catalog_world_edition_templates WHERE source_sha256=$1 AND projection_version=$4 AND world_date=$5) template_editions,
             (SELECT count(*)::text FROM save_world_editions WHERE account_id=$2 AND save_id=$3) saved_editions,
             (SELECT count(*)::text FROM catalog_world_match_templates WHERE source_sha256=$1 AND projection_version=$4 AND world_date=$5) template_matches,
             (SELECT count(*)::text FROM save_world_matches WHERE account_id=$2 AND save_id=$3) saved_matches,
             w.status AS world_status,w.world_date::text,w.random_seed AS world_seed,s.random_seed AS save_seed,
             w.world_base_version,w.rules_version
           FROM save_worlds w JOIN saves s ON s.account_id=w.account_id AND s.id=w.save_id
           WHERE w.account_id=$2 AND w.save_id=$3 AND w.storage_model='catalog_base_v2'`,
          [job.source_sha256, job.account_id, job.save_id, job.world_base_version, job.world_date]
        );
        const prepared = integrity.rows[0];
        if (!prepared || prepared.world_status !== "building" || prepared.world_date !== job.world_date ||
            prepared.world_base_version !== job.world_base_version || prepared.rules_version !== job.rules_version ||
            !prepared.world_seed?.equals(prepared.save_seed ?? Buffer.alloc(0)) ||
            prepared.prepared_players !== prepared.catalog_players || prepared.prepared_clubs !== prepared.catalog_clubs ||
            prepared.prepared_divisions !== prepared.catalog_divisions || prepared.base_player_rows !== prepared.catalog_players ||
            prepared.calendar_states !== prepared.catalog_divisions || prepared.copied_player_rows !== "0" ||
            prepared.copied_contract_rows !== "0" || prepared.copied_club_rows !== "0" ||
            prepared.template_editions !== prepared.saved_editions || prepared.template_matches !== prepared.saved_matches) {
          throw new DefinitiveWorldInitializationError("WORLD_BASE_INTEGRITY_CHECK_FAILED", "A base, calendário, semente ou projeção da carreira não corresponde à versão publicada.");
        }
        const roster = await client.query<{ occurrence_id: string }>(
          `SELECT occurrence_id FROM catalog_world_player_base
           WHERE source_sha256=$1 AND projection_version=$2 AND original_club_id=$3 ORDER BY occurrence_id`,
          [job.source_sha256, job.world_base_version, job.selected_club_id]
        );
        const assignments = assignChosenClubContracts(job.random_seed.toString("hex"), job.selected_club_id, roster.rows.map((row) => row.occurrence_id));
        const oneYears = assignments.filter((entry) => entry.yearsRemaining === 1).length;
        const twoYears = assignments.filter((entry) => entry.yearsRemaining === 2).length;
        if (oneYears + twoYears !== roster.rowCount ||
            (roster.rowCount % 2 === 0 ? oneYears !== twoYears : Math.abs(oneYears - twoYears) !== 1)) {
          throw new DefinitiveWorldInitializationError("CHOSEN_CLUB_CONTRACT_SPLIT_INVALID", "A divisão determinística dos contratos do clube escolhido é inconsistente.");
        }
        const overrides = await client.query<{ invalid: string }>(
          `SELECT count(*)::text AS invalid FROM save_world_player_overrides o
           LEFT JOIN catalog_world_player_base p ON p.source_sha256=$1 AND p.projection_version=$4 AND p.occurrence_id=o.occurrence_id
           LEFT JOIN catalog_clubs c ON c.source_sha256=$1 AND c.id=o.club_id
           WHERE o.account_id=$2 AND o.save_id=$3 AND (p.occurrence_id IS NULL OR (o.club_override_present AND o.club_id IS NOT NULL AND c.id IS NULL))`,
          [job.source_sha256, job.account_id, job.save_id, job.world_base_version]
        );
        if (overrides.rows[0]?.invalid !== "0") {
          throw new DefinitiveWorldInitializationError("WORLD_OVERRIDE_REFERENCE_INVALID", "Uma alteração da carreira aponta para ocorrência ou clube inexistente.");
        }
        await this.advance(client, job, "publish", null);
        return;
      }
      const counts = await client.query<{ clubs: string; players: string; linked: string; contracts: string; free_with_contracts: string }>(
        `SELECT
          (SELECT count(*) FROM catalog_clubs WHERE source_sha256 = $1) AS clubs,
          (SELECT count(*) FROM catalog_players WHERE source_sha256 = $1) AS players,
          (SELECT count(*) FROM catalog_players WHERE source_sha256 = $1 AND NOT is_free) AS linked,
          (SELECT count(*) FROM save_world_player_contracts WHERE account_id = $2 AND save_id = $3) AS contracts,
          (SELECT count(*) FROM save_world_players p JOIN catalog_players c ON c.source_sha256 = p.source_sha256 AND c.id = p.occurrence_id
            LEFT JOIN save_world_player_contracts k ON k.account_id = p.account_id AND k.save_id = p.save_id AND k.occurrence_id = p.occurrence_id
            WHERE p.account_id = $2 AND p.save_id = $3 AND c.is_free AND k.occurrence_id IS NOT NULL) AS free_with_contracts`,
        [job.source_sha256, job.account_id, job.save_id]
      );
      const snapshot = counts.rows[0]!;
      const stored = await client.query<{ clubs: string; players: string }>(
        `SELECT (SELECT count(*) FROM save_world_clubs WHERE account_id = $1 AND save_id = $2) AS clubs,
          (SELECT count(*) FROM save_world_players WHERE account_id = $1 AND save_id = $2) AS players`, [job.account_id, job.save_id]
      );
      if (snapshot.clubs !== stored.rows[0]?.clubs || snapshot.players !== stored.rows[0]?.players || snapshot.linked !== snapshot.contracts || snapshot.free_with_contracts !== "0") {
        throw new DefinitiveWorldInitializationError("WORLD_INTEGRITY_CHECK_FAILED", "As contagens do mundo não correspondem ao catálogo ou aos contratos.");
      }
      const selected = await client.query<{ one: string; two: string }>(
        `SELECT count(*) FILTER (WHERE years_remaining = 1) AS one, count(*) FILTER (WHERE years_remaining = 2) AS two
         FROM save_world_player_contracts WHERE account_id = $1 AND save_id = $2 AND club_id = $3`, [job.account_id, job.save_id, job.selected_club_id]
      );
      const selectedRoster = await client.query<{ total: string }>(
        "SELECT count(*) AS total FROM catalog_players WHERE source_sha256 = $1 AND club_id = $2 AND NOT is_free",
        [job.source_sha256, job.selected_club_id]
      );
      const oneYears = Number(selected.rows[0]!.one);
      const twoYears = Number(selected.rows[0]!.two);
      const total = Number(selectedRoster.rows[0]!.total);
      if (oneYears + twoYears !== total || (total % 2 === 0 ? oneYears !== total / 2 || twoYears !== total / 2 : Math.abs(oneYears - twoYears) !== 1)) {
        throw new DefinitiveWorldInitializationError("CHOSEN_CLUB_CONTRACT_SPLIT_INVALID", "A divisão de contratos do clube escolhido é inconsistente.");
      }
      await this.advance(client, job, "publish", null);
    });
    return "continue";
  }

  private async publishWorld(job: Job): Promise<"publish"> {
    const world = await this.pool.query<{ world_date: string }>("SELECT world_date::text FROM save_worlds WHERE account_id = $1 AND save_id = $2 AND status = 'building'", [job.account_id, job.save_id]);
    const worldDate = world.rows[0]?.world_date;
    if (!worldDate) {
      await this.settleTerminal(job);
      return "publish";
    }
    const save = await this.pool.query<{ revision: string; lifecycle_state: string }>("SELECT revision::text, lifecycle_state FROM saves WHERE account_id = $1 AND id = $2", [job.account_id, job.save_id]);
    if (save.rows[0]?.lifecycle_state !== "initializing") { await this.settleTerminal(job); return "publish"; }
    const context: SaveContext = { accountId: job.account_id, saveId: job.save_id };
    // Assigned by the application service in the worker; a stored transition hook is installed by setReadyTransition.
    await this.transitions.ready(context, BigInt(save.rows[0].revision), worldDate,
      (transaction) => transaction.initialization.publishReady(context, job.lease_owner));
    return "publish";
  }

  private async failJob(job: Job, failureCode: string): Promise<void> {
    const save = await this.pool.query<{ revision: string; lifecycle_state: string }>("SELECT revision::text, lifecycle_state FROM saves WHERE account_id = $1 AND id = $2", [job.account_id, job.save_id]);
    if (save.rows[0]?.lifecycle_state !== "initializing") { await this.settleTerminal(job); return; }
    await this.transitions.failed({ accountId: job.account_id, saveId: job.save_id }, BigInt(save.rows[0].revision), failureCode,
      (transaction) => transaction.initialization.recordFailure(jobContext(job), failureCode, job.lease_owner));
  }

  private async advance(client: PoolClient, job: Job, stage: Stage, cursorId: string | null): Promise<void> {
    const result = await client.query(
      `UPDATE save_world_initializations SET stage = $3, cursor_id = $4, status = 'pending',
        lease_owner = NULL, lease_expires_at = NULL, failure_code = NULL, updated_at = clock_timestamp()
       WHERE account_id = $1 AND save_id = $2 AND lease_owner = $5 AND status = 'running' AND lease_expires_at > clock_timestamp()`,
      [job.account_id, job.save_id, stage, cursorId, job.lease_owner]
    );
    if (result.rowCount !== 1) throw new Error("O lease de inicializacao mudou antes de confirmar a etapa.");
  }

  private async releaseForRetry(job: Job): Promise<void> {
    await this.pool.query(
      `UPDATE save_world_initializations SET status = 'pending', lease_owner = NULL, lease_expires_at = NULL,
        updated_at = clock_timestamp() WHERE account_id = $1 AND save_id = $2 AND lease_owner = $3 AND status = 'running'`, [job.account_id, job.save_id, job.lease_owner]
    );
  }

  private async settleTerminal(job: Job): Promise<void> {
    const state = await this.pool.query<{ lifecycle_state: string | null }>("SELECT lifecycle_state FROM saves WHERE account_id = $1 AND id = $2", [job.account_id, job.save_id]);
    const lifecycle = state.rows[0]?.lifecycle_state;
    await this.pool.query(
      `UPDATE save_world_initializations SET status = $3, stage = CASE WHEN $3 = 'completed' THEN 'done' ELSE stage END,
        lease_owner = NULL, lease_expires_at = NULL, updated_at = clock_timestamp()
       WHERE account_id = $1 AND save_id = $2`, [job.account_id, job.save_id, lifecycle === "ready" ? "completed" : "cancelled"]
    );
    await this.pool.query(
      "UPDATE event_outbox SET dispatched_at = COALESCE(dispatched_at, clock_timestamp()) WHERE save_id = $1 AND dispatched_at IS NULL", [job.save_id]
    );
  }

  private async inTransaction<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try { await client.query("BEGIN"); const result = await operation(client); await client.query("COMMIT"); return result; }
    catch (error) { await client.query("ROLLBACK"); throw error; }
    finally { client.release(); }
  }
}

function jobContext(job: Job): SaveContext { return { accountId: job.account_id, saveId: job.save_id }; }

function moneyCents(value: unknown, label: string): string {
  if (typeof value !== "string" && typeof value !== "number") {
    throw new DefinitiveWorldInitializationError("REQUIRED_MONEY_MISSING", `Falta ${label} no catálogo.`);
  }
  const text = String(value);
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(text) || text.startsWith("-")) {
    throw new DefinitiveWorldInitializationError("REQUIRED_MONEY_INVALID", `O valor de ${label} não pode ser representado em centavos.`);
  }
  const [whole, fraction = ""] = text.split(".");
  return (BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, "0"))).toString();
}
