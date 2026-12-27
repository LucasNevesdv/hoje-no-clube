import { loadRecurringContracts } from "./postgres-recurring-contracts.js";
import { nodePayloadHasher } from "../../../save-context/infrastructure/postgres/node-runtime-services.js";
import { financeBeneficiarySortKey } from "../../domain/obligations.js";
import { resolveCareerOrigin } from "../../../tactics/domain/contract-dates.js";
import type { RecurringClub } from "../../application/recurring-inputs.js";
import type { SaveContext } from "../../../save-context/domain/model.js";
import type { PostgresQueryExecutor } from "../../../save-context/infrastructure/postgres/postgres-transaction.js";
import type {
  FinanceCareer,
  FinanceNewEntry,
  FinanceNewTransaction,
  FinanceNewObligation,
  FinanceOpening,
  FinanceStore,
  FinanceStoredTransaction,
  FinanceObligationSettlement,
  FinanceBatchSettlement,
  FinanceBatchOverdue
} from "../../application/ports.js";
import type {
  FinanceAccountCode,
  FinanceMovement,
  FinanceTransactionType
} from "../../domain/ledger.js";
import type {
  FinanceDueWork,
  FinanceObligation,
  FinanceObligationAgenda,
  FinanceObligationAlert,
  FinanceObligationDirection,
  FinanceObligationState,
  FinanceObligationPerspective
} from "../../domain/obligations.js";

interface CareerRow {
  account_id: string;
  save_id: string;
  catalog_version: string;
  world_base_version: number;
  world_model: number;
  world_date: string;
  selected_club_id: string;
  initial_club_id: string;
  revision: string;
  state: string;
}

interface OpeningRow {
  opening_balance_cents: string;
  opening_source: string;
}

interface ReconciliationRow {
  opening_balance_cents: string;
  opening_source: string;
  opening_persisted: boolean;
  net_cash_movements_cents: string;
  infrastructure_debt_cents: string;
  operational_revenue_cents: string;
  operational_expense_cents: string;
  balance_cents: string;
  entries_total: string;
}

interface TransactionRow {
  transaction_id: string;
  transaction_type: FinanceTransactionType;
  game_date: string;
  amount_cents: string;
  currency: "BRL";
  source_type: string;
  source_id: string;
  origin_fingerprint: string;
  source_fingerprint: string;
  original_transaction_id: string | null;
  event_id: string;
}

interface EntryRow {
  entry_number: number;
  club_id: string;
  account_code: FinanceAccountCode;
  amount_cents: string;
  counterparty_club_id: string | null;
}

interface MovementJsonRow extends FinanceMovement {
  fingerprint?: string;
}

interface ObligationRow {
  obligation_id: string;
  account_id: string;
  save_id: string;
  club_id: string;
  direction: FinanceObligationDirection;
  perspective: FinanceObligationPerspective;
  payer_club_id: string | null;
  counterparty_type: "club" | "person" | "organization";
  counterparty_id: string | null;
  counterparty_name: string;
  beneficiary_id: string;
  beneficiary_name: string;
  beneficiary_sort_key?: string;
  category: string;
  source_type: string;
  source_id: string;
  origin_fingerprint: string;
  ai_payroll_member_count?: number | null;
  installment_number: number;
  amount_cents: string;
  currency: "BRL";
  due_date: string;
  state: FinanceObligationState;
  created_game_date: string;
  created_event_id: string;
  settled_game_date: string | null;
  settlement_transaction_id: string | null;
  settlement_event_id: string | null;
  settled_by_type: string | null;
  settled_by_id: string | null;
}

export class PostgresFinanceStore implements FinanceStore {
  constructor(private readonly executor: PostgresQueryExecutor) {}

  async readAiPayrollGroupKeys(context: SaveContext, competences: string[]): Promise<string[]> {
    if (!competences.length) return [];
    const rows = await this.executor.query<{ club_id: string; category: string; competence: string }>(
      `SELECT club_id,category,competence::text FROM save_finance_ai_payroll_groups
       WHERE account_id=$1 AND save_id=$2 AND competence=ANY($3::date[])
         AND posting_state='posted'
       UNION ALL
       SELECT p.club_id,v.category,p.competence::text
       FROM save_finance_ai_daily_postings p
       CROSS JOIN LATERAL (VALUES
         ('salario_jogadores'::text,p.player_salary_cents),
         ('salario_funcionarios'::text,p.staff_salary_cents)) v(category,cents)
       WHERE p.account_id=$1 AND p.save_id=$2 AND p.competence=ANY($3::date[])
         AND v.cents>0`,
      [context.accountId,context.saveId,competences]);
    return rows.rows.map(row => JSON.stringify([row.club_id,row.category,row.competence]));
  }

  async readAiRevenueGroupKeys(context: SaveContext, competences: string[]): Promise<string[]> {
    if (!competences.length) return [];
    const rows = await this.executor.query<{ club_id: string; competence: string; due_date: string }>(
      `SELECT club_id,competence::text,due_date::text FROM save_finance_ai_revenue_groups
       WHERE account_id=$1 AND save_id=$2 AND competence=ANY($3::date[])
       UNION ALL
       SELECT club_id,competence::text,due_date::text FROM save_finance_ai_daily_postings
       WHERE account_id=$1 AND save_id=$2 AND competence=ANY($3::date[])
         AND (tv_cents>0 OR sponsor_cents>0)`,
      [context.accountId,context.saveId,competences]);
    return rows.rows.map(row => JSON.stringify([row.club_id,row.competence,row.due_date]));
  }

  async findRecurringObligationsByOrigins(context: SaveContext,
    inputs: import("../../domain/obligations.js").CreateFinanceObligationInput[]) {
    if (!inputs.length) return [];
    const origins=inputs.map(({sourceType,sourceId,installmentNumber})=>({sourceType,sourceId,installmentNumber}));
    return (await this.executor.query<import("../../application/recurring-inputs.js").MaterializedRecurringInput>(
      `WITH requested AS (
         SELECT "sourceType","sourceId","installmentNumber"
           FROM jsonb_to_recordset($3::jsonb) AS r("sourceType" text,"sourceId" text,"installmentNumber" integer)
       )
       SELECT o.source_sha256 AS "sourceSha256",jsonb_build_object(
        'sourceType',o.source_type,'sourceId',o.source_id,'installmentNumber',o.installment_number,
        'clubId',o.club_id,'direction',o.direction,'counterpartyType',o.counterparty_type,
        'counterpartyId',o.counterparty_id,'counterpartyName',o.counterparty_name,
        'beneficiaryId',o.beneficiary_id,'beneficiaryName',o.beneficiary_name,'category',o.category,
        'amountCents',o.amount_cents::text,'currency',o.currency,'dueDate',o.due_date::text) AS input
       FROM requested JOIN save_finance_obligations o ON o.account_id=$1 AND o.save_id=$2
         AND o.source_type=requested."sourceType" AND o.source_id=requested."sourceId"
         AND o.installment_number=requested."installmentNumber"
       UNION ALL
       SELECT g.source_sha256 AS "sourceSha256",jsonb_build_object(
         'sourceType',d.source_type,'sourceId',d.source_id,'installmentNumber',d.installment_number,
         'clubId',d.club_id,'direction','payable','counterpartyType','person',
         'counterpartyId',NULL,'counterpartyName',d.beneficiary_name,
         'beneficiaryId',d.beneficiary_id,'beneficiaryName',d.beneficiary_name,'category',d.category,
         'amountCents',d.amount_cents::text,'currency','BRL','dueDate',d.due_date::text) AS input
       FROM requested JOIN save_finance_ai_payroll_details d ON d.account_id=$1 AND d.save_id=$2
         AND d.source_type=requested."sourceType" AND d.source_id=requested."sourceId"
         AND d.installment_number=requested."installmentNumber"
       JOIN save_finance_ai_payroll_groups g ON g.account_id=d.account_id AND g.save_id=d.save_id
         AND g.group_obligation_id=d.group_obligation_id AND g.posting_state='posted'
       UNION ALL
       SELECT g.source_sha256 AS "sourceSha256",jsonb_build_object(
         'sourceType',d.source_type,'sourceId',d.source_id,'installmentNumber',d.installment_number,
         'clubId',d.club_id,'direction','receivable','counterpartyType','organization',
         'counterpartyId',NULL,'counterpartyName',d.counterparty_name,
         'beneficiaryId',d.club_id,'beneficiaryName',c.name,'category',d.category,
         'amountCents',d.amount_cents::text,'currency','BRL','dueDate',d.due_date::text) AS input
       FROM requested JOIN save_finance_ai_revenue_details d ON d.account_id=$1 AND d.save_id=$2
         AND d.source_type=requested."sourceType" AND d.source_id=requested."sourceId"
         AND d.installment_number=requested."installmentNumber"
       JOIN save_finance_ai_revenue_groups g ON g.account_id=d.account_id AND g.save_id=d.save_id
         AND g.group_obligation_id=d.group_obligation_id
       JOIN catalog_clubs c ON c.source_sha256=g.source_sha256 AND c.id=d.club_id`,
      [context.accountId,context.saveId,JSON.stringify(origins)])).rows;
  }

  loadRecurringContracts(context: SaveContext, career: FinanceCareer,
    origin: NonNullable<ReturnType<typeof resolveCareerOrigin>>, clubs: RecurringClub[], first: string, last: string,
    includeSalaryTerms = true, reportStage?: (name: string, elapsedMs: number) => void) {
    return loadRecurringContracts(this.executor, context, career, origin, clubs, first, last,
      includeSalaryTerms, reportStage);
  }

  async readProjectionContracts(context: SaveContext, career: FinanceCareer, clubId: string, end: string) {
    const events = await this.executor.query<Record<string, unknown>>(
      `SELECT event_id,event_type,effective_game_date::text,payload,aggregate_revision::text FROM events
       WHERE account_id=$1 AND save_id=$2 AND event_type IN ('save.initialization-requested','save.initialization-completed')
       ORDER BY aggregate_revision,event_index`, [context.accountId,context.saveId]);
    const receipts = await this.executor.query<Record<string, unknown>>(
      `SELECT command_id,command_type,expected_revision::text,result FROM command_receipts
       WHERE account_id=$1 AND save_id=$2 AND command_type IN ('save.create','save.initialization-completed')
       ORDER BY expected_revision,recorded_at`, [context.accountId,context.saveId]);
    const origin = resolveCareerOrigin(context.saveId,events.rows,receipts.rows);
    if (!origin) throw new Error("FINANCE_RECURRING_CAREER_ORIGIN_MISSING");
    const clubs = await this.executor.query<RecurringClub & Record<string,unknown>>(
      `SELECT id,name,financial_data FROM catalog_clubs WHERE source_sha256=$1 AND id=$2`,[career.catalogVersion,clubId]);
    return this.loadRecurringContracts(context,career,origin,clubs.rows,origin.date.slice(0,7),end.slice(0,7));
  }

