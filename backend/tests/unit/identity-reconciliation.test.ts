import { describe, expect, it } from "vitest";
import {
  buildIdentityCandidates,
  normalizeIdentityName,
  validateIdentityDecision,
  type IdentityOccurrence
} from "../../src/modules/identity-reconciliation/domain/model.js";

function occurrence(
  occurrenceId: string,
  name: string,
  changes: Partial<IdentityOccurrence> = {}
): IdentityOccurrence {
  return {
    occurrenceId,
    name,
    countryId: "country-a",
    divisionId: "division-a",
    clubId: "club-a",
    previousClubId: null,
    isFree: false,
    birthDate: null,
    baseAge2026: null,
    heightCm: null,
    weightKg: null,
    primaryPosition: "CM",
    secondaryPositions: [],
    dataOrigin: {},
    extraFields: {},
    ...changes
  };
}

describe("identity reconciliation domain", () => {
  it("normalizes accents and separators only to generate candidate pairs", () => {
    expect(normalizeIdentityName("  Álex-Silva  ")).toBe("alex silva");
    expect(normalizeIdentityName("Straße Đorđe Ø")).toBe("strasse dorde o");
    const candidates = buildIdentityCandidates([
      occurrence("one", "Alex Silva"),
      occurrence("two", "Álex-Silva", { clubId: "club-b" }),
      occurrence("three", "Different Player")
    ]);
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({
      leftOccurrenceId: "one",
      rightOccurrenceId: "two",
      normalizedName: "alex silva",
      signals: { exactNormalizedName: true, differentBirthDates: false }
    });
  });

  it("uses country and club filters on either side of a candidate pair", () => {
    const candidates = buildIdentityCandidates([
      occurrence("one", "Alex Silva", { countryId: "country-a", clubId: "club-a" }),
      occurrence("two", "Alex Silva", { countryId: "country-b", clubId: "club-b" })
    ]);
    expect(buildIdentityCandidates([
      occurrence("one", "Alex Silva", { countryId: "country-a", clubId: "club-a" }),
      occurrence("two", "Alex Silva", { countryId: "country-b", clubId: "club-b" })
    ], { countryId: "country-b" })).toHaveLength(1);
    expect(buildIdentityCandidates([
      occurrence("one", "Alex Silva", { countryId: "country-a", clubId: "club-a" }),
      occurrence("two", "Alex Silva", { countryId: "country-b", clubId: "club-b" })
    ], { clubId: "club-b" })).toHaveLength(1);
    expect(candidates).toHaveLength(1);
  });

  it("uses a reused audit reference to surface a different-name pair without confirming it", () => {
    const candidates = buildIdentityCandidates([
      occurrence("one", "Alex Silva"),
      occurrence("two", "Álvaro Santos", { clubId: "club-b" })
    ], {}, [{
      source: "audit",
      value: "fc26-123",
      occurrenceIds: ["one", "two"]
    }]);
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({
      normalizedName: null,
      candidateSources: ["reused_audit_reference"],
      signals: {
        exactNormalizedName: false,
        sharedAuditReferences: ["fc26-123"]
      }
    });
  });

  it("does not allow names, estimated attributes, position, or approximate age to confirm a merge", () => {
    expect(() => validateIdentityDecision({
      candidateId: "candidate",
      decision: "same_person",
      justification: "Os nomes são iguais.",
      evidence: [{
        category: "name_only",
        source: "catálogo",
        reference: "occurrence ids",
        description: "Somente correspondência normalizada do nome.",
        conclusive: false
      }]
    })).toThrow(/evidência conclusiva/);

    expect(() => validateIdentityDecision({
      candidateId: "candidate",
      decision: "same_person",
      justification: "A posição e a idade parecem próximas.",
      evidence: [{
        category: "approximate_age",
        source: "estimativa contextual",
        reference: "base 2026",
        description: "Idade aproximada registrada na entrada.",
        conclusive: true
      }]
    })).toThrow(/não podem ser registrados como evidência conclusiva/);
  });
});
