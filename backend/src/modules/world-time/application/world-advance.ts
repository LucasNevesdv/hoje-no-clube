import type { SaveContext } from "../../save-context/domain/model.js";
import type { UnitOfWork, IdGenerator, PayloadHasher } from "../../save-context/application/ports.js";
import { executeIdempotentCommand } from "../../save-context/application/use-cases/execute-idempotent-command.js";
import { SaveRevisionConflictError } from "../../save-context/application/errors.js";
import { calendarDate, shiftCalendarMonths, contractSixMonthThreshold } from "../../tactics/domain/contract-dates.js";
import { nextCivilDay, nextSalaryDue } from "../domain/calendar.js";
import { generateRecurringInputs } from "../../finance/application/recurring-inputs.js";
import { FinanceObligationOriginConflictError } from "../../finance/domain/obligations.js";
import { IdempotencyConflictError } from "../../save-context/application/errors.js";
import type { EffectiveSalaryTerm } from "../../finance/domain/recurring-contracts.js";
import type { WorldAdvanceJobQueue, WorldAdvanceJobRecord, WorldAdvanceRosterContract, WorldAdvanceSaveRecord, WorldAdvanceStatus, WorldTimeTransaction } from "./ports.js";
import { isDiagnosticWorldAdvanceFailure } from "./failure-classification.js";

type JobRow = WorldAdvanceJobRecord;
type SaveRow = WorldAdvanceSaveRecord;
type Status = WorldAdvanceStatus;
type DailyFinanceCardinality = {
  receipts: number; events: number; newObligations: number;
  newObligationsBySourceAndDirection: Record<string, number>;
  settlements: number; overdue: number; alerts: number;
  progressEntries: number; progressRows: number;
  aiPayrollGroups: number; aiPayrollDetails: number;
  aiRevenueGroups: number; aiRevenueDetails: number;
};
interface DailyFinanceProcessor {
  process(tx: WorldTimeTransaction, context: SaveContext, gameDate: string,
    effectiveDate: string | null): Promise<{ changed: boolean; finalRevision: string;
      readMs: number; calculationMs: number; writeMs: number;
      identityQueryMs?: number;
      cardinality?: DailyFinanceCardinality;
      transactionIdentity?: { backendPid: string; xid: string };
      readStages?: Record<string, number>; calculationStages?: Record<string, number>;
      writeStages?: Record<string, number> }>;
}
export interface AdvanceJob { id: string; saveId: string; originDate: string; targetDate: string; worldDate: string; status: Status; steps: number; manualMatchId: string | null; failureCode: string | null; }
export class WorldAdvanceError extends Error { constructor(readonly code: string) { super(code); } }
const mapJob = (row: JobRow): AdvanceJob => ({ id: row.id, saveId: row.save_id, originDate: row.origin_date, targetDate: row.target_date, worldDate: row.cursor_date, status: row.status, steps: row.steps, manualMatchId: row.stop_match_id, failureCode: row.failure_code });
const knownContract = (player: WorldAdvanceRosterContract): player is WorldAdvanceRosterContract & { startsOn: string; endsOn: string } =>
  !!calendarDate(player.startsOn) && !!calendarDate(player.endsOn) && player.startsOn! < player.endsOn!;

/** Each worker call does one bounded financial batch or one confirmed civil day. */
export class WorldAdvance {
  constructor(private readonly jobs: WorldAdvanceJobQueue, private readonly unitOfWork: UnitOfWork<WorldTimeTransaction>,
    private readonly ids: IdGenerator, private readonly hasher: PayloadHasher,
    private readonly recurring: { runStep(options: { saveId?: string; effectiveDate?: string }): Promise<{ claimed: boolean; blocked?: Array<{ saveId: string; reason: string }> }> },
    private readonly due: { runStep(options: { saveId?: string; effectiveDate?: string }): Promise<{ claimed: boolean }> },
    private readonly daily?: DailyFinanceProcessor, private readonly dailyDiagnostics = false) {}

