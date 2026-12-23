import type { LegalMove } from '@nantang/game-core';

export function createBot(seed: number) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffff_ffff) {
    throw new RangeError('Seed must be a uint32');
  }

  let state = seed;
  return function chooseMove(moves: readonly LegalMove[]): LegalMove {
    if (!moves.length) throw new Error('NO_LEGAL_MOVES');
    const sorted = [...moves].sort((a, b) => a.move < b.move ? -1 : a.move > b.move ? 1 : 0);

    // Mulberry32 advances even from a zero seed.
    state = (state + 0x6d2b79f5) >>> 0;
    let x = Math.imul(state ^ (state >>> 15), state | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    const random = ((x ^ (x >>> 14)) >>> 0) / 2 ** 32;
    return sorted[Math.floor(random * sorted.length)];
  };
}
