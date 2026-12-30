import { createHash, randomUUID } from "node:crypto";
import type { Pool, PoolClient } from "pg";
import { diagnoseSnapshot, hasInvalidInitialRecoveryContractDates, loadSaveSnapshot, recoveryCareerOriginDate,
  upgradeRecoveryCopy, type RecoverySnapshot, type SnapshotRow } from "../../domain/recovery-snapshot.js";
import { calendarRecoveryTables } from "../../domain/recovery-calendar.js";
import { playerConsequenceRecoveryTables } from "../../domain/recovery-player-consequences.js";
import { calendarCanonical } from "../../../competition-catalog/domain/calendar/revision-delta.js";
import { hasInvalidExplicitContractDates } from "../../../tactics/domain/contract-dates.js";
import { object } from "../../../tactics/domain/lineup.js";

const worldTables = ["save_world_initializations","save_worlds","save_controlled_club_history","save_world_division_states","save_world_clubs","save_world_players","save_world_player_contracts","save_world_player_overrides","save_world_player_contract_overrides","save_world_club_overrides","save_world_editions","save_world_matches","save_world_standings","save_tactics","save_tactics_choices","save_finance_openings","save_finance_transactions","save_finance_entries","save_finance_obligations","save_finance_ai_payroll_groups","save_finance_ai_payroll_details","save_finance_ai_revenue_groups","save_finance_ai_revenue_details","save_finance_ai_daily_postings","save_finance_ai_late_settlements","save_finance_ai_journal_entries","save_finance_obligation_alerts","save_finance_salary_terms","save_finance_salary_cuts","save_finance_recurring_progress","save_finance_recurring_schedule_progress","save_contract_expiry_alerts","command_receipts","events","event_outbox",...calendarRecoveryTables] as const;
const catalogTables = ["catalog_import_versions","catalog_root_data","catalog_countries","catalog_divisions","catalog_clubs","catalog_stadiums","catalog_coaches","catalog_players","catalog_player_positions","identity_occurrence_assignments","catalog_alignment_editions"] as const;
const chunkBytes = 4 * 1024 * 1024;
// A full official QA snapshot_v1 measured 360,226,111 UTF-8 bytes. The 512 MiB
// ceiling leaves 49% headroom while bounding copy/load memory before allocation.
const maxSnapshotBytes = 512 * 1024 * 1024;
const sha256 = (value: Buffer) => createHash("sha256").update(value).digest("hex");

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
      const serialized = JSON.stringify(snapshot);
      const serializedBytes=Buffer.byteLength(serialized,"utf8");
      if (serializedBytes > maxSnapshotBytes)
        throw new Error(`RECOVERY_SNAPSHOT_SIZE_LIMIT_EXCEEDED:${serializedBytes}`);
      const encoded = Buffer.from(serialized, "utf8");
      if (encoded.length <= chunkBytes) {
        await client.query(`INSERT INTO save_recovery_copies(id,destination,source_save_id,source_account_id,source_revision,source_format_version,catalog_version,status,diagnostics,snapshot,snapshot_format_version,inline_snapshot_sha256)
          VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,3,$11)`, [id,destination,saveId,original.save.account_id,String(original.save.revision),original.sourceFormatVersion,original.save.catalog_version_sha256,report.usable?"usable":"diagnostic",JSON.stringify(report.diagnostics),encoded.toString("utf8"),sha256(Buffer.from(calendarCanonical(snapshot)))]);
      } else {
        const count = Math.ceil(encoded.length / chunkBytes);
        await client.query(`INSERT INTO save_recovery_copies(id,destination,source_save_id,source_account_id,source_revision,source_format_version,catalog_version,status,diagnostics,snapshot,storage_mode,chunk_count,total_bytes,payload_sha256,snapshot_format_version)
          VALUES($1,$2,$3,$4,$5,$6,$7,'diagnostic',$8,NULL,'chunked',$9,$10,$11,3)`,
          [id,destination,saveId,original.save.account_id,String(original.save.revision),original.sourceFormatVersion,
            original.save.catalog_version_sha256,JSON.stringify(report.diagnostics),count,encoded.length,sha256(encoded)]);
        for (let ordinal=0;ordinal<count;ordinal++) {
          const part=encoded.subarray(ordinal*chunkBytes,Math.min((ordinal+1)*chunkBytes,encoded.length));
          await client.query(`INSERT INTO save_recovery_copy_chunks(copy_id,ordinal,bytes_len,sha256,payload)
            VALUES($1,$2,$3,$4,$5::jsonb)`,[id,ordinal,part.length,sha256(part),JSON.stringify({base64:part.toString("base64")})]);
        }
        const written=await client.query<{count:string;bytes:string}>(`SELECT count(*)::text count,
          COALESCE(sum(bytes_len),0)::text bytes FROM save_recovery_copy_chunks WHERE copy_id=$1`,[id]);
        if (Number(written.rows[0]?.count)!==count || written.rows[0]?.bytes!==String(encoded.length))
          throw new Error("RECOVERY_CHUNK_WRITE_INCOMPLETE");
        await client.query("UPDATE save_recovery_copies SET status=$2 WHERE id=$1",[id,report.usable?"usable":"diagnostic"]);
      }
      return {...report,id,destination};
    });
  }

  async loadCopy(destination: string): Promise<RecoverySnapshot> {
    return this.transaction(async client=>{
      const result = await client.query<{id:string;status:string;snapshot:RecoverySnapshot|null;
        storage_mode:string;chunk_count:number|null;total_bytes:string|null;payload_sha256:string|null;
        snapshot_format_version:number|null;inline_snapshot_sha256:string|null}>(
        "SELECT id,status,snapshot,storage_mode,chunk_count,total_bytes::text,payload_sha256,snapshot_format_version,inline_snapshot_sha256 FROM save_recovery_copies WHERE destination=$1",[destination]);
      const row = result.rows[0];
      if (!row) throw new Error("Cópia de recuperação não encontrada.");
      if (row.status!=="usable") throw new Error("A cópia é somente diagnóstico e não pode ser carregada.");
      const verifyFormat = (snapshot: RecoverySnapshot) => {
        if (row.snapshot_format_version === null ? snapshot.formatVersion >= 3 : snapshot.formatVersion !== row.snapshot_format_version) {
          throw new Error("RECOVERY_SNAPSHOT_FORMAT_MISMATCH");
        }
      };
      if (row.storage_mode==="inline" && row.snapshot) {
        verifyFormat(row.snapshot);
        if (row.snapshot_format_version === 3 && sha256(Buffer.from(calendarCanonical(row.snapshot))) !== row.inline_snapshot_sha256) {
          throw new Error("RECOVERY_INLINE_SNAPSHOT_HASH_MISMATCH");
        }
        const snapshot=loadSaveSnapshot(row.snapshot);
        await this.ensurePreparedBaseAvailable(client,snapshot);
        return snapshot;
      }
      if (row.storage_mode!=="chunked" || row.snapshot!==null || !Number.isSafeInteger(row.chunk_count) ||
          !row.chunk_count || !row.total_bytes || !/^[0-9a-f]{64}$/.test(row.payload_sha256??""))
        throw new Error("RECOVERY_MANIFEST_INVALID");
      if (!/^\d+$/.test(row.total_bytes) || BigInt(row.total_bytes)>BigInt(maxSnapshotBytes) ||
          row.chunk_count>Math.ceil(maxSnapshotBytes/chunkBytes)) throw new Error("RECOVERY_SNAPSHOT_SIZE_LIMIT_EXCEEDED");
      const count=await client.query<{count:string}>(
        "SELECT count(*)::text count FROM save_recovery_copy_chunks WHERE copy_id=$1",[row.id]);
      if (Number(count.rows[0]?.count)!==row.chunk_count) throw new Error("RECOVERY_CHUNK_COUNT_MISMATCH");
      const parts:Buffer[]=[];
      const total=createHash("sha256");
      let totalBytes=0n;
      for(let ordinal=0;ordinal<row.chunk_count;ordinal++) {
        const result=await client.query<{ordinal:number;bytes_len:number;sha256:string;payload:{base64?:unknown}}>(
          "SELECT ordinal,bytes_len,sha256,payload FROM save_recovery_copy_chunks WHERE copy_id=$1 AND ordinal=$2",[row.id,ordinal]);
        const part=result.rows[0];
        if (!part) throw new Error("RECOVERY_CHUNK_SEQUENCE_MISMATCH");
        const base64=part.payload?.base64;
        if(part.ordinal!==ordinal || !Number.isSafeInteger(part.bytes_len) || part.bytes_len<1 ||
           part.bytes_len>chunkBytes || typeof base64!=="string" ||
           base64.length>Math.ceil(chunkBytes/3)*4 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64))
          throw new Error("RECOVERY_CHUNK_INVALID");
        const bytes=Buffer.from(base64,"base64");
        if(bytes.length!==part.bytes_len || bytes.toString("base64")!==base64 || sha256(bytes)!==part.sha256)
          throw new Error("RECOVERY_CHUNK_HASH_MISMATCH");
        total.update(bytes);totalBytes+=BigInt(bytes.length);
        if(totalBytes>BigInt(maxSnapshotBytes)) throw new Error("RECOVERY_SNAPSHOT_SIZE_LIMIT_EXCEEDED");
        parts.push(bytes);
      }
      if(totalBytes!==BigInt(row.total_bytes) || total.digest("hex")!==row.payload_sha256)
        throw new Error("RECOVERY_MANIFEST_HASH_MISMATCH");
      let snapshot:RecoverySnapshot;
      try { snapshot=JSON.parse(Buffer.concat(parts).toString("utf8")) as RecoverySnapshot; }
      catch { throw new Error("RECOVERY_SNAPSHOT_JSON_INVALID"); }
      verifyFormat(snapshot);
      const loaded=loadSaveSnapshot(snapshot);
      await this.ensurePreparedBaseAvailable(client,loaded);
      return loaded;
    });
  }

  private async ensurePreparedBaseAvailable(client:PoolClient,snapshot:RecoverySnapshot):Promise<void> {
    if (snapshot.tables.save_worlds?.[0]?.storage_model!=="catalog_base_v2") return;
    const base=snapshot.sharedWorldBase;
    if (!base) throw new Error("RECOVERY_PREPARED_BASE_UNAVAILABLE");
    const result=await client.query<{present:boolean}>(`SELECT EXISTS (
      SELECT 1 FROM catalog_import_versions i JOIN catalog_world_base_versions b
        ON b.source_sha256=i.source_sha256
       WHERE i.source_sha256=$1 AND b.projection_version=$2 AND b.rules_version=$3
         AND (SELECT count(*) FROM catalog_world_player_base p
              WHERE p.source_sha256=b.source_sha256 AND p.projection_version=b.projection_version)=$4
         AND (SELECT count(*) FROM catalog_world_club_base c
              WHERE c.source_sha256=b.source_sha256 AND c.projection_version=b.projection_version)=$5
         AND (SELECT count(*) FROM catalog_world_calendar_templates d
              WHERE d.source_sha256=b.source_sha256 AND d.projection_version=b.projection_version)=$6
    ) AS present`,[base.sourceSha256,base.projectionVersion,base.rulesVersion,
      base.playerCount,base.clubCount,base.calendarRowCount]);
    if (!result.rows[0]?.present) throw new Error("RECOVERY_PREPARED_BASE_UNAVAILABLE");
    // Prepared saves link to the immutable catalog. Use the overrides in the
    // copy, even when the source save has since changed or been deleted.
    if (await this.countInvalidCatalogContractDates(client, base, snapshot.save, snapshot.tables) > 0) {
      throw new Error("CONTRACT_DATES_INVALID");
    }
    if (await this.countInvalidPlayerConsequences(client, base, snapshot.tables) > 0) throw new Error("PLAYER_CONSEQUENCE_CATALOG_REFERENCE_INVALID");
  }

  private async countInvalidPlayerConsequences(client: PoolClient, base: NonNullable<RecoverySnapshot["sharedWorldBase"]>, tables: RecoverySnapshot["tables"]): Promise<number> {
    const health = tables.save_player_health ?? [], discipline = tables.save_player_discipline ?? [];
    if (!health.length && !discipline.length) return 0;
    const result = await client.query<{ invalid: number }>(`WITH identities AS MATERIALIZED (
      SELECT occurrence_id,person_id::text FROM catalog_world_player_base WHERE source_sha256=$1 AND projection_version=$2)
      SELECT ((SELECT count(*) FROM jsonb_array_elements($3::jsonb) h WHERE NOT EXISTS(SELECT 1 FROM identities p WHERE p.person_id=h->>'person_id'))+
       (SELECT count(*) FROM jsonb_array_elements($4::jsonb) d WHERE NOT EXISTS(SELECT 1 FROM identities p WHERE p.occurrence_id=d->>'occurrence_id')))::integer AS invalid`,
    [base.sourceSha256, base.projectionVersion, JSON.stringify(health), JSON.stringify(discipline)]);
    return result.rows[0]!.invalid;
  }

  private async countInvalidCatalogContractDates(client: PoolClient,
    base: NonNullable<RecoverySnapshot["sharedWorldBase"]>, save: SnapshotRow, tables: RecoverySnapshot["tables"]): Promise<number> {
    const { rows } = await client.query<{ occurrence_id: string; original_club_id: string | null; startsOn: unknown; endsOn: unknown }>(
      `SELECT p.occurrence_id,p.original_club_id,c.contract_data->'startsOn' AS "startsOn",c.contract_data->'endsOn' AS "endsOn"
       FROM catalog_world_player_base p JOIN catalog_players c ON c.source_sha256=p.source_sha256 AND c.id=p.occurrence_id
       WHERE p.source_sha256=$1 AND p.projection_version=$2
         AND (c.contract_data->>'startsOn' IS NOT NULL OR c.contract_data->>'endsOn' IS NOT NULL)`,
      [base.sourceSha256, base.projectionVersion]);
    if (!rows.length) return 0;
    const originDate = recoveryCareerOriginDate(save, tables);
    const overrides = new Map((tables.save_world_player_overrides ?? []).map(row => [row.occurrence_id, row]));
    let invalid = 0;
    for (const row of rows) {
      const override = overrides.get(row.occurrence_id);
      const currentClub = override?.club_override_present === true ? override.club_id : row.original_club_id;
      const contractedFromCatalog = currentClub !== null && !Object.hasOwn(object(override?.state_overrides), "contractData");
      // Payroll resolves the original linked term before applying any dated cut.
      const invalidDates = row.original_club_id !== null ? hasInvalidInitialRecoveryContractDates(row, originDate) :
        contractedFromCatalog && hasInvalidExplicitContractDates(row);
      if (invalidDates) invalid++;
    }
    return invalid;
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
    for (const table of [...worldTables, ...playerConsequenceRecoveryTables]) {
      const override=table==="save_world_clubs"?"||jsonb_build_object('balance_cents',t.balance_cents::text)":table==="save_finance_openings"?"||jsonb_build_object('opening_balance_cents',t.opening_balance_cents::text)":table==="save_finance_transactions"?"||jsonb_build_object('amount_cents',t.amount_cents::text)":table==="save_finance_entries"?"||jsonb_build_object('amount_cents',t.amount_cents::text)":table==="save_finance_obligations"?"||jsonb_build_object('amount_cents',t.amount_cents::text)":table==="save_finance_ai_payroll_groups"?"||jsonb_build_object('expected_amount_cents',t.expected_amount_cents::text,'inserted_detail_amount_cents',t.inserted_detail_amount_cents::text)":table==="save_finance_ai_revenue_groups"?"||jsonb_build_object('expected_amount_cents',t.expected_amount_cents::text,'inserted_detail_amount_cents',t.inserted_detail_amount_cents::text)":table==="save_finance_ai_payroll_details"||table==="save_finance_ai_revenue_details"||table==="save_finance_ai_late_settlements"||table==="save_finance_ai_journal_entries"?"||jsonb_build_object('amount_cents',t.amount_cents::text)":table==="save_finance_ai_daily_postings"?"||jsonb_build_object('tv_cents',t.tv_cents::text,'sponsor_cents',t.sponsor_cents::text,'player_salary_cents',t.player_salary_cents::text,'staff_salary_cents',t.staff_salary_cents::text,'player_paid_override_cents',t.player_paid_override_cents::text,'staff_paid_override_cents',t.staff_paid_override_cents::text)":table==="save_finance_obligation_alerts"?"||jsonb_build_object('due_cents',t.due_cents::text,'cash_cents',t.cash_cents::text,'shortfall_cents',t.shortfall_cents::text)":table==="save_world_player_contracts"||table==="save_world_player_contract_overrides"||table==="save_finance_salary_terms"?"||jsonb_build_object('monthly_salary_cents',t.monthly_salary_cents::text)":table==="events"?"||jsonb_build_object('aggregate_revision',t.aggregate_revision::text)":table==="command_receipts"?"||jsonb_build_object('expected_revision',t.expected_revision::text)":"";
      const rowJson=table==="save_finance_ai_daily_postings" ? "(to_jsonb(t)-'paid_player_salary_cents'-'paid_staff_salary_cents'-'cash_delta_cents')" : table==="save_finance_ai_payroll_groups"||table==="save_finance_ai_revenue_groups"?"(to_jsonb(t)-'created_xid')":"to_jsonb(t)";
      // Pending payroll is a disposable projection. A recovery copy contains
      // only posted financial facts; preparation resumes from the restored save.
      const visibility=table==="save_finance_ai_payroll_groups"?" AND t.posting_state='posted'":
        table==="save_finance_ai_payroll_details"?` AND EXISTS (SELECT 1 FROM save_finance_ai_payroll_groups g
          WHERE g.account_id=t.account_id AND g.save_id=t.save_id
            AND g.group_obligation_id=t.group_obligation_id AND g.posting_state='posted')`:"";
      const consequenceOverride = table === "save_player_effect_batches" ? "||jsonb_build_object('applied_revision',t.applied_revision::text)" : "";
      const rows=await client.query<{row:SnapshotRow}>(`SELECT ${rowJson}${override}${consequenceOverride} AS row FROM ${table} t WHERE account_id=$1 AND save_id=$2${visibility}`,[source.row.account_id,saveId]);tables[table]=rows.rows.map(row=>row.row);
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
        sharedWorldBase.invalidPlayerConsequences = await this.countInvalidPlayerConsequences(client, sharedWorldBase, tables);
        sharedWorldBase.invalidCatalogContractDates = await this.countInvalidCatalogContractDates(client, sharedWorldBase, source.row, tables);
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
               UNION SELECT home_club_id FROM save_world_matches WHERE account_id=$1 AND save_id=$2
               UNION SELECT away_club_id FROM save_world_matches WHERE account_id=$1 AND save_id=$2
               UNION SELECT home_club_id FROM save_calendar_match_dates WHERE account_id=$1 AND save_id=$2
               UNION SELECT away_club_id FROM save_calendar_match_dates WHERE account_id=$1 AND save_id=$2
               -- Confirmed matches from an external sporting source have no row in the sparse date index.
               UNION SELECT participant.club_id FROM save_calendar_publications publication
                 CROSS JOIN LATERAL jsonb_array_elements(
                   CASE WHEN jsonb_typeof(publication.source->'fixtures')='array'
                        THEN publication.source->'fixtures' ELSE '[]'::jsonb END
                 ) AS fixtures(fixture)
                 CROSS JOIN LATERAL (VALUES (fixture->>'homeClubId'),(fixture->>'awayClubId')) AS participant(club_id)
                 WHERE publication.account_id=$1 AND publication.save_id=$2
               UNION SELECT $4::text
               UNION SELECT $5::text
             ) referenced ON referenced.club_id=catalog.id
            WHERE catalog.source_sha256=$3`,
          [source.row.account_id, saveId, source.row.catalog_version_sha256, source.row.club_id,
            source.row.current_club_id ?? source.row.club_id]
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
    return {database:source.database,formatVersion:3,sourceFormatVersion:Number(source.row.save_schema_version),transformations:[],save:source.row,tables,...(sharedWorldBase?{sharedWorldBase}:{})};
  }

  private async transaction<T>(operation:(client:PoolClient)=>Promise<T>):Promise<T>{
    const client=await this.pool.connect();
    try{await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ");const value=await operation(client);await client.query("COMMIT");return value;}
    catch(error){await client.query("ROLLBACK");throw error;}finally{client.release();}
  }
}
