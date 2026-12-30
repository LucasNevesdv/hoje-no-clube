import { createHash } from "node:crypto";
import type { MatchRosterSnapshot } from "../application/load-tactics-match-input.js";
import { MatchSimulationError, type MatchFixture } from "../domain/model.js";

function validateRosterValue(value: unknown, exceptions?: Array<number | string>): void {
  const references = new Map<object, number>();
  let sequence = 0;

  function read(original: unknown, key: string | number, own = true): void {
    const position = exceptions ? sequence++ : 0;
    if (typeof original === "object" && original !== null) {
      const array = Array.isArray(original);
      const prototype = Object.getPrototypeOf(original);
      if (!array && prototype !== Object.prototype && prototype !== null) {
        throw new MatchSimulationError("match_player_profile_invalid", "O material esportivo contém um tipo que não pode ser atestado.");
      }
      const previous = references.get(original);
      if (previous !== undefined) {
        if (previous < 0) throw new MatchSimulationError("match_player_profile_invalid", "O material esportivo contém uma referência circular.");
        if (!exceptions) return;
        exceptions.push(position, "reference", previous - 1);
      }
      const reference = previous ?? position + 1;
      references.set(original, -reference);
      if (array) {
        for (let index = 0; index < original.length; index++) {
          const entry = original[index];
          read(entry, index, !exceptions || entry !== undefined || Object.hasOwn(original, index));
        }
      } else {
        const record = original as Record<string, unknown>;
        for (const property of Object.keys(record)) read(record[property], property);
      }
      references.set(original, reference);
    } else if (original === undefined) {
      // Native JSON omits an own undefined property. Its name must remain in the commitment.
      exceptions?.push(position, own ? "undefined" : "hole", key);
    } else if (exceptions && typeof original === "number" && (!Number.isFinite(original) || Object.is(original, -0))) {
      exceptions.push(position, "number", Object.is(original, -0) ? "-0" : String(original));
    } else if (typeof original === "bigint" || typeof original === "symbol" || typeof original === "function") {
      throw new MatchSimulationError("match_player_profile_invalid", "O material esportivo contém um tipo que não pode ser atestado.");
    }
  }

  read(value, "");
}

function* rosterMaterial(roster: MatchRosterSnapshot, fixtures: readonly MatchFixture[]) {
  const clubIds = new Set<string>();
  for (const fixture of fixtures) {
    clubIds.add(fixture.homeClubId);
    clubIds.add(fixture.awayClubId);
  }
  yield ["match-roster-v2", roster.worldDate, roster.origin];
  for (const id of [...clubIds].sort()) {
    const club = roster.clubs.get(id);
    if (!club || club.id !== id) throw new MatchSimulationError("match_team_invalid", "Clube ausente na preparação do lote.", id);
    yield [id, club, roster.confirmed.get(id) ?? null];
  }
}

/** Checks sports data after transport decoding, with the same contract as the canonical digest. */
export function validateMatchRosterData(roster: MatchRosterSnapshot, fixtures: readonly MatchFixture[]): void {
  for (const material of rosterMaterial(roster, fixtures)) validateRosterValue(material);
}

/** Hashes the captured sporting material, independently of fixture and map iteration order. */
export function deriveMatchRosterDigest(roster: MatchRosterSnapshot, fixtures: readonly MatchFixture[]): string {
  const digest = createHash("sha256");
  const length = Buffer.alloc(4);
  const add = (text: string) => {
    const bytes = Buffer.from(text, "utf8");
    length.writeUInt32BE(bytes.length);
    digest.update(length).update(bytes);
  };
  for (const material of rosterMaterial(roster, fixtures)) {
    const exceptions: Array<number | string> = [];
    validateRosterValue(material, exceptions);
    add(JSON.stringify(material));
    add(JSON.stringify(exceptions));
  }
  return digest.digest("hex");
}
