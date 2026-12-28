import { describe, expect, it } from "vitest";
import type { ParticipantRoute } from "../../src/modules/competition-catalog/domain/model.js";
import { resolveCupParticipants, type CupCatalogClubIdentity, type CupQualificationFact } from "../../src/modules/competition-catalog/domain/cup/participants.js";

const club = (id: string, countryId: string, ...divisions: string[]): CupCatalogClubIdentity => ({
  id, countryId, sourceDivisionRecordIds: divisions
});

describe("Cup participant routes", () => {
  it("deduplicates overlapping national divisions by canonical club ID and excludes another country", () => {
    const routes: ParticipantRoute[] = [
      { id: "all-x", slots: "all", source: { kind: "all_country_catalog_clubs",
        countryId: "X", approvalRef: "official-scope-19.1" } },
      { id: "division-x-1", slots: "all", source: { kind: "catalog_division", sourceDivisionRecordId: "X-D1" } },
      { id: "division-x-2", slots: "all", source: { kind: "catalog_division", sourceDivisionRecordId: "X-D2" } }
    ];
    const result = resolveCupParticipants({ editionCountryId: "X", routes,
      catalogClubs: [club("A", "X", "X-D1"), club("B", "X", "X-D1"),
        club("E", "X", "X-D1", "X-D2"), club("F", "Y", "Y-D1")] });
    expect(result).toEqual({ status: "resolved", entrantClubIds: ["A", "B", "E"], routeClubIds: [
      { routeId: "all-x", clubIds: ["A", "B", "E"] },
      { routeId: "division-x-1", clubIds: ["A", "B", "E"] },
      { routeId: "division-x-2", clubIds: ["E"] }
    ] });
  });

  it("keeps a repeated supercup winner pending when no replacement policy exists", () => {
    const routes: ParticipantRoute[] = [
      { id: "league-champion", slots: 1, source: { kind: "competition_winner",
        sourceCompetitionId: "league-a", sourceEditionId: "2026" } },
      { id: "cup-champion", slots: 1, source: { kind: "competition_winner",
        sourceCompetitionId: "cup-b", sourceEditionId: "2026" } }
    ];
    const facts: CupQualificationFact[] = routes.map(route => ({ routeId: route.id, clubId: "A",
      sourceCompetitionId: route.source.kind === "competition_winner" ? route.source.sourceCompetitionId : "",
      sourceEditionId: "2026", finish: "winner" }));
    const result = resolveCupParticipants({ routes, catalogClubs: [club("A", "X")], qualificationFacts: facts });
    expect(result.status).toBe("pending");
    if (result.status === "pending") expect(result.reasonCodes).toContain("CUP_DUPLICATE_QUALIFICATION_SLOT");
  });

  it("does not resolve a league position from a fact belonging to another phase", () => {
    const routes: ParticipantRoute[] = [{ id: "qualifier", slots: 1, source: {
      kind: "league_positions", sourceCompetitionId: "league-a", sourceEditionId: "2026",
      sourcePhaseId: "regular", positions: [2]
    } }];
    const result = resolveCupParticipants({ routes, catalogClubs: [club("A", "X")], qualificationFacts: [{
      routeId: "qualifier", clubId: "A", sourceCompetitionId: "league-a", sourceEditionId: "2026",
      sourcePhaseId: "playoff", position: 2
    }] });
    expect(result.status).toBe("pending");
    if (result.status === "pending") expect(result.reasonCodes).toContain("CUP_LEAGUE_POSITION_PENDING");
  });

  it("rejects a national route whose declared country differs from the edition country", () => {
    const result = resolveCupParticipants({ editionCountryId: "X", routes: [{ id: "route-y", slots: "all",
      source: { kind: "all_country_catalog_clubs", countryId: "Y", approvalRef: "official-scope-19.1" } }],
    catalogClubs: [club("A", "X"), club("B", "Y")] });
    expect(result).toMatchObject({ status: "pending", reasonCodes: ["CUP_COUNTRY_SCOPE_MISMATCH", "CUP_ENTRANTS_REQUIRED"] });
  });

  it("does not choose an arbitrary subset when a catalog route declares numeric slots", () => {
    const result = resolveCupParticipants({ routes: [{ id: "division", slots: 2,
      source: { kind: "catalog_division", sourceDivisionRecordId: "X-D1" } }],
    catalogClubs: [club("A", "X", "X-D1"), club("B", "X", "X-D1"), club("C", "X", "X-D1")] });
    expect(result).toMatchObject({ status: "pending", reasonCodes: ["CUP_CATALOG_SELECTION_PENDING"] });
  });

  it("keeps Unicode and homonymous clubs distinct by stable catalog ID", () => {
    const ids = ["club:São-Paulo/ß", "club:sao-paulo", "club:東京"];
    const result = resolveCupParticipants({ routes: [{ id: "explicit-supercup", slots: 3,
      source: { kind: "club_ids", clubIds: ids } }], catalogClubs: ids.map(id => ({
      id, countryId: "X", sourceDivisionRecordIds: [], displayName: "United"
    })) });
    expect(result.status).toBe("resolved");
    if (result.status === "resolved") expect(result.entrantClubIds).toHaveLength(3);
    if (result.status === "resolved") expect(new Set(result.entrantClubIds)).toEqual(new Set(ids));
  });
});
