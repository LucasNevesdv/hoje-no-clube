import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { diagnoseSnapshot, loadSaveSnapshot, upgradeRecoveryCopy, type RecoverySnapshot, type SnapshotRow } from "../../domain/recovery-snapshot.js";

const worldTables = ["save_world_initializations","save_worlds","save_world_division_states","save_world_clubs","save_world_players","save_world_player_contracts","save_world_player_overrides","save_world_player_contract_overrides","save_world_club_overrides","save_world_editions","save_world_matches","save_world_standings","save_tactics","save_tactics_choices","save_finance_openings","save_finance_transactions","save_finance_entries","save_finance_obligations","save_finance_ai_payroll_groups","save_finance_ai_payroll_details","save_finance_ai_revenue_groups","save_finance_ai_revenue_details","save_finance_obligation_alerts","save_finance_salary_terms","save_finance_salary_cuts","save_finance_recurring_progress","save_finance_recurring_schedule_progress","save_contract_expiry_alerts","command_receipts","events","event_outbox"] as const;
const catalogTables = ["catalog_import_versions","catalog_root_data","catalog_countries","catalog_divisions","catalog_clubs","catalog_stadiums","catalog_coaches","catalog_players","catalog_player_positions","identity_occurrence_assignments","catalog_alignment_editions"] as const;

export class PostgresSaveRecovery {
  constructor(private readonly pool: Pool) {}

  async diagnose(saveId: string) {
    return this.transaction(async client=>this.report(await this.read(client,saveId)));
  }

  async copy(saveId: string, destination: string) {
    if (!destination.trim() || destination.length>200) throw new Error("Informe um destino de 1 a 200 caracteres.");
    return this.transaction(async client=>{
      const original = await this.read(client,saveId);
      const snapshot = upgradeRecoveryCopy(original);
      const report = this.report(snapshot);
      if (report.usable) loadSaveSnapshot(snapshot);
      const id = randomUUID();
      await client.query(`INSERT INTO save_recovery_copies(id,destination,source_save_id,source_account_id,source_revision,source_format_version,catalog_version,status,diagnostics,snapshot)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`, [id,destination,saveId,original.save.account_id,String(original.save.revision),original.sourceFormatVersion,original.save.catalog_version_sha256,report.usable?"usable":"diagnostic",JSON.stringify(report.diagnostics),JSON.stringify(snapshot)]);
      return {...report,id,destination};
    });
  }

  async loadCopy(destination: string): Promise<RecoverySnapshot> {
    const result = await this.pool.query<{status:string;snapshot:RecoverySnapshot}>("SELECT status,snapshot FROM save_recovery_copies WHERE destination=$1",[destination]);
    const row = result.rows[0];
    if (!row) throw new Error("Cópia de recuperação não encontrada.");
    if (row.status!=="usable") throw new Error("A cópia é somente diagnóstico e não pode ser carregada.");
    return loadSaveSnapshot(row.snapshot);
  }

  private report(snapshot: RecoverySnapshot) {
    let diagnostics: string[];
    try { diagnostics=diagnoseSnapshot(snapshot); } catch { diagnostics=["SNAPSHOT_STRUCTURE_INVALID: estrutura não reconhecida; original preservado."]; }
    return {database:snapshot.database,saveId:snapshot.save.id,owner:snapshot.save.account_id,revision:snapshot.save.revision,
      catalogVersion:snapshot.save.catalog_version_sha256,sourceFormatVersion:snapshot.sourceFormatVersion,formatVersion:snapshot.formatVersion,
      transformations:snapshot.transformations,job:snapshot.tables.save_world_initializations?.[0] ?? null,usable:diagnostics.length===0,diagnostics};
  }