  async readOverviewData(context: SaveContext, clubId: string, gameDate: string, start: string,
    page: number, pageSize: number, full: boolean) {
    // Reuse the legacy/prepared opening resolver without materializing history or writing an opening.
    const opening = await this.readReconciliation(context, clubId, 1, 0);
    if (!opening) return null;
    const cashCte = `WITH cash AS (
      SELECT t.transaction_id AS id,t.game_date AS date,t.recorded_at,e.entry_number,e.amount_cents AS cents,
        t.original_transaction_id,original.game_date AS original_date,
        CASE WHEN t.transaction_type='movement_reversal' THEN 'Estorno'
          WHEN t.transaction_type='infrastructure_financing' THEN 'Financiamento'
          WHEN t.transaction_type='club_transfer' THEN 'Transferência'
          WHEN accounts.revenue<>0 THEN 'Receita'
          WHEN accounts.expense<>0 THEN 'Despesa' ELSE 'Outros' END AS classification,
        CASE WHEN original.transaction_type='infrastructure_financing' THEN 'Financiamento'
          WHEN original.transaction_type='club_transfer' THEN 'Transferência'
          WHEN accounts.revenue<>0 THEN 'Receita'
          WHEN accounts.expense<>0 THEN 'Despesa' ELSE 'Outros' END AS original_classification,
        COALESCE(o.category,original_obligation.category,'Outros') AS category,
        CASE WHEN o.source_type='salary.ai-payroll-group' THEN o.obligation_id
          WHEN original_obligation.source_type='salary.ai-payroll-group' THEN original_obligation.obligation_id
          ELSE NULL END AS group_obligation_id,
        CASE WHEN o.source_type='revenue.ai-catalog-group' THEN o.obligation_id
          WHEN original_obligation.source_type='revenue.ai-catalog-group' THEN original_obligation.obligation_id
          ELSE NULL END AS revenue_group_obligation_id,
        accounts.revenue,accounts.expense,
        CASE WHEN COALESCE(original.transaction_type,t.transaction_type)='infrastructure_financing' THEN e.amount_cents ELSE 0 END AS financing,
        (o.obligation_id IS NULL AND t.transaction_type IN ('obligation_receipt','obligation_payment')
          AND t.source_type IN ('ticket.revenue','match.prize','stadium.cost')) AS estimable
      FROM save_finance_entries e JOIN save_finance_transactions t USING(account_id,save_id,transaction_id)
      LEFT JOIN save_finance_transactions original ON original.account_id=t.account_id AND original.save_id=t.save_id
        AND original.transaction_id=t.original_transaction_id
      LEFT JOIN save_finance_obligations o ON o.account_id=t.account_id AND o.save_id=t.save_id
        AND o.settlement_transaction_id=t.transaction_id
      LEFT JOIN save_finance_obligations original_obligation ON original_obligation.account_id=t.account_id
        AND original_obligation.save_id=t.save_id AND original_obligation.settlement_transaction_id=original.transaction_id
      CROSS JOIN LATERAL (SELECT
        COALESCE(-sum(amount_cents) FILTER (WHERE account_code='operational_revenue'),0) AS revenue,
        COALESCE(sum(amount_cents) FILTER (WHERE account_code='operational_expense'),0) AS expense
        FROM save_finance_entries oe WHERE oe.account_id=e.account_id AND oe.save_id=e.save_id
          AND oe.transaction_id=e.transaction_id AND oe.club_id=e.club_id) accounts
      WHERE e.account_id=$1 AND e.save_id=$2 AND e.club_id=$3 AND e.account_code='cash' AND t.game_date<=$4
      UNION ALL
      SELECT p.event_id,p.posted_game_date,p.recorded_at,v.entry_number,v.cents,
        NULL::uuid,NULL::date,v.classification,NULL::text,v.category,
        NULL::uuid,NULL::uuid,v.revenue,v.expense,0::bigint,false
      FROM save_finance_ai_daily_postings p
      CROSS JOIN LATERAL (VALUES
        (1,p.tv_cents,'Receita'::text,'direitos_tv'::text,p.tv_cents,0::bigint),
        (2,p.sponsor_cents,'Receita'::text,'patrocinio'::text,p.sponsor_cents,0::bigint),
        (3,-p.paid_player_salary_cents,'Despesa'::text,'salario_jogadores'::text,
          0::bigint,p.paid_player_salary_cents),
        (4,-p.paid_staff_salary_cents,'Despesa'::text,'salario_funcionarios'::text,
          0::bigint,p.paid_staff_salary_cents)
      ) v(entry_number,cents,classification,category,revenue,expense)
      WHERE p.account_id=$1 AND p.save_id=$2 AND p.club_id=$3
        AND p.posted_game_date<=$4 AND v.cents<>0
      UNION ALL
      SELECT l.event_id,l.payment_date,l.recorded_at,
        CASE l.category WHEN 'salario_jogadores' THEN 5 ELSE 6 END,
        -l.amount_cents,NULL::uuid,NULL::date,'Despesa'::text,NULL::text,
        l.category,NULL::uuid,NULL::uuid,0::bigint,l.amount_cents,0::bigint,false
      FROM save_finance_ai_late_settlements l
      WHERE l.account_id=$1 AND l.save_id=$2 AND l.club_id=$3 AND l.payment_date<=$4
    )`;
    const params = [context.accountId, context.saveId, clubId, gameDate, start];
    const totals = await this.executor.query<{ cash: string; net: string; revenue: string; expense: string; total: number }>(cashCte + `
      SELECT COALESCE(sum(cents),0)::text AS cash,
        COALESCE(sum(cents) FILTER(WHERE date>=$5),0)::text AS net,
        COALESCE(sum(revenue) FILTER(WHERE date>=$5),0)::text AS revenue,
        COALESCE(sum(expense) FILTER(WHERE date>=$5),0)::text AS expense,
        count(*) FILTER(WHERE date>=$5)::int AS total FROM cash`, params);
    const entries = full ? (await this.executor.query<{
      id: string; date: string; recordedAt: string; cents: string; classification: string; category: string; originalTransactionId: string | null; originalDate: string | null; originalClassification: string | null; groupObligationId: string | null; revenueGroupObligationId: string | null;
    }>(cashCte + ` SELECT id::text||':'||entry_number::text AS id,date::text,recorded_at::text AS "recordedAt",
        cents::text,classification,category,group_obligation_id AS "groupObligationId",
        revenue_group_obligation_id AS "revenueGroupObligationId",
        original_transaction_id AS "originalTransactionId",
        original_date::text AS "originalDate",original_classification AS "originalClassification" FROM cash WHERE date>=$5
        ORDER BY date DESC,recorded_at DESC,id DESC,entry_number DESC LIMIT $6 OFFSET $7`,
      [...params, pageSize, (page - 1) * pageSize])).rows : [];
    const categoryTotals = full ? (await this.executor.query<{category:string;revenueCents:string;expenseCents:string;resultCents:string}>(cashCte + `
      SELECT category,sum(revenue)::text AS "revenueCents",sum(expense)::text AS "expenseCents",
        (sum(revenue)-sum(expense))::text AS "resultCents" FROM (
          SELECT category,revenue,expense FROM cash WHERE date>=$5 AND category<>'receitas_ia'
          UNION ALL
          SELECT d.category,
            CASE WHEN c.revenue>0 THEN d.amount_cents
              WHEN c.revenue<0 THEN -d.amount_cents ELSE 0 END AS revenue,
            0::bigint AS expense
          FROM cash c JOIN save_finance_ai_revenue_details d
            ON d.account_id=$1 AND d.save_id=$2
           AND d.group_obligation_id=c.revenue_group_obligation_id
          WHERE c.date>=$5 AND c.category='receitas_ia' AND c.revenue<>0
          UNION ALL
          SELECT 'receitas_ia',c.revenue,0::bigint AS expense
          FROM cash c JOIN save_finance_ai_revenue_groups g
            ON g.account_id=$1 AND g.save_id=$2
           AND g.group_obligation_id=c.revenue_group_obligation_id
          WHERE c.date>=$5 AND c.category='receitas_ia' AND c.revenue<>0
            AND g.details_mode='aggregate'
        ) split
        GROUP BY category ORDER BY category COLLATE "C"`,params)).rows : [];
    const movements = full ? (await this.executor.query<{nonOperationalCents:string;financingCents:string}>(cashCte + `
      SELECT COALESCE(sum(cents-revenue+expense),0)::text AS "nonOperationalCents",
        COALESCE(sum(financing),0)::text AS "financingCents" FROM cash WHERE date>=$5`,params)).rows[0]!
      : {nonOperationalCents:"0",financingCents:"0"};
    // Keep every materialized origin for this club. A legacy installment with
    // a different due month must be compared, never projected a second time.
    const identities = (await this.executor.query<import("../../domain/overview.js").CommitmentIdentity>(
      `SELECT source_type AS "sourceType",source_id AS "sourceId",installment_number AS "installmentNumber",
        amount_cents::text AS cents,due_date::text AS date,direction,state FROM save_finance_obligations
       WHERE account_id=$1 AND save_id=$2 AND club_id=$3
       UNION ALL
       SELECT d.source_type AS "sourceType",d.source_id AS "sourceId",
         d.installment_number AS "installmentNumber",d.amount_cents::text AS cents,
         d.due_date::text AS date,'payable' AS direction,o.state
       FROM save_finance_ai_payroll_groups g
       -- OFFSET 0 keeps this lookup dependent on the selected club's groups.
       -- Without it, the planner can start from all details in the save.
       JOIN LATERAL (
         SELECT d.source_type,d.source_id,d.installment_number,d.amount_cents,d.due_date
         FROM save_finance_ai_payroll_details d
         WHERE d.account_id=g.account_id AND d.save_id=g.save_id
           AND d.group_obligation_id=g.group_obligation_id
         OFFSET 0
       ) d ON true
       JOIN save_finance_obligations o ON o.account_id=g.account_id AND o.save_id=g.save_id
         AND o.obligation_id=g.group_obligation_id
       WHERE g.account_id=$1 AND g.save_id=$2 AND g.club_id=$3 AND g.posting_state='posted'
       UNION ALL
       SELECT d.source_type AS "sourceType",d.source_id AS "sourceId",
         d.installment_number AS "installmentNumber",d.amount_cents::text AS cents,
         d.due_date::text AS date,'receivable' AS direction,o.state
       FROM save_finance_ai_revenue_groups g
       JOIN LATERAL (
         SELECT d.source_type,d.source_id,d.installment_number,d.amount_cents,d.due_date
         FROM save_finance_ai_revenue_details d
         WHERE d.account_id=g.account_id AND d.save_id=g.save_id
           AND d.group_obligation_id=g.group_obligation_id
         OFFSET 0
       ) d ON true
       JOIN save_finance_obligations o ON o.account_id=g.account_id AND o.save_id=g.save_id
         AND o.obligation_id=g.group_obligation_id
       WHERE g.account_id=$1 AND g.save_id=$2 AND g.club_id=$3`,
      [context.accountId,context.saveId,clubId])).rows;
    const legacyAggregatePayrollKeys = (await this.executor.query<{club_id: string; category: string; competence: string}>(
      `SELECT g.club_id,g.category,g.competence::text
       FROM save_finance_ai_payroll_groups g
       WHERE g.account_id=$1 AND g.save_id=$2 AND g.club_id=$3
         AND g.details_mode='aggregate' AND g.posting_state='posted'
         AND g.competence>=date_trunc('month',$4::date)::date
       UNION ALL
       SELECT p.club_id,v.category,p.competence::text FROM save_finance_ai_daily_postings p
       CROSS JOIN LATERAL (VALUES
         ('salario_jogadores'::text,p.player_salary_cents),
         ('salario_funcionarios'::text,p.staff_salary_cents)) v(category,cents)
       WHERE p.account_id=$1 AND p.save_id=$2 AND p.club_id=$3
         AND p.competence>=date_trunc('month',$4::date)::date AND v.cents>0`,
      [context.accountId,context.saveId,clubId,gameDate])).rows.map(row =>
      JSON.stringify([row.club_id,row.category,row.competence]));
    const legacyAggregateRevenueKeys = (await this.executor.query<{
      club_id: string; competence: string; due_date: string }>(
      `SELECT g.club_id,g.competence::text,g.due_date::text
       FROM save_finance_ai_revenue_groups g
       WHERE g.account_id=$1 AND g.save_id=$2 AND g.club_id=$3
         AND g.details_mode='aggregate'
         AND g.competence>=date_trunc('month',$4::date)::date
       UNION ALL
       SELECT p.club_id,p.competence::text,p.due_date::text
         FROM save_finance_ai_daily_postings p
        WHERE p.account_id=$1 AND p.save_id=$2 AND p.club_id=$3
          AND p.competence>=date_trunc('month',$4::date)::date
          AND (p.tv_cents>0 OR p.sponsor_cents>0)`,
      [context.accountId,context.saveId,clubId,gameDate])).rows.map(row =>
      JSON.stringify([row.club_id,row.competence,row.due_date]));
    const commitments = await this.executor.query<import("../../domain/overview.js").OpenCommitment>(
      `SELECT obligation_id::text AS id,due_date::text AS date,amount_cents::text AS cents,
        CASE WHEN club_id=$3 THEN direction WHEN direction='payable' THEN 'receivable' ELSE 'payable' END AS direction,
        state,category,beneficiary_name AS beneficiary FROM save_finance_obligations
       WHERE account_id=$1 AND save_id=$2 AND state<>'settled'
        AND (club_id=$3 OR (counterparty_type='club' AND counterparty_id=$3))
       ORDER BY due_date,obligation_id`, [context.accountId, context.saveId, clubId]);
    const compactCommitments=(await this.readCompactOverdue(context,gameDate,clubId)).map(row=>({
      id:row.obligationId,date:row.dueDate,cents:row.amountCents,direction:'payable' as const,
      state:'overdue',category:row.category,beneficiary:row.beneficiaryName
    }));
    const history = { months: 0, start: gameDate.slice(0, 7) + '-01', end: gameDate, incomeCents: '0', expenseCents: '0' };
    if (full) {
      const window = await this.executor.query<{ start: string; end: string; months: number }>(
        `WITH origin AS (
          SELECT min(COALESCE((payload->>'worldDate')::date,effective_game_date)) AS date FROM events
           WHERE account_id=$1 AND save_id=$2 AND event_type IN ('save.initialization-requested','save.initialization-completed')
        ), history_window AS (
          SELECT CASE WHEN date IS NULL THEN NULL ELSE greatest(date_trunc('month',$3::date)-interval '3 months',
            date_trunc('month',date)+CASE WHEN extract(day FROM date)=1 THEN interval '0 months' ELSE interval '1 month' END) END AS start FROM origin
        ) SELECT start::date::text,(date_trunc('month',$3::date)-interval '1 day')::date::text AS end,
          CASE WHEN start IS NULL THEN 0 ELSE greatest(0,extract(year FROM age(date_trunc('month',$3::date),start))*12+
            extract(month FROM age(date_trunc('month',$3::date),start)))::int END AS months FROM history_window`,
        [context.accountId, context.saveId, gameDate]);
      const w=window.rows[0];
      if (w?.months && w.start) {
        const h=await this.executor.query<{income: string; expense: string; samples:number}>(cashCte + `
          SELECT COALESCE(sum(cents) FILTER(WHERE cents>0),0)::text AS income,
            COALESCE(-sum(cents) FILTER(WHERE cents<0),0)::text AS expense,count(*)::int AS samples FROM cash
          WHERE estimable AND date>=$5 AND date<date_trunc('month',$4::date)`,
          [context.accountId, context.saveId, clubId, gameDate, w.start]);
        Object.assign(history,{...w,months:h.rows[0]!.samples ? w.months : 0,incomeCents:h.rows[0]!.income,expenseCents:h.rows[0]!.expense});
      }
    }
    const aggregate=totals.rows[0]!;
    return { openingCents: opening.openingBalanceCents,
      cashCents:(BigInt(opening.openingBalanceCents)+BigInt(aggregate.cash)).toString(),netCents:aggregate.net,
      revenueCents:aggregate.revenue,expenseCents:aggregate.expense,total:aggregate.total,entries,
      commitments:[...commitments.rows,...compactCommitments],history,
      identities,legacyAggregatePayrollKeys,legacyAggregateRevenueKeys,composition:{categories:categoryTotals,...movements,netCents:aggregate.net,
        operationalResultCents:(BigInt(aggregate.revenue)-BigInt(aggregate.expense)).toString()} };
  }