  async state(context: SaveContext): Promise<{ worldDate: string; revision: string; nextMatch: { id: string; date: string } | null; job: AdvanceJob | null;
    nextCommitment: { date: string; kind: "match" | "finance" | "contract" } | null;
    contractAlerts: Array<{ occurrenceId: string; name: string; thresholdDate: string; endsOn: string }> }> {
    return this.unitOfWork.execute(async tx => {
    const row = await tx.worldTime.readSave(context);
    if (!row || row.lifecycle_state !== "ready" || !row.world_date) throw new WorldAdvanceError("CAREER_NOT_READY");
    const match = await tx.worldTime.readNextMatch(context, row.club_id, row.world_date);
    const roster = await tx.worldTime.readRosterContracts(context, row.club_id);
    const nextCommitment = await this.findNextCommitment(tx, context, row, match?.match_date ?? null, roster);
    const job = await tx.worldTime.readLatestJob(context);
    const currentTerms = new Map(roster.filter(knownContract).filter(player => player.endsOn > row.world_date &&
      player.startsOn <= row.world_date).map(player => {
      const threshold = contractSixMonthThreshold(player.endsOn);
      return [player.occurrenceId, {
        termKey: this.hasher.hash({ clubId: row.club_id, occurrenceId: player.occurrenceId,
          startsOn: player.startsOn, endsOn: player.endsOn }),
        thresholdDate: player.startsOn > threshold ? player.startsOn : threshold,
        endsOn: player.endsOn
      }] as const;
    }));
    const alerts = (await tx.worldTime.readActiveAlerts(context, [...currentTerms.keys()]))
      .filter(alert => {
        const term = currentTerms.get(alert.occurrenceId);
        return term && alert.termKey === term.termKey && alert.endsOn === term.endsOn &&
          alert.thresholdDate >= term.thresholdDate && alert.thresholdDate <= row.world_date;
      }).slice(0, 100).map(alert => ({ occurrenceId: alert.occurrenceId, name: alert.name,
        thresholdDate: alert.thresholdDate, endsOn: alert.endsOn }));
    return { worldDate: row.world_date, revision: row.revision, nextMatch: match ? { id: match.match_id, date: match.match_date } : null,
      job: job ? mapJob(job) : null, nextCommitment, contractAlerts: alerts };
    }, { isolationLevel: "REPEATABLE READ", readOnly: true });
  }

  async request(context: SaveContext, key: string, expectedRevision: bigint, expectedWorldDate?: string): Promise<{
    job: AdvanceJob | null; replayed: boolean; noCommitment: boolean; alertsUpdated: boolean }> {
    if (expectedWorldDate !== undefined && !calendarDate(expectedWorldDate))
      throw new WorldAdvanceError("EXPECTED_WORLD_DATE_REQUIRED");
    const requestStartedAt = new Date().toISOString();
    const requestStarted = performance.now();
    const result = await this.requestInternal(context, key, expectedRevision,
      expectedWorldDate, null, expectedWorldDate === undefined);
    if (this.dailyDiagnostics && result.job) console.info('FUTEBAS_C5_JOB_ACCEPTED ' + JSON.stringify({
      jobId: result.job.id, requestStartedAt, acceptedAt: new Date().toISOString(),
      requestMs: performance.now() - requestStarted,
      targetDate: result.job.targetDate, replayed: result.replayed
    }));
    return result;
  }

  async retry(context: SaveContext, key: string, jobId: string): Promise<{ job: AdvanceJob; replayed: boolean }> {
    if (!key.trim()) throw new WorldAdvanceError("IDEMPOTENCY_KEY_REQUIRED");
    return this.unitOfWork.execute(async tx => {
      const save = await tx.saves.lockAndFind(context);
      if (!save) throw new WorldAdvanceError("CAREER_NOT_READY");
      const command = await executeIdempotentCommand(tx, context, {
        idempotencyKey: key, commandType: "world.advance-retry", schemaVersion: 1,
        // Retry is scoped to the immutable job id, not the current save revision.
        expectedRevision: 0n, payload: { jobId }
      }, async ({ transaction }) => {
        const job = await transaction.worldTime.retryRecoverableJob(context, jobId);
        if (!job) throw new WorldAdvanceError("ADVANCE_JOB_NOT_FOUND");
        if (job.status === "diagnostic") throw new WorldAdvanceError("ADVANCE_DIAGNOSTIC");
        return { jobId: job.id };
      }, this.ids, this.hasher);
      const job = await tx.worldTime.readJob((command.result as { jobId: string }).jobId);
      if (!job || job.account_id !== context.accountId || job.save_id !== context.saveId) throw new WorldAdvanceError("ADVANCE_JOB_NOT_FOUND");
      return { job: mapJob(job), replayed: command.replayed };
    });
  }

  /** Internal transition; no HTTP route accepts an arbitrary club target. */
  async transitionControlledClub(context: SaveContext, key: string, expectedRevision: bigint,
    targetClubId: string): Promise<{ fromClubId: string; toClubId: string; revision: string; epoch: string; replayed: boolean }> {
    return this.unitOfWork.execute(async tx => {
      const command = await executeIdempotentCommand(tx, context, {
        idempotencyKey: key, commandType: "world.controlled-club-transition", schemaVersion: 1,
        expectedRevision, payload: { targetClubId }
      }, async ({ transaction, commandId }) => {
        const save = await transaction.worldTime.readSave(context);
        if (!save || save.lifecycle_state !== "ready" || !save.world_date || !save.club_id)
          throw new WorldAdvanceError("CAREER_NOT_READY");
        if (BigInt(save.revision) !== expectedRevision)
          throw new SaveRevisionConflictError(expectedRevision.toString(), save.revision);
        if (await transaction.worldTime.hasActiveJob(context)) throw new WorldAdvanceError("ADVANCE_ALREADY_RUNNING");
        if (!targetClubId.trim() || targetClubId.length > 200 ||
          !(await transaction.worldTime.isClubInCareer(context, targetClubId)))
          throw new WorldAdvanceError("TARGET_CLUB_INVALID");
        if (targetClubId === save.club_id) throw new WorldAdvanceError("CLUB_ALREADY_CONTROLLED");
        const changed = await transaction.worldTime.transitionControlledClub(context, save.club_id, targetClubId,
          expectedRevision, commandId);
        if (!changed) throw new SaveRevisionConflictError(expectedRevision.toString(), save.revision);
        await transaction.events.append(context, { eventType: "world.controlled-club-transitioned", schemaVersion: 1,
          correlationId: commandId, causationId: commandId, aggregateRevision: changed.revision, eventIndex: 0,
          effectiveGameDate: save.world_date, payload: { fromClubId: save.club_id, toClubId: targetClubId,
            controlEpoch: changed.epoch.toString() } });
        return { fromClubId: save.club_id, toClubId: targetClubId, revision: changed.revision.toString(),
          epoch: changed.epoch.toString() };
      }, this.ids, this.hasher);
      return { ...command.result as { fromClubId: string; toClubId: string; revision: string; epoch: string },
        replayed: command.replayed };
    });
  }

