import type { PayloadHasher } from "../../save-context/application/ports.js";
import { FinanceObligationOriginConflictError, normalizeFinanceObligationInput, type CreateFinanceObligationInput } from "../domain/obligations.js";
import { catalogMoneyCents, initialRevenueForCompetence, salaryForCompetence, type EffectiveSalaryTerm } from "../domain/recurring-contracts.js";
export interface RecurringClub { id: string; name: string; financial_data: Record<string, unknown> }
export interface RecurringContracts { origin: string; clubs: RecurringClub[]; terms: EffectiveSalaryTerm[] }
export interface MaterializedRecurringInput { input: CreateFinanceObligationInput; sourceSha256: string }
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
  stage: "schedule" | "due", hasher: PayloadHasher): CreateFinanceObligationInput[] {
  const inputs: CreateFinanceObligationInput[] = [];
  if (stage === "schedule") for (const club of contracts.clubs) addCatalogRevenue(inputs, club, contracts.origin, competence, hasher);
  else for (const term of contracts.terms) addSalary(inputs, term, competence, hasher);
  return inputs.map(normalizeFinanceObligationInput);
}
function addSalary(inputs: CreateFinanceObligationInput[], term: EffectiveSalaryTerm, competence: string,
  hasher: PayloadHasher): void {
  const installment = salaryForCompetence(term, competence);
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
