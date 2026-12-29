import type { PayloadHasher } from "../../save-context/application/ports.js";
import { FinanceObligationOriginConflictError, normalizeFinanceObligationInput, type CreateFinanceObligationInput } from "../domain/obligations.js";
import { assertIdentifier, POSTGRES_BIGINT_MAX } from "../domain/ledger.js";
import { catalogMoneyCents, createInitialRevenueEvaluator, monthBounds,
  salaryForCompetence, type EffectiveSalaryTerm, type RecurringInstallment } from "../domain/recurring-contracts.js";
export interface RecurringClub { id: string; name: string; financial_data: Record<string, unknown> }
export interface RecurringContracts { origin: string; clubs: RecurringClub[]; terms: EffectiveSalaryTerm[] }
export interface MaterializedRecurringInput { input: CreateFinanceObligationInput; sourceSha256: string }
export interface AiPayrollGroup {
  input: CreateFinanceObligationInput;
  members: CreateFinanceObligationInput[];
  competence: string;
}
export interface DailyAiPayrollGroup {
  input: CreateFinanceObligationInput;
  memberCount: number;
}
export type IndividualSalaryOrigins = ReadonlyMap<EffectiveSalaryTerm['kind'], ReadonlySet<string>>;
export interface AiRevenueGroup {
  input: CreateFinanceObligationInput;
  members: CreateFinanceObligationInput[];
  competence: string;
}
export interface DailyAiRevenueGroup {
  input: CreateFinanceObligationInput;
  tvCents: string;
  sponsorCents: string;
  tvCount: number;
  sponsorCount: number;
}
type CatalogRevenueSource = 'tv.initial-catalog' | 'sponsor.initial-catalog';
export type IndividualRevenueOrigins = ReadonlyMap<CatalogRevenueSource, ReadonlySet<string>>;

