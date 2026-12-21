import type { PayloadHasher } from "../../save-context/application/ports.js";
import { FinanceObligationOriginConflictError, normalizeFinanceObligationInput, type CreateFinanceObligationInput } from "../domain/obligations.js";
import { POSTGRES_BIGINT_MAX } from "../domain/ledger.js";
import { catalogMoneyCents, initialRevenueForCompetence, monthBounds,
  salaryForCompetence, type EffectiveSalaryTerm } from "../domain/recurring-contracts.js";
export interface RecurringClub { id: string; name: string; financial_data: Record<string, unknown> }
export interface RecurringContracts { origin: string; clubs: RecurringClub[]; terms: EffectiveSalaryTerm[] }
export interface MaterializedRecurringInput { input: CreateFinanceObligationInput; sourceSha256: string }
export interface AiPayrollGroup {
  input: CreateFinanceObligationInput;
  members: CreateFinanceObligationInput[];
  competence: string;
}
export interface AiRevenueGroup {
  input: CreateFinanceObligationInput;
  members: CreateFinanceObligationInput[];
  competence: string;
}
export function aiRevenueGroupKey(clubId: string, competence: string, dueDate: string): string {
  return JSON.stringify([clubId,competence,dueDate]);
}
/** Only installments due on the same real date can become one receivable. */
export function groupAiRevenueInputs(inputs: CreateFinanceObligationInput[], selectedClubId: string,
  competence: string, hasher: PayloadHasher,
  allGenerated: CreateFinanceObligationInput[] = inputs,
  existingGroupKeys: ReadonlySet<string> = new Set()): { inputs: CreateFinanceObligationInput[]; groups: AiRevenueGroup[] } {
  const isAiRevenue = (row: CreateFinanceObligationInput) => row.clubId !== selectedClubId &&
    (row.sourceType === "tv.initial-catalog" || row.sourceType === "sponsor.initial-catalog");
  const keyOf = (row: CreateFinanceObligationInput) => aiRevenueGroupKey(row.clubId, competence, row.dueDate);
  const generatedCounts = new Map<string, number>();
  for (const row of allGenerated) if (isAiRevenue(row)) {
    const key = keyOf(row);
    generatedCounts.set(key, (generatedCounts.get(key) ?? 0) + 1);
  }
  const remainingCounts = new Map<string, number>();
  for (const row of inputs) if (isAiRevenue(row)) {
    const key = keyOf(row);
    remainingCounts.set(key, (remainingCounts.get(key) ?? 0) + 1);
  }
  const legacyPartialKeys = new Set<string>();
  for (const [key, count] of remainingCounts) {
    if (existingGroupKeys.has(key)) throw new Error("FINANCE_AI_REVENUE_GROUP_ALREADY_EXISTS");
    if (count !== generatedCounts.get(key)) legacyPartialKeys.add(key);
  }
  const output: CreateFinanceObligationInput[] = [];
  const groups = new Map<string, AiRevenueGroup>();
  for (const input of inputs) {
    const key = keyOf(input);
    if (!isAiRevenue(input) || legacyPartialKeys.has(key)) {
      output.push(input);
      continue;
    }
    if (input.direction !== "receivable" || input.currency !== "BRL" ||
        input.category !== (input.sourceType === "tv.initial-catalog" ? "direitos_tv" : "patrocinio") ||
        input.dueDate.slice(0, 7) !== competence.slice(0, 7))
      throw new Error("FINANCE_AI_REVENUE_SOURCE_MISMATCH");
    let group = groups.get(key);
    const isNew = group === undefined;
    if (!group) {
      const sourceId = hasher.hash(["ai-catalog-revenue", input.clubId, competence, input.dueDate]);
      group = { input: normalizeFinanceObligationInput({ direction: "receivable", clubId: input.clubId,
        counterpartyType: "organization", counterpartyId: null, counterpartyName: "Receitas de TV e patrocínio",
        beneficiaryId: input.clubId, beneficiaryName: input.beneficiaryName, category: "receitas_ia",
        sourceType: "revenue.ai-catalog-group", sourceId, installmentNumber: 1,
        amountCents: input.amountCents, dueDate: input.dueDate, currency: "BRL" }),
      members: [], competence };
      groups.set(key, group);
      output.push(group.input);
    }
    group.members.push(input);
    const sum = BigInt(group.input.amountCents) + (isNew ? 0n : BigInt(input.amountCents));
    if (sum > POSTGRES_BIGINT_MAX) throw new Error("FINANCE_AI_REVENUE_TOTAL_OVERFLOW");
    group.input.amountCents = sum.toString();
  }
  return { inputs: output, groups: [...groups.values()] };
}
export function aiPayrollGroupKey(clubId: string, category: string, competence: string): string {
  return JSON.stringify([clubId,category,competence]);
}
/** Aggregation is applied only after existing individual origins were removed. */
export function groupAiPayrollInputs(inputs: CreateFinanceObligationInput[], selectedClubId: string,
  competence: string, hasher: PayloadHasher,
  allGenerated: CreateFinanceObligationInput[] = inputs,
  existingGroupKeys: ReadonlySet<string> = new Set()): { inputs: CreateFinanceObligationInput[]; groups: AiPayrollGroup[] } {
  const isAiSalary = (row: CreateFinanceObligationInput) => row.clubId !== selectedClubId &&
    (row.sourceType === "salary.player" || row.sourceType === "salary.staff");
  const generatedCounts = new Map<string, number>();
  for (const row of allGenerated) if (isAiSalary(row)) {
    const key = aiPayrollGroupKey(row.clubId,row.category,competence);
    generatedCounts.set(key,(generatedCounts.get(key) ?? 0)+1);
  }
  const remainingCounts = new Map<string, number>();
  for (const row of inputs) if (isAiSalary(row)) {
    const key = aiPayrollGroupKey(row.clubId,row.category,competence);
    remainingCounts.set(key,(remainingCounts.get(key) ?? 0)+1);
  }
  const legacyPartialKeys = new Set<string>();
  for (const [key,count] of remainingCounts) {
    if (existingGroupKeys.has(key)) throw new Error("FINANCE_AI_PAYROLL_GROUP_ALREADY_EXISTS");
    if (count !== generatedCounts.get(key)) legacyPartialKeys.add(key);
  }
  const output: CreateFinanceObligationInput[] = [];
  const groups = new Map<string, AiPayrollGroup>();
  for (const input of inputs) {
    if (input.clubId === selectedClubId || legacyPartialKeys.has(aiPayrollGroupKey(input.clubId,input.category,competence)) ||
        (input.sourceType !== "salary.player" && input.sourceType !== "salary.staff")) {
      output.push(input);
      continue;
    }
    if ((input.sourceType === "salary.player" && input.category !== "salario_jogadores") ||
        (input.sourceType === "salary.staff" && input.category !== "salario_funcionarios") ||
        input.dueDate.slice(0,7) !== competence.slice(0,7))
      throw new Error("FINANCE_AI_PAYROLL_SOURCE_MISMATCH");
    const key = aiPayrollGroupKey(input.clubId,input.category,competence);
    let group = groups.get(key);
    const isNew = group === undefined;
    if (!group) {
      const sourceId = hasher.hash(["ai-payroll",input.clubId,input.category,competence]);
      const name = input.category === "salario_jogadores" ? "Folha salarial de jogadores" : "Folha salarial de funcionários";
      group = { input: normalizeFinanceObligationInput({ direction: "payable", clubId: input.clubId,
        counterpartyType: "organization", counterpartyId: null, counterpartyName: name,
        beneficiaryId: sourceId, beneficiaryName: name, category: input.category,
        sourceType: "salary.ai-payroll-group", sourceId, installmentNumber: 1,
        amountCents: input.amountCents, dueDate: input.dueDate, currency: "BRL" }),
      members: [], competence };
      groups.set(key,group);
      output.push(group.input);
    }
    if (group.input.dueDate !== input.dueDate) throw new Error("FINANCE_AI_PAYROLL_DUE_DATE_MISMATCH");
    group.members.push(input);
    const sum = BigInt(group.input.amountCents) + (isNew ? 0n : BigInt(input.amountCents));
    if (sum > POSTGRES_BIGINT_MAX) throw new Error("FINANCE_AI_PAYROLL_TOTAL_OVERFLOW");
    group.input.amountCents = sum.toString();
  }
  return { inputs: output, groups: [...groups.values()] };
}
export function recurringIdentity(input: Pick<CreateFinanceObligationInput,"sourceType"|"sourceId"|"installmentNumber">): string {
  return JSON.stringify([input.sourceType,input.sourceId,input.installmentNumber]);
}
/** A future installment may already have been recorded by another legitimate command. */
export function unmaterializedRecurringInputs(inputs: CreateFinanceObligationInput[], existing: MaterializedRecurringInput[],
  sourceSha256: string): CreateFinanceObligationInput[] {
  return unmaterializedRecurringInputsIndexed(inputs,
    new Map(existing.map(row=>[recurringIdentity(row.input),row])), sourceSha256);
}
export function unmaterializedRecurringInputsIndexed(inputs: CreateFinanceObligationInput[],
  persisted: ReadonlyMap<string, MaterializedRecurringInput>, sourceSha256: string): CreateFinanceObligationInput[] {
  const economicFields = ["sourceType","sourceId","installmentNumber","clubId","direction","counterpartyType",
    "counterpartyId","beneficiaryId","category","amountCents","currency","dueDate"] as const;
  return inputs.filter(input=>{
    const prior=persisted.get(recurringIdentity(input));
    if(!prior)return true;
    // Names and their original fingerprint remain untouched: display labels can change.
    if(prior.sourceSha256!==sourceSha256 || economicFields.some(field=>prior.input[field]!==input[field])) {
      throw new FinanceObligationOriginConflictError();
    }
    return false;
  });
}
export function generateRecurringInputs(contracts: RecurringContracts, competence: string,
  stage: "schedule" | "due", hasher: PayloadHasher,
  reportStage?: (name: string, elapsedMs: number) => void): CreateFinanceObligationInput[] {
  const inputs: CreateFinanceObligationInput[] = [];
  const started = reportStage ? performance.now() : 0;
  if (stage === "schedule") for (const club of contracts.clubs) addCatalogRevenue(inputs, club, contracts.origin, competence, hasher);
  else {
    let bounds: ReturnType<typeof monthBounds> | undefined;
    const validatedDates = new Set<string>();
    for (const term of contracts.terms) {
      addSalary(inputs, term, competence, hasher, bounds, validatedDates);
      bounds ??= monthBounds(competence);
    }
  }
  reportStage?.('build', performance.now() - started);
  const normalizeStarted = reportStage ? performance.now() : 0;
  const normalized = inputs.map(normalizeFinanceObligationInput);
  reportStage?.('normalize', performance.now() - normalizeStarted);
  return normalized;
}
function addSalary(inputs: CreateFinanceObligationInput[], term: EffectiveSalaryTerm, competence: string,
  hasher: PayloadHasher, bounds?: ReturnType<typeof monthBounds>, validatedDates?: Set<string>): void {
  const installment = salaryForCompetence(term, competence, bounds, validatedDates);
  if (!installment) return;
  inputs.push({ direction: "payable", clubId: term.clubId, counterpartyType: "person", counterpartyId: null,
    counterpartyName: term.subjectName, beneficiaryId: term.subjectId, beneficiaryName: term.subjectName,
    category: term.kind === "player" ? "salario_jogadores" : "salario_funcionarios",
    sourceType: `salary.${term.kind}`, sourceId: stableOrigin(hasher, term.termId, term.clubId, competence),
    installmentNumber: 1, amountCents: installment.amountCents, dueDate: installment.dueDate, currency: "BRL" });
}

