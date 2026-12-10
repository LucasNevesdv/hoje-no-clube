export type ChosenClubContractYears = 1 | 2;
export type OtherClubContractYears = 2 | 3 | 4;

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
  return (2 + seededIndex(seed, `other-player:${clubId}:${occurrenceId}`, 3)) as OtherClubContractYears;
}

export function seededIndex(seed: string, purpose: string, upperBound: number): number {
  if (!Number.isInteger(upperBound) || upperBound < 1) {
    throw new Error("RANDOM_BOUND_INVALID");
  }
  return Number(seededValue(seed, purpose) % BigInt(upperBound));
}

function seededValue(seed: string, purpose: string): bigint {
  let value = 0xcbf29ce484222325n;
  const input = `${seed}:${purpose}`;
  const mask = 0xffffffffffffffffn;
  for (const character of input) {
    value ^= BigInt(character.codePointAt(0) ?? 0);
    value = (value * 0x100000001b3n) & mask;
  }
  return value;
}
