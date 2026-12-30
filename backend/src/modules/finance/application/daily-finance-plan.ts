import type { IdGenerator, PayloadHasher } from '../../save-context/application/ports.js';
import type { JsonValue } from '../../save-context/domain/model.js';
import { IdempotencyConflictError } from '../../save-context/application/errors.js';
import { financeBeneficiarySortKey, type FinanceObligation, type FinanceObligationAlert } from '../domain/obligations.js';
import type { FinanceCareer, FinanceBatchOverdue, FinanceBatchSettlement } from './ports.js';
import { applyMaterializedRecurringInputs, controlledClubAtDue, planDailyRecurringBatches,
  type RecurringProgress, type PreparedAiPayrollGroup } from './daily-recurring-plan.js';
import { aiPayrollGroupKey, aiRevenueGroupKey, groupAiPayrollInputs, groupAiRevenueInputs,
  type AiRevenueGroup, type DailyAiRevenueGroup, type MaterializedRecurringInput, type RecurringContracts } from './recurring-inputs.js';
import { planDailyDueSteps } from '../domain/daily-due-plan.js';
import { planDailyDueAlertState, type DailyAlertEffect } from '../domain/daily-due-alert-plan.js';
import { compactAiFinancePlan } from './compact-ai-finance-plan.js';

export interface PlannedReceipt {
  commandId: string;
  key: string;
  commandType: string;
  expectedRevision: string;
  payloadHash: string;
  result: JsonValue;
}
export interface ExistingReceipt {
  key: string;
  commandType: string;
  schemaVersion: number;
  expectedRevision: string;
  payloadHash: string;
  result: JsonValue;
}
export interface PlannedEvent {
  schemaVersion?: 1 | 2;
  eventId: string;
  commandId: string;
  revision: string;
  eventIndex: number;
  eventType: string;
  gameDate: string;
  payload: JsonValue;
}
export interface PlannedObligation {
  obligationId: string;
  eventId: string;
  input: import('../domain/obligations.js').CreateFinanceObligationInput;
  beneficiarySortKey: string;
  originFingerprint: string;
  createdGameDate: string;
}
export interface PlannedAiPayrollGroup {
  groupObligationId: string;
  clubId: string;
  category: string;
  competence: string;
  dueDate: string;
  amountCents: string;
  memberCount: number;
}
export interface PlannedAiRevenueGroup {
  groupObligationId: string;
  clubId: string;
  competence: string;
  dueDate: string;
  amountCents: string;
  memberCount: number;
  tvCents: string;
  sponsorCents: string;
  tvCount: number;
  sponsorCount: number;
}
export interface PlannedSettlement extends FinanceBatchSettlement {
  commandId: string;
  revision: string;
  gameDate: string;
}
export interface PlannedOverdue extends FinanceBatchOverdue {
  commandId: string;
  revision: string;
  gameDate: string;
}
export interface PlannedAlert extends DailyAlertEffect {
  commandId: string;
  revision: string;
  eventId: string;
  eventIndex: number;
}
export interface PlannedProgress {
  stage: 'schedule' | 'due';
  competence: string;
  cursorClubId: string | null;
  completed: boolean;
}
export interface DailyFinancePlan {
  calculationStages: Record<string, number>;
  receipts: PlannedReceipt[];
  events: PlannedEvent[];
  obligations: PlannedObligation[];
  aiPayrollGroups: PlannedAiPayrollGroup[];
  aiRevenueGroups: PlannedAiRevenueGroup[];
  preparedAiPayrollCompetence: string | null;
  settlements: PlannedSettlement[];
  overdue: PlannedOverdue[];
  alerts: PlannedAlert[];
  progress: PlannedProgress[];
  finalRevision: string;
  finalBalances: Map<string, bigint>;
}