  async getCareer(context: SaveContext, lock = false): Promise<FinanceCareer | null> {
    const result = await this.executor.query<CareerRow>(
      `SELECT account_id, id AS save_id, catalog_version_sha256 AS catalog_version,
              current_club_id AS selected_club_id, club_id AS initial_club_id,
              world_base_version, world_model, world_date::text AS world_date,
              revision::text AS revision, lifecycle_state AS state
         FROM saves
        WHERE account_id = $1 AND id = $2 AND lifecycle_state IS NOT NULL
          AND lifecycle_state <> 'deleted'${lock ? " FOR UPDATE" : ""}`,
      [context.accountId, context.saveId]
    );
    const row = result.rows[0];
    if (!row) return null;
    if (![1, 2].includes(row.world_model) || !row.world_date) {
      return {
        accountId: row.account_id,
        saveId: row.save_id,
        catalogVersion: row.catalog_version,
        worldBaseVersion: row.world_base_version,
        worldModel: row.world_model as 1 | 2,
        worldDate: "",
        selectedClubId: row.selected_club_id,
        initialClubId: row.initial_club_id,
        revision: BigInt(row.revision),
        state: row.state
      };
    }
    return {
      accountId: row.account_id,
      saveId: row.save_id,
      catalogVersion: row.catalog_version,
      worldBaseVersion: row.world_base_version,
      worldModel: row.world_model as 1 | 2,
      worldDate: row.world_date,
      selectedClubId: row.selected_club_id,
      initialClubId: row.initial_club_id,
      revision: BigInt(row.revision),
      state: row.state
    };
  }

  async isClubInSave(context: SaveContext, career: FinanceCareer, clubId: string): Promise<boolean> {
    const result = await this.executor.query<{ exists: boolean }>(
      `SELECT CASE WHEN $4 = 1 THEN EXISTS (
                 SELECT 1 FROM save_world_clubs c
                  WHERE c.account_id = $1 AND c.save_id = $2 AND c.club_id = $3
               ) ELSE EXISTS (
                 SELECT 1 FROM catalog_world_club_base c
                  WHERE c.source_sha256 = $5 AND c.projection_version = $6 AND c.club_id = $3
               ) END AS exists`,
      [context.accountId, context.saveId, clubId, career.worldModel, career.catalogVersion, career.worldBaseVersion]
    );
    return result.rows[0]?.exists ?? false;
  }

  async readOpening(context: SaveContext, _career: FinanceCareer, clubId: string): Promise<FinanceOpening | null> {
    const result = await this.executor.query<OpeningRow>(
      `SELECT opening_balance_cents::text, opening_source
         FROM save_finance_openings
        WHERE account_id = $1 AND save_id = $2 AND club_id = $3`,
      [context.accountId, context.saveId, clubId]
    );
    const row = result.rows[0];
    return row ? { balanceCents: row.opening_balance_cents, source: row.opening_source, persisted: true } : null;
  }

  async ensureOpening(context: SaveContext, career: FinanceCareer, clubId: string): Promise<FinanceOpening> {
    await this.executor.query(
      `INSERT INTO save_finance_openings (
         account_id, save_id, source_sha256, club_id, opening_balance_cents,
         opening_source, source_reference
       )
       SELECT s.account_id, s.id, s.catalog_version_sha256, $3,
              CASE WHEN s.world_model = 1 THEN snapshot_club.balance_cents
                   WHEN club_override.field_overrides ? 'balanceCents'
                     THEN (club_override.field_overrides->>'balanceCents')::bigint
                   ELSE base_club.balance_cents END,
              CASE WHEN s.world_model = 1 THEN 'snapshot_v1'
                   WHEN club_override.field_overrides ? 'balanceCents'
                     THEN 'legacy_catalog_override'
                   ELSE 'catalog_base_v2' END,
              jsonb_build_object(
                'worldModel', s.world_model,
                'catalogVersion', s.catalog_version_sha256,
                'worldBaseVersion', s.world_base_version,
                'worldDate', s.world_date::text,
                'balanceSource', CASE WHEN s.world_model = 1 THEN 'save_world_clubs.balance_cents'
                                      WHEN club_override.field_overrides ? 'balanceCents' THEN 'save_world_club_overrides.balanceCents'
                                      ELSE 'catalog_world_club_base.balance_cents' END
              )
         FROM saves s
         LEFT JOIN save_world_clubs snapshot_club
           ON snapshot_club.account_id = s.account_id AND snapshot_club.save_id = s.id
          AND snapshot_club.club_id = $3 AND s.world_model = 1
         LEFT JOIN catalog_world_club_base base_club
           ON base_club.source_sha256 = s.catalog_version_sha256
          AND base_club.projection_version = s.world_base_version
          AND base_club.club_id = $3 AND s.world_model = 2
         LEFT JOIN save_world_club_overrides club_override
           ON club_override.account_id = s.account_id AND club_override.save_id = s.id
          AND club_override.club_id = $3 AND s.world_model = 2
        WHERE s.account_id = $1 AND s.id = $2 AND s.lifecycle_state = 'ready'
          AND s.world_date IS NOT NULL
          AND ((s.world_model = 1 AND snapshot_club.club_id IS NOT NULL)
            OR (s.world_model = 2 AND base_club.club_id IS NOT NULL))
       ON CONFLICT (account_id, save_id, club_id) DO NOTHING`,
      [context.accountId, context.saveId, clubId]
    );
    const opening = await this.readOpening(context, career, clubId);
    if (!opening) throw new Error("FINANCE_OPENING_COULD_NOT_BE_ESTABLISHED");
    return opening;
  }

  async readBalanceCents(context: SaveContext, clubId: string): Promise<string> {
    const value = await this.readReconciliation(context, clubId, 1, 0);
    if (!value) throw new Error("FINANCE_BALANCE_UNAVAILABLE");
    return value.balanceCents;
  }

