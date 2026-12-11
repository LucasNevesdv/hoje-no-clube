import { randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { diagnoseSnapshot, loadSaveSnapshot, upgradeRecoveryCopy, type RecoverySnapshot, type SnapshotRow } from "../../domain/recovery-snapshot.js";

const worldTables = ["save_world_initializations","save_worlds","save_world_division_states","save_world_clubs","save_world_players","save_world_player_contracts","save_world_editions","save_world_matches","save_world_standings","command_receipts","events"] as const;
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
    const result = await client.query<{row:SnapshotRow;database:string}>(`SELECT to_jsonb(s)||jsonb_build_object('revision',s.revision::text) AS row,current_database() AS database FROM saves s WHERE id=$1`,[saveId]);
    const source=result.rows[0];if(!source)throw new Error("Save não encontrado neste banco.");
    const tables: Record<string,SnapshotRow[]>={};
    for (const table of worldTables) {
      const override=table==="save_world_clubs"?"||jsonb_build_object('balance_cents',t.balance_cents::text)":table==="save_world_player_contracts"?"||jsonb_build_object('monthly_salary_cents',t.monthly_salary_cents::text)":table==="events"?"||jsonb_build_object('aggregate_revision',t.aggregate_revision::text)":table==="command_receipts"?"||jsonb_build_object('expected_revision',t.expected_revision::text)":"";
      const rows=await client.query<{row:SnapshotRow}>(`SELECT to_jsonb(t)${override} AS row FROM ${table} t WHERE account_id=$1 AND save_id=$2`,[source.row.account_id,saveId]);tables[table]=rows.rows.map(row=>row.row);
    }
    for (const table of catalogTables) {
      const rows=await client.query<{row:SnapshotRow}>(`SELECT to_jsonb(t) AS row FROM ${table} t WHERE source_sha256=$1`,[source.row.catalog_version_sha256]);tables[table]=rows.rows.map(row=>row.row);
    }
    return {database:source.database,formatVersion:Number(source.row.save_schema_version),sourceFormatVersion:Number(source.row.save_schema_version),transformations:[],save:source.row,tables};
  }

  private async transaction<T>(operation:(client:PoolClient)=>Promise<T>):Promise<T>{
    const client=await this.pool.connect();
    try{await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ");const value=await operation(client);await client.query("COMMIT");return value;}
    catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
  }
}
