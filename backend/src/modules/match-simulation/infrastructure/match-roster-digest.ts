import { createHash } from "node:crypto";
import type { MatchRosterSnapshot } from "../application/load-tactics-match-input.js";
import { MatchSimulationError, type MatchFixture } from "../domain/model.js";

function encodeRosterValue(value: unknown): [string, string] {
  const references = new Map<object, number>();
  const exceptions: Array<number | string> = [];
  let sequence = 0;

  function read(original: unknown, key: string | number, own = true): void {
    const position = sequence++;
    if (typeof original === "object" && original !== null) {
      const array = Array.isArray(original);
      const prototype = Object.getPrototypeOf(original);
      if (!array && prototype !== Object.prototype && prototype !== null) {
        throw new MatchSimulationError("match_player_profile_invalid", "O material esportivo contém um tipo que não pode ser atestado.");
      }
      const previous = references.get(original);
      if (previous !== undefined) {
        if (previous < 0) throw new MatchSimulationError("match_player_profile_invalid", "O material esportivo contém uma referência circular.");
        exceptions.push(position, "reference", previous - 1);
      }
      const reference = previous ?? position + 1;
      references.set(original, -reference);
      if (array) {
        for (let index = 0; index < original.length; index++) {
          const entry = original[index];
          read(entry, index, entry !== undefined || Object.hasOwn(original, index));
        }
      } else {
        const record = original as Record<string, unknown>;
        for (const property of Object.keys(record)) read(record[property], property);
      }
      references.set(original, reference);
    } else if (original === undefined) {
      // Native JSON omits an own undefined property. Its name must remain in the commitment.
      exceptions.push(position, own ? "undefined" : "hole", key);
    } else if (typeof original === "number" && (!Number.isFinite(original) || Object.is(original, -0))) {
      exceptions.push(position, "number", Object.is(original, -0) ? "-0" : String(original));
    } else if (typeof original === "bigint" || typeof original === "symbol" || typeof original === "function") {
      throw new MatchSimulationError("match_player_profile_invalid", "O material esportivo contém um tipo que não pode ser atestado.");
    }
  }

  read(value, "");
  return [JSON.stringify(value), JSON.stringify(exceptions)];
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
  const add = (text: string) => {
    const bytes = Buffer.from(text, "utf8");
    length.writeUInt32BE(bytes.length);
    digest.update(length).update(bytes);
  };
  for (const text of encodeRosterValue(["match-roster-v2", roster.worldDate, roster.origin])) add(text);
  for (const id of [...clubIds].sort()) {
    const club = roster.clubs.get(id);
    if (!club || club.id !== id) throw new MatchSimulationError("match_team_invalid", "Clube ausente na preparação do lote.", id);
    for (const text of encodeRosterValue([id, club, roster.confirmed.get(id) ?? null])) add(text);
  }
  return digest.digest("hex");
}
