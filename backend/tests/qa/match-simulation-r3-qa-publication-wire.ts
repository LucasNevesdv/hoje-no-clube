import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { calendarMatchKey } from "../../src/modules/competition-catalog/domain/calendar/model.js";
import type { MatchDayBlockResult } from "../../src/modules/match-simulation/application/match-day-execution.js";
import type { PreparedMatchDay } from "../../src/modules/match-simulation/application/match-day-preparation.js";
import type { MatchFixture, MatchTeam } from "../../src/modules/match-simulation/domain/index.js";
import { contractRemaining } from "../../src/modules/tactics/domain/contract-dates.js";
import type { WorldMatchClubData } from "../../src/modules/world-initialization/application/world-state-reader.js";
import { qaBatchJob } from "../fixtures/match-simulation-qa-batch.js";
import { qaTeam } from "../fixtures/match-simulation-qa-fixture.js";
import type { ProjectionAttempt, WireFact } from "./match-simulation-r3-qa-publication-store.js";

export function syntheticDay(size: number, start: number, publication: ProjectionAttempt, hasManager: boolean | "away"): PreparedMatchDay {
  const startDate = "2027-01-01", endDate = "2029-01-01";
  const rosterContract = { startsOn: startDate, endsOn: endDate };
  const remaining = contractRemaining(publication.target, startDate, endDate);
  function club(id: string, team: MatchTeam, index: number): WorldMatchClubData {
    const [first] = team.players;
    const sample = qaTeam(id, first!.overall, team.formation, 5 + index % 11);
    return {
      id, name: sample.name!, coachStyle: "equilibrado", coachFormation: sample.formation,
      players: sample.players.map(player => ({ ...player, name: player.name!, personId: player.occurrenceId,
        secondaryPositions: [...player.secondaryPositions], ageYears: 25, ageBasis: "qa", summaryAttributes: null,
        overallByPosition: player.overallByPosition ?? {}, potential: null, profile: null, initialState: { condicao_fisica: 100 },
        financialData: null, contractData: rosterContract, contract: { yearsRemaining: 2, monthlySalaryCents: "100000",
          assignmentKind: "qa", remaining, precontractEligible: false } }))
    };
  }
  const clubs = new Map<string, WorldMatchClubData>();
  const fixtures = Array.from({ length: size }, (_, index) => {
    const { input } = qaBatchJob(start + index);
    const { home, away } = input;
    clubs.set(home.clubId, club(home.clubId, home, index));
    clubs.set(away.clubId, club(away.clubId, away, index + 1));
    return { ...input.fixture, date: publication.target };
  });
  return { scope: { accountId: publication.account, saveId: publication.save },
    date: publication.target, worldDate: "2027-07-28", saveRevision: BigInt(publication.revision), calendarRevision: 1,
    catalogVersion: "qa-catalog-projection-" + randomUUID(), managerClubId: hasManager && fixtures.length > 0
      ? (hasManager === "away" ? fixtures.at(-1)!.awayClubId : fixtures.at(-1)!.homeClubId) : "qa-manager-absent", fixtures, pending: [],
    roster: !size ? null : { worldDate: "2027-07-28", origin: null, clubs, confirmed: new Map() } };
}

const divider = Buffer.from(',"timeline":');

export function wireFacts(block: MatchDayBlockResult, fixtures: ReadonlyMap<string, MatchFixture>, owned?: {
  bytes: Buffer; summaries: MatchDayBlockResult["summaries"]; eventCount: number
}): WireFact[] {
  const source = owned?.bytes ?? Buffer.from(block.compact);
  const summaries = owned?.summaries ?? block.summaries;
  const eventCount = owned?.eventCount ?? block.metrics.eventCount;
  const facts: WireFact[] = [];
  let start = 0;
  while (start < source.length) {
    const newline = source.indexOf(10, start);
    const end = newline < 0 ? source.length : newline;
    const prefixEnd = source.indexOf(divider, start);
    assert(prefixEnd > start && prefixEnd < end);
    assert.equal(source[end - 1], 125);
    const header = JSON.parse(source.toString("utf8", start, prefixEnd) + "}") as {
      matchId: string; editionId: string; attemptId: string; eventCount: number
    };
    const summary = summaries[facts.length];
    assert(summary);
    assert.equal(header.matchId, summary.matchId);
    assert.equal(header.editionId, summary.editionId);
    assert.equal(header.attemptId, summary.attemptId);
    assert(Number.isSafeInteger(header.eventCount) && header.eventCount > 0);
    const data = source.subarray(prefixEnd + divider.length, end - 1);
    const versions = /^\{"schemaVersion":([0-9]+),"engineVersion":([0-9]+),"parametersVersion":([0-9]+),/
      .exec(data.toString("utf8", 0, Math.min(130, data.length)));
    assert(versions);
    const [, packet, engine, params] = versions;
    const match = calendarMatchKey(header);
    const fixture = fixtures.get(match);
    assert(fixture);
    facts.push({ match, engine: Number(engine), params: Number(params), packet: Number(packet),
      homeGoals: summary.regulation.homeGoals + (summary.extraTime?.homeGoals ?? 0),
      awayGoals: summary.regulation.awayGoals + (summary.extraTime?.awayGoals ?? 0),
      events: header.eventCount, payload: data, fixture, summary });
    start = end + 1;
  }
  assert.equal(facts.length, summaries.length);
  assert.equal(facts.reduce((count, fact) => count + fact.events, 0), eventCount);
  return facts;
}
