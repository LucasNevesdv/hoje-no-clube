import { SaveLifecycleConflictError } from "../../../application/errors.js";
import type { SaveContext, SaveLifecycleRecord, NewSaveLifecycleRecord } from "../../../domain/model.js";
import type { SaveLifecycleStore } from "../../../application/ports.js";
import type { PostgresQueryExecutor } from "../postgres-transaction.js";

interface SaveLifecycleRow {
  save_schema_version: number;
  account_id: string;
  id: string;
  manager_name: string;
  catalog_version_sha256: string;
  world_base_version: number;
  rules_version: number;
  club_id: string;
  club_name: string;
  club_cash_cents: string | null;
  lifecycle_state: SaveLifecycleRecord["state"];
  revision: string;
  world_date: string | null;
  initialization_completed_at: Date | null;
  last_persisted_at: Date;
  failure_code: string | null;
  deleted_at: Date | null;
  slot_number: number | null;
  initialization_stage: string | null;
  created_at: Date;
}

export class PostgresSaveLifecycleStore implements SaveLifecycleStore {
  constructor(private readonly executor: PostgresQueryExecutor) {}

  async insert(record: NewSaveLifecycleRecord): Promise<void> {
    await this.executor.query(
      `INSERT INTO saves
        (id, account_id, revision, name, manager_name, catalog_version_sha256, club_id, world_date,
         world_base_version, rules_version, random_seed, world_model, lifecycle_state, last_persisted_at)
       VALUES ($1, $2, 1, $3, $3, $4, $5, $6, $7, $8, $9, $10, 'initializing', clock_timestamp())`,
      [record.saveId, record.accountId, record.managerName, record.catalogVersion, record.clubId,
        record.worldDate, record.worldBaseVersion, record.rulesVersion, record.randomSeed, record.worldModel]
    );
  }

  async find(context: SaveContext, includeDeleted = false): Promise<SaveLifecycleRecord | null> {
    return this.findOne(context, includeDeleted, false);
  }

  async findForCareer(context: SaveContext): Promise<SaveLifecycleRecord | null> {
    return this.findOne(context, false, true);
  }

  private async findOne(context: SaveContext, includeDeleted: boolean, includeClubCash: boolean): Promise<SaveLifecycleRecord | null> {
    const result = await this.executor.query<SaveLifecycleRow>(
      `${this.selectColumns(includeClubCash)}
       WHERE s.account_id = $1 AND s.id = $2 AND s.lifecycle_state IS NOT NULL
         AND ($3::boolean OR s.lifecycle_state <> 'deleted')`,
      [context.accountId, context.saveId, includeDeleted]
    );
    return result.rows[0] ? toRecord(result.rows[0]) : null;
  }

  async list(accountId: string): Promise<SaveLifecycleRecord[]> {
    const result = await this.executor.query<SaveLifecycleRow>(
      `${this.selectColumns()}
       WHERE s.account_id = $1 AND s.lifecycle_state IS NOT NULL AND s.lifecycle_state <> 'deleted'
       ORDER BY s.created_at DESC, s.id`,
      [accountId]
    );
    return result.rows.map(toRecord);
  }

  async rename(context: SaveContext, managerName: string, revision: bigint): Promise<void> {
    const result = await this.executor.query(
      `UPDATE saves SET name = $3, manager_name = $3, last_persisted_at = clock_timestamp(), updated_at = clock_timestamp()
       WHERE account_id = $1 AND id = $2 AND revision = $4
         AND lifecycle_state IS NOT NULL AND lifecycle_state <> 'deleted'`,
      [context.accountId, context.saveId, managerName, revision.toString()]
    );
    this.requireUpdated(result.rowCount);
  }

  async markReady(context: SaveContext, worldDate: string, revision: bigint): Promise<void> {
    const result = await this.executor.query(
      `UPDATE saves
       SET lifecycle_state = 'ready', world_date = $3,
           initialization_completed_at = clock_timestamp(), failure_code = NULL,
           last_persisted_at = clock_timestamp(), updated_at = clock_timestamp()
       WHERE account_id = $1 AND id = $2 AND revision = $4 AND lifecycle_state = 'initializing'`,
      [context.accountId, context.saveId, worldDate, revision.toString()]
    );
    this.requireUpdated(result.rowCount);
  }

  async markFailed(context: SaveContext, failureCode: string, revision: bigint): Promise<void> {
    const result = await this.executor.query(
      `UPDATE saves
       SET lifecycle_state = 'failed', failure_code = $3,
           initialization_completed_at = NULL, last_persisted_at = clock_timestamp(),
           updated_at = clock_timestamp()
       WHERE account_id = $1 AND id = $2 AND revision = $4 AND lifecycle_state = 'initializing'`,
      [context.accountId, context.saveId, failureCode, revision.toString()]
    );
    this.requireUpdated(result.rowCount);
  }

  async retry(context: SaveContext, revision: bigint): Promise<void> {
    const result = await this.executor.query(
      `UPDATE saves
       SET lifecycle_state = 'initializing', failure_code = NULL,
           initialization_completed_at = NULL, last_persisted_at = clock_timestamp(),
           updated_at = clock_timestamp()
       WHERE account_id = $1 AND id = $2 AND revision = $3 AND lifecycle_state = 'failed'`,
      [context.accountId, context.saveId, revision.toString()]
    );
    this.requireUpdated(result.rowCount);
  }

