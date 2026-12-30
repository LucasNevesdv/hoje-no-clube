import { LEGACY_MATCH_VERSION, MATCH_ENGINE_VERSION, MatchSimulationError } from "./model.js";

export interface MatchRandom {
  /** Draw a uniform point in the interval [0, 1). A match owns its source. */
  next(): number;
}

export function assertMatchSeed(seedHex: unknown): asserts seedHex is string {
  if (typeof seedHex !== "string" || !/^[a-f0-9]{32}$/.test(seedHex) || /^0+$/.test(seedHex)) {
    throw new MatchSimulationError("match_seed_invalid", "A semente deve conter 128 bits hexadecimais e não pode ser nula.");
  }
}

function rotateLeft(value: number, bits: number): number {
  return (value << bits) | (value >>> (32 - bits));
}

/** Engine v1: xoshiro128**, with the four state words read in hexadecimal order. */
export function createMatchRandom(version: number, seedHex: string): MatchRandom {
  if (version !== LEGACY_MATCH_VERSION && version !== 2 && version !== 3 && version !== MATCH_ENGINE_VERSION) {
    throw new MatchSimulationError("match_engine_version_unsupported", "Versão do motor de partida não suportada.");
  }
  assertMatchSeed(seedHex);
  let [a, b, c, d] = [0, 8, 16, 24].map(index => Number.parseInt(seedHex.slice(index, index + 8), 16)) as
    [number, number, number, number];

  return {
    next() {
      const value = Math.imul(rotateLeft(Math.imul(b, 5), 7), 9) >>> 0;
      const shifted = b << 9;
      c ^= a;
      d ^= b;
      b ^= c;
      a ^= d;
      c ^= shifted;
      d = rotateLeft(d, 11);
      return value / 0x100000000;
    }
  };
}

export function draw(random: MatchRandom): number {
  const point = random.next();
  if (!(point >= 0 && point < 1) || !Number.isFinite(point)) {
    throw new MatchSimulationError("match_random_draw_invalid", "A fonte de sorteio deve retornar um número em [0, 1).");
  }
  return point;
}