  /** Only test harnesses may call this method; no HTTP route exposes an arbitrary target. */
  async requestUntilForTest(context: SaveContext, key: string, expectedRevision: bigint, target: string,
    expectedWorldDate?: string) {
    if (!calendarDate(target)) throw new WorldAdvanceError("INVALID_TARGET_DATE");
    const current = expectedWorldDate ?? (await this.state(context)).worldDate;
    return this.requestInternal(context, key, expectedRevision, current, target);
  }

  private async requestInternal(context: SaveContext, key: string, expectedRevision: bigint,
    expectedWorldDate: string | undefined, testTarget: string | null, legacyPayload = false) {
    if (!legacyPayload && !expectedWorldDate) throw new WorldAdvanceError("EXPECTED_WORLD_DATE_REQUIRED");
    return this.unitOfWork.execute(async (tx) => {
      // Receipts created before expectedWorldDate entered the request hash must
      // remain replayable after an upgrade, including after the day has advanced.
      if (!await tx.saves.lockAndFind(context)) throw new WorldAdvanceError("CAREER_NOT_READY");
      await tx.commandReceipts.lockKey(context, key);
      const legacyReceipt = await tx.commandReceipts.findByKey(context, key);
      const legacyHash = this.hasher.hash({ commandType: "world.advance-request", schemaVersion: 1,
        expectedRevision: expectedRevision.toString(), payload: { testTarget } });
      if (legacyReceipt?.commandType === "world.advance-request" &&
          legacyReceipt.schemaVersion === 1 && legacyReceipt.expectedRevision === expectedRevision &&
          legacyReceipt.payloadHash === legacyHash) {
        const result = legacyReceipt.result as { jobId: string | null; noCommitment: boolean; alertsUpdated: boolean };
        const job = result.jobId ? await tx.worldTime.readJob(result.jobId) : null;
        if (job && (job.account_id !== context.accountId || job.save_id !== context.saveId ||
            (expectedWorldDate !== undefined && job.origin_date !== expectedWorldDate)))
          throw new IdempotencyConflictError();
        if (!job && expectedWorldDate !== undefined &&
            await tx.worldTime.readContractAlertReceiptDate(context, legacyReceipt.commandId) !== expectedWorldDate)
          throw new IdempotencyConflictError();
        return { job: job ? mapJob(job) : null, replayed: true,
          noCommitment: result.noCommitment, alertsUpdated: result.alertsUpdated };
      }
      const command = await executeIdempotentCommand(tx, context, {
        idempotencyKey: key, commandType: "world.advance-request", schemaVersion: 1, expectedRevision,
        payload: legacyPayload ? { testTarget } : { expectedWorldDate: expectedWorldDate ?? "", testTarget }
      }, async ({ transaction, commandId }) => {
        const row = await transaction.worldTime.readSave(context);
        if (!row || row.lifecycle_state !== "ready" || !row.world_date) throw new WorldAdvanceError("CAREER_NOT_READY");
        if (expectedWorldDate && row.world_date !== expectedWorldDate)
          throw new SaveRevisionConflictError(expectedRevision.toString(), row.revision);
        const currentRevision = BigInt(row.revision);
        if (currentRevision !== expectedRevision) {
          if (currentRevision < expectedRevision ||
              !await transaction.worldTime.hasOnlyRecurringBatchEventsBetween(context, expectedRevision, currentRevision)) {
            throw new SaveRevisionConflictError(expectedRevision.toString(), row.revision);
          }
        }
        if (await transaction.worldTime.hasActiveJob(context)) throw new WorldAdvanceError("ADVANCE_ALREADY_RUNNING");
        const match = await transaction.worldTime.readNextMatch(context, row.club_id, row.world_date);
        const nextMatch = match?.match_date ?? null;
        const nextCommitment = await this.findNextCommitment(transaction, context, row, nextMatch);
        if (!testTarget && nextCommitment?.kind === "contract" && nextCommitment.date === row.world_date) {
          const roster = await transaction.worldTime.readRosterContracts(context, row.club_id);
          const changed = await this.reconcileAlerts(transaction, context, row.club_id, row.world_date, row.world_date, roster);
          if (!changed) throw new WorldAdvanceError("ALERT_ALREADY_RECORDED");
          const revision = await transaction.saves.advanceRevision(context, BigInt(row.revision));
          await transaction.events.append(context, { eventType: "world.contract-alerts-recorded", schemaVersion: 1,
            correlationId: commandId, causationId: commandId, aggregateRevision: revision, eventIndex: 0,
            effectiveGameDate: row.world_date, payload: { worldDate: row.world_date } });
          return { jobId: null, noCommitment: false, alertsUpdated: true };
        }
        // A player command confirms exactly one civil day. Commitments remain
        // visible through state(), but never batch multiple days into a job.
        const target = testTarget ?? nextCivilDay(row.world_date);
        if (target <= row.world_date) throw new WorldAdvanceError("MANUAL_MATCH_PENDING");
        if (nextMatch && target > nextMatch) throw new WorldAdvanceError("MANUAL_MATCH_BARRIER");
        const id = this.ids.next();
        await transaction.worldTime.insertJob(context, id, key, row.revision, row.world_date, target);
        return { jobId: id, noCommitment: false, alertsUpdated: false };
      }, this.ids, this.hasher);
      const result = command.result as { jobId: string | null; noCommitment: boolean; alertsUpdated: boolean };
      const job = result.jobId ? await tx.worldTime.readJob(result.jobId) : null;
      return { job: job ? mapJob(job) : null, replayed: command.replayed,
        noCommitment: result.noCommitment, alertsUpdated: result.alertsUpdated };
    });
  }

