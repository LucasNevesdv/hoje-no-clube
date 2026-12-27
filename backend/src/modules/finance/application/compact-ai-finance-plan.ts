import type { DailyFinancePlan, PlannedEvent } from './daily-finance-plan.js';

export interface AiDailyPosting {
  clubId: string;
  competence: string;
  dueDate: string;
  postedGameDate: string;
  eventId: string;
  tvCents: string;
  sponsorCents: string;
  playerSalaryCents: string;
  staffSalaryCents: string;
  paidPlayerSalaryCents: string;
  paidStaffSalaryCents: string;
  tvCount: number;
  sponsorCount: number;
  playerSalaryCount: number;
  staffSalaryCount: number;
  cashDeltaCents: string;
}
export interface AiLateSettlement {
  clubId: string;
  competence: string;
  dueDate: string;
  category: 'salario_jogadores' | 'salario_funcionarios';
  paymentDate: string;
  eventId: string;
  amountCents: string;
}

interface MutablePosting {
  clubId: string;
  competence: string;
  dueDate: string;
  tvCents: bigint;
  sponsorCents: bigint;
  playerSalaryCents: bigint;
  staffSalaryCents: bigint;
  paidPlayerSalaryCents: bigint;
  paidStaffSalaryCents: bigint;
  tvCount: number;
  sponsorCount: number;
  playerSalaryCount: number;
  staffSalaryCount: number;
}

/** Keep one durable gross/category fact per AI club and due date. The selected
 * club and legacy individual origins retain the existing obligation ledger. */
