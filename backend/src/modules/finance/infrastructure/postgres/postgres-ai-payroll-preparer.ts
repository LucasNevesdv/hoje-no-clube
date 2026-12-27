import type { Pool } from 'pg';
import type { SaveContext } from '../../../save-context/domain/model.js';
import { resolveCareerOrigin } from '../../../tactics/domain/contract-dates.js';
import type { PayloadHasher, IdGenerator } from '../../../save-context/application/ports.js';
import { generateRecurringInputs, groupAiPayrollInputs } from '../../application/recurring-inputs.js';
import { PostgresFinanceStore } from './postgres-finance-store.js';
import type { RecurringClub } from '../../application/recurring-inputs.js';

interface Candidate { account_id: string; id: string }
interface Preparation {
  input_epoch: string; control_epoch: string; cursor_club_id: string | null;
  completed: boolean; posted: boolean;
}

/** Disposable salary projection. Each transaction commits complete groups for at most 128 clubs. */
export class PostgresAiPayrollPreparer {
  private readonly failedUntil = new Map<string, number>();
  constructor(private readonly pool: Pool, private readonly ids: IdGenerator,
    private readonly hasher: PayloadHasher) {}

  async runStep(saveId?: string): Promise<{ claimed: boolean; saveId?: string; groups?: number }> {
    const candidates = await this.pool.query<Candidate>(
      `SELECT s.account_id,s.id FROM saves s
         LEFT JOIN save_finance_ai_payroll_preparations p ON p.account_id=s.account_id
           AND p.save_id=s.id AND p.competence=date_trunc('month',s.world_date)::date
        WHERE s.lifecycle_state='ready' AND s.world_date IS NOT NULL
          AND ($1::uuid IS NULL OR s.id=$1)
          AND s.world_date < (date_trunc('month',s.world_date)+interval '1 month - 1 day')::date
          AND NOT COALESCE(p.posted,false)
          AND (p.save_id IS NULL OR NOT p.completed OR
            p.input_epoch<>s.salary_input_epoch OR p.control_epoch<>s.control_epoch)
          AND NOT EXISTS (SELECT 1 FROM save_world_advance_jobs j
            WHERE j.account_id=s.account_id AND j.save_id=s.id
              AND j.status IN ('accepted','running','recoverable','diagnostic'))
        ORDER BY s.world_date,s.id LIMIT 20`, [saveId ?? null]);
    for (const row of candidates.rows) {
      if ((this.failedUntil.get(row.id) ?? 0) > Date.now()) continue;
      try {
        const result = await this.prepareOne({ accountId: row.account_id, saveId: row.id });
        this.failedUntil.delete(row.id);
        if (result.claimed) return { ...result, saveId: row.id };
      } catch (error) {
        this.failedUntil.set(row.id, Date.now() + 30_000);
        console.error(`Preparação de folha da carreira ${row.id} adiada:`,
          error instanceof Error ? error.message : 'erro desconhecido');
      }
    }
    return { claimed: false };
  }

