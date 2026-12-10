import { describe, expect, it } from "vitest";
import {
  SPORTS_CATALOG_SCHEMA_VERSION,
  type CatalogReferenceIndex,
  type CompetitionEdition,
  type CompetitionPhase,
  type SourceCitation,
  type SportsCatalogDocument
} from "../../src/modules/competition-catalog/domain/model.js";
import { validateSportsCatalogDocument } from "../../src/modules/competition-catalog/domain/validate.js";

const source: SourceCitation = {
  url: "https://example.invalid/regulation",
  edition: "illustrative-test-only",
  consultedAt: "2026-12-09",
  confidence: "medium"
};

const references: CatalogReferenceIndex = {
  countries: new Map([
    ["country-a", { name: "País de teste A" }],
    ["country-b", { name: "País de teste B" }]
  ]),
  divisions: new Map([
    ["division-a1", { countryId: "country-a", pyramidLevel: 1 }],
    ["division-a2", { countryId: "country-a", pyramidLevel: 2 }],
    ["division-a3-north", { countryId: "country-a", pyramidLevel: 3 }],
    ["division-a3-south", { countryId: "country-a", pyramidLevel: 3 }]
  ]),
  clubs: new Map([
    ["club-a", { countryId: "country-a", divisionId: "division-a1" }],
    ["club-b", { countryId: "country-a", divisionId: "division-a1" }]
  ]),
  playerOccurrences: new Set(["player-occurrence-a"]),
  personIds: new Set(["person-a"]),
  associations: new Set(["association-a"]),
  confederations: new Set(["confederation-a"])
};

const confirmed = <T>(value: T) => ({ status: "confirmed" as const, value, sources: [source] as [SourceCitation] });
const pending = (ownerTask: "DAT-001" | "CON-001") => ({
  status: "pending" as const,
  ownerTask,
  missing: "Este exemplo é sintético; a regra real será pesquisada pela tarefa indicada."
});

function leaguePhase(id = "league-stage"): CompetitionPhase {
  return {
    id,
    name: "Tabela ilustrativa",
    format: "round_robin",
    groups: [],
    roundRobin: {
      legsPerPairing: 2,
      pointsForWin: 3,
      pointsForDraw: 1,
      pointsForLoss: 0,
      tiebreakers: ["goal_difference", "goals_for", "head_to_head_points"]
    }
  };
}

function baseEdition(overrides: Partial<CompetitionEdition> = {}): CompetitionEdition {
  return {
    id: "league-a-2027",
    competitionId: "league-a",
    seasonLabel: "2027",
    calendar: {
      kind: "annual",
      startYear: 2027,
      endYear: 2027,
      officialStart: pending("DAT-001"),
      officialEnd: pending("DAT-001"),
      transferWindows: pending("DAT-001"),
      phasePeriods: pending("DAT-001")
    },
    divisionLevel: {
      countryId: "country-a",
      pyramidLevel: 1,
      sourceDivisionRecordIds: ["division-a1"]
    },
    participantRoutes: [{
      id: "league-entrants",
      slots: 2,
      source: { kind: "catalog_division", sourceDivisionRecordId: "division-a1" }
    }],
    format: "round_robin",
    phases: [leaguePhase()],
    transitions: [],
    qualifications: [],
    promotionRelegation: [],
    leagueAwards: {
      paymentTiming: "edition_end",
      byFinalPosition: pending("DAT-001")
    },
    discipline: {
      yellowCardsForSuspension: 3,
      redCardSuspensionMatches: 1,
      secondYellowDismissalSuspensionMatches: 1,
      suspensionCompetitionScope: "same_competition",
      secondYellowDismissalCountsTowardAggregate: false,
      secondYellowDismissalPreservesPriorBalance: true,
      directRedPreservesPriorYellowBalance: true,
      resetYellowCountWhenThresholdReached: true,
      resetAtEditionStart: true,
      resetAtPhaseChange: false,
      approvedBy: "D01"
    },
    substitutions: pending("DAT-001"),
    sources: [] as SourceCitation[],
    ...overrides
  };
}