export function compactAiFinancePlan(plan: DailyFinancePlan): {
  plan: DailyFinancePlan; postings: AiDailyPosting[]; lateSettlements: AiLateSettlement[]
} {
  const lateSettlements: AiLateSettlement[] = plan.settlements
    .filter(row => row.sourceType === 'salary.ai-summary').map(row => {
      const parsed: unknown = JSON.parse(row.sourceId);
      if (!Array.isArray(parsed) || parsed.length !== 4 ||
          parsed[0] !== row.clubId || parsed[2] !== row.dueDate ||
          (parsed[3] !== 'salario_jogadores' && parsed[3] !== 'salario_funcionarios'))
        throw new Error('FINANCE_AI_LATE_SETTLEMENT_SOURCE_INVALID');
      return { clubId:row.clubId,competence:String(parsed[1]),dueDate:row.dueDate,
        category:parsed[3],paymentDate:row.gameDate,eventId:row.eventId,amountCents:row.amountCents };
    });
  const lateEventIds = new Set(lateSettlements.map(row => row.eventId));
  const summaryOverdue = plan.overdue.some(row => row.sourceType === 'salary.ai-summary');
  // The provisional salary prototype still has its own atomic publication.
  const compactNewGroups = !plan.preparedAiPayrollCompetence;
  const groups = compactNewGroups
    ? new Set([...plan.aiPayrollGroups.map(group => group.groupObligationId),
      ...plan.aiRevenueGroups.map(group => group.groupObligationId)]) : new Set<string>();
  if (!groups.size && !lateSettlements.length && !summaryOverdue)
    return { plan, postings: [],lateSettlements: [] };
  const creations = new Map(plan.obligations.filter(row => groups.has(row.obligationId))
    .map(row => [row.obligationId,row]));
  if (creations.size !== groups.size) throw new Error('FINANCE_AI_POSTING_GROUP_CREATION_MISSING');
  const settled = new Map(plan.settlements.filter(row => groups.has(row.obligationId))
    .map(row => [row.obligationId,row]));
  const overdue = new Map(plan.overdue.filter(row => groups.has(row.obligationId))
    .map(row => [row.obligationId,row]));
  const removedEventIds = new Set<string>();
  for (const row of creations.values()) removedEventIds.add(row.eventId);
  for (const row of settled.values()) removedEventIds.add(row.eventId);
  for (const row of overdue.values()) if (row.eventId) removedEventIds.add(row.eventId);
  const first = plan.events.find(row => removedEventIds.has(row.eventId));
  if (groups.size && !first) throw new Error('FINANCE_AI_POSTING_EVENT_MISSING');
  const byKey = new Map<string, MutablePosting>();
  const posting = (clubId: string, competence: string, dueDate: string) => {
    const key = JSON.stringify([clubId,competence,dueDate]);
    let row = byKey.get(key);
    if (!row) {
      row = { clubId,competence,dueDate,tvCents:0n,sponsorCents:0n,
        playerSalaryCents:0n,staffSalaryCents:0n,paidPlayerSalaryCents:0n,
        paidStaffSalaryCents:0n,tvCount:0,sponsorCount:0,
        playerSalaryCount:0,staffSalaryCount:0 };
      byKey.set(key,row);
    }
    return row;
  };
  for (const group of plan.aiRevenueGroups) {
    if (!settled.has(group.groupObligationId))
      throw new Error('FINANCE_AI_POSTING_REVENUE_NOT_SETTLED');
    const row = posting(group.clubId,group.competence,group.dueDate);
    if (BigInt(group.tvCents)+BigInt(group.sponsorCents) !== BigInt(group.amountCents) ||
        group.tvCount+group.sponsorCount !== group.memberCount)
      throw new Error('FINANCE_AI_POSTING_REVENUE_SPLIT_INVALID');
    row.tvCents += BigInt(group.tvCents);
    row.sponsorCents += BigInt(group.sponsorCents);
    row.tvCount += group.tvCount;
    row.sponsorCount += group.sponsorCount;
  }
  for (const group of plan.aiPayrollGroups) {
    const row = posting(group.clubId,group.competence,group.dueDate);
    const amount = BigInt(group.amountCents);
    const paid = settled.has(group.groupObligationId);
    if (!paid && !overdue.has(group.groupObligationId))
      throw new Error('FINANCE_AI_POSTING_SALARY_STATE_MISSING');
    if (group.category === 'salario_jogadores') {
      row.playerSalaryCents += amount;
      row.playerSalaryCount += group.memberCount;
      if (paid) row.paidPlayerSalaryCents += amount;
    } else if (group.category === 'salario_funcionarios') {
      row.staffSalaryCents += amount;
      row.staffSalaryCount += group.memberCount;
      if (paid) row.paidStaffSalaryCents += amount;
    } else throw new Error('FINANCE_AI_POSTING_SALARY_CATEGORY_INVALID');
  }
  const postings = [...byKey.values()].map(row => ({
    clubId:row.clubId,competence:row.competence,dueDate:row.dueDate,
    postedGameDate:first?.gameDate ?? '',
    eventId:first?.eventId ?? '',tvCents:row.tvCents.toString(),sponsorCents:row.sponsorCents.toString(),
    playerSalaryCents:row.playerSalaryCents.toString(),staffSalaryCents:row.staffSalaryCents.toString(),
    paidPlayerSalaryCents:row.paidPlayerSalaryCents.toString(),
    paidStaffSalaryCents:row.paidStaffSalaryCents.toString(),
    tvCount:row.tvCount,sponsorCount:row.sponsorCount,
    playerSalaryCount:row.playerSalaryCount,staffSalaryCount:row.staffSalaryCount,
    cashDeltaCents:(row.tvCents+row.sponsorCents-row.paidPlayerSalaryCents-row.paidStaffSalaryCents).toString()
  }));
  const totals = postings.reduce((sum,row) => ({
    revenue:sum.revenue+BigInt(row.tvCents)+BigInt(row.sponsorCents),
    salary:sum.salary+BigInt(row.playerSalaryCents)+BigInt(row.staffSalaryCents),
    paid:sum.paid+BigInt(row.paidPlayerSalaryCents)+BigInt(row.paidStaffSalaryCents)
  }),{revenue:0n,salary:0n,paid:0n});
  const summaryEvent: PlannedEvent | null = first ? { ...first,eventType:'finance.ai-monthly-posted',
    payload:{ clubCount:postings.length,revenueCents:totals.revenue.toString(),
      salaryCents:totals.salary.toString(),paidSalaryCents:totals.paid.toString() } } : null;
  return { postings,lateSettlements, plan:{ ...plan,
    events:[...plan.events.filter(row => !removedEventIds.has(row.eventId)).map(row => {
      if (!lateEventIds.has(row.eventId)) return row;
      const late = lateSettlements.find(item => item.eventId === row.eventId)!;
      return { ...row,eventType:'finance.ai-late-settled',
        payload:{ clubId:late.clubId,competence:late.competence,dueDate:late.dueDate,
          category:late.category,paymentDate:late.paymentDate,amountCents:late.amountCents } };
    }),...(summaryEvent ? [summaryEvent] : [])],
    obligations:plan.obligations.filter(row => !groups.has(row.obligationId)),
    settlements:plan.settlements.filter(row => !groups.has(row.obligationId) &&
      row.sourceType !== 'salary.ai-summary'),
    overdue:plan.overdue.filter(row => !groups.has(row.obligationId) &&
      row.sourceType !== 'salary.ai-summary'),
    aiPayrollGroups:compactNewGroups ? [] : plan.aiPayrollGroups,
    aiRevenueGroups:compactNewGroups ? [] : plan.aiRevenueGroups
  } };
}
