import type { SaveContext } from '../../../save-context/domain/model.js';
import type { IdGenerator, PayloadHasher } from '../../../save-context/application/ports.js';
import type { PostgresQueryExecutor } from '../../../save-context/infrastructure/postgres/postgres-transaction.js';
import type { WorldTimeTransaction } from '../../../world-time/application/ports.js';
import { planDailyFinance } from '../../application/daily-finance-plan.js';
import type { FinanceStore } from '../../application/ports.js';
import { PostgresDailyFinanceLoader } from './postgres-daily-finance-loader.js';
import { PostgresDailyFinanceWriter } from './postgres-daily-finance-writer.js';

type FinanceWorldTransaction = WorldTimeTransaction & PostgresQueryExecutor & { finance: FinanceStore };

/** Called only inside the calendar transaction after the save and job are locked. */
export class PostgresDailyFinanceProcessor {
  constructor(private readonly ids: IdGenerator, private readonly hasher: PayloadHasher) {}

  async process(transaction: WorldTimeTransaction, context: SaveContext, gameDate: string,
    effectiveDate: string | null): Promise<{ changed: boolean; finalRevision: string;
      readMs: number; calculationMs: number; writeMs: number;
      readStages: Record<string, number>; calculationStages: Record<string, number>;
      writeStages: Record<string, number> }> {
    const tx = transaction as FinanceWorldTransaction;
    if (!tx.finance || typeof tx.query !== 'function') throw new Error('FINANCE_DAILY_TRANSACTION_NOT_COMPOSED');
    const readStarted = performance.now();
    const current = await tx.finance.getCareer(context);
    if (!current || current.state !== 'ready') throw new Error('FINANCE_DAILY_CAREER_NOT_READY');
    const loaded = await new PostgresDailyFinanceLoader(tx, tx.finance, this.hasher)
      .load(context, current, gameDate);
    const calculationStarted = performance.now();
    const plan = planDailyFinance({ career: current, ...loaded, gameDate, effectiveDate,
      ids: this.ids, hasher: this.hasher });
    const writeStarted = performance.now();
    const changed = plan.receipts.length > 0 || plan.progress.length > 0 ||
      plan.settlements.length > 0 || plan.overdue.length > 0 || plan.alerts.length > 0;
    const writeStages = changed ? await new PostgresDailyFinanceWriter(tx).write(context, current, plan) : {};
    return { changed, finalRevision: plan.finalRevision,
      readMs: calculationStarted - readStarted, calculationMs: writeStarted - calculationStarted,
      writeMs: performance.now() - writeStarted, readStages: loaded.readStages,
      calculationStages: plan.calculationStages, writeStages };
  }
}