  private async findNextCommitment(tx: WorldTimeTransaction, context: SaveContext, save: SaveRow, matchDate: string | null,
    rosterInput?: WorldAdvanceRosterContract[]): Promise<{ date: string; kind: "match" | "finance" | "contract" } | null> {
    const candidates: Array<{ date: string; kind: "match" | "finance" | "contract" }> = [];
    if (matchDate && matchDate >= save.world_date) candidates.push({ date: matchDate, kind: "match" });
    const due = await tx.worldTime.readNextDueDate(context, save.world_date);
    if (due) candidates.push({ date: due, kind: "finance" });
    const revenue = await tx.worldTime.readRevenueProjection(context, save.club_id);
    if (revenue) {
      const firstMonth = `${save.world_date.slice(0,7)}-01`;
      // Include the same month next year when this year's annual installment is already due.
      for (let index = 0; index <= 12; index += 1) {
        const competence = shiftCalendarMonths(firstMonth,index);
        const projected = generateRecurringInputs({ origin: revenue.origin, clubs: [revenue.club], terms: [] },
          competence.slice(0,7), "schedule", this.hasher);
        for (const installment of projected) {
          if (installment.dueDate > save.world_date) candidates.push({ date: installment.dueDate, kind: "finance" });
        }
      }
    }
    const roster = rosterInput ?? await tx.worldTime.readRosterContracts(context, save.club_id);
    const terms: EffectiveSalaryTerm[] = roster.filter(knownContract).filter(player => BigInt(player.monthlySalaryCents)>0n)
      .map(player => ({ termId: `roster:${player.occurrenceId}`, kind: "player", subjectId: player.occurrenceId,
        subjectName: player.occurrenceId, clubId: save.club_id, startsOn: player.startsOn!, endsOn: player.endsOn!,
        monthlySalaryCents: player.monthlySalaryCents }));
    terms.push(...await tx.worldTime.readSalaryTerms(context, save.club_id, save.world_date));
    for (const term of terms) {
      const due = nextSalaryDue(term, save.world_date);
      if (due) candidates.push({ date: due, kind: "finance" });
    }
    const pendingAlerts: Array<{ occurrenceId: string; termKey: string; thresholdDate: string; endsOn: string }> = [];
    for (const player of roster.filter(knownContract)) {
      const end = player.endsOn;
      const threshold = contractSixMonthThreshold(end);
      const effectiveThreshold = player.startsOn > threshold ? player.startsOn : threshold;
      if (effectiveThreshold > save.world_date && effectiveThreshold < end) candidates.push({ date: effectiveThreshold, kind: "contract" });
      else if (effectiveThreshold <= save.world_date && save.world_date < end) {
        pendingAlerts.push({ occurrenceId: player.occurrenceId,
          termKey: this.hasher.hash({ clubId: save.club_id, occurrenceId: player.occurrenceId,
            startsOn: player.startsOn, endsOn: end }), thresholdDate: effectiveThreshold, endsOn: end });
      }
    }
    if (pendingAlerts.length) {
      const active = await tx.worldTime.readStoredAlerts(context);
      if (pendingAlerts.some(term => !active.some(alert => alert.occurrence_id === term.occurrenceId &&
        alert.term_key === term.termKey && alert.ends_on === term.endsOn &&
        alert.threshold_date >= term.thresholdDate && alert.threshold_date <= save.world_date))) {
        candidates.push({ date: save.world_date, kind: "contract" });
      }
    }
    return candidates.sort((a,b) => a.date.localeCompare(b.date) || ({ finance: 0, contract: 1, match: 2 }[a.kind] - { finance: 0, contract: 1, match: 2 }[b.kind]))[0] ?? null;
  }