  private async read(client: PoolClient,saveId: string): Promise<RecoverySnapshot> {
    await client.query("SELECT id FROM saves WHERE id=$1 FOR SHARE",[saveId]);
    const pending = await client.query<{ active: boolean }>(`SELECT EXISTS(SELECT 1 FROM save_world_advance_jobs
      WHERE save_id=$1 AND status IN ('accepted','running','recoverable','diagnostic')) AS active`,[saveId]);
    if (pending.rows[0]?.active) throw new Error("Aguarde a conclusão ou retomada do calendário antes de criar uma cópia de recuperação.");
    const result = await client.query<{row:SnapshotRow;database:string}>(`SELECT to_jsonb(s)||jsonb_build_object('revision',s.revision::text) AS row,current_database() AS database FROM saves s WHERE id=$1`,[saveId]);
    const source=result.rows[0];if(!source)throw new Error("Save não encontrado neste banco.");
    const tables: Record<string,SnapshotRow[]>={};
    for (const table of worldTables) {
      const override=table==="save_world_clubs"?"||jsonb_build_object('balance_cents',t.balance_cents::text)":table==="save_finance_openings"?"||jsonb_build_object('opening_balance_cents',t.opening_balance_cents::text)":table==="save_finance_transactions"?"||jsonb_build_object('amount_cents',t.amount_cents::text)":table==="save_finance_entries"?"||jsonb_build_object('amount_cents',t.amount_cents::text)":table==="save_finance_obligations"?"||jsonb_build_object('amount_cents',t.amount_cents::text)":table==="save_finance_ai_payroll_groups"||table==="save_finance_ai_revenue_groups"?"||jsonb_build_object('expected_amount_cents',t.expected_amount_cents::text)":table==="save_finance_ai_payroll_details"||table==="save_finance_ai_revenue_details"?"||jsonb_build_object('amount_cents',t.amount_cents::text)":table==="save_finance_obligation_alerts"?"||jsonb_build_object('due_cents',t.due_cents::text,'cash_cents',t.cash_cents::text,'shortfall_cents',t.shortfall_cents::text)":table==="save_world_player_contracts"||table==="save_world_player_contract_overrides"||table==="save_finance_salary_terms"?"||jsonb_build_object('monthly_salary_cents',t.monthly_salary_cents::text)":table==="events"?"||jsonb_build_object('aggregate_revision',t.aggregate_revision::text)":table==="command_receipts"?"||jsonb_build_object('expected_revision',t.expected_revision::text)":"";
      const rowJson=table==="save_finance_ai_payroll_groups"||table==="save_finance_ai_revenue_groups"?"(to_jsonb(t)-'created_xid')":"to_jsonb(t)";
      const rows=await client.query<{row:SnapshotRow}>(`SELECT ${rowJson}${override} AS row FROM ${table} t WHERE account_id=$1 AND save_id=$2`,[source.row.account_id,saveId]);tables[table]=rows.rows.map(row=>row.row);
    }
    const world = tables.save_worlds?.[0];
    let sharedWorldBase: RecoverySnapshot["sharedWorldBase"];
    if (world?.storage_model === "catalog_base_v2") {
      const reference = await client.query<Record<string, unknown>>(
        `SELECT b.source_sha256,b.projection_version,b.rules_version,b.player_count,b.club_count,b.division_count,
           b.calendar_row_count,b.edition_count,b.match_count,b.prepared_bytes::text,b.preparation_ms,
           (SELECT count(*) FROM catalog_world_player_base p WHERE p.source_sha256=b.source_sha256 AND p.projection_version=b.projection_version) AS actual_player_count,
           (SELECT count(*) FROM catalog_world_club_base c WHERE c.source_sha256=b.source_sha256 AND c.projection_version=b.projection_version) AS actual_club_count,
           (SELECT count(*) FROM catalog_world_calendar_templates d WHERE d.source_sha256=b.source_sha256 AND d.projection_version=b.projection_version) AS actual_calendar_row_count,
           EXISTS(SELECT 1 FROM catalog_clubs c WHERE c.source_sha256=b.source_sha256 AND c.id=$3) AS selected_club_exists,
           (SELECT count(*) FROM save_world_player_overrides o LEFT JOIN catalog_world_player_base p
             ON p.source_sha256=b.source_sha256 AND p.projection_version=b.projection_version AND p.occurrence_id=o.occurrence_id
             WHERE o.account_id=$1 AND o.save_id=$2 AND p.occurrence_id IS NULL) AS invalid_player_overrides,
           (SELECT count(*) FROM save_world_player_contract_overrides o LEFT JOIN catalog_world_player_base p
             ON p.source_sha256=b.source_sha256 AND p.projection_version=b.projection_version AND p.occurrence_id=o.occurrence_id
             LEFT JOIN save_world_player_overrides po ON po.account_id=o.account_id AND po.save_id=o.save_id AND po.occurrence_id=o.occurrence_id
             WHERE o.account_id=$1 AND o.save_id=$2 AND (p.occurrence_id IS NULL OR
               (o.state='released' AND (CASE WHEN COALESCE(po.club_override_present,false) THEN po.club_id ELSE p.original_club_id END IS NOT NULL)) OR
               (o.state='active' AND CASE WHEN COALESCE(po.club_override_present,false) THEN po.club_id ELSE p.original_club_id END IS DISTINCT FROM o.club_id))
           ) AS invalid_contract_overrides,
           (SELECT count(*) FROM save_world_club_overrides o LEFT JOIN catalog_world_club_base c
             ON c.source_sha256=b.source_sha256 AND c.projection_version=b.projection_version AND c.club_id=o.club_id
             WHERE o.account_id=$1 AND o.save_id=$2 AND c.club_id IS NULL) AS invalid_club_overrides
         FROM catalog_world_base_versions b
         WHERE b.source_sha256=$4 AND b.projection_version=$5 AND b.rules_version=$6`,
        [source.row.account_id,saveId,source.row.club_id,source.row.catalog_version_sha256,world.world_base_version,world.rules_version]
      );
      const row=reference.rows[0];
      if(row) sharedWorldBase={
        sourceSha256:String(row.source_sha256),projectionVersion:Number(row.projection_version),rulesVersion:Number(row.rules_version),
        playerCount:Number(row.player_count),clubCount:Number(row.club_count),divisionCount:Number(row.division_count),
        calendarRowCount:Number(row.calendar_row_count),editionCount:Number(row.edition_count),matchCount:Number(row.match_count),
        preparedBytes:String(row.prepared_bytes),preparationMs:Number(row.preparation_ms),
        actualPlayerCount:Number(row.actual_player_count),actualClubCount:Number(row.actual_club_count),
        actualCalendarRowCount:Number(row.actual_calendar_row_count),selectedClubExists:Boolean(row.selected_club_exists),
        invalidPlayerOverrides:Number(row.invalid_player_overrides),invalidContractOverrides:Number(row.invalid_contract_overrides),
        invalidClubOverrides:Number(row.invalid_club_overrides)
      };
      if (sharedWorldBase) {
        const referenced = await client.query<{ club_id: string }>(
          `SELECT DISTINCT catalog.id AS club_id
             FROM catalog_clubs catalog
             JOIN (
               SELECT club_id FROM save_world_clubs WHERE account_id=$1 AND save_id=$2
               UNION SELECT club_id FROM save_world_club_overrides WHERE account_id=$1 AND save_id=$2
               UNION SELECT club_id FROM save_world_player_overrides
                      WHERE account_id=$1 AND save_id=$2 AND club_override_present
               UNION SELECT club_id FROM save_world_player_contract_overrides
                      WHERE account_id=$1 AND save_id=$2 AND state='active'
               UNION SELECT club_id FROM save_finance_openings WHERE account_id=$1 AND save_id=$2
               UNION SELECT cursor_club_id FROM save_finance_recurring_progress
                      WHERE account_id=$1 AND save_id=$2 AND cursor_club_id IS NOT NULL
               UNION SELECT cursor_club_id FROM save_finance_recurring_schedule_progress
                      WHERE account_id=$1 AND save_id=$2 AND cursor_club_id IS NOT NULL
               UNION SELECT payload->>'cursor' FROM events
                      WHERE account_id=$1 AND save_id=$2 AND event_type='finance.recurring-batch-recorded'
                        AND payload->>'cursor' IS NOT NULL
               UNION SELECT club_id FROM save_finance_salary_terms WHERE account_id=$1 AND save_id=$2
               UNION SELECT club_id FROM save_finance_entries WHERE account_id=$1 AND save_id=$2
               UNION SELECT counterparty_club_id FROM save_finance_entries
                      WHERE account_id=$1 AND save_id=$2 AND counterparty_club_id IS NOT NULL
               UNION SELECT $4::text
             ) referenced ON referenced.club_id=catalog.id
            WHERE catalog.source_sha256=$3`,
          [source.row.account_id, saveId, source.row.catalog_version_sha256, source.row.club_id]
        );
        sharedWorldBase.referencedCatalogClubIds = referenced.rows.map(entry => entry.club_id);
      }
    }
    const selectedCatalogTables=world?.storage_model === "catalog_base_v2"
      ? ["catalog_import_versions"] as const
      : catalogTables;
    for (const table of selectedCatalogTables) {
      const rows=await client.query<{row:SnapshotRow}>(`SELECT to_jsonb(t) AS row FROM ${table} t WHERE source_sha256=$1`,[source.row.catalog_version_sha256]);tables[table]=rows.rows.map(row=>row.row);
    }
    if(world?.storage_model === "catalog_base_v2") {
      const versions=await client.query<{row:SnapshotRow}>(`SELECT to_jsonb(t) AS row FROM catalog_world_base_versions t WHERE source_sha256=$1 AND projection_version=$2`,[source.row.catalog_version_sha256,world.world_base_version]);
      tables.catalog_world_base_versions=versions.rows.map(row=>row.row);
    }
    return {database:source.database,formatVersion:Number(source.row.save_schema_version),sourceFormatVersion:Number(source.row.save_schema_version),transformations:[],save:source.row,tables,...(sharedWorldBase?{sharedWorldBase}:{})};
  }

  private async transaction<T>(operation:(client:PoolClient)=>Promise<T>):Promise<T>{
    const client=await this.pool.connect();
    try{await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ");const value=await operation(client);await client.query("COMMIT");return value;}
    catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
  }
}
