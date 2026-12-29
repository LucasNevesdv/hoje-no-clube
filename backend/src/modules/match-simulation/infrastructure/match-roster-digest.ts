import { createHash } from "node:crypto";
import type { MatchRosterSnapshot } from "../application/load-tactics-match-input.js";
import { MatchSimulationError, type MatchFixture } from "../domain/model.js";

function canonicalRosterValue(value: unknown): string {
  if (value === undefined) return "undefined";
  if (typeof value === "number") return Object.is(value, -0) ? "-0" : String(value);
  if (value === null || typeof value === "string" || typeof value === "boolean") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return "[" + Array.from({ length: value.length }, (_, index) => Object.hasOwn(value, index) ?
      canonicalRosterValue(value[index]) : "hole").join(",") + "]";
  }
  if (typeof value === "object" && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)) {
    const record = value as Record<string, unknown>;
    return "{" + Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonicalRosterValue(record[key])}`).join(",") + "}";
  }
  throw new MatchSimulationError("match_player_profile_invalid", "O material esportivo contém um tipo que não pode ser atestado.");
}

/** Hashes the captured sporting material, independently of fixture and map iteration order. */
export function deriveMatchRosterDigest(roster: MatchRosterSnapshot, fixtures: readonly MatchFixture[]): string {
  const clubIds = new Set<string>();
  for (const fixture of fixtures) {
    clubIds.add(fixture.homeClubId);
    clubIds.add(fixture.awayClubId);
  }
  const digest = createHash("sha256");
  const length = Buffer.alloc(4);
  const add = (value: unknown) => {
    const bytes = Buffer.from(canonicalRosterValue(value), "utf8");
    length.writeUInt32BE(bytes.length);
    digest.update(length).update(bytes);
  };
  add(["match-roster-v1", roster.worldDate, roster.origin]);
  for (const id of [...clubIds].sort()) {
    const club = roster.clubs.get(id);
    if (!club || club.id !== id) throw new MatchSimulationError("match_team_invalid", "Clube ausente na preparação do lote.", id);
    add([id, club, roster.confirmed.get(id) ?? null]);
  }
  return digest.digest("hex");
}