type DailyFinanceInput = {
  career: FinanceCareer;
  originContracts: RecurringContracts;
  recurringCandidate?: ReturnType<typeof planDailyRecurringBatches>;
  recurringProgress: { schedule: RecurringProgress | null; due: RecurringProgress | null };
  materialized: MaterializedRecurringInput[];
  existingAiGroupKeys?: ReadonlySet<string>;
  existingAiRevenueGroupKeys?: ReadonlySet<string>;
  preparedAiPayroll?: ReadonlyMap<string, PreparedAiPayrollGroup>;
  preparedAiPayrollCompetence?: string | null;
  scheduledDue: FinanceObligation[];
  overdue: FinanceObligation[];
  openAlerts: FinanceObligationAlert[];
  balances: ReadonlyMap<string, bigint>;
  gameDate: string;
  effectiveDate: string | null;
  existingReceipts: ReadonlyMap<string, ExistingReceipt>;
  controlHistory?: ReadonlyArray<{clubId:string;effectiveGameDate:string}>;
  ids: IdGenerator;
  hasher: PayloadHasher;
};

/** Builds the exact logical writes before any table is changed. The caller holds the save lock. */
export function planDailyFinance(input: DailyFinanceInput): DailyFinancePlan {
  return buildDailyFinance(input, false);
}

/** Only the compacted plan can leave this function. Receipt identities still follow the full sequence. */
export function planCompactedDailyFinance(input: DailyFinanceInput): ReturnType<typeof compactAiFinancePlan> {
  return compactAiFinancePlan(buildDailyFinance(input, true));
}