  async readReconciliation(context: SaveContext, clubId: string, page: number, pageSize: number): Promise<{
    openingBalanceCents: string;
    openingSource: string;
    openingPersisted: boolean;
    netCashMovementsCents: string;
    infrastructureDebtCents: string;
    operationalRevenueCents: string;
    operationalExpenseCents: string;
    balanceCents: string;
    entriesTotal: string;
    entries: FinanceMovement[];
  } | null> {
    const result = await this.executor.query<ReconciliationRow>(
      `SELECT COALESCE(opening.opening_balance_cents, initial.balance_cents)::text AS opening_balance_cents,
              COALESCE(opening.opening_source,
                CASE WHEN s.world_model = 1 THEN 'snapshot_v1'
                     WHEN club_override.field_overrides ? 'balanceCents' THEN 'legacy_catalog_override'
                     ELSE 'catalog_base_v2' END) AS opening_source,
              (opening.club_id IS NOT NULL) AS opening_persisted,
              (COALESCE(movements.cash_delta, 0)+COALESCE(ai_postings.cash_delta,0)
                -COALESCE(ai_late.amount_cents,0))::text AS net_cash_movements_cents,
              COALESCE(-movements.debt_delta, 0)::text AS infrastructure_debt_cents,
              (COALESCE(-movements.operational_revenue_delta, 0)
                +COALESCE(ai_postings.revenue,0))::text AS operational_revenue_cents,
              (COALESCE(movements.operational_expense_delta, 0)
                +COALESCE(ai_postings.paid_salary,0)+COALESCE(ai_late.amount_cents,0))::text AS operational_expense_cents,
              (COALESCE(opening.opening_balance_cents, initial.balance_cents)::numeric
                + COALESCE(movements.cash_delta, 0)+COALESCE(ai_postings.cash_delta,0)
                -COALESCE(ai_late.amount_cents,0))::text AS balance_cents
         FROM saves s
         LEFT JOIN save_world_clubs snapshot_club
           ON snapshot_club.account_id = s.account_id AND snapshot_club.save_id = s.id
          AND snapshot_club.club_id = $3 AND s.world_model = 1
         LEFT JOIN catalog_world_club_base base_club
           ON base_club.source_sha256 = s.catalog_version_sha256
          AND base_club.projection_version = s.world_base_version
          AND base_club.club_id = $3 AND s.world_model = 2
         LEFT JOIN save_world_club_overrides club_override
           ON club_override.account_id = s.account_id AND club_override.save_id = s.id
          AND club_override.club_id = $3 AND s.world_model = 2
         LEFT JOIN LATERAL (
           SELECT CASE WHEN s.world_model = 1 THEN snapshot_club.balance_cents::numeric
                       WHEN club_override.field_overrides ? 'balanceCents'
                         THEN (club_override.field_overrides->>'balanceCents')::numeric
                       ELSE base_club.balance_cents::numeric END AS balance_cents
         ) initial ON true
         LEFT JOIN save_finance_openings opening
           ON opening.account_id = s.account_id AND opening.save_id = s.id AND opening.club_id = $3
         LEFT JOIN LATERAL (
           SELECT sum(entry.amount_cents) FILTER (WHERE entry.account_code = 'cash') AS cash_delta,
                  sum(entry.amount_cents) FILTER (WHERE entry.account_code = 'infrastructure_debt') AS debt_delta,
                  sum(entry.amount_cents) FILTER (WHERE entry.account_code = 'operational_revenue') AS operational_revenue_delta,
                  sum(entry.amount_cents) FILTER (WHERE entry.account_code = 'operational_expense') AS operational_expense_delta
             FROM save_finance_entries entry
            WHERE entry.account_id = s.account_id AND entry.save_id = s.id AND entry.club_id = $3
         ) movements ON true
         LEFT JOIN LATERAL (
           SELECT sum(p.cash_delta_cents)::numeric AS cash_delta,
             sum(p.tv_cents::numeric+p.sponsor_cents::numeric) AS revenue,
             sum(p.paid_player_salary_cents::numeric+p.paid_staff_salary_cents::numeric) AS paid_salary
             FROM save_finance_ai_daily_postings p
            WHERE p.account_id=s.account_id AND p.save_id=s.id AND p.club_id=$3
         ) ai_postings ON true
         LEFT JOIN LATERAL (
           SELECT sum(l.amount_cents)::numeric AS amount_cents
             FROM save_finance_ai_late_settlements l
            WHERE l.account_id=s.account_id AND l.save_id=s.id AND l.club_id=$3
         ) ai_late ON true
        WHERE s.account_id = $1 AND s.id = $2 AND s.lifecycle_state = 'ready'
          AND initial.balance_cents IS NOT NULL`,
      [context.accountId, context.saveId, clubId]
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      openingBalanceCents: row.opening_balance_cents,
      openingSource: row.opening_source,
      openingPersisted: row.opening_persisted,
      netCashMovementsCents: row.net_cash_movements_cents,
      infrastructureDebtCents: row.infrastructure_debt_cents,
      operationalRevenueCents: row.operational_revenue_cents,
      operationalExpenseCents: row.operational_expense_cents,
      balanceCents: row.balance_cents,
      ...(pageSize > 0 ? await this.readHistory(context, clubId, page, pageSize)
        : { entriesTotal: "0", entries: [] })
    };
  }

  async findByOrigin(context: SaveContext, sourceType: string, sourceId: string): Promise<FinanceStoredTransaction | null> {
    const result = await this.executor.query<TransactionRow>(
      `SELECT transaction_id, transaction_type, game_date::text, amount_cents::text,
              currency, source_type, source_id, source_fingerprint, original_transaction_id, event_id
         FROM save_finance_transactions
        WHERE account_id = $1 AND save_id = $2 AND source_type = $3 AND source_id = $4`,
      [context.accountId, context.saveId, sourceType, sourceId]
    );
    const row = result.rows[0];
    return row ? this.toStoredTransaction(context, row) : null;
  }

  async findTransaction(context: SaveContext, transactionId: string): Promise<FinanceStoredTransaction | null> {
    const result = await this.executor.query<TransactionRow>(
      `SELECT transaction_id, transaction_type, game_date::text, amount_cents::text,
              currency, source_type, source_id, source_fingerprint, original_transaction_id, event_id
         FROM save_finance_transactions
        WHERE account_id = $1 AND save_id = $2 AND transaction_id = $3`,
      [context.accountId, context.saveId, transactionId]
    );
    const row = result.rows[0];
    return row ? this.toStoredTransaction(context, row) : null;
  }