function addCatalogRevenue(inputs: CreateFinanceObligationInput[], club: RecurringClub, origin: string, competence: string,
  hasher: PayloadHasher): void {
  const tv = club.financial_data.televisao as Record<string, unknown> | undefined;
  if (tv) {
    const installment = initialRevenueForCompetence({ startsOn: origin, durationMonths: 12,
      payment: paymentKind(tv.pagamento), annualCents: catalogMoneyCents(tv.valor_anual),
      monthlyCents: tv.valor_mensal === undefined ? undefined : catalogMoneyCents(tv.valor_mensal) }, competence);
    if (installment) inputs.push({ direction: "receivable", clubId: club.id, counterpartyType: "organization",
      counterpartyId: null, counterpartyName: "Direitos de transmissão", beneficiaryId: club.id,
      beneficiaryName: club.name, category: "direitos_tv", sourceType: "tv.initial-catalog",
      sourceId: stableOrigin(hasher, "tv", club.id, String(Math.floor((installment.installmentNumber - 1) / 12))),
      installmentNumber: installment.installmentNumber % 12 || 12,
      amountCents: installment.amountCents, dueDate: installment.dueDate, currency: "BRL" });
  }
  const sponsorships = club.financial_data.patrocinios_iniciais;
  if (!Array.isArray(sponsorships)) return;
  for (const sponsor of sponsorships as Array<Record<string, unknown>>) {
    if (sponsor.categoria !== "master" && sponsor.categoria !== "comum") continue;
    const duration = Number(sponsor.duracao_anos);
    if (!Number.isInteger(duration) || duration < 1 || duration > 100) throw new Error("FINANCE_SPONSOR_DURATION_INVALID");
    const installment = initialRevenueForCompetence({ startsOn: origin, durationMonths: duration * 12,
      payment: paymentKind(sponsor.pagamento), annualCents: catalogMoneyCents(sponsor.valor_anual),
      monthlyCents: sponsor.valor_mensal === undefined ? undefined : catalogMoneyCents(sponsor.valor_mensal) }, competence);
    if (!installment) continue;
    inputs.push({ direction: "receivable", clubId: club.id, counterpartyType: "organization", counterpartyId: null,
      counterpartyName: String(sponsor.empresa), beneficiaryId: club.id, beneficiaryName: club.name,
      category: "patrocinio", sourceType: "sponsor.initial-catalog",
      sourceId: stableOrigin(hasher, `sponsor:${sponsor.categoria}:${sponsor.empresa}`, club.id, origin),
      installmentNumber: installment.installmentNumber, amountCents: installment.amountCents,
      dueDate: installment.dueDate, currency: "BRL" });
  }
}

function paymentKind(value: unknown): "mensal" | "anual" {
  if (value !== "mensal" && value !== "anual") throw new Error("FINANCE_CONTRACT_PAYMENT_INVALID");
  return value;
}
function stableOrigin(hasher: PayloadHasher, ...parts: string[]): string { return hasher.hash(parts); }