function buildDailyFinance(input: DailyFinanceInput, compactNewGroups: boolean): DailyFinancePlan {
  const { career, gameDate, ids, hasher } = input;
  const calculationStages: Record<string, number> = {};
  let stageStarted = performance.now();
  const mark = (name: string) => { calculationStages[name] = performance.now() - stageStarted; stageStarted = performance.now(); };
  let revision = career.revision;
  const receipts: PlannedReceipt[] = [], events: PlannedEvent[] = [], obligations: PlannedObligation[] = [];
  const aiPayrollGroups: PlannedAiPayrollGroup[] = [];
  const aiRevenueGroups: PlannedAiRevenueGroup[] = [];
  const compactGroups = compactNewGroups && !input.preparedAiPayrollCompetence ? new Set<string>() : null;
  const settlements: PlannedSettlement[] = [], overdue: PlannedOverdue[] = [], alerts: PlannedAlert[] = [];
  const progress: PlannedProgress[] = [];
  const command = (key: string, commandType: string, payload: JsonValue, result: JsonValue): PlannedReceipt => {
    const expectedRevision = revision.toString();
    const payloadHash = hasher.hash({ commandType, schemaVersion: 1, expectedRevision, payload });
    const prior = input.existingReceipts.get(key);
    if (prior) {
      if (prior.commandType !== commandType || prior.schemaVersion !== 1 ||
          prior.expectedRevision !== expectedRevision || prior.payloadHash !== payloadHash)
        throw new IdempotencyConflictError();
      throw new Error('FINANCE_DAILY_REPLAY_REQUIRES_RELOAD');
    }
    const receipt: PlannedReceipt = { commandId: ids.next(), key, commandType, expectedRevision, payloadHash, result };
    receipts.push(receipt);
    revision += 1n;
    return receipt;
  };
  const event = (receipt: PlannedReceipt, index: number, eventType: string, payload: JsonValue): string => {
    const eventId = ids.next();
    events.push({ eventId, commandId: receipt.commandId, revision: revision.toString(),
      eventIndex: index, eventType, gameDate, payload });
    return eventId;
  };

  const recurring = input.recurringCandidate
    ? applyMaterializedRecurringInputs(input.recurringCandidate, input.materialized, career.catalogVersion)
    : planDailyRecurringBatches(input.originContracts, gameDate, input.recurringProgress,
      input.materialized, career.catalogVersion, hasher);
  mark('recurringPlanMs');
  for (const [batchIndex,batch] of recurring.batches.entries()) {
    progress.push({ stage: batch.stage, competence: batch.competence,
      cursorClubId: batch.cursorClubId, completed: batch.completed });
    if (batch.inputs.length === 0) continue;
    const dueDate=batch.inputs[0]!.dueDate;
    if (batch.inputs.some(row=>row.dueDate!==dueDate))
      throw new Error('FINANCE_RECURRING_MIXED_DUE_DATES');
    const controlledAtDue=controlledClubAtDue(input.controlHistory, dueDate, career.initialClubId ?? career.selectedClubId);
    const originalInputs = input.recurringCandidate?.batches[batchIndex]?.inputs ?? batch.inputs;
    let payrollInputs = batch.inputs;
    let revenueGroups = batch.revenueGroups;
    if (revenueGroups) {
      for (const group of revenueGroups) {
        if (input.existingAiRevenueGroupKeys?.has(aiRevenueGroupKey(group.input.clubId, batch.competence, group.input.dueDate)))
          throw new Error('FINANCE_AI_REVENUE_GROUP_ALREADY_EXISTS');
      }
    } else {
      const grouped = groupAiRevenueInputs(batch.inputs, controlledAtDue, batch.competence, hasher,
        originalInputs, input.existingAiRevenueGroupKeys);
      payrollInputs = grouped.inputs;
      revenueGroups = grouped.groups.map(summarizeRevenueGroup);
    }
    let payrollGroups = batch.payrollGroups;
    if (payrollGroups) {
      for (const group of payrollGroups) {
        if (input.existingAiGroupKeys?.has(aiPayrollGroupKey(group.input.clubId, group.input.category, batch.competence)))
          throw new Error('FINANCE_AI_PAYROLL_GROUP_ALREADY_EXISTS');
      }
    } else {
      const grouped = groupAiPayrollInputs(payrollInputs, controlledAtDue, batch.competence, hasher,
        originalInputs, input.existingAiGroupKeys);
      payrollInputs = grouped.inputs;
      payrollGroups = grouped.groups.map(group => ({ input: group.input, memberCount: group.members.length }));
    }
    const groupsBySource = new Map(payrollGroups.map(group => [group.input.sourceId, group]));
    const revenueGroupsBySource = new Map(revenueGroups.map(group => [group.input.sourceId, group]));
    const receipt = command(batch.key, 'finance.recurring-batch',
      { stage: batch.stage, competence: batch.competence, cursor: batch.cursorClubId, count: payrollInputs.length },
      { revision: (revision + 1n).toString(), count: payrollInputs.length });
    event(receipt, 0, 'finance.recurring-batch-recorded', {
      stage: batch.stage, competence: batch.competence, cursor: batch.cursorClubId,
      count: payrollInputs.length, completed: batch.completed
    });
    payrollInputs.forEach((row, index) => {
      const prepared = row.sourceType === 'salary.ai-payroll-group' ?
        input.preparedAiPayroll?.get(row.sourceId) : undefined;
      const obligationId = prepared?.obligationId ?? ids.next();
      const group = groupsBySource.get(row.sourceId);
      const revenueGroup = revenueGroupsBySource.get(row.sourceId);
      const summarized = compactGroups !== null && (group !== undefined || revenueGroup !== undefined);
      if (summarized) compactGroups.add(obligationId);
      const eventId = event(receipt, index + 1, 'finance.obligation-recorded', summarized ? null : {
        obligationId, direction: row.direction, clubId: row.clubId,
        counterpartyType: row.counterpartyType, counterpartyId: row.counterpartyId,
        beneficiaryId: row.beneficiaryId, beneficiaryName: row.beneficiaryName,
        category: row.category, sourceType: row.sourceType, sourceId: row.sourceId,
        installmentNumber: row.installmentNumber, amountCents: row.amountCents,
        currency: 'BRL', dueDate: row.dueDate
      });
      obligations.push({ obligationId, eventId, input: row,
        beneficiarySortKey: financeBeneficiarySortKey(row.beneficiaryName),
        originFingerprint: summarized ? '' : hasher.hash(row as unknown as JsonValue), createdGameDate: gameDate });
      if (group) aiPayrollGroups.push({ groupObligationId: obligationId, clubId: row.clubId,
        category: row.category, competence: batch.competence, dueDate: row.dueDate,
        amountCents: row.amountCents, memberCount: group.memberCount });
      if (revenueGroup) aiRevenueGroups.push({ groupObligationId: obligationId, clubId: row.clubId,
        competence: batch.competence, dueDate: row.dueDate, amountCents: row.amountCents,
        memberCount: revenueGroup.tvCount + revenueGroup.sponsorCount,
        tvCents: revenueGroup.tvCents, sponsorCents: revenueGroup.sponsorCents,
        tvCount: revenueGroup.tvCount, sponsorCount: revenueGroup.sponsorCount });
    });
  }
  mark('obligationReceiptsEventsMs');

  const aiPayrollCounts = new Map(aiPayrollGroups.map(group => [group.groupObligationId,group.memberCount]));
  for (const prepared of input.preparedAiPayroll?.values() ?? [])
    aiPayrollCounts.set(prepared.obligationId,prepared.memberCount);
  const newDue: FinanceObligation[] = obligations.filter(row => row.input.dueDate <= gameDate).map(row => ({
    obligationId: row.obligationId, accountId: career.accountId, saveId: career.saveId,
    clubId: row.input.clubId, direction: row.input.direction, perspective: row.input.direction,
    payerClubId: row.input.direction === 'payable' ? row.input.clubId :
      row.input.counterpartyType === 'club' ? row.input.counterpartyId : null,
    counterpartyType: row.input.counterpartyType, counterpartyId: row.input.counterpartyId,
    counterpartyName: row.input.counterpartyName, beneficiaryId: row.input.beneficiaryId,
    beneficiaryName: row.input.beneficiaryName, beneficiarySortKey: row.beneficiarySortKey,
    category: row.input.category, sourceType: row.input.sourceType, sourceId: row.input.sourceId,
    originFingerprint: row.originFingerprint, installmentNumber: row.input.installmentNumber,
    ...(row.input.sourceType === 'salary.ai-payroll-group'
      ? { aiPayrollMemberCount: aiPayrollCounts.get(row.obligationId) ?? null }
      : {}),
    amountCents: row.input.amountCents, currency: 'BRL', dueDate: row.input.dueDate,
    state: 'scheduled', createdGameDate: gameDate, createdEventId: row.eventId,
    settledGameDate: null, settlementTransactionId: null, settlementEventId: null,
    settledByType: null, settledById: null
  }));
  mark('newDueMapMs');
  const duePlan = planDailyDueSteps([...input.scheduledDue, ...newDue], gameDate, input.balances);
  mark('dueSelectionMs');
  const settledIds = new Set(duePlan.steps.filter(step => step.kind !== 'payer-overdue')
    .flatMap(step => step.obligations.map(row => row.obligationId)));
  const alertPlan = planDailyDueAlertState({ gameDate, steps: duePlan.steps,
    overdueAtStart: input.overdue.filter(row => !settledIds.has(row.obligationId)),
    openAlertsAtStart: input.openAlerts, balancesAtStart: input.balances });
  mark('alertPlanMs');
  const alertEffects = alertPlan.effects;
  const alertsByStep = new Map<number, FinanceObligationAlert[]>();
  for (const observation of alertPlan.observations) {
    if (observation.alert === null) continue;
    const list = alertsByStep.get(observation.afterStep);
    if (list) list.push(observation.alert);
    else alertsByStep.set(observation.afterStep, [observation.alert]);
  }
  const effectsByStep = new Map<number, DailyAlertEffect[]>();
  for (const effect of alertEffects) {
    const list = effectsByStep.get(effect.afterStep) ?? [];
    list.push(effect);
    effectsByStep.set(effect.afterStep, list);
  }
  const dueSteps = [...duePlan.steps];
  if (effectsByStep.has(dueSteps.length)) dueSteps.push({ kind: 'payer-overdue', obligations: [],
    payerClubIds: [], affectedClubIds: [], initialBalances: {}, finalBalances: {} });
  dueSteps.forEach((step, stepIndex) => {
    const stepEffects = effectsByStep.get(stepIndex) ?? [];
    // An already recorded compact debt remains overdue until funded. Rechecking
    // it without a payment or alert change is not a new command/revision.
    if (step.kind === 'payer-overdue' && stepEffects.length === 0 &&
        step.obligations.length > 0 &&
        step.obligations.every(row => row.sourceType === 'salary.ai-summary')) return;
    const staleOnly = stepIndex === duePlan.steps.length;
    const affected = staleOnly ? [...new Set(stepEffects.map(effect => effect.clubId))] : step.affectedClubIds;
    const initialBalances = staleOnly ? Object.fromEntries(affected.map(id => [id,
      (duePlan.balances.get(id) ?? input.balances.get(id) ?? 0n).toString()])) : step.initialBalances;
    const finalBalances = staleOnly ? initialBalances : step.finalBalances;
    const dueKeyHash = hasher.hash({ revision: revision.toString(), saveId: career.saveId, worldDate: gameDate });
    const key = `finance-due:${gameDate}:${revision}:${dueKeyHash}`;
    const plannedSettled: Array<{ obligationId: string; amountCents: string; transactionId: string; eventId: string }> = [];
    const plannedOverdue: Array<{ obligationId: string; payerClubId: string; amountCents: string }> = [];
    const plannedAlerts = alertsByStep.get(stepIndex) ?? [];
    const result = { revision: (revision + 1n).toString(), gameDate,
      settled: plannedSettled, overdue: plannedOverdue, alerts: plannedAlerts,
      initialBalances, finalBalances };
    const receipt = command(key, 'finance.obligations-process-due-step',
      { saveId: career.saveId, effectiveDate: input.effectiveDate }, result as unknown as JsonValue);
    let eventIndex = 0;
    if (!staleOnly && step.kind !== 'payer-overdue') for (const row of step.obligations) {
      const payerClubId = row.direction === 'payable' ? row.clubId : row.counterpartyId;
      const recipientClubId = row.direction === 'receivable' ? row.clubId :
        row.counterpartyType === 'club' ? row.counterpartyId : null;
      if (row.counterpartyType === 'club' && (!payerClubId || !recipientClubId || payerClubId === recipientClubId))
        throw new Error('FINANCE_DUE_INVALID_INTERCLUB_SETTLEMENT');
      const transactionId = ids.next();
      const summarized = compactGroups?.has(row.obligationId);
      const eventId = event(receipt, eventIndex++, 'finance.obligation-settled', summarized ? null : {
        obligationId: row.obligationId, direction: row.direction, payerClubId, recipientClubId,
        amountCents: row.amountCents, currency: row.currency, dueDate: row.dueDate,
        settledGameDate: gameDate, transactionId, sourceType: row.sourceType, sourceId: row.sourceId,
        installmentNumber: row.installmentNumber, counterpartyType: row.counterpartyType,
        counterpartyId: row.counterpartyId
      });
      settlements.push({ obligationId: row.obligationId, direction: row.direction, clubId: row.clubId,
        counterpartyType: row.counterpartyType, counterpartyId: row.counterpartyId,
        payerClubId, recipientClubId, sourceType: row.sourceType, sourceId: row.sourceId,
        installmentNumber: row.installmentNumber, amountCents: row.amountCents, dueDate: row.dueDate,
        transactionId, eventId, eventIndex: eventIndex - 1,
        sourceFingerprint: summarized ? '' : hasher.hash({ obligationId: row.obligationId,
          amountCents: row.amountCents, gameDate }), commandId: receipt.commandId,
        revision: revision.toString(), gameDate });
      plannedSettled.push({ obligationId: row.obligationId, amountCents: row.amountCents, transactionId, eventId });
    }
    if (!staleOnly && step.kind === 'payer-overdue') for (const row of step.obligations) {
      if (row.sourceType === 'salary.ai-summary') continue;
      const salary = row.sourceType === 'salary.player' || row.sourceType === 'salary.staff';
      const aiPayroll = row.sourceType === 'salary.ai-payroll-group';
      if (aiPayroll && (!Number.isInteger(row.aiPayrollMemberCount) || !row.aiPayrollMemberCount))
        throw new Error('FINANCE_AI_PAYROLL_MEMBER_COUNT_MISSING');
      const payerClubId = row.payerClubId ?? row.clubId;
      const daysLate = Math.max(0, Math.floor((Date.parse(`${gameDate}T00:00:00.000Z`) -
        Date.parse(`${row.dueDate}T00:00:00.000Z`)) / 86_400_000));
      const eventId = aiPayroll ? event(receipt, eventIndex++, 'finance.ai-payroll-overdue', compactGroups?.has(row.obligationId) ? null : {
        obligationId: row.obligationId, clubId: payerClubId, category: row.category,
        memberCount: row.aiPayrollMemberCount!, amountCents: row.amountCents,
        competence: row.dueDate.slice(0, 7), dueDate: row.dueDate,
        daysLate, state: 'overdue'
      }) : salary ? event(receipt, eventIndex++, 'finance.salary-overdue', {
        obligationId: row.obligationId, clubId: payerClubId,
        subjectKind: row.sourceType === 'salary.player' ? 'player' : 'staff',
        subjectId: row.beneficiaryId, amountCents: row.amountCents,
        competence: row.dueDate.slice(0, 7), dueDate: row.dueDate,
        daysLate, state: 'overdue'
      }) : null;
      overdue.push({ obligationId: row.obligationId, sourceType: row.sourceType,
        clubId: payerClubId, beneficiaryId: row.beneficiaryId, amountCents: row.amountCents,
        dueDate: row.dueDate, eventId, eventIndex: salary || aiPayroll ? eventIndex - 1 : null,
        category: row.category, memberCount: row.aiPayrollMemberCount,
        daysLate, commandId: receipt.commandId, revision: revision.toString(), gameDate });
      plannedOverdue.push({ obligationId: row.obligationId, payerClubId, amountCents: row.amountCents });
    }
    for (const effect of stepEffects) {
      const eventId = event(receipt, eventIndex++, effect.eventType, effect.payload as JsonValue);
      alerts.push({ ...effect, eventId, eventIndex: eventIndex - 1,
        commandId: receipt.commandId, revision: revision.toString() });
    }
  });
  mark('dueReceiptsEventsMs');
  return { calculationStages, receipts, events, obligations, aiPayrollGroups, aiRevenueGroups,
    preparedAiPayrollCompetence: input.preparedAiPayrollCompetence ?? null,
    settlements, overdue, alerts, progress,
    finalRevision: revision.toString(), finalBalances: duePlan.balances };
}

function summarizeRevenueGroup(group: AiRevenueGroup): DailyAiRevenueGroup {
  let tvCents = 0n, sponsorCents = 0n, tvCount = 0, sponsorCount = 0;
  for (const member of group.members) {
    if (member.category === 'direitos_tv') {
      tvCents += BigInt(member.amountCents);
      tvCount += 1;
    } else {
      sponsorCents += BigInt(member.amountCents);
      sponsorCount += 1;
    }
  }
  return { input: group.input, tvCents: tvCents.toString(), sponsorCents: sponsorCents.toString(), tvCount, sponsorCount };
}