  async insertTransaction(context: SaveContext, transaction: FinanceNewTransaction): Promise<void> {
    await this.executor.query(
      `INSERT INTO save_finance_transactions (
         transaction_id, account_id, save_id, source_sha256, transaction_type,
         game_date, amount_cents, source_type, source_id, source_fingerprint,
         original_transaction_id, command_id, event_id
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
      [transaction.transactionId, context.accountId, context.saveId, transaction.sourceSha256,
       transaction.type, transaction.gameDate, transaction.amountCents, transaction.sourceType,
       transaction.sourceId, transaction.sourceFingerprint, transaction.originalTransactionId,
       transaction.commandId, transaction.eventId]
    );
  }

  async insertEntry(context: SaveContext, entry: FinanceNewEntry): Promise<void> {
    await this.executor.query(
      `INSERT INTO save_finance_entries (
         account_id, save_id, transaction_id, source_sha256, entry_number,
         club_id, account_code, amount_cents, counterparty_club_id
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [context.accountId, context.saveId, entry.transactionId, entry.sourceSha256,
       entry.entryNumber, entry.clubId, entry.accountCode, entry.amountCents,
       entry.counterpartyClubId]
    );
  }

  async readAiPayrollDetails(context: SaveContext, clubId: string, groupObligationId: string,
    page: number, pageSize: number): Promise<import('../../domain/obligations.js').AiPayrollDetailsPage | null> {
    const group = await this.executor.query<{
      group_obligation_id: string; club_id: string; category: string; competence: string;
      due_date: string; state: FinanceObligationState; expected_count: number; amount_cents: string;
      details_mode: "individual" | "aggregate"; aggregate_before_management: boolean;
    }>(
      `SELECT g.group_obligation_id,g.club_id,g.category,g.competence::text,g.due_date::text,
         o.state,g.expected_count,g.expected_amount_cents::text AS amount_cents,
         coalesce(g.details_mode,'individual') details_mode,
         (g.details_mode='aggregate' AND s.current_club_id=g.club_id) AS aggregate_before_management
       FROM save_finance_ai_payroll_groups g JOIN save_finance_obligations o
         ON o.account_id=g.account_id AND o.save_id=g.save_id AND o.obligation_id=g.group_obligation_id
       JOIN saves s ON s.account_id=g.account_id AND s.id=g.save_id
       WHERE g.account_id=$1 AND g.save_id=$2 AND g.club_id=$3 AND g.group_obligation_id=$4::uuid`,
      [context.accountId,context.saveId,clubId,groupObligationId]);
    const header = group.rows[0];
    if (!header) return null;
    const rows = header.details_mode === "aggregate" ? { rows: [] as Array<{ source_type: string;
      source_id: string; installment_number: number; beneficiary_id: string; beneficiary_name: string;
      amount_cents: string; due_date: string }> } : await this.executor.query<{
      source_type: string; source_id: string; installment_number: number;
      beneficiary_id: string; beneficiary_name: string; amount_cents: string; due_date: string;
    }>(
      `SELECT d.source_type,d.source_id,d.installment_number,d.beneficiary_id,d.beneficiary_name,
         d.amount_cents::text,d.due_date::text
       FROM save_finance_ai_payroll_details d
       WHERE d.account_id=$1 AND d.save_id=$2 AND d.group_obligation_id=$3::uuid
       ORDER BY d.beneficiary_name COLLATE "C",d.beneficiary_id COLLATE "C",
         d.source_type COLLATE "C",d.source_id COLLATE "C",d.installment_number
       LIMIT $4 OFFSET $5`,
      [context.accountId,context.saveId,groupObligationId,pageSize,(page-1)*pageSize]);
    return { groupObligationId: header.group_obligation_id, clubId: header.club_id,
      category: header.category, competence: header.competence, dueDate: header.due_date,
      state: header.state, total: header.expected_count, amountCents: header.amount_cents,
      detailsMode: header.details_mode,
      aggregateBeforeManagement: header.aggregate_before_management,
      page, pageSize, details: rows.rows.map(row => ({ sourceType: row.source_type,
        sourceId: row.source_id, installmentNumber: row.installment_number,
        beneficiaryId: row.beneficiary_id, beneficiaryName: row.beneficiary_name,
        amountCents: row.amount_cents, dueDate: row.due_date })) };
  }

  async readAiRevenueDetails(context: SaveContext, clubId: string, groupObligationId: string,
    page: number, pageSize: number): Promise<import('../../domain/obligations.js').AiRevenueDetailsPage | null> {
    const group = await this.executor.query<{
      group_obligation_id: string; club_id: string; competence: string;
      due_date: string; state: FinanceObligationState; expected_count: number; amount_cents: string;
      details_mode: "individual" | "aggregate";
    }>(
      `SELECT g.group_obligation_id,g.club_id,g.competence::text,g.due_date::text,
         o.state,g.expected_count,g.expected_amount_cents::text AS amount_cents,g.details_mode
       FROM save_finance_ai_revenue_groups g JOIN save_finance_obligations o
         ON o.account_id=g.account_id AND o.save_id=g.save_id AND o.obligation_id=g.group_obligation_id
       WHERE g.account_id=$1 AND g.save_id=$2 AND g.club_id=$3 AND g.group_obligation_id=$4::uuid`,
      [context.accountId,context.saveId,clubId,groupObligationId]);
    const header = group.rows[0];
    if (!header) return null;
    const rows = header.details_mode === "aggregate" ? { rows: [] as Array<{
      source_type: string; source_id: string; installment_number: number;
      category: string; counterparty_name: string; amount_cents: string; due_date: string;
    }> } : await this.executor.query<{
      source_type: string; source_id: string; installment_number: number;
      category: string; counterparty_name: string; amount_cents: string; due_date: string;
    }>(
      `SELECT d.source_type,d.source_id,d.installment_number,d.category,d.counterparty_name,
         d.amount_cents::text,d.due_date::text
       FROM save_finance_ai_revenue_details d
       WHERE d.account_id=$1 AND d.save_id=$2 AND d.group_obligation_id=$3::uuid
       ORDER BY d.category COLLATE "C",d.counterparty_name COLLATE "C",
         d.source_type COLLATE "C",d.source_id COLLATE "C",d.installment_number
       LIMIT $4 OFFSET $5`,
      [context.accountId,context.saveId,groupObligationId,pageSize,(page-1)*pageSize]);
    return { groupObligationId: header.group_obligation_id, clubId: header.club_id,
      competence: header.competence, dueDate: header.due_date,
      state: header.state, detailsMode: header.details_mode,
      total: header.expected_count, amountCents: header.amount_cents,
      page, pageSize, details: rows.rows.map(row => ({ sourceType: row.source_type,
        sourceId: row.source_id, installmentNumber: row.installment_number,
        category: row.category, counterpartyName: row.counterparty_name,
        amountCents: row.amount_cents, dueDate: row.due_date })) };
  }

  async readObligationAgenda(context: SaveContext, clubId: string, gameDate: string, page: number, pageSize: number): Promise<FinanceObligationAgenda | null> {
    const summary = await this.executor.query<{
        total: number; future_payables: string; future_receivables: string; due_payables: string;
        overdue_payables: string; overdue_receivables: string; settled: string; overdue_categories: string[] | null;
      }>(
        `SELECT count(*)::int AS total,
                COALESCE(sum(o.amount_cents) FILTER (WHERE o.state='scheduled' AND o.due_date>$4
                  AND ((o.club_id=$3 AND o.direction='payable') OR (o.counterparty_type='club' AND o.counterparty_id=$3 AND o.direction='receivable'))),0)::text AS future_payables,
                COALESCE(sum(o.amount_cents) FILTER (WHERE o.state='scheduled' AND o.due_date>$4
                  AND ((o.club_id=$3 AND o.direction='receivable') OR (o.counterparty_type='club' AND o.counterparty_id=$3 AND o.direction='payable'))),0)::text AS future_receivables,
                COALESCE(sum(o.amount_cents) FILTER (WHERE o.state='scheduled' AND o.due_date<=$4
                  AND ((o.club_id=$3 AND o.direction='payable') OR (o.counterparty_type='club' AND o.counterparty_id=$3 AND o.direction='receivable'))),0)::text AS due_payables,
                COALESCE(sum(o.amount_cents) FILTER (WHERE o.state='overdue'
                  AND ((o.club_id=$3 AND o.direction='payable') OR (o.counterparty_type='club' AND o.counterparty_id=$3 AND o.direction='receivable'))),0)::text AS overdue_payables,
                COALESCE(sum(o.amount_cents) FILTER (WHERE o.state='overdue'
                  AND ((o.club_id=$3 AND o.direction='receivable') OR (o.counterparty_type='club' AND o.counterparty_id=$3 AND o.direction='payable'))),0)::text AS overdue_receivables,
                COALESCE(sum(o.amount_cents) FILTER (WHERE o.state='settled'
                  AND (o.club_id=$3 OR (o.counterparty_type='club' AND o.counterparty_id=$3))),0)::text AS settled,
                COALESCE(array_agg(DISTINCT o.category ORDER BY o.category) FILTER (WHERE o.state='overdue'
                  AND o.due_date<=$4 AND ((o.club_id=$3 AND o.direction='payable')
                    OR (o.counterparty_type='club' AND o.counterparty_id=$3 AND o.direction='receivable'))), ARRAY[]::text[]) AS overdue_categories
           FROM save_finance_obligations o
          WHERE o.account_id=$1 AND o.save_id=$2
            AND (o.club_id=$3 OR (o.counterparty_type='club' AND o.counterparty_id=$3))`,
        [context.accountId, context.saveId, clubId, gameDate]
      );
    const rows = await this.executor.query<ObligationRow>(
        `SELECT o.obligation_id, o.account_id, o.save_id, o.club_id, o.direction,
                CASE WHEN o.club_id=$3 THEN o.direction
                     WHEN o.direction='payable' THEN 'receivable' ELSE 'payable' END AS perspective,
                CASE WHEN o.direction='payable' THEN o.club_id
                     WHEN o.counterparty_type='club' THEN o.counterparty_id ELSE NULL END AS payer_club_id,
                o.counterparty_type, o.counterparty_id, o.counterparty_name, o.beneficiary_id,
                o.beneficiary_name, o.category, o.source_type, o.source_id,
                o.origin_fingerprint, o.installment_number, o.amount_cents::text, o.currency, o.due_date::text,
                CASE WHEN o.state='scheduled' AND o.due_date<=$4 THEN 'due' ELSE o.state END AS state,
                o.created_game_date::text, o.created_event_id, o.settled_game_date::text,
                o.settlement_transaction_id, o.settlement_event_id, o.settled_by_type, o.settled_by_id
           FROM save_finance_obligations o
          WHERE o.account_id=$1 AND o.save_id=$2
            AND (o.club_id=$3 OR (o.counterparty_type='club' AND o.counterparty_id=$3))
          ORDER BY o.due_date, o.beneficiary_sort_key COLLATE "C", o.beneficiary_id COLLATE "C", o.obligation_id`,
        [context.accountId, context.saveId, clubId, gameDate]
      );
    const alert = await this.readObligationAlert(context, clubId, gameDate);
    const aggregate = summary.rows[0];
    if (!aggregate) return null;
    const compact=await this.readCompactOverdue(context,gameDate,clubId);
    const obligations=[...rows.rows.map(toFinanceObligation),...compact]
      .sort((a,b)=>a.dueDate.localeCompare(b.dueDate) ||
        (a.beneficiarySortKey??a.beneficiaryName).localeCompare(b.beneficiarySortKey??b.beneficiaryName) ||
        a.obligationId.localeCompare(b.obligationId));
    return {
      obligations: obligations.slice((page-1)*pageSize,page*pageSize),
      total: aggregate.total+compact.length,
      futurePayablesCents: aggregate.future_payables,
      futureReceivablesCents: aggregate.future_receivables,
      duePayablesCents: aggregate.due_payables,
      overduePayablesCents: (BigInt(aggregate.overdue_payables)+compact.reduce(
        (sum,row)=>sum+BigInt(row.amountCents),0n)).toString(),
      overdueReceivablesCents: aggregate.overdue_receivables,
      settledCents: aggregate.settled,
      overdueCategories: [...new Set([...(aggregate.overdue_categories??[]),
        ...compact.map(row=>row.category)])].sort(),
      alert
    };
  }

  async findObligationByOrigin(context: SaveContext, sourceType: string, sourceId: string, installmentNumber: number): Promise<FinanceObligation | null> {
    const result = await this.executor.query<ObligationRow>(
      `SELECT o.obligation_id, o.account_id, o.save_id, o.club_id, o.direction, o.direction AS perspective,
              CASE WHEN o.direction='payable' THEN o.club_id
                   WHEN o.counterparty_type='club' THEN o.counterparty_id ELSE NULL END AS payer_club_id,
              o.counterparty_type, o.counterparty_id, o.counterparty_name, o.beneficiary_id,
              o.beneficiary_name, o.beneficiary_sort_key, o.category, o.source_type, o.source_id, o.origin_fingerprint, o.installment_number,
              o.amount_cents::text, o.currency, o.due_date::text, o.state, o.created_game_date::text,
              o.created_event_id, o.settled_game_date::text, o.settlement_transaction_id,
              o.settlement_event_id, o.settled_by_type, o.settled_by_id
         FROM save_finance_obligations o
        WHERE o.account_id=$1 AND o.save_id=$2 AND o.source_type=$3 AND o.source_id=$4
          AND o.installment_number=$5`,
      [context.accountId, context.saveId, sourceType, sourceId, installmentNumber]
    );
    return result.rows[0] ? toFinanceObligation(result.rows[0]) : null;
  }

  async insertObligation(context: SaveContext, obligation: FinanceNewObligation): Promise<void> {
    await this.executor.query(
      `INSERT INTO save_finance_obligations (
         obligation_id, account_id, save_id, source_sha256, club_id, direction,
         counterparty_type, counterparty_id, counterparty_name, beneficiary_id,
         beneficiary_name, beneficiary_sort_key, category, source_type, source_id,
         installment_number, amount_cents, due_date, origin_fingerprint, created_game_date,
         created_by_type, created_by_id, created_event_id
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)`,
      [obligation.obligationId, context.accountId, context.saveId, obligation.sourceSha256,
       obligation.clubId, obligation.direction, obligation.counterpartyType, obligation.counterpartyId,
       obligation.counterpartyName, obligation.beneficiaryId, obligation.beneficiaryName,
       obligation.beneficiarySortKey, obligation.category, obligation.sourceType, obligation.sourceId,
       obligation.installmentNumber, obligation.amountCents, obligation.dueDate,
       obligation.originFingerprint, obligation.createdGameDate, obligation.createdByType,
       obligation.createdById, obligation.createdEventId]
    );
  }

  async readDueObligations(context: SaveContext, gameDate: string): Promise<FinanceObligation[]> {
    const result = await this.executor.query<ObligationRow>(
      `SELECT o.obligation_id, o.account_id, o.save_id, o.club_id, o.direction, o.direction AS perspective,
              CASE WHEN o.direction='payable' THEN o.club_id
                   WHEN o.counterparty_type='club' THEN o.counterparty_id ELSE NULL END AS payer_club_id,
              o.counterparty_type, o.counterparty_id, o.counterparty_name, o.beneficiary_id,
              o.beneficiary_name, o.category, o.source_type, o.source_id, o.origin_fingerprint, o.installment_number,
              g.expected_count AS ai_payroll_member_count,
              o.amount_cents::text, o.currency, o.due_date::text, o.state, o.created_game_date::text,
              o.created_event_id, o.settled_game_date::text, o.settlement_transaction_id,
              o.settlement_event_id, o.settled_by_type, o.settled_by_id
         FROM save_finance_obligations o
         LEFT JOIN save_finance_ai_payroll_groups g ON g.account_id=o.account_id AND g.save_id=o.save_id
           AND g.group_obligation_id=o.obligation_id
        WHERE o.account_id=$1 AND o.save_id=$2 AND o.state='scheduled' AND o.due_date<=$3
        ORDER BY o.due_date, o.club_id COLLATE "C", o.beneficiary_sort_key COLLATE "C",
                 o.beneficiary_id COLLATE "C", o.obligation_id`,
      [context.accountId, context.saveId, gameDate]
    );
    return result.rows.map(toFinanceObligation);
  }

  async tryLockSaveForWorker(context: SaveContext): Promise<boolean> {
    const result = await this.executor.query<{ id: string }>(
      `SELECT id FROM saves WHERE account_id=$1 AND id=$2 FOR UPDATE SKIP LOCKED`,
      [context.accountId, context.saveId]);
    return result.rows.length === 1;
  }

  async readOverduePayablesForDay(context: SaveContext, gameDate: string): Promise<FinanceObligation[]> {
    const result = await this.executor.query<ObligationRow>(
      `SELECT o.obligation_id,o.account_id,o.save_id,o.club_id,o.direction,
              'payable'::text AS perspective,
              CASE WHEN o.direction='payable' THEN o.club_id ELSE o.counterparty_id END AS payer_club_id,
              o.counterparty_type,o.counterparty_id,o.counterparty_name,
              o.beneficiary_id,o.beneficiary_name,o.beneficiary_sort_key,o.category,o.source_type,
              o.source_id,o.origin_fingerprint,o.installment_number,o.amount_cents::text,o.currency,
              o.due_date::text,o.state,o.created_game_date::text,o.created_event_id,
              o.settled_game_date::text,o.settlement_transaction_id,o.settlement_event_id,
              o.settled_by_type,o.settled_by_id
         FROM save_finance_obligations o
        WHERE o.account_id=$1 AND o.save_id=$2 AND o.state='overdue'
          AND (o.direction='payable' OR (o.direction='receivable' AND o.counterparty_type='club'))
          AND o.due_date<=$3::date`,
      [context.accountId, context.saveId, gameDate]);
    return result.rows.map(toFinanceObligation);
  }

  async readDueExternalBatch(context: SaveContext, gameDate: string, limit: number): Promise<FinanceObligation[]> {
    return this.readDueScoped(context, gameDate, "external", [], limit);
  }

  async readDuePayerBatch(context: SaveContext, gameDate: string, payerClubIds: string[]): Promise<FinanceObligation[]> {
    if (payerClubIds.length === 0) return [];
    return this.readDueScoped(context, gameDate, "payers", payerClubIds, 2_147_483_647);
  }

  private async readDueScoped(context: SaveContext, gameDate: string, scope: "external" | "payers",
    payerClubIds: string[], limit: number): Promise<FinanceObligation[]> {
    const projection = `o.obligation_id,o.account_id,o.save_id,o.club_id,o.direction,o.direction AS perspective,
      CASE WHEN o.direction='payable' THEN o.club_id
           WHEN o.counterparty_type='club' THEN o.counterparty_id ELSE NULL END AS payer_club_id,
      o.counterparty_type,o.counterparty_id,o.counterparty_name,o.beneficiary_id,
      o.beneficiary_name,o.beneficiary_sort_key,o.category,o.source_type,o.source_id,o.origin_fingerprint,o.installment_number,
      o.amount_cents::text,o.currency,o.due_date::text,o.state,o.created_game_date::text,
      g.expected_count AS ai_payroll_member_count,
      o.created_event_id,o.settled_game_date::text,o.settlement_transaction_id,
      o.settlement_event_id,o.settled_by_type,o.settled_by_id`;
    const columns = `obligation_id,account_id,save_id,club_id,direction,perspective,payer_club_id,counterparty_type,
      counterparty_id,counterparty_name,beneficiary_id,beneficiary_name,beneficiary_sort_key,category,source_type,source_id,origin_fingerprint,
      installment_number,amount_cents,currency,due_date,state,created_game_date,ai_payroll_member_count,
      created_event_id,settled_game_date,
      settlement_transaction_id,settlement_event_id,settled_by_type,settled_by_id`;
    const ordering = `ORDER BY due_date,club_id COLLATE "C",order_beneficiary_sort_key COLLATE "C",
      beneficiary_id COLLATE "C",obligation_id LIMIT $5`;
    const result = scope === "payers"
      ? await this.executor.query<ObligationRow>(
        `SELECT ${columns} FROM (
           SELECT ${projection},o.beneficiary_sort_key AS order_beneficiary_sort_key FROM save_finance_obligations o
            LEFT JOIN save_finance_ai_payroll_groups g ON g.account_id=o.account_id AND g.save_id=o.save_id
              AND g.group_obligation_id=o.obligation_id
            WHERE o.account_id=$1 AND o.save_id=$2 AND o.state='scheduled' AND o.due_date<=$3
              AND o.direction='payable' AND o.club_id=ANY($4::text[])
           UNION ALL
           SELECT ${projection},o.beneficiary_sort_key AS order_beneficiary_sort_key FROM save_finance_obligations o
            LEFT JOIN save_finance_ai_payroll_groups g ON g.account_id=o.account_id AND g.save_id=o.save_id
              AND g.group_obligation_id=o.obligation_id
            WHERE o.account_id=$1 AND o.save_id=$2 AND o.state='scheduled' AND o.due_date<=$3
              AND o.direction='receivable' AND o.counterparty_type='club' AND o.counterparty_id=ANY($4::text[])
         ) due ${ordering}`,
        [context.accountId, context.saveId, gameDate, payerClubIds, limit])
      : await this.executor.query<ObligationRow>(
        `SELECT ${projection} FROM save_finance_obligations o
          LEFT JOIN save_finance_ai_payroll_groups g ON g.account_id=o.account_id AND g.save_id=o.save_id
            AND g.group_obligation_id=o.obligation_id
          WHERE o.account_id=$1 AND o.save_id=$2 AND o.state='scheduled' AND o.due_date<=$3
            AND o.direction='receivable' AND o.counterparty_type<>'club'
          ORDER BY o.due_date,o.club_id COLLATE "C",o.beneficiary_sort_key COLLATE "C",
                   o.beneficiary_id COLLATE "C",o.obligation_id LIMIT $4`,
        [context.accountId, context.saveId, gameDate, limit]);
    return result.rows.map(toFinanceObligation);
  }

  async readDuePayerGroups(context: SaveContext, gameDate: string): Promise<Array<{
    payerClubId: string; totalCents: string; balanceCents: string;
  }>> {
    const result = await this.executor.query<{ payer_club_id: string; total_cents: string; balance_cents: string | null }>(
      `WITH due_groups AS MATERIALIZED (
         SELECT CASE WHEN direction='payable' THEN club_id ELSE counterparty_id END AS payer_club_id,
                sum(amount_cents)::numeric AS total_cents
           FROM save_finance_obligations
          WHERE account_id=$1 AND save_id=$2 AND state='scheduled' AND due_date<=$3
            AND NOT (direction='receivable' AND counterparty_type<>'club')
          GROUP BY 1
       ), cash_delta AS MATERIALIZED (
         SELECT e.club_id,sum(e.amount_cents)::numeric AS cents
           FROM save_finance_entries e JOIN due_groups g ON g.payer_club_id=e.club_id
          WHERE e.account_id=$1 AND e.save_id=$2 AND e.account_code='cash'
          GROUP BY e.club_id
       ), compact_delta AS MATERIALIZED (
         SELECT p.club_id,sum(p.cash_delta_cents)::numeric AS cents
           FROM save_finance_ai_daily_postings p JOIN due_groups g ON g.payer_club_id=p.club_id
          WHERE p.account_id=$1 AND p.save_id=$2
          GROUP BY p.club_id
       ), late_delta AS MATERIALIZED (
         SELECT l.club_id,sum(l.amount_cents)::numeric AS cents
           FROM save_finance_ai_late_settlements l JOIN due_groups g ON g.payer_club_id=l.club_id
          WHERE l.account_id=$1 AND l.save_id=$2
          GROUP BY l.club_id
       )
       SELECT g.payer_club_id,g.total_cents::text,
              (opening.opening_balance_cents::numeric+COALESCE(cash_delta.cents,0)
                +COALESCE(compact_delta.cents,0)-COALESCE(late_delta.cents,0))::text AS balance_cents
         FROM due_groups g
         LEFT JOIN save_finance_openings opening
           ON opening.account_id=$1 AND opening.save_id=$2 AND opening.club_id=g.payer_club_id
         LEFT JOIN cash_delta ON cash_delta.club_id=g.payer_club_id
         LEFT JOIN compact_delta ON compact_delta.club_id=g.payer_club_id
         LEFT JOIN late_delta ON late_delta.club_id=g.payer_club_id
        ORDER BY g.payer_club_id COLLATE "C"`,
      [context.accountId, context.saveId, gameDate]);
    return result.rows.map(row => {
      if (row.balance_cents === null) throw new Error("FINANCE_DUE_PAYER_OPENING_MISSING");
      return { payerClubId: row.payer_club_id,
        totalCents: row.total_cents, balanceCents: row.balance_cents };
    });
  }

  async readCompactOverdue(context: SaveContext, gameDate: string, clubId?: string,
    category?: string | null): Promise<FinanceObligation[]> {
    const result=await this.executor.query<{
      club_id:string;competence:string;due_date:string;category:string;amount_cents:string;event_id:string;
    }>(`WITH remaining AS (
      SELECT p.club_id,p.competence::text,p.due_date::text,p.event_id::text,
        v.category,(v.total_cents-v.paid_cents-COALESCE((
          SELECT sum(l.amount_cents) FROM save_finance_ai_late_settlements l
           WHERE l.account_id=p.account_id AND l.save_id=p.save_id AND l.club_id=p.club_id
             AND l.competence=p.competence AND l.due_date=p.due_date
             AND l.category=v.category),0)-COALESCE((
          SELECT sum(t.amount_cents) FROM save_finance_transactions t
           WHERE t.account_id=p.account_id AND t.save_id=p.save_id
             AND t.source_type='finance.ai-summary-settlement'
             AND t.source_id::jsonb=jsonb_build_array(p.club_id,p.competence::text,p.due_date::text,v.category)
        ),0))::bigint AS amount_cents
      FROM save_finance_ai_daily_postings p
      CROSS JOIN LATERAL (VALUES
        ('salario_jogadores'::text,p.player_salary_cents,p.paid_player_salary_cents),
        ('salario_funcionarios'::text,p.staff_salary_cents,p.paid_staff_salary_cents)
      ) v(category,total_cents,paid_cents)
      WHERE p.account_id=$1 AND p.save_id=$2 AND p.due_date<$3::date
        AND ($4::text IS NULL OR p.club_id=$4)
        AND ($5::text IS NULL OR v.category=$5)
    ) SELECT club_id,competence,due_date,category,amount_cents::text,event_id
        FROM remaining WHERE amount_cents>0 ORDER BY due_date,club_id,category`,
      [context.accountId,context.saveId,gameDate,clubId??null,category??null]);
    return result.rows.map(row=>{
      const sourceId=JSON.stringify([row.club_id,row.competence,row.due_date,row.category]);
      const hash=nodePayloadHasher.hash(['ai-daily-posting',context.saveId,sourceId]);
      const obligationId=`${hash.slice(0,8)}-${hash.slice(8,12)}-${hash.slice(12,16)}-${hash.slice(16,20)}-${hash.slice(20,32)}`;
      const name=row.category==='salario_jogadores'?'Folha de jogadores da IA':'Folha de funcionários da IA';
      return {obligationId,accountId:context.accountId,saveId:context.saveId,clubId:row.club_id,
        direction:'payable' as const,perspective:'payable' as const,payerClubId:row.club_id,
        counterpartyType:'organization' as const,counterpartyId:null,counterpartyName:name,
        beneficiaryId:sourceId,beneficiaryName:name,beneficiarySortKey:financeBeneficiarySortKey(name),
        category:row.category,sourceType:'salary.ai-summary',sourceId,
        originFingerprint:nodePayloadHasher.hash([context.saveId,sourceId,row.amount_cents]),
        installmentNumber:1,amountCents:row.amount_cents,currency:'BRL' as const,dueDate:row.due_date,
        state:'overdue' as const,createdGameDate:row.due_date,createdEventId:row.event_id,
        settledGameDate:null,settlementTransactionId:null,settlementEventId:null,
        settledByType:null,settledById:null};
    });
  }

  async readOverduePayables(context: SaveContext, payerClubId: string, category: string | null, gameDate: string): Promise<FinanceObligation[]> {
    const result = await this.executor.query<ObligationRow>(
      `SELECT o.obligation_id, o.account_id, o.save_id, o.club_id, o.direction,
              'payable'::text AS perspective,
              $3::text AS payer_club_id, o.counterparty_type, o.counterparty_id,
              o.counterparty_name, o.beneficiary_id, o.beneficiary_name, o.category,
              o.source_type, o.source_id, o.origin_fingerprint, o.installment_number, o.amount_cents::text,
              o.currency, o.due_date::text, o.state, o.created_game_date::text,
              o.created_event_id, o.settled_game_date::text, o.settlement_transaction_id,
              o.settlement_event_id, o.settled_by_type, o.settled_by_id
         FROM save_finance_obligations o
        WHERE o.account_id=$1 AND o.save_id=$2 AND o.state='overdue' AND o.due_date<=$5
          AND ($4::text IS NULL OR o.category=$4)
          AND ((o.direction='payable' AND o.club_id=$3)
            OR (o.direction='receivable' AND o.counterparty_type='club' AND o.counterparty_id=$3))
        ORDER BY o.beneficiary_sort_key COLLATE "C", o.beneficiary_id COLLATE "C", o.obligation_id`,
      [context.accountId, context.saveId, payerClubId, category, gameDate]
    );
    return [...result.rows.map(toFinanceObligation),
      ...await this.readCompactOverdue(context,gameDate,payerClubId,category)]
      .sort((a,b)=>a.beneficiaryName.localeCompare(b.beneficiaryName,'pt-BR') ||
        a.obligationId.localeCompare(b.obligationId,'en'));
  }

  async setObligationOverdue(context: SaveContext, obligationId: string): Promise<void> {
    const result = await this.executor.query(
      `UPDATE save_finance_obligations SET state='overdue'
        WHERE account_id=$1 AND save_id=$2 AND obligation_id=$3 AND state='scheduled'`,
      [context.accountId, context.saveId, obligationId]
    );
    if (result.rowCount !== 1) throw new Error("FINANCE_OBLIGATION_STATE_CONFLICT");
  }

  async settleObligation(context: SaveContext, obligationId: string, settlement: FinanceObligationSettlement): Promise<void> {
    const result = await this.executor.query(
      `UPDATE save_finance_obligations SET state='settled', settled_game_date=$4,
          settled_by_type=$5, settled_by_id=$6, settlement_transaction_id=$7,
          settlement_event_id=$8, settled_at=clock_timestamp()
        WHERE account_id=$1 AND save_id=$2 AND obligation_id=$3 AND state IN ('scheduled','overdue')`,
      [context.accountId, context.saveId, obligationId, settlement.gameDate,
       settlement.settledByType, settlement.settledById, settlement.transactionId, settlement.eventId]
    );
    if (result.rowCount !== 1) throw new Error("FINANCE_OBLIGATION_STATE_CONFLICT");
  }

  async settleDueBatch(context: SaveContext, career: FinanceCareer, commandId: string,
    revision: bigint, rows: FinanceBatchSettlement[]): Promise<void> {
    if (!rows.length) return;
    const data = JSON.stringify(rows);
    await this.executor.query(
      `INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,aggregate_revision,
         event_index,event_type,schema_version,effective_game_date,payload)
       SELECT r."eventId"::uuid,$1,$2,$3,$3,$4,r."eventIndex",'finance.obligation-settled',1,$5::date,
         jsonb_build_object('obligationId',r."obligationId",'direction',r.direction,
           'payerClubId',r."payerClubId",'recipientClubId',r."recipientClubId",
           'amountCents',r."amountCents",'currency','BRL','dueDate',r."dueDate",
           'settledGameDate',($5::date)::text,'transactionId',r."transactionId",
           'sourceType',r."sourceType",'sourceId',r."sourceId",
           'installmentNumber',r."installmentNumber",'counterpartyType',r."counterpartyType",
           'counterpartyId',r."counterpartyId")
       FROM jsonb_to_recordset($6::jsonb) AS r("eventId" text,"eventIndex" integer,
         "obligationId" text,direction text,"payerClubId" text,"recipientClubId" text,
         "amountCents" text,"dueDate" text,"transactionId" text,"sourceType" text,
         "sourceId" text,"installmentNumber" integer,"counterpartyType" text,"counterpartyId" text)`,
      [context.accountId, context.saveId, commandId, revision.toString(), career.worldDate, data]);
    await this.executor.query(
      `INSERT INTO event_outbox(event_id,account_id,save_id)
       SELECT r."eventId"::uuid,$1,$2 FROM jsonb_to_recordset($3::jsonb) AS r("eventId" text)`,
      [context.accountId, context.saveId, data]);
    await this.executor.query(
      `INSERT INTO save_finance_transactions(transaction_id,account_id,save_id,source_sha256,
         transaction_type,game_date,amount_cents,source_type,source_id,source_fingerprint,
         original_transaction_id,command_id,event_id)
       SELECT r."transactionId"::uuid,$1,$2,$3,
         CASE WHEN r.direction='payable' THEN 'obligation_payment' ELSE 'obligation_receipt' END,
         $4::date,r."amountCents"::bigint,'finance.obligation-settlement',r."obligationId",
         r."sourceFingerprint",NULL,$5::uuid,r."eventId"::uuid
       FROM jsonb_to_recordset($6::jsonb) AS r("transactionId" text,"eventId" text,
         direction text,"amountCents" text,"obligationId" text,"sourceFingerprint" text)`,
      [context.accountId, context.saveId, career.catalogVersion, career.worldDate, commandId, data]);
    await this.executor.query(
      `INSERT INTO save_finance_entries(account_id,save_id,transaction_id,source_sha256,
         entry_number,club_id,account_code,amount_cents,counterparty_club_id)
       SELECT $1,$2,r."transactionId"::uuid,$3,entry.entry_number,
         entry.club_id,entry.account_code,entry.amount_cents,entry."counterpartyClubId"
       FROM jsonb_to_recordset($4::jsonb) AS r("transactionId" text,direction text,
         "clubId" text,"payerClubId" text,"recipientClubId" text,"counterpartyType" text,
         "amountCents" text,"counterpartyId" text)
       CROSS JOIN LATERAL (
         VALUES
           (1,COALESCE(r."payerClubId",r."recipientClubId"),'cash'::text,
             CASE WHEN r."payerClubId" IS NOT NULL THEN -r."amountCents"::bigint
                  ELSE r."amountCents"::bigint END,
             CASE WHEN r."counterpartyType"='club' THEN r."recipientClubId" ELSE NULL END),
           (2,COALESCE(r."recipientClubId",r."payerClubId"),
             CASE WHEN r."recipientClubId" IS NOT NULL AND r."payerClubId" IS NOT NULL THEN 'cash'
                  WHEN r.direction='payable' THEN 'operational_expense' ELSE 'operational_revenue' END,
             CASE WHEN r."recipientClubId" IS NOT NULL AND r."payerClubId" IS NOT NULL THEN r."amountCents"::bigint
                  WHEN r.direction='payable' THEN r."amountCents"::bigint ELSE -r."amountCents"::bigint END,
             CASE WHEN r."counterpartyType"='club' THEN r."payerClubId" ELSE NULL END)
       ) AS entry(entry_number,club_id,account_code,amount_cents,"counterpartyClubId")`,
      [context.accountId, context.saveId, career.catalogVersion, data]);
    const updated = await this.executor.query(
      `UPDATE save_finance_obligations o SET state='settled',settled_game_date=$3::date,
         settled_by_type='system',settled_by_id='worker:finance-obligations',
         settlement_transaction_id=r."transactionId"::uuid,settlement_event_id=r."eventId"::uuid,
         settled_at=clock_timestamp()
       FROM jsonb_to_recordset($4::jsonb) AS r("obligationId" text,"transactionId" text,"eventId" text)
       WHERE o.account_id=$1 AND o.save_id=$2 AND o.obligation_id=r."obligationId"::uuid AND o.state='scheduled'`,
      [context.accountId, context.saveId, career.worldDate, data]);
    if (updated.rowCount !== rows.length) throw new Error("FINANCE_DUE_BATCH_STATE_CONFLICT");
  }

  async markOverdueBatch(context: SaveContext, career: FinanceCareer, commandId: string,
    revision: bigint, rows: FinanceBatchOverdue[]): Promise<void> {
    if (!rows.length) return;
    const data = JSON.stringify(rows);
    await this.executor.query(
      `INSERT INTO events(event_id,account_id,save_id,command_id,correlation_id,aggregate_revision,
         event_index,event_type,schema_version,effective_game_date,payload)
       SELECT r."eventId"::uuid,$1,$2,$3,$3,$4,r."eventIndex",
         CASE WHEN r."sourceType"='salary.ai-payroll-group' THEN 'finance.ai-payroll-overdue'
              ELSE 'finance.salary-overdue' END,1,$5::date,
         CASE WHEN r."sourceType"='salary.ai-payroll-group' THEN
           jsonb_build_object('obligationId',r."obligationId",'clubId',r."clubId",
             'category',r.category,'memberCount',r."memberCount",'amountCents',r."amountCents",
             'competence',substring(r."dueDate" from 1 for 7),'dueDate',r."dueDate",
             'daysLate',r."daysLate",'state','overdue')
         ELSE jsonb_build_object('obligationId',r."obligationId",'clubId',r."clubId",
           'subjectKind',CASE WHEN r."sourceType"='salary.player' THEN 'player' ELSE 'staff' END,
           'subjectId',r."beneficiaryId",'amountCents',r."amountCents",
           'competence',substring(r."dueDate" from 1 for 7),'dueDate',r."dueDate",
           'daysLate',r."daysLate",'state','overdue') END
       FROM jsonb_to_recordset($6::jsonb) AS r("eventId" text,"eventIndex" integer,
         "obligationId" text,"clubId" text,"sourceType" text,"beneficiaryId" text,
         "amountCents" text,"dueDate" text,"daysLate" integer,
         category text,"memberCount" integer)
       WHERE r."eventId" IS NOT NULL`,
      [context.accountId, context.saveId, commandId, revision.toString(), career.worldDate, data]);
    await this.executor.query(
      `INSERT INTO event_outbox(event_id,account_id,save_id)
       SELECT r."eventId"::uuid,$1,$2 FROM jsonb_to_recordset($3::jsonb) AS r("eventId" text)
        WHERE r."eventId" IS NOT NULL`, [context.accountId, context.saveId, data]);
    const updated = await this.executor.query(
      `UPDATE save_finance_obligations o SET state='overdue'
       FROM jsonb_to_recordset($3::jsonb) AS r("obligationId" text)
       WHERE o.account_id=$1 AND o.save_id=$2 AND o.obligation_id=r."obligationId"::uuid
         AND o.state='scheduled'`, [context.accountId, context.saveId, data]);
    if (updated.rowCount !== rows.length) throw new Error("FINANCE_DUE_BATCH_STATE_CONFLICT");
  }

  async upsertObligationAlert(context: SaveContext, alert: FinanceObligationAlert, eventId: string): Promise<void> {
    await this.executor.query(
      `INSERT INTO save_finance_obligation_alerts
         (account_id,save_id,club_id,game_date,due_cents,cash_cents,shortfall_cents,state,event_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
       ON CONFLICT (account_id,save_id,club_id,game_date) DO UPDATE SET
         due_cents=EXCLUDED.due_cents,cash_cents=EXCLUDED.cash_cents,
         shortfall_cents=EXCLUDED.shortfall_cents,state=EXCLUDED.state,
         event_id=EXCLUDED.event_id,updated_at=clock_timestamp()`,
      [context.accountId, context.saveId, alert.clubId, alert.gameDate,
       alert.dueCents, alert.cashCents, alert.shortfallCents, alert.state, eventId]
    );
  }

  async clearObligationAlerts(context: SaveContext, clubId: string, gameDate: string, eventId: string): Promise<void> {
    await this.executor.query(
      `UPDATE save_finance_obligation_alerts SET due_cents=0,shortfall_cents=0,state='cleared',
          event_id=$4,updated_at=clock_timestamp()
        WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND game_date<=$5 AND state='open'`,
      [context.accountId, context.saveId, clubId, eventId, gameDate]
    );
  }

  async clearStaleObligationAlerts(context: SaveContext, clubId: string, beforeGameDate: string, eventId: string): Promise<void> {
    await this.executor.query(
      `UPDATE save_finance_obligation_alerts SET due_cents=0,shortfall_cents=0,state='cleared',
          event_id=$4,updated_at=clock_timestamp()
        WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND game_date<$5 AND state='open'`,
      [context.accountId, context.saveId, clubId, eventId, beforeGameDate]
    );
  }

  async readObligationAlert(context: SaveContext, clubId: string, gameDate: string): Promise<FinanceObligationAlert | null> {
    const result = await this.executor.query<{
      club_id: string; game_date: string; due_cents: string; cash_cents: string;
      shortfall_cents: string; state: "open" | "cleared";
    }>(
      `SELECT club_id,game_date::text,due_cents::text,cash_cents::text,shortfall_cents::text,state
         FROM save_finance_obligation_alerts
        WHERE account_id=$1 AND save_id=$2 AND club_id=$3 AND game_date<=$4 AND state='open'
        ORDER BY game_date DESC LIMIT 1`,
      [context.accountId, context.saveId, clubId, gameDate]
    );
    const row = result.rows[0];
    return row ? { clubId: row.club_id, gameDate: row.game_date, dueCents: row.due_cents,
      cashCents: row.cash_cents, shortfallCents: row.shortfall_cents, state: row.state } : null;
  }

  async listStaleObligationAlertClubs(context: SaveContext, gameDate: string): Promise<string[]> {
    const result = await this.executor.query<{ club_id: string }>(
      `SELECT club_id
         FROM save_finance_obligation_alerts
        WHERE account_id=$1 AND save_id=$2 AND state='open' AND game_date<$3
        GROUP BY club_id
        ORDER BY club_id COLLATE "C"`,
      [context.accountId, context.saveId, gameDate]
    );
    return result.rows.map((row) => row.club_id);
  }

  async listDueWork(saveId?: string, effectiveDate?: string): Promise<FinanceDueWork[]> {
    const result = await this.executor.query<{
      account_id: string; save_id: string; world_date: string; revision: string;
    }>(
      `SELECT s.account_id, s.id AS save_id, COALESCE($2::date,s.world_date)::text AS world_date, s.revision::text AS revision
         FROM saves s
        WHERE s.lifecycle_state='ready' AND s.world_date IS NOT NULL AND ($1::uuid IS NULL OR s.id=$1)
          AND ($2::date IS NOT NULL OR NOT EXISTS (SELECT 1 FROM save_world_advance_jobs j WHERE j.account_id=s.account_id AND j.save_id=s.id AND j.status IN ('accepted','running','recoverable','diagnostic')))
          AND (
            EXISTS (
              SELECT 1 FROM save_finance_obligations o
               WHERE o.account_id=s.account_id AND o.save_id=s.id
                 AND o.state='scheduled' AND o.due_date<=COALESCE($2::date,s.world_date)
            ) OR EXISTS (
              SELECT 1 FROM save_finance_obligation_alerts alert
               WHERE alert.account_id=s.account_id AND alert.save_id=s.id
                 AND alert.state='open' AND alert.game_date<COALESCE($2::date,s.world_date)
            )
          )
        ORDER BY s.world_date,s.id LIMIT 100`,
      [saveId ?? null, effectiveDate ?? null]
    );
    return result.rows.map((row) => ({ accountId: row.account_id, saveId: row.save_id,
      worldDate: row.world_date, revision: row.revision }));
  }

  async isAuthorizedProcessingDate(context: SaveContext, effectiveDate: string): Promise<boolean> {
    const result = await this.executor.query<{ present: boolean }>(`SELECT EXISTS(SELECT 1 FROM save_world_advance_jobs
      WHERE account_id=$1 AND save_id=$2 AND processing_date=$3::date AND status IN ('accepted','running','recoverable')) AS present`,
      [context.accountId,context.saveId,effectiveDate]);
    return result.rows[0]?.present ?? false;
  }

  async isWorldAdvanceProcessing(context: SaveContext): Promise<boolean> {
    const result = await this.executor.query<{ present: boolean }>(`SELECT EXISTS(SELECT 1 FROM save_world_advance_jobs
      WHERE account_id=$1 AND save_id=$2 AND status IN ('accepted','running','recoverable','diagnostic')) AS present`,
      [context.accountId,context.saveId]);
    return result.rows[0]?.present ?? false;
  }

  async isObligationSettlement(context: SaveContext, transactionId: string): Promise<boolean> {
    const result = await this.executor.query<{ exists: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM save_finance_obligations
                       WHERE account_id=$1 AND save_id=$2 AND settlement_transaction_id=$3) AS exists`,
      [context.accountId, context.saveId, transactionId]
    );
    return result.rows[0]?.exists ?? false;
  }

  private async toStoredTransaction(context: SaveContext, row: TransactionRow): Promise<FinanceStoredTransaction> {
    const entries = await this.executor.query<EntryRow>(
      `SELECT entry_number, club_id, account_code, amount_cents::text, counterparty_club_id
         FROM save_finance_entries
        WHERE account_id = $1 AND save_id = $2 AND transaction_id = $3
        ORDER BY entry_number`,
      [context.accountId, context.saveId, row.transaction_id]
    );
    return {
      transactionId: row.transaction_id,
      type: row.transaction_type,
      gameDate: row.game_date,
      amountCents: row.amount_cents,
      currency: row.currency,
      sourceType: row.source_type,
      sourceId: row.source_id,
      originalTransactionId: row.original_transaction_id,
      eventId: row.event_id,
      fingerprint: row.source_fingerprint,
      entries: entries.rows.map(toMovementEntry)
    };
  }

  private async readHistory(context: SaveContext, clubId: string, page: number, pageSize: number): Promise<{
    entriesTotal: string;
    entries: FinanceMovement[];
  }> {
    const movementsSql=`WITH movements AS (
      SELECT tx.transaction_id,tx.game_date,tx.recorded_at,jsonb_build_object(
                'transactionId', tx.transaction_id,
                'type', tx.transaction_type,
                'gameDate', tx.game_date::text,
                'amountCents', tx.amount_cents::text,
                'currency', tx.currency,
                'sourceType', tx.source_type,
                'sourceId', tx.source_id,
                'originalTransactionId', tx.original_transaction_id,
                'eventId', tx.event_id,
                'entries', jsonb_agg(jsonb_build_object(
                  'entryNumber', entry.entry_number,
                  'clubId', entry.club_id,
                  'accountCode', entry.account_code,
                  'amountCents', entry.amount_cents::text,
                  'counterpartyClubId', entry.counterparty_club_id
                ) ORDER BY entry.entry_number)
              ) AS movement
         FROM save_finance_transactions tx
         JOIN save_finance_entries entry
           ON entry.account_id = tx.account_id AND entry.save_id = tx.save_id
          AND entry.transaction_id = tx.transaction_id
        WHERE tx.account_id = $1 AND tx.save_id = $2
          AND EXISTS (
            SELECT 1 FROM save_finance_entries club_entry
             WHERE club_entry.account_id = tx.account_id AND club_entry.save_id = tx.save_id
               AND club_entry.transaction_id = tx.transaction_id AND club_entry.club_id = $3
          )
        GROUP BY tx.transaction_id
      UNION ALL
      SELECT md5(jsonb_build_array(p.event_id,p.club_id,v.category)::text)::uuid,
        p.posted_game_date,p.recorded_at,jsonb_build_object(
          'transactionId',md5(jsonb_build_array(p.event_id,p.club_id,v.category)::text)::uuid,
          'type',CASE WHEN v.cash_cents>0 THEN 'obligation_receipt' ELSE 'obligation_payment' END,
          'gameDate',p.posted_game_date::text,'amountCents',abs(v.cash_cents)::text,
          'currency','BRL','sourceType','finance.ai-daily-summary',
          'sourceId',jsonb_build_array(p.club_id,p.competence::text,p.due_date::text,v.category)::text,
          'originalTransactionId',NULL,'eventId',p.event_id,
          'entries',jsonb_build_array(
            jsonb_build_object('entryNumber',1,'clubId',p.club_id,'accountCode','cash',
              'amountCents',v.cash_cents::text,'counterpartyClubId',NULL),
            jsonb_build_object('entryNumber',2,'clubId',p.club_id,
              'accountCode',CASE WHEN v.cash_cents>0 THEN 'operational_revenue' ELSE 'operational_expense' END,
              'amountCents',(-v.cash_cents)::text,'counterpartyClubId',NULL)))
      FROM save_finance_ai_daily_postings p CROSS JOIN LATERAL (VALUES
        ('direitos_tv'::text,p.tv_cents),('patrocinio'::text,p.sponsor_cents),
        ('salario_jogadores'::text,-p.paid_player_salary_cents),
        ('salario_funcionarios'::text,-p.paid_staff_salary_cents)
      ) v(category,cash_cents)
      WHERE p.account_id=$1 AND p.save_id=$2 AND p.club_id=$3
        AND p.journal_version=0 AND v.cash_cents<>0
      UNION ALL
      SELECT md5(jsonb_build_array(l.event_id,l.club_id,l.category)::text)::uuid,
        l.payment_date,l.recorded_at,jsonb_build_object(
          'transactionId',md5(jsonb_build_array(l.event_id,l.club_id,l.category)::text)::uuid,
          'type','obligation_payment','gameDate',l.payment_date::text,
          'amountCents',l.amount_cents::text,'currency','BRL',
          'sourceType','finance.ai-late-summary',
          'sourceId',jsonb_build_array(l.club_id,l.competence::text,l.due_date::text,l.category)::text,
          'originalTransactionId',NULL,'eventId',l.event_id,
          'entries',jsonb_build_array(
            jsonb_build_object('entryNumber',1,'clubId',l.club_id,'accountCode','cash',
              'amountCents',(-l.amount_cents)::text,'counterpartyClubId',NULL),
            jsonb_build_object('entryNumber',2,'clubId',l.club_id,'accountCode','operational_expense',
              'amountCents',l.amount_cents::text,'counterpartyClubId',NULL)))
      FROM save_finance_ai_late_settlements l
      WHERE l.account_id=$1 AND l.save_id=$2 AND l.club_id=$3 AND l.journal_version=0
      UNION ALL
      SELECT md5(jsonb_build_array(j.event_id,j.club_id,j.source_kind,j.competence,
        j.due_date,j.payment_date,j.category)::text)::uuid,
        j.payment_date,min(j.recorded_at),jsonb_build_object(
          'transactionId',md5(jsonb_build_array(j.event_id,j.club_id,j.source_kind,
            j.competence,j.due_date,j.payment_date,j.category)::text)::uuid,
          'type',CASE WHEN max(j.amount_cents) FILTER(WHERE j.entry_number=1)>0
            THEN 'obligation_receipt' ELSE 'obligation_payment' END,
          'gameDate',j.payment_date::text,
          'amountCents',abs(max(j.amount_cents) FILTER(WHERE j.entry_number=1))::text,
          'currency','BRL',
          'sourceType',CASE WHEN j.source_kind='due' THEN 'finance.ai-daily-summary'
            ELSE 'finance.ai-late-summary' END,
          'sourceId',jsonb_build_array(j.club_id,j.competence::text,j.due_date::text,j.category)::text,
          'originalTransactionId',NULL,'eventId',j.event_id,
          'entries',jsonb_agg(jsonb_build_object(
            'entryNumber',j.entry_number,'clubId',j.club_id,'accountCode',j.account_code,
            'amountCents',j.amount_cents::text,'counterpartyClubId',NULL)
            ORDER BY j.entry_number))
      FROM save_finance_ai_journal_entries j
      WHERE j.account_id=$1 AND j.save_id=$2 AND j.club_id=$3
      GROUP BY j.event_id,j.club_id,j.competence,j.due_date,j.source_kind,
        j.payment_date,j.category
    )`;
    const count=await this.executor.query<{entries_total:string}>(movementsSql+
      ` SELECT count(*)::text AS entries_total FROM movements`,
      [context.accountId,context.saveId,clubId]);
    const result=await this.executor.query<{movement:MovementJsonRow}>(movementsSql+
      ` SELECT movement FROM movements ORDER BY game_date DESC,recorded_at DESC,transaction_id
        LIMIT $4 OFFSET $5`,
      [context.accountId,context.saveId,clubId,pageSize,(page-1)*pageSize]);
    return {
      entriesTotal: count.rows[0]?.entries_total ?? "0",
      entries: result.rows.map((row) => row.movement)
    };
  }
}

function toMovementEntry(row: EntryRow) {
  return {
    entryNumber: row.entry_number,
    clubId: row.club_id,
    accountCode: row.account_code,
    amountCents: row.amount_cents,
    counterpartyClubId: row.counterparty_club_id
  };
}

function toFinanceObligation(row: ObligationRow): FinanceObligation {
  return {
    obligationId: row.obligation_id,
    accountId: row.account_id,
    saveId: row.save_id,
    clubId: row.club_id,
    direction: row.direction,
    perspective: row.perspective,
    payerClubId: row.payer_club_id,
    counterpartyType: row.counterparty_type,
    counterpartyId: row.counterparty_id,
    counterpartyName: row.counterparty_name,
    beneficiaryId: row.beneficiary_id,
    beneficiaryName: row.beneficiary_name,
    ...(row.beneficiary_sort_key === undefined ? {} : { beneficiarySortKey: row.beneficiary_sort_key }),
    category: row.category,
    sourceType: row.source_type,
    sourceId: row.source_id,
    originFingerprint: row.origin_fingerprint,
    ...(row.ai_payroll_member_count === undefined ? {} : { aiPayrollMemberCount: row.ai_payroll_member_count }),
    installmentNumber: row.installment_number,
    amountCents: row.amount_cents,
    currency: row.currency,
    dueDate: row.due_date,
    state: row.state,
    createdGameDate: row.created_game_date,
    createdEventId: row.created_event_id,
    settledGameDate: row.settled_game_date,
    settlementTransactionId: row.settlement_transaction_id,
    settlementEventId: row.settlement_event_id,
    settledByType: row.settled_by_type,
    settledById: row.settled_by_id
  };
}
