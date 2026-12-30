import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { calendarMatchKey } from "../../src/modules/competition-catalog/domain/calendar/model.js";
import {
  MATCH_AGGREGATE_SCHEMA_VERSION, type MatchDayBlockResult, type MatchDayOutputFormat
} from "../../src/modules/match-simulation/application/match-day-execution.js";
import type { PreparedMatchDay } from "../../src/modules/match-simulation/application/match-day-preparation.js";
import type { MatchAggregate, MatchFixture } from "../../src/modules/match-simulation/domain/index.js";
import type { WorldMatchClubData, WorldMatchRosterPlayer } from "../../src/modules/world-initialization/application/world-state-reader.js";
import { decodeMatchAggregate, type CompactMatchAggregate } from "../../src/modules/match-simulation/domain/aggregate-codec.js";
import { qaBatchDefinition } from "../fixtures/match-simulation-qa-batch.js";
import { qaTeam } from "../fixtures/match-simulation-qa-fixture.js";
import type { ProjectionAttempt, WireFact } from "./match-simulation-r3-qa-publication-store.js";

const immutableSyntheticMaterial = new WeakSet<object>();

export function hasOwnedSyntheticPublicationMaterial(value: object): boolean {
  return immutableSyntheticMaterial.has(value);
}

export function syntheticDay(size: number, start: number, publication: ProjectionAttempt, hasManager: boolean | "away",
  worldDate = "2027-07-28", immutableSource = false): PreparedMatchDay {
  const date = publication.target;
  if (immutableSource && typeof date !== "string") throw new Error("qa_capture_data_type");
  const rosterContract = { startsOn: "2027-01-01", endsOn: "2029-01-01" };
  if (immutableSource) Object.freeze(rosterContract);

  function club(spec: ReturnType<typeof qaBatchDefinition>["home"], index: number): WorldMatchClubData {
    const id = spec.clubId;
    const sample = qaTeam(id, spec.level, spec.formation, 5 + index % 11);
    const players = sample.players.map((player): WorldMatchRosterPlayer => {
      const secondaryPositions = [...player.secondaryPositions];
      const attributes = player.attributes;
      const overallByPosition = player.overallByPosition ?? {};
      const initialState = { condicao_fisica: 100 };
      const contract = { yearsRemaining: 2, assignmentKind: "qa" };
      const result: WorldMatchRosterPlayer = {
        occurrenceId: player.occurrenceId, personId: player.personId ?? player.occurrenceId, name: player.name!, clubId: player.clubId, overall: player.overall,
        primaryPosition: player.primaryPosition, secondaryPositions, attributes, overallByPosition,
        initialState, contractData: rosterContract, contract
      };
      if (immutableSource) {
        Object.freeze(secondaryPositions);
        Object.freeze(attributes);
        Object.freeze(overallByPosition);
        Object.freeze(initialState);
        Object.freeze(contract);
        Object.freeze(result);
      }
      return result;
    });
    const result = { id, name: sample.name!, coachStyle: "equilibrado", coachFormation: sample.formation, players };
    if (immutableSource) {
      Object.freeze(players);
      Object.freeze(result);
      immutableSyntheticMaterial.add(result);
    }
    return result;
  }

  const clubs = new Map<string, WorldMatchClubData>();
  const fixtures = Array.from({ length: size }, (_, index) => {
    const { fixture, home, away } = qaBatchDefinition(start + index);
    clubs.set(home.clubId, club(home, index));
    clubs.set(away.clubId, club(away, index + 1));
    const result = { ...fixture, date };
    if (immutableSource && result.rules.kind === "league") {
      Object.freeze(result.rules);
      Object.freeze(result);
      immutableSyntheticMaterial.add(result);
    }
    return result;
  });
  return { scope: { accountId: publication.account, saveId: publication.save },
    date, worldDate, saveRevision: BigInt(publication.revision), calendarRevision: 1,
    catalogVersion: "qa-catalog-projection-" + randomUUID(), managerClubId: hasManager && fixtures.length > 0
      ? (hasManager === "away" ? fixtures.at(-1)!.awayClubId : fixtures.at(-1)!.homeClubId) : "qa-manager-absent", fixtures, pending: [],
    roster: !size ? null : { worldDate, origin: null, clubs, confirmed: new Map() } };
}