  async runStep(saveId?: string): Promise<{ claimed: boolean; jobId?: string; status?: Status }> {
    const owner = this.ids.next();
    const claimStartedAt = new Date().toISOString();
    const claimStarted = performance.now();
    const job = await this.jobs.claim(saveId ?? null, owner);
    if (this.dailyDiagnostics && job) console.info('FUTEBAS_C5_CLAIM_END ' + JSON.stringify({
      startedAt: claimStartedAt, endedAt: new Date().toISOString(), claimMs: performance.now() - claimStarted,
      claimed: Boolean(job), ...(job ? { jobId: job.id } : {})
    }));
    if (!job) return { claimed: false };
    try {
      if (this.daily) {
        const step = await this.runAtomicDay(job, owner);
        if (step.release) await this.release(job.id, owner);
        if (step.release && this.dailyDiagnostics) console.info('FUTEBAS_C5_CURRENT_FINANCE_COMMIT ' + JSON.stringify({
          saveId: job.save_id, jobId: job.id, date: step.date, readMs: step.readMs,
          calculationMs: step.calculationMs, writeMs: step.writeMs,
          readStages: step.readStages, calculationStages: step.calculationStages, writeStages: step.writeStages,
          cardinality: step.cardinality, transactionIdentity: step.transactionIdentity,
          identityQueryMs: step.identityQueryMs,
          otherMs: step.otherMs, commitMs: step.commitMs
        }));
        if (step.dayCommitted && this.dailyDiagnostics) console.info('FUTEBAS_C5_DAY_COMMIT ' + JSON.stringify({
          saveId: job.save_id, jobId: job.id, date: step.date, readMs: step.readMs,
          calculationMs: step.calculationMs, writeMs: step.writeMs,
          readStages: step.readStages, calculationStages: step.calculationStages, writeStages: step.writeStages,
          cardinality: step.cardinality, transactionIdentity: step.transactionIdentity,
          identityQueryMs: step.identityQueryMs,
          otherMs: step.otherMs, commitMs: step.commitMs
        }));
        return { claimed: true, jobId: job.id, status: step.status };
      }
      if (!job.processing_date) {
        const currentRecurring = await this.recurring.runStep({ saveId: job.save_id });
        if (currentRecurring.blocked?.length) throw new WorldAdvanceError(`FINANCE_RECURRING_BLOCKED:${currentRecurring.blocked[0]?.reason}`);
        if (currentRecurring.claimed) { await this.release(job.id, owner); return { claimed: true, jobId: job.id, status: "running" }; }
        const currentDue = await this.due.runStep({ saveId: job.save_id });
        if (currentDue.claimed) { await this.release(job.id, owner); return { claimed: true, jobId: job.id, status: "running" }; }
        const status = await this.beginNextDay(job, owner);
        return { claimed: true, jobId: job.id, status };
      }
      const recurring = await this.recurring.runStep({ saveId: job.save_id, effectiveDate: job.processing_date });
      if (recurring.blocked?.length) throw new WorldAdvanceError(`FINANCE_RECURRING_BLOCKED:${recurring.blocked[0]?.reason}`);
      if (recurring.claimed) { await this.release(job.id, owner); return { claimed: true, jobId: job.id, status: "running" }; }
      const due = await this.due.runStep({ saveId: job.save_id, effectiveDate: job.processing_date });
      if (due.claimed) { await this.release(job.id, owner); return { claimed: true, jobId: job.id, status: "running" }; }
      const result = await this.advanceOneDay(job, owner);
      return { claimed: true, jobId: job.id, status: result };
    } catch (error) {
      const code = error instanceof WorldAdvanceError || error instanceof FinanceObligationOriginConflictError
        ? error.code : "WORLD_ADVANCE_STEP_FAILED";
      await this.jobs.fail(job.id, owner, isDiagnosticWorldAdvanceFailure(code) ? "diagnostic" : "recoverable", code);
      throw error;
    }
  }

