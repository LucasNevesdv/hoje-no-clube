import type { CompetitionPhase } from "../model.js";

export interface CupScope {
  accountId: string;
  saveId: string;
  competitionId: string;
  editionId: string;
  rulesVersion: string;
}

export interface CupBracketDraw extends CupScope {
  phaseId: string;
  seed: string;
  /** Each pair of adjacent slots is a first-round pairing. null is an administrative bye. */
  slots: readonly (string | null)[];
}

export interface CupDrawRequest extends CupScope {
  phaseId: string;
  seed: string;
  entrantClubIds: readonly string[];
  bracketSize: number;
}

export type CupDrawSource = (request: CupDrawRequest) => readonly (string | null)[];

export interface CupFirstRoundTie {
  id: string;
  position: number;
  homeClubId: string;
  awayClubId: string;
}

export interface CupBye {
  id: string;
  position: number;
  clubId: string;
}

export interface CupBracket {
  draw: CupBracketDraw;
  firstRoundTies: CupFirstRoundTie[];
  byes: CupBye[];
}

const requireId: (value: unknown, code: string) => asserts value is string = (value, code) => {
  if (typeof value !== "string" || value.trim().length === 0) throw new Error(code);
};

export function nextBracketSize(entrantCount: number): number {
  if (!Number.isSafeInteger(entrantCount) || entrantCount < 2) throw new Error("CUP_ENTRANTS_REQUIRED");
  let size = 1;
  while (size < entrantCount) size *= 2;
  if (!Number.isSafeInteger(size)) throw new Error("CUP_BRACKET_SIZE_OVERFLOW");
  return size;
}

function validateSlots(entrantClubIds: readonly string[], slots: readonly (string | null)[]): void {
  const size = nextBracketSize(entrantClubIds.length);
  if (slots.length !== size) throw new Error("CUP_INVALID_BRACKET_SIZE");
  const expected = new Set(entrantClubIds);
  const seen = new Set<string>();
  for (const clubId of slots) {
    if (clubId === null) continue;
    if (!expected.has(clubId) || seen.has(clubId)) throw new Error("CUP_INVALID_BRACKET_PARTICIPANTS");
    seen.add(clubId);
  }
  if (seen.size !== expected.size) throw new Error("CUP_INVALID_BRACKET_PARTICIPANTS");
  for (let index = 0; index < slots.length; index += 2) {
    if (slots[index] === null && slots[index + 1] === null) throw new Error("CUP_DOUBLE_BYE");
  }
}

function bracketTieId(scope: CupScope, phaseId: string, seed: string, slots: readonly (string | null)[], position: number): string {
  return JSON.stringify(["cup-tie", scope.accountId, scope.saveId, scope.rulesVersion,
    scope.competitionId, scope.editionId, phaseId, JSON.stringify([seed, slots]), 1, position]);
}

function byeId(scope: CupScope, phaseId: string, seed: string, slots: readonly (string | null)[],
  position: number, clubId: string): string {
  return JSON.stringify(["cup-bye", scope.accountId, scope.saveId, scope.rulesVersion,
    scope.competitionId, scope.editionId, phaseId, JSON.stringify([seed, slots]), 1, position, clubId]);
}

export function createCupBracket(input: {
  scope: CupScope;
  phase: CompetitionPhase;
  entrantClubIds: readonly string[];
  knownClubIds: ReadonlySet<string>;
  seed: string;
  drawSource?: CupDrawSource;
  publishedDraw?: CupBracketDraw;
}): CupBracket {
  const { scope, phase, entrantClubIds, knownClubIds, seed, drawSource, publishedDraw } = input;
  for (const id of [scope.accountId, scope.saveId, scope.competitionId, scope.editionId,
    scope.rulesVersion, phase.id, seed]) requireId(id, "CUP_ID_REQUIRED");
  if (phase.format !== "knockout" || !phase.knockout) throw new Error("CUP_KNOCKOUT_PHASE_REQUIRED");
  if (phase.knockout.legsPerTie !== 1 && phase.knockout.legsPerTie !== 2) {
    throw new Error("CUP_UNSUPPORTED_LEGS_PER_TIE");
  }
  const entrants = [...entrantClubIds];
  if (entrants.length < 2 || new Set(entrants).size !== entrants.length ||
      entrants.some(clubId => typeof clubId !== "string" || !clubId.trim() || !knownClubIds.has(clubId))) {
    throw new Error("CUP_INVALID_PARTICIPANTS");
  }
  const bracketSize = nextBracketSize(entrants.length);
  let slots: readonly (string | null)[];
  if (publishedDraw) {
    if (publishedDraw.accountId !== scope.accountId || publishedDraw.saveId !== scope.saveId ||
        publishedDraw.competitionId !== scope.competitionId || publishedDraw.editionId !== scope.editionId ||
        publishedDraw.rulesVersion !== scope.rulesVersion || publishedDraw.phaseId !== phase.id ||
        publishedDraw.seed !== seed) throw new Error("CUP_DRAW_SCOPE_MISMATCH");
    slots = publishedDraw.slots;
  } else {
    if (!drawSource) throw new Error("CUP_DRAW_SOURCE_REQUIRED");
    slots = drawSource({ ...scope, phaseId: phase.id, seed, entrantClubIds: [...entrants], bracketSize });
  }
  validateSlots(entrants, slots);
  const draw: CupBracketDraw = { ...scope, phaseId: phase.id, seed, slots: [...slots] };
  const firstRoundTies: CupFirstRoundTie[] = [];
  const byes: CupBye[] = [];
  for (let index = 0; index < draw.slots.length; index += 2) {
    const first = draw.slots[index]!;
    const second = draw.slots[index + 1]!;
    if (first !== null && second !== null) {
      firstRoundTies.push({ id: bracketTieId(scope, phase.id, draw.seed, draw.slots, index / 2), position: index / 2,
        homeClubId: first, awayClubId: second });
    } else {
      const clubId = first ?? second;
      if (clubId === null) throw new Error("CUP_DOUBLE_BYE");
      byes.push({ id: byeId(scope, phase.id, draw.seed, draw.slots, index / 2, clubId), position: index / 2, clubId });
    }
  }
  return { draw, firstRoundTies, byes };
}
