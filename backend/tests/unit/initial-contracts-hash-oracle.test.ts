import { expect, it } from 'vitest';
import { drawOtherClubContractYears, seededIndex } from '../../src/modules/world-initialization/domain/initial-contracts.js';

const originalSeededIndex = (seed: string, purpose: string, upperBound: number): number => {
  let value = 0xcbf29ce484222325n;
  const input = `${seed}:${purpose}`;
  for (const character of input) {
    value ^= BigInt(character.codePointAt(0) ?? 0);
    value = (value * 0x100000001b3n) & 0xffffffffffffffffn;
  }
  return Number(value % BigInt(upperBound));
};

it('preserves the complete old 64-bit seed hash across ASCII, Unicode and 78k players', () => {
  const samples = ['abc', 'Açãō', '😀', '中村', '\uD800', '\uDC00', '👩‍💻'];
  for (const seed of samples) for (const purpose of samples) {
    for (const bound of [2,3,7,65537,2147483647,4294967291]) {
      expect(seededIndex(seed,purpose,bound)).toBe(originalSeededIndex(seed,purpose,bound));
    }
  }
  for (let index=0;index<78328;index++) {
    const club = `club-${index % 3325}`;
    const player = `player-${index}`;
    const seed = `catalog-seed-${index % 17}`;
    const purpose = `other-player:${club}:${player}`;
    expect(drawOtherClubContractYears(seed,club,player)).toBe(
      2+originalSeededIndex(seed,purpose,3));
  }
});