const dividers: Record<MatchDayOutputFormat, Buffer> = {
  timeline: Buffer.from(',"timeline":'), aggregate: Buffer.from(',"aggregate":')
};

export interface AggregatePacket extends MatchAggregate {
  schemaVersion: number;
  engineVersion: number;
  parametersVersion: number;
}

export function aggregatePacket(payload: Buffer): { packet: number; engine: number; params: number; facts: MatchAggregate } {
  const compact = JSON.parse(payload.toString("utf8")) as CompactMatchAggregate;
  const { schemaVersion, engineVersion, parametersVersion } = compact;
  const facts = decodeMatchAggregate(compact);
  assert.equal(schemaVersion, engineVersion < 4 ? 1 : MATCH_AGGREGATE_SCHEMA_VERSION);
  assert(facts.scorers && Array.isArray(facts.cards) && Array.isArray(facts.injuries));
  return { packet: schemaVersion, engine: engineVersion, params: parametersVersion, facts };
}

export function aggregateFactCount(facts: MatchAggregate): number {
  const goalsByAthlete = [...Object.values(facts.scorers.home), ...Object.values(facts.scorers.away)];
  assert(goalsByAthlete.every(count => Number.isSafeInteger(count) && count > 0));
  return goalsByAthlete.reduce((sum, goals) => sum + goals, 0) + facts.cards.length + facts.injuries.length;
}

export function wireFacts(block: MatchDayBlockResult, fixtures: ReadonlyMap<string, MatchFixture>, owned?: {
  bytes: Buffer; summaries: MatchDayBlockResult["summaries"]; eventCount: number; format: MatchDayOutputFormat
}): WireFact[] {
  const source = owned?.bytes ?? Buffer.from(block.compact);
  const summaries = owned?.summaries ?? block.summaries;
  const eventCount = owned?.eventCount ?? block.metrics.eventCount;
  const format = owned?.format ?? block.format;
  assert(format === "timeline" || format === "aggregate", "Formato de projeção desconhecido");
  const divider = dividers[format];
  const facts: WireFact[] = [];
  let start = 0;
  while (start < source.length) {
    const newline = source.indexOf(10, start);
    const end = newline < 0 ? source.length : newline;
    const prefixEnd = source.indexOf(divider, start);
    assert(prefixEnd > start && prefixEnd < end, "Envelope diverge do formato de projeção");
    assert.equal(source[end - 1], 125);
    const header = JSON.parse(source.toString("utf8", start, prefixEnd) + "}") as {
      matchId: string; editionId: string; attemptId: string; eventCount: number
    };
    const summary = summaries[facts.length];
    assert(summary);
    assert.equal(header.matchId, summary.matchId);
    assert.equal(header.editionId, summary.editionId);
    assert.equal(header.attemptId, summary.attemptId);
    assert.deepEqual(Object.keys(header).sort(), ["attemptId", "editionId", "eventCount", "matchId"]);
    assert(Number.isSafeInteger(header.eventCount) && header.eventCount >= (format === "timeline" ? 1 : 0));
    if (format === "timeline") assert("statistics" in summary);
    else {
      assert("scorers" in summary);
      assert.equal(header.eventCount, aggregateFactCount(summary), "Contagem agregada diverge do resumo");
    }
    const data = source.subarray(prefixEnd + divider.length, end - 1);
    const versions = /^\{"schemaVersion":([0-9]+),"engineVersion":([0-9]+),"parametersVersion":([0-9]+),/
      .exec(data.toString("utf8", 0, Math.min(130, data.length)));
    assert(versions);
    const [, packet, engine, params] = versions;
    const match = calendarMatchKey(header);
    const fixture = fixtures.get(match);
    assert(fixture);
    facts.push({ match, format, engine: Number(engine), params: Number(params), packet: Number(packet),
      homeGoals: summary.regulation.homeGoals + (summary.extraTime?.homeGoals ?? 0),
      awayGoals: summary.regulation.awayGoals + (summary.extraTime?.awayGoals ?? 0),
      events: header.eventCount, payload: data, fixture, summary });
    start = end + 1;
  }
  assert.equal(facts.length, summaries.length);
  assert.equal(facts.reduce((count, fact) => count + fact.events, 0), eventCount);
  return facts;
}
