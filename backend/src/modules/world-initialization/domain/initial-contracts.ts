export type ChosenClubContractYears = 1 | 2;
export const MINIMUM_OTHER_CLUB_CONTRACT_YEARS = 2;
export type OtherClubContractYears = typeof MINIMUM_OTHER_CLUB_CONTRACT_YEARS | 3 | 4;

export interface ChosenClubContractAssignment {
  occurrenceId: string;
  yearsRemaining: ChosenClubContractYears;
  assignmentKind: "chosen-club-even-split" | "chosen-club-odd-split";
}

export function assignChosenClubContracts(
  seed: string,
  clubId: string,
  occurrenceIds: string[]
): ChosenClubContractAssignment[] {
  const unique = [...new Set(occurrenceIds)];
  if (unique.length !== occurrenceIds.length) {
    throw new Error("DUPLICATE_ROSTER_OCCURRENCE");
  }
  const ranked = unique.sort((left, right) => {
    const leftScore = seededValue(seed, `chosen-player:${clubId}:${left}`);
    const rightScore = seededValue(seed, `chosen-player:${clubId}:${right}`);
    if (leftScore !== rightScore) return leftScore < rightScore ? -1 : 1;
    return left.localeCompare(right);
  });
  const isOdd = ranked.length % 2 === 1;
  let oneYearCount = Math.floor(ranked.length / 2);
  if (isOdd && seededIndex(seed, `chosen-extra:${clubId}`, 2) === 0) oneYearCount += 1;
  const oneYearIds = new Set(ranked.slice(0, oneYearCount));
  return occurrenceIds.map((occurrenceId) => ({
    occurrenceId,
    yearsRemaining: oneYearIds.has(occurrenceId) ? 1 : 2,
    assignmentKind: isOdd ? "chosen-club-odd-split" : "chosen-club-even-split"
  }));
}

export function drawOtherClubContractYears(
  seed: string,
  clubId: string,
  occurrenceId: string
): OtherClubContractYears {
  if (!otherPrefixReady || otherPrefixSeed !== seed) {
    otherPrefixState = hashText(`${seed}:other-player:`, FNV_OFFSET);
    otherPrefixSeed = seed;
    otherPrefixReady = true;
  }
  const clubState = hashText(clubId, otherPrefixState);
  const playerState = hashText(occurrenceId, hashText(":", clubState));
  return (MINIMUM_OTHER_CLUB_CONTRACT_YEARS + Number(hashValue(playerState) % 3n)) as OtherClubContractYears;
}

export function seededIndex(seed: string, purpose: string, upperBound: number): number {
  if (!Number.isInteger(upperBound) || upperBound < 1) {
    throw new Error("RANDOM_BOUND_INVALID");
  }
  return Number(seededValue(seed, purpose) % BigInt(upperBound));
}

function seededValue(seed: string, purpose: string): bigint {
  // FNV-1a 64-bit, represented as two unsigned 32-bit halves. This keeps the
  // historical code-point hash exactly while avoiding BigInt in the hot loop.
  return hashValue(hashText(`${seed}:${purpose}`, FNV_OFFSET));
}

type FnvState = readonly [high: number, low: number];
const FNV_OFFSET: FnvState = [0xcbf29ce4, 0x84222325];
let otherPrefixSeed: string | undefined;
let otherPrefixState: FnvState = FNV_OFFSET;
let otherPrefixReady = false;

function hashText(input: string, [initialHigh, initialLow]: FnvState): FnvState {
  let high = initialHigh;
  let low = initialLow;
  for (const character of input) {
    low = (low ^ (character.codePointAt(0) ?? 0)) >>> 0;
    const product = low * 0x1b3;
    high = (Math.imul(high, 0x1b3) + Math.imul(low, 0x100) +
      Math.floor(product / 0x100000000)) >>> 0;
    low = product >>> 0;
  }
  return [high, low];
}

function hashValue([high, low]: FnvState): bigint {
  return (BigInt(high) << 32n) | BigInt(low);
}
