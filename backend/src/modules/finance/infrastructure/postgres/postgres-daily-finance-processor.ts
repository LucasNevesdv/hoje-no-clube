import type { SaveContext } from '../../../save-context/domain/model.js';
import type { IdGenerator, PayloadHasher } from '../../../save-context/application/ports.js';
import type { PostgresQueryExecutor } from '../../../save-context/infrastructure/postgres/postgres-transaction.js';
import type { WorldTimeTransaction } from '../../../world-time/application/ports.js';
import { planDailyFinance } from '../../application/daily-finance-plan.js';
import { compactAiFinancePlan } from '../../application/compact-ai-finance-plan.js';
import type { FinanceStore } from '../../application/ports.js';
import { PostgresDailyFinanceLoader } from './postgres-daily-finance-loader.js';
import { PostgresDailyFinanceWriter } from './postgres-daily-finance-writer.js';

type FinanceWorldTransaction = WorldTimeTransaction & PostgresQueryExecutor & { finance: FinanceStore };

/** Called only inside the calendar transaction after the save and job are locked. */
export class PostgresDailyFinanceProcessor {
  constructor(private readonly ids: IdGenerator, private readonly hasher: PayloadHasher,
    private readonly collectCardinality = false, private readonly measureDeferredConstraints = false,
    private readonly collectTransactionIdentity = false) {}

  async process(transaction: WorldTimeTransaction, context: SaveContext, gameDate: string,
    effectiveDate: string | null): Promise<{ changed: boolean; finalRevision: string;
      readMs: number; calculationMs: number; writeMs: number;
      identityQueryMs?: number;
      readStages: Record<string, number>; calculationStages: Record<string, number>;
      writeStages: Record<string, number>;
      transactionIdentity?: { backendPid: string; xid: string };
      cardinality?: {
        receipts: number; events: number; newObligations: number;
        newObligationsBySourceAndDirection: Record<string, number>;
        settlements: number; overdue: number; alerts: number;
        progressEntries: number; progressRows: number;
        aiPayrollGroups: number; aiPayrollDetails: number;
        aiRevenueGroups: number; aiRevenueDetails: number; aiDailyPostings: number;
        aiLateSettlements: number;
      } }> {
    const tx = transaction as FinanceWorldTransaction;
    if (!tx.finance || typeof tx.query !== 'function') throw new Error('FINANCE_DAILY_TRANSACTION_NOT_COMPOSED');
    const readStarted = performance.now();
    const current = await tx.finance.getCareer(context);
    if (!current || current.state !== 'ready') throw new Error('FINANCE_DAILY_CAREER_NOT_READY');
    const loaded = await new PostgresDailyFinanceLoader(tx, tx.finance, this.hasher)
      .load(context, current, gameDate);
    const calculationStarted = performance.now();
    const compacted = compactAiFinancePlan(planDailyFinance({ career: current, ...loaded,
      gameDate, effectiveDate, ids: this.ids, hasher: this.hasher }));
    const plan = compacted.plan;
    const cardinality = this.collectCardinality ? (() => {
      const newObligationsBySourceAndDirection: Record<string, number> = {};
      for (const obligation of plan.obligations) {
        const key = `${obligation.input.sourceType}:${obligation.input.direction}`;
        newObligationsBySourceAndDirection[key] = (newObligationsBySourceAndDirection[key] ?? 0) + 1;
      }
      return {
        receipts: plan.receipts.length,
        events: plan.events.length,
        newObligations: plan.obligations.length,
        newObligationsBySourceAndDirection,
        settlements: plan.settlements.length,
        overdue: plan.overdue.length,
        alerts: plan.alerts.length,
        progressEntries: plan.progress.length,
        progressRows: new Set(plan.progress.map(row => row.stage)).size,
        aiPayrollGroups: plan.aiPayrollGroups.length,
        aiPayrollDetails: 0,
        aiRevenueGroups: plan.aiRevenueGroups.length,
        aiRevenueDetails: 0,
        aiDailyPostings: compacted.postings.length,
        aiLateSettlements: compacted.lateSettlements.length
      };
    })() : undefined;
    const writeStarted = performance.now();
    const changed = plan.receipts.length > 0 || plan.progress.length > 0 ||
      plan.settlements.length > 0 || plan.overdue.length > 0 || plan.alerts.length > 0;
    const writeStages = changed ? await new PostgresDailyFinanceWriter(tx, this.collectCardinality,
      this.measureDeferredConstraints).write(context, current, plan,
        compacted.postings, compacted.lateSettlements) : {};
    let transactionIdentity: { backendPid: string; xid: string } | undefined;
    let identityQueryMs = 0;
    if (this.collectTransactionIdentity) {
      const identityQueryStarted = performance.now();
      transactionIdentity = (await tx.query<{ backendPid: string; xid: string }>(
        'SELECT pg_backend_pid()::text AS "backendPid",pg_current_xact_id()::text AS xid')).rows[0];
      identityQueryMs = performance.now() - identityQueryStarted;
    }
    if (this.collectTransactionIdentity && !transactionIdentity)
      throw new Error('FINANCE_DAILY_DIAGNOSTIC_TRANSACTION_IDENTITY_MISSING');
    return { changed, finalRevision: plan.finalRevision,
      readMs: calculationStarted - readStarted, calculationMs: writeStarted - calculationStarted,
      writeMs: performance.now() - writeStarted - identityQueryMs, readStages: loaded.readStages,
      calculationStages: plan.calculationStages, writeStages,
      ...(transactionIdentity ? { transactionIdentity } : {}),
      ...(this.collectTransactionIdentity ? { identityQueryMs } : {}),
      ...(cardinality ? { cardinality } : {}) };
  }
}