  async markDeleted(context: SaveContext, revision: bigint): Promise<void> {
    const result = await this.executor.query(
      `UPDATE saves
       SET lifecycle_state = 'deleted', deleted_at = clock_timestamp(),
           last_persisted_at = clock_timestamp(), updated_at = clock_timestamp()
       WHERE account_id = $1 AND id = $2 AND revision = $3 AND lifecycle_state <> 'deleted'`,
      [context.accountId, context.saveId, revision.toString()]
    );
    this.requireUpdated(result.rowCount);
    await this.executor.query("DELETE FROM save_calendar_publications WHERE account_id=$1 AND save_id=$2",
      [context.accountId, context.saveId]);
  }

  private selectColumns(includeClubCash = false): string {
    return `SELECT s.save_schema_version, s.account_id, s.id, COALESCE(s.manager_name, s.name) AS manager_name, s.catalog_version_sha256,
       COALESCE(s.current_club_id,s.club_id) AS club_id,
       c.name AS club_name, ${includeClubCash ? `CASE WHEN EXISTS(SELECT 1 FROM save_world_advance_jobs world_job
         WHERE world_job.account_id=s.account_id AND world_job.save_id=s.id AND world_job.processing_date IS NOT NULL
           AND world_job.status IN ('accepted','running','recoverable','diagnostic')) THEN NULL::text
         WHEN finance_opening.club_id IS NOT NULL
         THEN (finance_opening.opening_balance_cents::numeric + COALESCE(finance_cash.cash_delta, 0)
           +COALESCE(ai_cash.cash_delta,0)-COALESCE(ai_late.amount_cents,0))::text
         WHEN s.world_model = 2
         THEN CASE WHEN club_override.field_overrides ? 'balanceCents' THEN club_override.field_overrides->>'balanceCents' ELSE base_club.balance_cents::text END
         ELSE world_club.balance_cents::text END` : "NULL::text"} AS club_cash_cents,
       s.world_base_version, s.rules_version,
       s.lifecycle_state, s.revision, s.world_date::text AS world_date,
       s.initialization_completed_at, s.last_persisted_at, s.failure_code,
       s.deleted_at, slots.slot_number, jobs.stage AS initialization_stage, s.created_at
     FROM saves s
     JOIN catalog_clubs c ON c.source_sha256 = s.catalog_version_sha256 AND c.id = COALESCE(s.current_club_id,s.club_id)
     ${includeClubCash ? "LEFT JOIN save_world_clubs world_club ON world_club.account_id = s.account_id AND world_club.save_id = s.id AND world_club.club_id = COALESCE(s.current_club_id,s.club_id) AND s.lifecycle_state = 'ready'" : ""}
     ${includeClubCash ? "LEFT JOIN catalog_world_club_base base_club ON base_club.source_sha256 = s.catalog_version_sha256 AND base_club.projection_version = s.world_base_version AND base_club.club_id = COALESCE(s.current_club_id,s.club_id) AND s.lifecycle_state = 'ready'" : ""}
     ${includeClubCash ? "LEFT JOIN save_world_club_overrides club_override ON club_override.account_id = s.account_id AND club_override.save_id = s.id AND club_override.club_id = COALESCE(s.current_club_id,s.club_id) AND s.lifecycle_state = 'ready'" : ""}
     ${includeClubCash ? "LEFT JOIN save_finance_openings finance_opening ON finance_opening.account_id = s.account_id AND finance_opening.save_id = s.id AND finance_opening.club_id = COALESCE(s.current_club_id,s.club_id) AND s.lifecycle_state = 'ready'" : ""}
     ${includeClubCash ? "LEFT JOIN LATERAL (SELECT COALESCE(SUM(entry.amount_cents), 0) AS cash_delta FROM save_finance_entries entry WHERE entry.account_id = s.account_id AND entry.save_id = s.id AND entry.club_id = COALESCE(s.current_club_id,s.club_id) AND entry.account_code = 'cash') finance_cash ON true" : ""}
     ${includeClubCash ? "LEFT JOIN LATERAL (SELECT SUM(p.cash_delta_cents)::numeric AS cash_delta FROM save_finance_ai_daily_postings p WHERE p.account_id=s.account_id AND p.save_id=s.id AND p.club_id=COALESCE(s.current_club_id,s.club_id)) ai_cash ON true" : ""}
     ${includeClubCash ? "LEFT JOIN LATERAL (SELECT SUM(l.amount_cents)::numeric AS amount_cents FROM save_finance_ai_late_settlements l WHERE l.account_id=s.account_id AND l.save_id=s.id AND l.club_id=COALESCE(s.current_club_id,s.club_id)) ai_late ON true" : ""}
     LEFT JOIN account_save_slots slots ON slots.account_id = s.account_id AND slots.save_id = s.id
     LEFT JOIN save_world_initializations jobs ON jobs.account_id = s.account_id AND jobs.save_id = s.id`;
  }

  private requireUpdated(rowCount: number | null): void {
    if (rowCount !== 1) {
      throw new SaveLifecycleConflictError();
    }
  }
}

function toRecord(row: SaveLifecycleRow): SaveLifecycleRecord {
  return {
    saveSchemaVersion: row.save_schema_version,
    accountId: row.account_id,
    saveId: row.id,
    managerName: row.manager_name,
    catalogVersion: row.catalog_version_sha256,
    worldBaseVersion: row.world_base_version,
    rulesVersion: row.rules_version,
    clubId: row.club_id,
    clubName: row.club_name,
    clubCashCents: row.club_cash_cents,
    state: row.lifecycle_state,
    revision: BigInt(row.revision),
    worldDate: row.world_date,
    initializationCompletedAt: row.initialization_completed_at,
    lastPersistedAt: row.last_persisted_at,
    failureCode: row.failure_code,
    deletedAt: row.deleted_at,
    slotNumber: row.slot_number,
    initializationStage: row.initialization_stage,
    createdAt: row.created_at
  };
}