function baseDocument(): SportsCatalogDocument {
  return {
    schemaVersion: SPORTS_CATALOG_SCHEMA_VERSION,
    sourceCatalogSha256: "a".repeat(64),
    confederations: [{ id: "confederation-a", name: "Confederação ilustrativa", evidence: confirmed("real") }],
    associations: [{
      id: "association-a",
      name: "Associação ilustrativa",
      confederationId: confirmed("confederation-a"),
      memberCountryIds: confirmed(["country-a"]),
      sources: [source]
    }],
    countryAssociationMappings: [{ countryId: "country-a", associationId: confirmed("association-a") }],
    competitions: [{
      id: "league-a",
      name: "Liga ilustrativa",
      scope: "national",
      kind: "league",
      countryId: "country-a",
      associationId: confirmed("association-a"),
      confederationId: confirmed("confederation-a"),
      existence: confirmed("real")
    }],
    editions: [baseEdition()],
    history: []
  };
}

describe("sports catalog contracts", () => {
  it("accepts an illustrative annual round-robin league without treating pending dates or prizes as zero", () => {
    expect(validateSportsCatalogDocument(baseDocument(), references)).toEqual([]);
  });

  it("accepts groups followed by knockout and validates ordered phase transitions", () => {
    const document = baseDocument();
    document.competitions[0] = {
      ...document.competitions[0]!,
      kind: "national_cup",
      name: "Copa ilustrativa"
    };
    document.editions[0] = baseEdition({
      format: "mixed",
      divisionLevel: undefined,
      participantRoutes: [{
        id: "all-national-clubs",
        slots: "all",
        source: { kind: "all_country_catalog_clubs", countryId: "country-a", approvalRef: "official-scope-19.1" }
      }],
      phases: [
        {
          id: "groups",
          name: "Grupos ilustrativos",
          format: "round_robin",
          groups: [
            { id: "group-a", name: "Grupo A", participantClubIds: ["club-a"] },
            { id: "group-b", name: "Grupo B", participantClubIds: ["club-b"] }
          ],
          roundRobin: {
            legsPerPairing: 2,
            pointsForWin: 3,
            pointsForDraw: 1,
            pointsForLoss: 0,
            tiebreakers: ["goal_difference", "goals_for"]
          }
        },
        {
          id: "knockout",
          name: "Mata-mata ilustrativo",
          format: "knockout",
          groups: [],
          knockout: {
            legsPerTie: 2,
            extraTime: pending("DAT-001"),
            penalties: pending("DAT-001"),
            awayGoals: pending("DAT-001")
          }
        }
      ],
      transitions: [{
        fromPhaseId: "groups",
        toPhaseId: "knockout",
        advancingEntrants: 2,
        selection: { kind: "group_winners", includeRunnersUp: false }
      }],
      leagueAwards: undefined,
      cupAwards: { perWin: pending("DAT-001"), byPhaseAdvance: pending("DAT-001") }
    });
    expect(validateSportsCatalogDocument(document, references)).toEqual([]);
  });

  it("keeps multiple source records in one pyramid level for a parallel-group division", () => {
    const document = baseDocument();
    document.editions[0] = baseEdition({
      divisionLevel: {
        countryId: "country-a",
        pyramidLevel: 3,
        sourceDivisionRecordIds: ["division-a3-north", "division-a3-south"]
      },
      participantRoutes: [
        { id: "north-entrants", slots: 2, source: { kind: "catalog_division", sourceDivisionRecordId: "division-a3-north" } },
        { id: "south-entrants", slots: 2, source: { kind: "catalog_division", sourceDivisionRecordId: "division-a3-south" } }
      ],
      phases: [{
        id: "parallel-groups",
        name: "Grupos paralelos ilustrativos",
        format: "round_robin",
        groups: [
          { id: "north", name: "Grupo Norte", sourceDivisionRecordIds: ["division-a3-north"] },
          { id: "south", name: "Grupo Sul", sourceDivisionRecordIds: ["division-a3-south"] }
        ],
        roundRobin: {
          legsPerPairing: 2,
          pointsForWin: 3,
          pointsForDraw: 1,
          pointsForLoss: 0,
          tiebreakers: ["goal_difference"]
        }
      }]
    });
    expect(validateSportsCatalogDocument(document, references)).toEqual([]);
  });

  it("represents two league stages in an annual season without creating a new pyramid level", () => {
    const document = baseDocument();
    document.editions[0] = baseEdition({
      seasonLabel: "2027 — Apertura e Clausura",
      phases: [leaguePhase("apertura"), leaguePhase("clausura")],
      calendar: {
        kind: "annual",
        startYear: 2027,
        endYear: 2027,
        officialStart: confirmed("2027-01-10"),
        officialEnd: confirmed("2027-12-10"),
        transferWindows: pending("DAT-001"),
        phasePeriods: confirmed([
          { phaseId: "apertura", period: { startDate: "2027-01-10", endDate: "2027-06-30" } },
          { phaseId: "clausura", period: { startDate: "2027-07-01", endDate: "2027-12-10" } }
        ])
      }
    });
    expect(validateSportsCatalogDocument(document, references)).toEqual([]);
  });

  it("accepts a cross-year initial edition and a continental place won through another competition", () => {
    const document = baseDocument();
    document.competitions.push({
      id: "continental-a",
      name: "Competição continental ilustrativa",
      scope: "continental",
      kind: "continental_main",
      associationId: { status: "unknown", reason: "A competição é organizada pela confederação." },
      confederationId: confirmed("confederation-a"),
      existence: confirmed("real")
    });
    document.competitions[0] = { ...document.competitions[0]!, kind: "national_cup", name: "Copa ilustrativa" };
    document.editions[0] = baseEdition({
      seasonLabel: "2026/27",
      calendar: {
        kind: "cross_year",
        startYear: 2026,
        endYear: 2027,
        officialStart: pending("DAT-001"),
        officialEnd: pending("DAT-001"),
        transferWindows: pending("DAT-001"),
        phasePeriods: pending("DAT-001")
      },
      participantRoutes: [{
        id: "all-national-clubs",
        slots: "all",
        source: { kind: "all_country_catalog_clubs", countryId: "country-a", approvalRef: "official-scope-19.1" }
      }],
      phases: [{
        id: "cup-final",
        name: "Final ilustrativa",
        format: "knockout",
        groups: [],
        knockout: { legsPerTie: 1, extraTime: pending("DAT-001"), penalties: pending("DAT-001"), awayGoals: pending("DAT-001") }
      }],
      format: "knockout",
      leagueAwards: undefined,
      cupAwards: { perWin: pending("DAT-001"), byPhaseAdvance: pending("DAT-001") },
      qualifications: [{
        targetCompetitionId: "continental-a",
        slots: 1,
        source: { kind: "competition_winner", sourceCompetitionId: "league-a", sourceEditionId: "league-a-2027" }
      }]
    });
    expect(validateSportsCatalogDocument(document, references)).toEqual([]);
  });

  it("rejects extending the national-cup all-club rule to a continental competition", () => {
    const document = baseDocument();
    document.competitions.push({
      id: "continental-a",
      name: "Competição continental ilustrativa",
      scope: "continental",
      kind: "continental_main",
      associationId: { status: "unknown", reason: "A competição é organizada pela confederação." },
      confederationId: confirmed("confederation-a"),
      existence: confirmed("real")
    });
    document.editions.push(baseEdition({
      id: "continental-a-2026",
      competitionId: "continental-a",
      seasonLabel: "2026/27",
      divisionLevel: undefined,
      calendar: {
        kind: "cross_year",
        startYear: 2026,
        endYear: 2027,
        officialStart: pending("CON-001"),
        officialEnd: pending("CON-001"),
        transferWindows: pending("CON-001"),
        phasePeriods: pending("CON-001")
      },
      participantRoutes: [{
        id: "incorrect-all-clubs-route",
        slots: "all",
        source: { kind: "all_country_catalog_clubs", countryId: "country-a", approvalRef: "official-scope-19.1" }
      }],
      format: "knockout",
      phases: [{
        id: "continental-final",
        name: "Fase ilustrativa",
        format: "knockout",
        groups: [],
        knockout: { legsPerTie: 1, extraTime: pending("CON-001"), penalties: pending("CON-001"), awayGoals: pending("CON-001") }
      }],
      leagueAwards: undefined,
      cupAwards: { perWin: pending("CON-001"), byPhaseAdvance: pending("CON-001") }
    }));
    expect(validateSportsCatalogDocument(document, references).some((problem) => problem.code === "participants.continental-eligibility")).toBe(true);
  });

  it("applies four-up/four-down only as the approved closed-interface adaptation", () => {
    const document = baseDocument();
    const rule = {
      direction: "promotion" as const,
      from: { countryId: "country-a", pyramidLevel: 2, sourceDivisionRecordIds: ["division-a2"] },
      to: { countryId: "country-a", pyramidLevel: 1, sourceDivisionRecordIds: ["division-a1"] },
      count: 4,
      selector: { kind: "regular_table_places" as const, places: [1, 2, 3, 4] },
      evidence: { status: "approved_closed_interface_adaptation" as const, decisionRef: "D03" as const, closedInterface: true as const }
    };
    document.editions[0]!.promotionRelegation = [rule, {
      ...rule,
      direction: "relegation",
      from: rule.to,
      to: rule.from,
      selector: { kind: "regular_table_places", places: [17, 18, 19, 20] }
    }];
    expect(validateSportsCatalogDocument(document, references)).toEqual([]);

    document.editions[0]!.promotionRelegation[0]!.count = 3;
    expect(validateSportsCatalogDocument(document, references).some((problem) => problem.code === "movement.closed-interface-quota")).toBe(true);
  });

  it("keeps the approved discipline count, balance, and reset rules explicit", () => {
    const document = baseDocument();
    expect(validateSportsCatalogDocument(document, references)).toEqual([]);
    const invalidPolicy = document.editions[0]!.discipline as unknown as Record<string, unknown>;
    invalidPolicy.secondYellowDismissalPreservesPriorBalance = false;
    expect(validateSportsCatalogDocument(document, references).some((problem) => problem.code === "discipline.policy")).toBe(true);
  });

  it("keeps unknown historical statistics distinct from zero and generated save history", () => {
    const document = baseDocument();
    document.history = [{
      id: "history-unknown",
      subject: { kind: "club", clubId: "club-a" },
      metric: "goals",
      seasonLabel: "2024",
      fact: { status: "unknown", reason: "A fonte consultada não fornece o total." }
    }, {
      id: "history-simulated",
      subject: { kind: "player", occurrenceId: "player-occurrence-a" },
      metric: "appearances",
      seasonLabel: "2027",
      fact: { status: "simulated", value: 0, saveId: "save-example" }
    }];
    expect(validateSportsCatalogDocument(document, references)).toEqual([]);

    const invalid = structuredClone(document);
    invalid.history[0]!.fact = { status: "unknown", reason: "Sem dado", value: 0 } as never;
    expect(validateSportsCatalogDocument(invalid, references).some((problem) => problem.code === "history.unknown-value")).toBe(true);
  });

  it("requires association-based confederation references and blocks unsupported level mixing", () => {
    const document = baseDocument();
    document.editions[0] = baseEdition({
      divisionLevel: {
        countryId: "country-a",
        pyramidLevel: 1,
        sourceDivisionRecordIds: ["division-a1", "division-a2"]
      }
    });
    const issues = validateSportsCatalogDocument(document, references);
    expect(issues.some((problem) => problem.code === "division.level-mismatch")).toBe(true);
  });
});