  private async runAtomicDay(job: JobRow, owner: string): Promise<{ status: Status; release: boolean;
    dayCommitted: boolean; date: string; readMs: number; calculationMs: number;
    writeMs: number; readStages?: Record<string, number>;
    calculationStages?: Record<string, number>; writeStages?: Record<string, number>;
    cardinality?: DailyFinanceCardinality;
    transactionIdentity?: { backendPid: string; xid: string };
    identityQueryMs?: number;
    otherMs: number; commitMs: number }> {
    const started = performance.now();
    const atomicStartedAt = new Date().toISOString();
    if (this.dailyDiagnostics) console.info('FUTEBAS_C5_ATOMIC_START ' + JSON.stringify({
      jobId: job.id, date: job.processing_date ?? job.cursor_date, startedAt: atomicStartedAt
    }));
    const result = await this.unitOfWork.execute(async tx => {
      const context = { accountId: job.account_id, saveId: job.save_id };
      const save = await tx.saves.lockAndFind(context);
      if (!save) throw new WorldAdvanceError('SAVE_MISSING');
      if (!await tx.worldTime.lockClaimedJob(job.id, owner)) throw new WorldAdvanceError('JOB_LEASE_LOST');
      const row = await tx.worldTime.readSave(context);
      if (!row || row.lifecycle_state !== 'ready' || row.world_date !== job.cursor_date)
        throw new WorldAdvanceError('WORLD_DATE_DIVERGED');
      let next = job.processing_date;
      let latestRevision = save.revision;
      if (!next) {
        // An indexed eligibility query avoids loading the full world again for a
        // date whose recurring cursors, due work and stale alerts are drained.
        const current = await tx.worldTime.hasCurrentDayFinanceWork(context, row.world_date)
          ? await this.daily!.process(tx, context, row.world_date, null) : null;
        if (current?.changed) {
          return { status: 'running' as Status, release: true,
            dayCommitted: false, date: row.world_date, readMs: current.readMs,
            calculationMs: current.calculationMs, writeMs: current.writeMs,
            readStages: current.readStages, calculationStages: current.calculationStages,
            writeStages: current.writeStages, cardinality: current.cardinality,
            transactionIdentity: current.transactionIdentity,
            identityQueryMs: current.identityQueryMs,
            beforeCommitMs: performance.now() - started };
        }
        const barrier = await tx.worldTime.findMatchBarrier(context, row.club_id, row.world_date);
        if (barrier) {
          if (!await tx.worldTime.markManualStop(job.id, owner, barrier.match_id))
            throw new WorldAdvanceError('JOB_LEASE_LOST');
          return { status: 'manual_stop' as Status, release: false,
            dayCommitted: false, date: row.world_date, readMs: current?.readMs ?? 0,
            calculationMs: current?.calculationMs ?? 0, writeMs: current?.writeMs ?? 0,
            readStages: current?.readStages, calculationStages: current?.calculationStages,
            writeStages: current?.writeStages,
            beforeCommitMs: performance.now() - started };
        }
        if (await tx.worldTime.hasCurrentDayDueWork(context, row.world_date))
          throw new WorldAdvanceError('FINANCE_CURRENT_DAY_NOT_DRAINED');
        next = nextCivilDay(row.world_date);
        if (next > job.target_date) throw new WorldAdvanceError('TARGET_ALREADY_PASSED');
        const startCommand = await executeIdempotentCommand(tx, context, {
          idempotencyKey: `world-day-start:${job.id}:${next}`,
          commandType: 'world.day-processing-started', schemaVersion: 1,
          expectedRevision: BigInt(row.revision), payload: { jobId: job.id, date: next }
        }, async ({ transaction, commandId }) => {
          const revision = await transaction.saves.advanceRevision(context, BigInt(row.revision));
          await transaction.events.append(context, { eventType: 'world.day-processing-started',
            schemaVersion: 1, correlationId: commandId, causationId: commandId,
            aggregateRevision: revision, eventIndex: 0, effectiveGameDate: row.world_date,
            payload: { processingDate: next!, jobId: job.id } });
          return { revision: revision.toString(), processingDate: next! };
        }, this.ids, this.hasher);
        if (startCommand.replayed) throw new WorldAdvanceError('DAY_ALREADY_STARTED');
        latestRevision = BigInt((startCommand.result as { revision: string }).revision);
        if (!await tx.worldTime.startProcessingInLease(job, owner, next))
          throw new WorldAdvanceError('JOB_LEASE_LOST');
      }
      if (next > job.target_date) throw new WorldAdvanceError('TARGET_ALREADY_PASSED');
      if (next !== nextCivilDay(row.world_date)) throw new WorldAdvanceError('PROCESSING_DATE_DIVERGED');
      const finance = await tx.worldTime.hasCurrentDayFinanceWork(context, next)
        ? await this.daily!.process(tx, context, next, next)
        : { changed: false, finalRevision: latestRevision.toString(),
          readMs: 0, calculationMs: 0, writeMs: 0,
          readStages: {}, calculationStages: {}, writeStages: {} };
      const command = await executeIdempotentCommand(tx, context, {
        idempotencyKey: `world-day:${job.id}:${next}`, commandType: 'world.advance-day',
        schemaVersion: 1, expectedRevision: BigInt(finance.finalRevision),
        payload: { jobId: job.id, from: row.world_date, to: next }
      }, async ({ transaction, commandId }) => {
        const revision = await transaction.saves.advanceRevision(context, BigInt(finance.finalRevision));
        if (!await transaction.worldTime.advanceWorldDate(context, row.world_date, next!))
          throw new WorldAdvanceError('WORLD_DATE_DIVERGED');
        await this.reconcileAlerts(transaction, context, row.club_id, next!, job.origin_date);
        await transaction.events.append(context, { eventType: 'world.date-advanced', schemaVersion: 1,
          correlationId: commandId, causationId: commandId, aggregateRevision: revision,
          eventIndex: 0, effectiveGameDate: next!, payload: { from: row.world_date, to: next!, jobId: job.id } });
        return { revision: revision.toString(), worldDate: next! };
      }, this.ids, this.hasher);
      if (command.replayed) throw new WorldAdvanceError('DAY_ALREADY_CONFIRMED');
      const match = await tx.worldTime.findMatchOnDate(context, row.club_id, next);
      const status: Status = match ? 'manual_stop' : next === job.target_date ? 'completed' : 'accepted';
      if (!await tx.worldTime.finishDay(job, owner, next, status, match?.match_id ?? null))
        throw new WorldAdvanceError('JOB_LEASE_LOST');
      const transactionIdentity = finance.transactionIdentity;
      const beforeCommitMs = performance.now() - started;
      const precommitAt = new Date().toISOString();
      if (this.dailyDiagnostics) console.info('FUTEBAS_C5_DAY_PRECOMMIT ' + JSON.stringify({
        saveId: job.save_id, jobId: job.id, date: next,
        precommitAt,
        readMs: finance.readMs, calculationMs: finance.calculationMs, writeMs: finance.writeMs,
        readStages: finance.readStages, calculationStages: finance.calculationStages,
        writeStages: finance.writeStages, cardinality: finance.cardinality, transactionIdentity,
        identityQueryMs: finance.identityQueryMs,
        otherMs: Math.max(0, beforeCommitMs - finance.readMs - finance.calculationMs - finance.writeMs),
        committed: false
      }));
      return { status, release: false, dayCommitted: true, date: next,
        readMs: finance.readMs, calculationMs: finance.calculationMs, writeMs: finance.writeMs,
        readStages: finance.readStages, calculationStages: finance.calculationStages,
        writeStages: finance.writeStages, cardinality: finance.cardinality, transactionIdentity,
        identityQueryMs: finance.identityQueryMs,
        beforeCommitMs };
    });
    const committedAt = new Date().toISOString();
    const commitMs = Math.max(0, performance.now() - started - result.beforeCommitMs);
    if (this.dailyDiagnostics) console.info('FUTEBAS_C5_ATOMIC_END ' + JSON.stringify({
      jobId: job.id, date: result.date, startedAt: atomicStartedAt, committedAt,
      beforeCommitMs: result.beforeCommitMs, commitMs, totalMs: performance.now() - started,
      transactionIdentity: result.transactionIdentity,
      identityQueryMs: result.identityQueryMs,
      dayCommitted: result.dayCommitted, status: result.status
    }));
    return { ...result,
      otherMs: Math.max(0, result.beforeCommitMs - result.readMs - result.calculationMs - result.writeMs),
      commitMs };
  }

