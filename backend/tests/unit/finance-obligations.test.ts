import { describe, expect, it } from "vitest";
import {
  FinanceInputError
} from "../../src/modules/finance/domain/ledger.js";
import {
  assertCalendarDate,
  normalizeFinanceObligationInput,
  planCategoryPayments,
  type FinanceObligation
} from "../../src/modules/finance/domain/obligations.js";

function obligation(input: Partial<FinanceObligation> & Pick<FinanceObligation, "obligationId" | "beneficiaryId" | "beneficiaryName" | "amountCents">): FinanceObligation {
  return {
    accountId: "account", saveId: "save", clubId: "club-a", direction: "payable", perspective: "payable",
    payerClubId: "club-a", counterpartyType: "person", counterpartyId: null, counterpartyName: "Credor",
    category: "folha", sourceType: "fixture", sourceId: input.obligationId, originFingerprint: "a".repeat(64),
    installmentNumber: 1, currency: "BRL", dueDate: "2027-01-01", state: "overdue",
    createdGameDate: "2027-01-01", createdEventId: "event", settledGameDate: null,
    settlementTransactionId: null, settlementEventId: null, settledByType: null, settledById: null,
    ...input
  };
}

describe("finance obligations domain", () => {
  it("pays whole beneficiaries alphabetically and stops at the first unaffordable item", () => {
    const plan = planCategoryPayments("100", [
      obligation({ obligationId: "c", beneficiaryId: "carlos", beneficiaryName: "Carlos", amountCents: "10" }),
      obligation({ obligationId: "b", beneficiaryId: "bruno", beneficiaryName: "Bruno", amountCents: "50" }),
      obligation({ obligationId: "a", beneficiaryId: "ana", beneficiaryName: "Ana", amountCents: "60" })
    ]);
    expect(plan.paid.map(item => item.beneficiaryName)).toEqual(["Ana"]);
    expect(plan.pending.map(item => item.beneficiaryName)).toEqual(["Bruno", "Carlos"]);
    expect(plan.firstUnpaid?.beneficiaryId).toBe("bruno");
    expect(plan.finalCashCents).toBe(40n);
  });

  it("pays exact cash and preserves a one-cent remainder without partial payment", () => {
    const ana = obligation({ obligationId: "a", beneficiaryId: "ana", beneficiaryName: "Ana", amountCents: "60" });
    const bruno = obligation({ obligationId: "b", beneficiaryId: "bruno", beneficiaryName: "Bruno", amountCents: "50" });
    expect(planCategoryPayments("110", [ana, bruno])).toMatchObject({ paid: [ana, bruno], finalCashCents: 0n, pending: [] });
    expect(planCategoryPayments("109", [ana, bruno])).toMatchObject({ paid: [ana], finalCashCents: 49n, pending: [bruno] });
  });

  it("keeps homonyms distinct with an immutable-ID tie-break and allows bigint maximum", () => {
    const plan = planCategoryPayments("9223372036854775807", [
      obligation({ obligationId: "2", beneficiaryId: "person-2", beneficiaryName: "Álex", amountCents: "9223372036854775806" }),
      obligation({ obligationId: "1", beneficiaryId: "person-1", beneficiaryName: "Alex", amountCents: "1" })
    ]);
    expect(plan.paid.map(item => item.beneficiaryId)).toEqual(["person-1", "person-2"]);
    expect(plan.finalCashCents).toBe(0n);
  });

  it("validates exact calendar dates and money before persistence", () => {
    for (const validDate of ["2028-02-28", "2028-02-29", "2027-02-28", "2027-04-30", "2027-01-31", "2027-12-31"]) {
      expect(() => assertCalendarDate(validDate), validDate).not.toThrow();
    }
    for (const invalidDate of ["2027-02-29", "2028-02-30", "2027-04-31", "2027-01-32", "2027-13-01", "2027-01-01T00:00:00Z"]) {
      expect(() => assertCalendarDate(invalidDate), invalidDate).toThrow(FinanceInputError);
    }
    expect(() => normalizeFinanceObligationInput({
      direction: "payable", clubId: "club-a", counterpartyType: "person", counterpartyId: null,
      counterpartyName: "Credor", beneficiaryId: "person-1", beneficiaryName: "Ana", category: "folha",
      sourceType: "salary", sourceId: "player-1", installmentNumber: 1,
      amountCents: "9223372036854775808", dueDate: "2027-01-01", currency: "BRL"
    })).toThrow(FinanceInputError);
  });
});