  private async prepareOne(context: SaveContext): Promise<{ claimed: boolean; groups?: number }> {
    const tx = await this.pool.connect();
    try {
      await tx.query('BEGIN');
      const locked = await tx.query<{ world_date: string; salary_input_epoch: string; control_epoch: string }>(
        `SELECT world_date::text,salary_input_epoch::text,control_epoch::text FROM saves
          WHERE account_id=$1 AND id=$2 AND lifecycle_state='ready' FOR UPDATE SKIP LOCKED`,
        [context.accountId,context.saveId]);
      const state = locked.rows[0];
      if (!state) { await tx.query('ROLLBACK'); return { claimed: false }; }
      const active = await tx.query(`SELECT 1 FROM save_world_advance_jobs
        WHERE account_id=$1 AND save_id=$2 AND status IN ('accepted','running','recoverable','diagnostic') LIMIT 1`,
      [context.accountId,context.saveId]);
      if (active.rowCount) { await tx.query('ROLLBACK'); return { claimed: false }; }
      const competence = `${state.world_date.slice(0,7)}-01`;
      const finance = new PostgresFinanceStore(tx);
      const career = await finance.getCareer(context);
      if (!career || career.state !== 'ready') { await tx.query('ROLLBACK'); return { claimed: false }; }
      const originRows = await tx.query<Record<string, unknown>>(
        `SELECT event_id,event_type,effective_game_date::text,payload,aggregate_revision::text
           FROM events WHERE account_id=$1 AND save_id=$2
             AND event_type IN ('save.initialization-requested','save.initialization-completed')
           ORDER BY aggregate_revision,event_index`, [context.accountId,context.saveId]);
      const receiptRows = await tx.query<Record<string, unknown>>(
        `SELECT command_id,command_type,expected_revision::text,result FROM command_receipts
           WHERE account_id=$1 AND save_id=$2
             AND command_type IN ('save.create','save.initialization-completed')
           ORDER BY expected_revision,recorded_at`, [context.accountId,context.saveId]);
      const origin = resolveCareerOrigin(context.saveId,originRows.rows,receiptRows.rows);
      if (!origin || competence < `${origin.date.slice(0,7)}-01`) {
        await tx.query('ROLLBACK'); return { claimed: false };
      }
      let preparation: Preparation | undefined = (await tx.query<Preparation>(
        `SELECT input_epoch::text,control_epoch::text,cursor_club_id,completed,posted
           FROM save_finance_ai_payroll_preparations
          WHERE account_id=$1 AND save_id=$2 AND competence=$3::date FOR UPDATE`,
        [context.accountId,context.saveId,competence])).rows[0];
      if (preparation?.posted) { await tx.query('ROLLBACK'); return { claimed: false }; }
      if (preparation && (preparation.input_epoch !== state.salary_input_epoch ||
          preparation.control_epoch !== state.control_epoch)) {
        await tx.query('SELECT reset_pending_ai_payroll($1,$2,$3::date)',
          [context.accountId,context.saveId,competence]);
        preparation = undefined;
      }
      if (preparation?.completed) { await tx.query('ROLLBACK'); return { claimed: false }; }
      if (!preparation) await tx.query(
        `INSERT INTO save_finance_ai_payroll_preparations
          (account_id,save_id,competence,input_epoch,control_epoch)
         VALUES($1,$2,$3::date,$4::bigint,$5::bigint)`,
        [context.accountId,context.saveId,competence,state.salary_input_epoch,state.control_epoch]);
      const clubs = await tx.query<RecurringClub & Record<string,unknown>>(
        `SELECT id,name,financial_data FROM catalog_clubs WHERE source_sha256=$1
           AND ($2::text IS NULL OR id COLLATE "C">$2 COLLATE "C")
           ORDER BY id COLLATE "C" LIMIT 128`, [career.catalogVersion,preparation?.cursor_club_id ?? null]);
      const contracts = clubs.rows.length ? await finance.loadRecurringContracts(context,career,origin,
        clubs.rows,competence.slice(0,7),competence.slice(0,7)) :
        { origin: origin.date, clubs: clubs.rows, terms: [] };
      const generated = generateRecurringInputs(contracts,competence.slice(0,7),'due',this.hasher);
      const materialized = await finance.findRecurringObligationsByOrigins(context,
        generated.filter(input => input.clubId !== career.selectedClubId));
      if (materialized.length) throw new Error('FINANCE_AI_PREPARATION_LEGACY_PARTIAL_ORIGINS');
      const grouped = groupAiPayrollInputs(generated,career.selectedClubId,competence,this.hasher);
      if (grouped.inputs.some(input => input.clubId !== career.selectedClubId &&
          (input.sourceType === 'salary.player' || input.sourceType === 'salary.staff')))
        throw new Error('FINANCE_AI_PREPARATION_PARTIAL_GROUP');
      const groupRows = grouped.groups.map(group => ({ obligationId: this.ids.next(),
        clubId: group.input.clubId, category: group.input.category,
        dueDate: group.input.dueDate, memberCount: group.members.length,
        amountCents: group.input.amountCents }));
      if (groupRows.length) {
        const inserted = await tx.query(
          `INSERT INTO save_finance_ai_payroll_groups(account_id,save_id,group_obligation_id,
             source_sha256,club_id,category,competence,due_date,expected_count,expected_amount_cents,
             details_mode,posting_state,prepared_input_epoch)
           SELECT $1,$2,r."obligationId"::uuid,$3,r."clubId",r.category,$4::date,
             r."dueDate"::date,r."memberCount",r."amountCents"::bigint,
             'aggregate','pending',$5::bigint
             FROM jsonb_to_recordset($6::jsonb) AS r("obligationId" text,"clubId" text,
               category text,"dueDate" text,"memberCount" integer,"amountCents" text)`,
          [context.accountId,context.saveId,career.catalogVersion,competence,
            state.salary_input_epoch,JSON.stringify(groupRows)]);
        if (inserted.rowCount !== groupRows.length) throw new Error('FINANCE_AI_PREPARATION_GROUP_COUNT');
      }
      const completed = clubs.rows.length < 128;
      const cursor = completed ? null : clubs.rows.at(-1)!.id;
      await tx.query(`UPDATE save_finance_ai_payroll_preparations SET
          cursor_club_id=$4,completed=$5,prepared_group_count=prepared_group_count+$6,
          prepared_detail_count=prepared_detail_count+$7
         WHERE account_id=$1 AND save_id=$2 AND competence=$3::date`,
        [context.accountId,context.saveId,competence,cursor,completed,groupRows.length,0]);
      await tx.query('COMMIT');
      return { claimed: true, groups: grouped.groups.length };
    } catch (error) {
      await tx.query('ROLLBACK').catch(() => undefined);
      throw error;
    } finally { tx.release(); }
  }
}
