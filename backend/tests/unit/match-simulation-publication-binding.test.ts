import assert from "node:assert/strict";
import type { Pool } from "pg";
import { describe, expect, it, vi } from "vitest";
import { createOwnedJsonFactory } from "../../src/shared/owned-json.js";
import { calendarMatchKey } from "../../src/modules/competition-catalog/domain/calendar/model.js";
import type { MatchDayBlockResult } from "../../src/modules/match-simulation/application/match-day-execution.js";
import type { MatchFixture } from "../../src/modules/match-simulation/domain/model.js";
import { deriveMatchRosterDigest } from "../../src/modules/match-simulation/infrastructure/match-roster-digest.js";
import type { ConfirmedLineup } from "../../src/modules/tactics/application/ports.js";
import { knockout } from "../fixtures/match-simulation-qa-fixture.js";
import { qaBatchAttempt } from "../fixtures/match-simulation-qa-batch.js";
import { capturePublicationBinding, projectionStore, type ProjectionAttempt } from "../qa/match-simulation-r3-qa-publication-store.js";
import { hasOwnedSyntheticPublicationMaterial, syntheticDay } from "../qa/match-simulation-r3-qa-publication-wire.js";

const newDestination = (): ProjectionAttempt => ({ account: "qa-account", save: "qa-save", request: "qa-request",
  revision: 1, target: "2027-07-29", engine: 2, params: 2, packet: 2 });