  private async release(id: string, owner: string): Promise<void> {
    if (!await this.jobs.release(id, owner)) throw new WorldAdvanceError("JOB_LEASE_LOST");
  }

  private async beginNextDay(job: JobRow, owner: string): Promise<Status> {
    return this.unitOfWork.execute(async tx => {
      const context = { accountId: job.account_id, saveId: job.save_id };
      await tx.saves.lockAndFind(context);
      const next = nextCivilDay(job.cursor_date);
      if (next > job.target_date) throw new WorldAdvanceError("TARGET_ALREADY_PASSED");
      const row = await tx.worldTime.readSave(context);
      if (!row || row.lifecycle_state !== "ready" || row.world_date !== job.cursor_date) throw new WorldAdvanceError("WORLD_DATE_DIVERGED");
      const barrier = await tx.worldTime.findMatchBarrier(context, row.club_id, row.world_date);
      if (barrier) {
        if (!await tx.worldTime.markManualStop(job.id, owner, barrier.match_id)) throw new WorldAdvanceError("JOB_LEASE_LOST");
        return "manual_stop";
      }
      if (await tx.worldTime.hasCurrentDayDueWork(context, row.world_date)) {
        if (!await tx.worldTime.releaseUnstarted(job.id, owner)) throw new WorldAdvanceError("JOB_LEASE_LOST");
        return "accepted";
      }
      await executeIdempotentCommand(tx, context, {
        idempotencyKey: `world-day-start:${job.id}:${next}`, commandType: "world.day-processing-started", schemaVersion: 1,
        expectedRevision: BigInt(row.revision), payload: { jobId: job.id, date: next }
      }, async ({ transaction, commandId }) => {
        const revision = await transaction.saves.advanceRevision(context, BigInt(row.revision));
        await transaction.events.append(context, { eventType: "world.day-processing-started", schemaVersion: 1,
          correlationId: commandId, causationId: commandId, aggregateRevision: revision, eventIndex: 0,
          effectiveGameDate: row.world_date, payload: { processingDate: next, jobId: job.id } });
        return { revision: revision.toString(), processingDate: next };
      }, this.ids, this.hasher);
      if (!await tx.worldTime.startProcessing(job, owner, next)) throw new WorldAdvanceError("JOB_LEASE_LOST");
      return "running";
    });
  }

