import type { CompetitionGroup, CompetitionPhase, RoundRobinFormat } from "../model.js";
import { isDateOnly } from "../validate.js";

export interface LeagueFixture {
  id: string;
  editionId: string;
  phaseId: string;
  groupId: string;
  round: number;
  leg: number;
  home: string;
  away: string;
  date?: string;
  status?: "scheduled" | "postponed" | "unconfirmed";
}

type Pairing = Pick<LeagueFixture, "round" | "leg" | "home" | "away">;
export type PublishedLeagueFixture = Omit<LeagueFixture, "leg"> & { leg?: number };

export function roundsPerLeg(clubCount: number): number {
  return clubCount % 2 === 0 ? clubCount - 1 : clubCount;
}

/** Input order is deliberate. The pre-entry calendar sorts club IDs before rotation. */
export function* roundRobinPairings(sortedClubs: readonly string[], legs: number, homeOrder: "balanced" | "legacy" = "balanced"): Generator<Pairing> {
  const orderByClub = new Map(sortedClubs.map((club, index) => [club, index]));
  const rotation: (string | null)[] = [...sortedClubs];
  if (rotation.length % 2 !== 0) rotation.push(null);
  const rounds = rotation.length - 1;
  for (let leg = 0; leg < legs; leg++) {
    const order = [...rotation];
    for (let round = 0; round < rounds; round++) {
      for (let pair = 0; pair < order.length / 2; pair++) {
        const first = order[pair];
        const second = order[order.length - 1 - pair];
        if (!first || !second) continue;
        const firstIndex = orderByClub.get(first)!;
        const secondIndex = orderByClub.get(second)!;
        const distance = (secondIndex - firstIndex + sortedClubs.length) % sortedClubs.length;
        // Orient the cyclic pairs evenly. For an even field, give the opposite pair to its lower index.
        const firstHosts = distance * 2 < sortedClubs.length ||
          (distance * 2 === sortedClubs.length && firstIndex < secondIndex);
        const reversed = homeOrder === "legacy" ? (round + leg) % 2 === 1 : firstHosts === (leg % 2 === 1);
        yield {
          round: leg * rounds + round + 1,
          leg: leg + 1,
          home: reversed ? second : first,
          away: reversed ? first : second
        };
      }
      order.splice(1, 0, order.pop()!);
    }
  }
}

function publishedFixtures(fixtures: readonly PublishedLeagueFixture[], editionId: string, phaseId: string,
  groupId: string, participants: Set<string>, rules: RoundRobinFormat): LeagueFixture[] {
  const legs = rules.legsPerPairing;
  const expected = legs * participants.size * (participants.size - 1) / 2;
  if (fixtures.length !== expected) throw new Error("LEAGUE_INCOMPLETE_FIXTURES");
  const matchIds = new Set<string>();
  const appearances = new Set<string>();
  const pairings = new Map<string, PublishedLeagueFixture[]>();
  for (const match of fixtures) {
    if (match.editionId !== editionId || match.phaseId !== phaseId || match.groupId !== groupId) {
      throw new Error("LEAGUE_FIXTURE_SCOPE");
    }
    if (!match.id?.trim() || matchIds.has(match.id)) throw new Error("LEAGUE_INVALID_FIXTURE_ID");
    matchIds.add(match.id);
    if (!participants.has(match.home) || !participants.has(match.away) || match.home === match.away) {
      throw new Error("LEAGUE_INVALID_OPPONENTS");
    }
    if (!Number.isSafeInteger(match.round) || match.round < 1) throw new Error("LEAGUE_INVALID_ROUND");
    if (match.leg !== undefined && (!Number.isSafeInteger(match.leg) || match.leg < 1 || match.leg > legs)) {
      throw new Error("LEAGUE_INVALID_LEG");
    }
    if (match.status !== undefined && !["scheduled", "postponed", "unconfirmed"].includes(match.status)) {
      throw new Error("LEAGUE_INVALID_FIXTURE_STATUS");
    }
    if (match.date !== undefined && !isDateOnly(match.date)) throw new Error("LEAGUE_INVALID_FIXTURE_DATE");
    for (const club of [match.home, match.away]) {
      const appearance = JSON.stringify([match.round, club]);
      if (appearances.has(appearance)) throw new Error("LEAGUE_DUPLICATE_ROUND_APPEARANCE");
      appearances.add(appearance);
    }
    const key = JSON.stringify([match.home, match.away].sort());
    const matches = pairings.get(key) ?? [];
    matches.push(match);
    pairings.set(key, matches);
  }
  const legById = new Map<string, number>();
  for (const matches of pairings.values()) {
    if (matches.length !== legs) throw new Error("LEAGUE_INVALID_PAIRING_COUNT");
    const hosts = new Map<number, string>();
    for (const match of matches) {
      if (match.leg === undefined) continue;
      if (hosts.has(match.leg)) throw new Error("LEAGUE_DUPLICATE_PAIRING_IN_LEG");
      hosts.set(match.leg, match.home);
      legById.set(match.id, match.leg);
    }
    // Federation round numbers survive a postponement. Assign only the missing legs
    // in that order, preserving any leg explicitly identified in the published list.
    let next = 1;
    for (const match of matches.sort((left, right) => left.round - right.round)) {
      if (match.leg !== undefined) continue;
      while (hosts.has(next)) next++;
      hosts.set(next, match.home);
      legById.set(match.id, next);
    }
    if (rules.returnHomePolicy === "reverse") {
      for (let leg = 2; leg <= legs; leg++) {
        if (hosts.get(leg) === hosts.get(leg - 1)) throw new Error("LEAGUE_RETURN_HOME_NOT_REVERSED");
      }
    }
  }
  return fixtures.map(match => ({ ...match, leg: legById.get(match.id)! }));
}

export function leagueFixtures(editionId: string, phase: CompetitionPhase, group: CompetitionGroup,
  knownClubs: ReadonlySet<string>, published?: readonly PublishedLeagueFixture[]): LeagueFixture[] {
  const legs = phase.roundRobin?.legsPerPairing;
  if (!editionId.trim() || !phase.id.trim() || phase.format !== "round_robin" ||
      legs === undefined || !Number.isSafeInteger(legs) || legs < 1) throw new Error("LEAGUE_INVALID_PHASE");
  const declared = phase.groups.find(entry => entry.id === group.id);
  if (!group.id.trim() || !declared || declared.parentGroupId !== group.parentGroupId) throw new Error("LEAGUE_INVALID_GROUP");
  const teams = group.participantClubIds ?? [];
  const participants = new Set(teams);
  const declaredTeams = declared.participantClubIds;
  if (participants.size < 2 || participants.size !== teams.length ||
      teams.some(club => !club.trim() || !knownClubs.has(club)) ||
      (declaredTeams !== undefined && (new Set(declaredTeams).size !== teams.length ||
        declaredTeams.length !== teams.length || declaredTeams.some(club => !participants.has(club))))) {
    throw new Error("LEAGUE_INVALID_PARTICIPANTS");
  }
  const expected = legs * teams.length * (teams.length - 1) / 2;
  if (!Number.isSafeInteger(expected) || expected > 0xffffffff) throw new Error("LEAGUE_FIXTURE_COUNT_OVERFLOW");
  if (published !== undefined) {
    return publishedFixtures(published, editionId, phase.id, group.id, participants, phase.roundRobin!);
  }
  return Array.from(roundRobinPairings([...teams].sort(), legs), pairing => ({
    id: JSON.stringify([editionId, phase.id, group.id, pairing.round, pairing.home, pairing.away]),
    editionId, phaseId: phase.id, groupId: group.id, ...pairing
  }));
}