export function revenueOriginKey(sourceId: string, installment: number): string {
  return JSON.stringify([sourceId, installment]);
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
      group = { input: makeAiRevenueInput(input.clubId, input.beneficiaryName, competence, input.dueDate,
        input.amountCents, hasher), members: [], competence };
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

function makeAiRevenueInput(clubId: string, clubName: string, competence: string, dueDate: string,
  amountCents: string, hasher: PayloadHasher): CreateFinanceObligationInput {
  const sourceId = hasher.hash(["ai-catalog-revenue", clubId, competence, dueDate]);
  return normalizeFinanceObligationInput({ direction: "receivable", clubId,
    counterpartyType: "organization", counterpartyId: null, counterpartyName: "Receitas de TV e patrocínio",
    beneficiaryId: clubId, beneficiaryName: clubName, category: "receitas_ia",
    sourceType: "revenue.ai-catalog-group", sourceId, installmentNumber: 1, amountCents, dueDate, currency: "BRL" });
}

/** A partially materialized legacy club uses the same originating batch and economic conflict checks. */
export function generateDailyRevenueInputs(contracts: RecurringContracts, competence: string,
  controlledClub: (dueDate: string) => string, origins: IndividualRevenueOrigins, hasher: PayloadHasher,
  evaluate: ReturnType<typeof createInitialRevenueEvaluator>):
  { inputs: CreateFinanceObligationInput[]; groups: DailyAiRevenueGroup[] } | null {
  const inputs: CreateFinanceObligationInput[] = [];
  const groups: DailyAiRevenueGroup[] = [];
  for (const club of contracts.clubs) {
    const seen = new Set<string>();
    const byDate = new Map<string, { input: CreateFinanceObligationInput;
      tvCents: bigint; sponsorCents: bigint; tvCount: number; sponsorCount: number }>();
    for (const part of catalogRevenueParts(club, contracts.origin, evaluate)) {
      const { dueDate, amountCents } = part.installment;
      const controlled = controlledClub(dueDate) === club.id;
      const existing = origins.get(part.sourceType);
      if (controlled || existing?.size) {
        const sourceId = catalogRevenueSourceId(part, club.id, hasher);
        if (existing?.has(revenueOriginKey(sourceId, part.installmentNumber))) return null;
        if (controlled) {
          inputs.push(normalizeFinanceObligationInput(catalogRevenueInput(club, part, sourceId)));
          continue;
        }
      }
      assertIdentifier(part.counterpartyName, "O nome da contraparte", 200);
      const identity = JSON.stringify([part.sourceType, part.originLabel, part.period, part.installmentNumber]);
      if (seen.has(identity)) throw new Error('FINANCE_RECURRING_DUPLICATE_IDENTITY');
      seen.add(identity);
      let group = byDate.get(dueDate);
      if (!group) {
        const input = makeAiRevenueInput(club.id, club.name, competence, dueDate, amountCents, hasher);
        group = { input, tvCents: 0n, sponsorCents: 0n, tvCount: 0, sponsorCount: 0 };
        byDate.set(dueDate, group);
        inputs.push(input);
      }
      if (part.sourceType === 'tv.initial-catalog') {
        group.tvCents += BigInt(amountCents);
        group.tvCount += 1;
      } else {
        group.sponsorCents += BigInt(amountCents);
        group.sponsorCount += 1;
      }
    }
    for (const group of byDate.values()) {
      const total = group.tvCents + group.sponsorCents;
      if (total > POSTGRES_BIGINT_MAX) throw new Error('FINANCE_AI_REVENUE_TOTAL_OVERFLOW');
      group.input.amountCents = total.toString();
      groups.push({ ...group, tvCents: group.tvCents.toString(), sponsorCents: group.sponsorCents.toString() });
    }
  }
  return { inputs, groups };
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
      group = { input: makeAiPayrollInput(input.clubId,input.category,competence,input.dueDate,input.amountCents,hasher),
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

export function makeAiPayrollInput(clubId: string, category: string, competence: string, dueDate: string,
  amountCents: string, hasher: PayloadHasher): CreateFinanceObligationInput {
  const sourceId = hasher.hash(["ai-payroll",clubId,category,competence]);
  const name = category === "salario_jogadores" ? "Folha salarial de jogadores" : "Folha salarial de funcionários";
  return normalizeFinanceObligationInput({ direction: "payable", clubId,
    counterpartyType: "organization", counterpartyId: null, counterpartyName: name,
    beneficiaryId: sourceId, beneficiaryName: name, category,
    sourceType: "salary.ai-payroll-group", sourceId, installmentNumber: 1, amountCents, dueDate, currency: "BRL" });
}

/** Only histories without a matching individual origin can be summarized without expanding the batch. */
export function generateDailySalaryInputs(terms: readonly EffectiveSalaryTerm[], competence: string,
  controlledClub: string, origins: IndividualSalaryOrigins, hasher: PayloadHasher):
  { inputs: CreateFinanceObligationInput[]; groups: DailyAiPayrollGroup[] } | null {
  const inputs: CreateFinanceObligationInput[] = [];
  const groups = new Map<string, Map<EffectiveSalaryTerm['kind'], {
    terms: Set<string>; group: DailyAiPayrollGroup; cents: bigint;
  }>>();
  const bounds = monthBounds(competence);
  const validatedDates = new Set<string>();
  const competenceDate = bounds.start;
  for (const term of terms) {
    const installment = salaryForCompetence(term, competence, bounds, validatedDates);
    if (!installment) continue;
    if (term.clubId === controlledClub) {
      inputs.push(normalizeFinanceObligationInput(salaryInput(term, installment, hasher)));
      continue;
    }
    const materialized = origins.get(term.kind);
    if (materialized?.size && materialized.has(salarySourceId(term, installment.competence, hasher))) return null;
    assertIdentifier(term.clubId, "O clube responsável", 200);
    assertIdentifier(term.subjectName, "O nome da contraparte", 200);
    assertIdentifier(term.subjectId, "A identidade do beneficiário", 200);
    let categories = groups.get(term.clubId);
    if (!categories) groups.set(term.clubId, categories = new Map());
    let entry = categories.get(term.kind);
    if (!entry) {
      const input = makeAiPayrollInput(term.clubId, salaryCategory(term.kind), competenceDate,
        installment.dueDate, installment.amountCents, hasher);
      entry = { terms: new Set(), group: { input, memberCount: 0 }, cents: 0n };
      categories.set(term.kind, entry);
      inputs.push(input);
    }
    if (entry.terms.has(term.termId)) throw new Error('FINANCE_RECURRING_DUPLICATE_IDENTITY');
    entry.terms.add(term.termId);
    entry.cents += BigInt(installment.amountCents);
    if (entry.cents > POSTGRES_BIGINT_MAX) throw new Error('FINANCE_AI_PAYROLL_TOTAL_OVERFLOW');
    entry.group.memberCount += 1;
  }
  const payrollGroups: DailyAiPayrollGroup[] = [];
  for (const categories of groups.values()) for (const { group, cents } of categories.values()) {
    group.input.amountCents = cents.toString();
    payrollGroups.push(group);
  }
  return { inputs, groups: payrollGroups };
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
  reportStage?: (name: string, elapsedMs: number) => void,
  revenueSchedule?: ReturnType<typeof createInitialRevenueEvaluator>): CreateFinanceObligationInput[] {
  const inputs: CreateFinanceObligationInput[] = [];
  const started = reportStage ? performance.now() : 0;
  if (stage === "schedule") {
    const evaluate = revenueSchedule ?? createInitialRevenueEvaluator(contracts.origin, competence);
    for (const club of contracts.clubs) addCatalogRevenue(inputs, club, contracts.origin, hasher, evaluate);
  } else {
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
  inputs.push(salaryInput(term, installment, hasher));
}

function salaryCategory(kind: EffectiveSalaryTerm['kind']): 'salario_jogadores' | 'salario_funcionarios' {
  return kind === "player" ? "salario_jogadores" : "salario_funcionarios";
}

function salarySourceId(term: EffectiveSalaryTerm, competence: string, hasher: PayloadHasher): string {
  return stableOrigin(hasher, term.termId, term.clubId, competence);
}

function salaryInput(term: EffectiveSalaryTerm, installment: NonNullable<ReturnType<typeof salaryForCompetence>>,
  hasher: PayloadHasher): CreateFinanceObligationInput {
  return { direction: "payable", clubId: term.clubId, counterpartyType: "person", counterpartyId: null,
    counterpartyName: term.subjectName, beneficiaryId: term.subjectId, beneficiaryName: term.subjectName,
    category: salaryCategory(term.kind), sourceType: `salary.${term.kind}`,
    sourceId: salarySourceId(term, installment.competence, hasher), installmentNumber: 1,
    amountCents: installment.amountCents, dueDate: installment.dueDate, currency: "BRL" };
}

function addCatalogRevenue(inputs: CreateFinanceObligationInput[], club: RecurringClub, origin: string,
  hasher: PayloadHasher, evaluate: ReturnType<typeof createInitialRevenueEvaluator>): void {
  for (const part of catalogRevenueParts(club, origin, evaluate))
    inputs.push(catalogRevenueInput(club, part, catalogRevenueSourceId(part, club.id, hasher)));
}

interface CatalogRevenuePart {
  category: 'direitos_tv' | 'patrocinio';
  sourceType: CatalogRevenueSource;
  originLabel: string;
  period: string;
  counterpartyName: string;
  installmentNumber: number;
  installment: RecurringInstallment;
}

function* catalogRevenueParts(club: RecurringClub, origin: string, evaluate: ReturnType<typeof createInitialRevenueEvaluator>):
  Generator<CatalogRevenuePart> {
  const tv = club.financial_data.televisao as Record<string, unknown> | undefined;
  if (tv) {
    const installment = evaluate({ durationMonths: 12,
      payment: paymentKind(tv.pagamento), annualCents: catalogMoneyCents(tv.valor_anual),
      monthlyCents: tv.valor_mensal === undefined ? undefined : catalogMoneyCents(tv.valor_mensal) });
    if (installment) yield { counterpartyName: "Direitos de transmissão", category: "direitos_tv", sourceType: "tv.initial-catalog",
      originLabel: "tv", period: String(Math.floor((installment.installmentNumber - 1) / 12)),
      installmentNumber: installment.installmentNumber % 12 || 12, installment };
  }
  const sponsorships = club.financial_data.patrocinios_iniciais;
  if (!Array.isArray(sponsorships)) return;
  for (const sponsor of sponsorships as Array<Record<string, unknown>>) {
    if (sponsor.categoria !== "master" && sponsor.categoria !== "comum") continue;
    const duration = Number(sponsor.duracao_anos);
    if (!Number.isInteger(duration) || duration < 1 || duration > 100) throw new Error("FINANCE_SPONSOR_DURATION_INVALID");
    const installment = evaluate({ durationMonths: duration * 12,
      payment: paymentKind(sponsor.pagamento), annualCents: catalogMoneyCents(sponsor.valor_anual),
      monthlyCents: sponsor.valor_mensal === undefined ? undefined : catalogMoneyCents(sponsor.valor_mensal) });
    if (!installment) continue;
    const name = String(sponsor.empresa);
    yield { counterpartyName: name, category: "patrocinio", sourceType: "sponsor.initial-catalog",
      originLabel: `sponsor:${sponsor.categoria}:${name}`, period: origin,
      installmentNumber: installment.installmentNumber, installment };
  }
}

function catalogRevenueSourceId(part: CatalogRevenuePart, clubId: string, hasher: PayloadHasher): string {
  return stableOrigin(hasher, part.originLabel, clubId, part.period);
}

function catalogRevenueInput(club: RecurringClub, part: CatalogRevenuePart, sourceId: string): CreateFinanceObligationInput {
  return { direction: "receivable", clubId: club.id, counterpartyType: "organization", counterpartyId: null,
    counterpartyName: part.counterpartyName, beneficiaryId: club.id, beneficiaryName: club.name,
    category: part.category, sourceType: part.sourceType, sourceId, installmentNumber: part.installmentNumber,
    amountCents: part.installment.amountCents, dueDate: part.installment.dueDate, currency: "BRL" };
}

function paymentKind(value: unknown): "mensal" | "anual" {
  if (value !== "mensal" && value !== "anual") throw new Error("FINANCE_CONTRACT_PAYMENT_INVALID");
  return value;
}
function stableOrigin(hasher: PayloadHasher, ...parts: string[]): string { return hasher.hash(parts); }