  private async advanceOneDay(job: JobRow, owner: string): Promise<Status> {
    return this.unitOfWork.execute(async (tx) => {
      const context = { accountId: job.account_id, saveId: job.save_id };
      const save = await tx.saves.lockAndFind(context);
      if (!save) throw new WorldAdvanceError("SAVE_MISSING");
      const row = await tx.worldTime.readSave(context);
      if (!row || row.lifecycle_state !== "ready" || row.world_date !== job.cursor_date) throw new WorldAdvanceError("WORLD_DATE_DIVERGED");
      const next = job.processing_date;
      if (!next) throw new WorldAdvanceError("PROCESSING_DATE_MISSING");
      if (next > job.target_date) throw new WorldAdvanceError("TARGET_ALREADY_PASSED");
      const command = await executeIdempotentCommand(tx, context, {
        idempotencyKey: `world-day:${job.id}:${next}`, commandType: "world.advance-day", schemaVersion: 1,
        expectedRevision: save.revision, payload: { jobId: job.id, from: row.world_date, to: next }
      }, async ({ transaction, commandId }) => {
        const revision = await transaction.saves.advanceRevision(context, save.revision);
        if (!await transaction.worldTime.advanceWorldDate(context, row.world_date, next)) throw new WorldAdvanceError("WORLD_DATE_DIVERGED");
        await this.reconcileAlerts(transaction, context, row.club_id, next, job.origin_date);
        await transaction.events.append(context, { eventType: "world.date-advanced", schemaVersion: 1, correlationId: commandId,
          causationId: commandId, aggregateRevision: revision, eventIndex: 0, effectiveGameDate: next,
          payload: { from: row.world_date, to: next, jobId: job.id } });
        return { revision: revision.toString(), worldDate: next };
      }, this.ids, this.hasher);
      if (command.replayed) throw new WorldAdvanceError("DAY_ALREADY_CONFIRMED");
      const match = await tx.worldTime.findMatchOnDate(context, row.club_id, next);
      const status: Status = match ? "manual_stop" : next === job.target_date ? "completed" : "accepted";
      if (!await tx.worldTime.finishDay(job, owner, next, status, match?.match_id ?? null)) throw new WorldAdvanceError("JOB_LEASE_LOST");
      return status;
    });
  }

  private async reconcileAlerts(tx: WorldTimeTransaction, context: SaveContext, clubId: string,
    date: string, firstAllowedDate: string, rosterInput?: WorldAdvanceRosterContract[]): Promise<boolean> {
    const roster = rosterInput ?? await tx.worldTime.readRosterContracts(context, clubId);
    const terms = roster.filter(knownContract).map(player => ({
      occurrenceId: player.occurrenceId, endsOn: player.endsOn, startsOn: player.startsOn,
      termKey: this.hasher.hash({ clubId, occurrenceId: player.occurrenceId,
        startsOn: player.startsOn, endsOn: player.endsOn })
    }));
    const byKey = new Map(terms.map(term => [`${term.occurrenceId}:${term.termKey}`, term]));
    let changed = false;
    for (const alert of await tx.worldTime.readStoredAlerts(context)) {
      const term = byKey.get(`${alert.occurrence_id}:${alert.term_key}`);
      const threshold = term && contractSixMonthThreshold(term.endsOn);
      const firstValid = term && threshold && term.startsOn && term.startsOn > threshold ? term.startsOn : threshold;
      if (alert.ends_on <= date || !term || !firstValid || alert.ends_on !== term.endsOn ||
          (term.startsOn && term.startsOn > date) || alert.threshold_date < firstValid ||
          alert.threshold_date > date || alert.created_game_date < firstValid || alert.created_game_date > date) {
        changed = await tx.worldTime.deactivateAlert(context, alert.occurrence_id, alert.term_key) || changed;
      }
    }
    for (const term of terms) {
      const threshold = contractSixMonthThreshold(term.endsOn);
      const afterStart = term.startsOn && term.startsOn > threshold ? term.startsOn : threshold;
      // The effective threshold cannot predate the first day processed by this request.
      const effectiveThreshold = firstAllowedDate > afterStart ? firstAllowedDate : afterStart;
      if (date >= effectiveThreshold && date < term.endsOn) {
        changed = await tx.worldTime.insertAlert(context, term.occurrenceId, term.termKey,
          effectiveThreshold, term.endsOn, date) || changed;
      }
    }
    return changed;
  }
}