describe("captura QA da publicação de partidas", () => {
  it("reuses privately certified SQL-owned clubs while preserving the sporting digest", () => {
    const destination = newDestination(), day = syntheticDay(1, 4, destination, false), factory = createOwnedJsonFactory();
    const clubs = new Map([...day.roster!.clubs].map(([id, club]) => [id, factory.record(club)]));
    const roster = { ...day.roster!, clubs };
    const attempts = new Map(day.fixtures.map(fixture => [calendarMatchKey(fixture), qaBatchAttempt(4)]));
    const before = deriveMatchRosterDigest(roster, day.fixtures);
    const binding = capturePublicationBinding(destination, { ...day, roster }, attempts);
    expect(binding.roster!.clubs.get(day.fixtures[0]!.homeClubId)).toBe(clubs.get(day.fixtures[0]!.homeClubId));
    expect(deriveMatchRosterDigest(binding.roster!, day.fixtures)).toBe(before);
  });
  it("isola o conteúdo aninhado de elencos, regras, tática, semente e identidades de destino", () => {
    const destination = newDestination();
    const day = syntheticDay(1, 4, destination, false);
    const originalRoster = day.roster!;
    const knockoutFormat = knockout(1, true);
    assert(knockoutFormat.extraTime.status === "approved");
    const extraTime = { ...knockoutFormat.extraTime };
    const format = { ...knockoutFormat, extraTime };
    const fixture: MatchFixture = Object.freeze({ ...day.fixtures[0]!, rules: { kind: "cup-single" as const, format } });
    const id = fixture.homeClubId;
    const originalClub = originalRoster.clubs.get(id)!;
    const player = originalClub.players[0]!;
    assert(player.attributes !== null && typeof player.attributes === "object");
    const attributes = { ...player.attributes, testRating: 63 };
    const contractData = { startsOn: "2027-01-01", endsOn: "2029-01-01" };
    const preparedPlayer = { ...player, attributes, contractData };
    const clubs = new Map(originalRoster.clubs);
    clubs.set(id, Object.freeze({ ...originalClub, players: Object.freeze([preparedPlayer, ...originalClub.players.slice(1)]) }));
    const confirmedLineup: ConfirmedLineup = { revision: "5", confirmedWorldDate: day.worldDate, matchId: fixture.matchId,
      lineup: { formation: "4-3-3", starters: [], reserves: [],
        tactic: { style: "balanced", posture: "balanced", tempo: "controlled" } } };
    const confirmed = new Map([[id, Object.freeze(confirmedLineup)]]);
    const origin = { date: "2027-01-01", source: "initialization_event" as const, referenceId: "event-original" };
    const roster = Object.freeze({ ...originalRoster, clubs, confirmed, origin });
    const match = calendarMatchKey(fixture);
    const versions: { engineVersion: 1 | 2; parametersVersion: 1 | 2 } = { engineVersion: 2, parametersVersion: 2 };
    const attempt = { ...qaBatchAttempt(4), versions };
    const attempts = new Map([[match, attempt]]);
    const expectedAttempt = structuredClone(attempt);
    const before = deriveMatchRosterDigest(roster, [fixture]);
    const binding = capturePublicationBinding(destination, Object.freeze({ ...day, fixtures: [fixture], roster }), attempts);

    attributes.testRating = 19;
    contractData.endsOn = "2027-08-01";
    preparedPlayer.name = "Nome atualizado";
    confirmedLineup.lineup.tactic.tempo = "fast";
    origin.referenceId = "event-later";
    extraTime.value = false;
    day.scope.saveId = "other-source";
    destination.request = "other-request";
    destination.revision = 2;
    attempt.seedHex = qaBatchAttempt(5).seedHex;
    versions.engineVersion = 1;
    clubs.clear();
    confirmed.clear();
    attempts.clear();

    expect(binding.destination).toEqual(newDestination());
    expect(binding.day.scope.saveId).toBe("qa-save");
    expect(binding.attempts.get(match)).toEqual(expectedAttempt);
    expect(binding.fixtures.get(match)?.rules).toMatchObject({ kind: "cup-single", format: { extraTime: { value: true } } });
    const rosterCopy = binding.roster!;
    const playerCopy = rosterCopy.clubs.get(id)!.players[0]!;
    expect(playerCopy.attributes).toMatchObject({ testRating: 63 });
    expect(playerCopy.contractData).toEqual({ startsOn: "2027-01-01", endsOn: "2029-01-01" });
    expect(rosterCopy.confirmed.get(id)?.lineup.tactic.tempo).toBe("controlled");
    expect(rosterCopy.origin?.referenceId).toBe("event-original");
    expect(deriveMatchRosterDigest(rosterCopy, [binding.fixtures.get(match)!])).toBe(before);
    assert(playerCopy.attributes !== null && typeof playerCopy.attributes === "object");
    expect(Reflect.set(playerCopy.attributes, "testRating", 0)).toBe(false);
    expect(Reflect.set(binding.day.scope, "saveId", "updated")).toBe(false);
    expect(Reflect.set(binding.destination, "request", "updated")).toBe(false);
    for (const map of [binding.fixtures, binding.attempts, rosterCopy.clubs, rosterCopy.confirmed]) {
      expect(Reflect.get(map, "set")).toBeUndefined();
      expect(Reflect.get(map, "delete")).toBeUndefined();
      expect(Reflect.get(map, "clear")).toBeUndefined();
      map.forEach((_value, _key, view) => expect(view).toBe(map));
    }
  });

  it("aceita o mesmo destino por valor e recusa outro antes de consultar o banco", async () => {
    const destination = newDestination();
    const day = syntheticDay(1, 7, destination, false);
    const binding = capturePublicationBinding(destination, day, new Map());
    const block: MatchDayBlockResult = { manager: false, format: "aggregate", compact: new ArrayBuffer(0), summaries: [],
      metrics: { recommendations: 0, hits: 0, invalidated: 0, adaptations: 0, adaptationHits: 0,
        preparationMs: 0, simulationMs: 0, packingMs: 0, eventCount: 0 } };
    const connect = vi.fn(() => { throw new Error("A validação isolada não usa o banco"); });
    const store = projectionStore({ connect } as unknown as Pool);
    await expect(store.stageBlock({ ...destination }, block, binding, "unnest")).resolves.toMatchObject({ result: 0 });
    for (const changed of [{ account: "other" }, { save: "other" }, { request: "other" }, { revision: 2 },
      { target: "2027-07-30" }, { engine: 1 }, { params: 1 }, { packet: 1 }])
      await expect(store.stageBlock({ ...destination, ...changed }, block, binding, "unnest"))
        .rejects.toThrow("A captura pertence a outra tentativa de publicação");
    const copy = { ...binding, destination: binding.destination } as unknown as typeof binding;
    await expect(store.stageBlock(destination, block, copy, "unnest"))
      .rejects.toThrow("A captura de publicação não foi emitida pela fábrica");
    expect(connect).not.toHaveBeenCalled();
  });

  it("preserva referências compartilhadas, posições vazias e valores próprios sem ler getters", () => {
    const destination = newDestination();
    const day = syntheticDay(1, 2, destination, false);
    const roster = day.roster!;
    const fixture = day.fixtures[0]!;
    const id = fixture.homeClubId;
    const original = roster.clubs.get(id)!;
    const clubs = new Map(roster.clubs);
    const sparse = new Array<number | undefined>(4);
    sparse[1] = undefined;
    sparse[2] = -0;
    sparse[3] = NaN;
    const shared = { sparse, explicit: undefined, startsOn: null };
    const player = { ...original.players[0]!, initialState: shared, contractData: shared };
    clubs.set(id, { ...original, players: [player, ...original.players.slice(1)] });
    const source = { ...day, roster: { ...roster, clubs } };
    const binding = capturePublicationBinding(destination, source, new Map());
    const captured = binding.roster!.clubs.get(id)!.players[0]!;
    expect(captured.initialState).toBe(captured.contractData);
    const capturedSparse = (captured.contractData as typeof shared).sparse;
    expect(Object.hasOwn(capturedSparse, 0)).toBe(false);
    expect(Object.hasOwn(capturedSparse, 1)).toBe(true);
    expect(capturedSparse[2]).toBe(-0);
    expect(capturedSparse[3]).toBeNaN();
    assert(captured.initialState !== null && typeof captured.initialState === "object");
    expect(Object.hasOwn(captured.initialState, "explicit")).toBe(true);
    expect(deriveMatchRosterDigest(binding.roster!, [fixture])).toBe(deriveMatchRosterDigest(source.roster, [fixture]));

    const read = vi.fn(() => "2027-08-01");
    const accessor = Object.defineProperty({}, "endsOn", { enumerable: true, get: read });
    clubs.set(id, { ...original, players: [{ ...player, contractData: accessor }] });
    expect(() => capturePublicationBinding(destination, source, new Map())).toThrow("qa_capture_data_type");
    expect(read).not.toHaveBeenCalled();
    const readProxy = vi.fn(() => []);
    const proxy = new Proxy({}, { ownKeys: readProxy });
    clubs.set(id, { ...original, players: [{ ...player, contractData: proxy }] });
    expect(() => capturePublicationBinding(destination, source, new Map())).toThrow("qa_capture_data_type");
    expect(readProxy).not.toHaveBeenCalled();
    clubs.set(id, { ...original, players: [{ ...player, contractData: new Date() }] });
    expect(() => capturePublicationBinding(destination, source, new Map())).toThrow("qa_capture_data_type");
  });

  it("reuses only synthetic data sealed at construction and isolates the input maps", () => {
    const destination = newDestination();
    const source = syntheticDay(2, 14, destination, false, "2027-07-28", true);
    const mutable = syntheticDay(2, 14, destination, false);
    const roster = source.roster!;
    const { fixtures } = source;
    const binding = capturePublicationBinding(destination, source, new Map());
    const rosterCopy = binding.roster!;
    const club = roster.clubs.get(fixtures[0]!.homeClubId)!;
    const player = club.players[0]!;
    assert(player.attributes !== null && typeof player.attributes === "object");

    expect(deriveMatchRosterDigest(rosterCopy, fixtures)).toBe(deriveMatchRosterDigest(mutable.roster!, mutable.fixtures));
    expect(rosterCopy.clubs.get(club.id)).toBe(club);
    expect(binding.fixtures.get(calendarMatchKey(fixtures[0]!))).toBe(fixtures[0]);
    expect(hasOwnedSyntheticPublicationMaterial(Object.freeze({ ...club }))).toBe(false);
    expect(player.attributes).not.toBe(club.players[1]!.attributes);
    expect(player.contractData).toBe(club.players[1]!.contractData);
    expect(Reflect.set(player.attributes, "speed", 0)).toBe(false);
    expect(Reflect.set(player.secondaryPositions, 0, "GK")).toBe(false);
    expect(Reflect.set(fixtures[0]!.rules, "kind", "cup-single")).toBe(false);

    assert(roster.clubs instanceof Map);
    roster.clubs.clear();
    expect(rosterCopy.clubs.size).toBe(4);
    expect(binding.fixtures.size).toBe(2);
  });
});
