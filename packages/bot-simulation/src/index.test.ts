import type { LegalMove } from '@nantang/game-core';
import { expect, test } from 'vitest';
import { createBot, runSimulation } from './index.ts';

const legal: LegalMove[] = [
  { move: 'g1f3', from: 'g1', to: 'f3' },
  { move: 'a2a3', from: 'a2', to: 'a3' },
  { move: 'e2e4', from: 'e2', to: 'e4' },
  { move: 'b1c3', from: 'b1', to: 'c3' },
];

test('seed zero advances in UCI order independent of input order and other games', () => {
  const before = structuredClone(legal);
  const reversed = [...legal].reverse();
  const first = createBot(0);
  const second = createBot(0);
  for (const expected of ['b1c3', 'a2a3', 'a2a3', 'a2a3', 'b1c3', 'e2e4']) {
    const selected = first(legal);
    expect(legal).toContain(selected);
    expect(selected.move).toBe(expected);
    expect(second(reversed)).toBe(selected);
  }
  expect(legal).toEqual(before);
  expect(reversed).toEqual(before.reverse());
  expect(createBot(0xffff_ffff)(legal).move).toBe('g1f3');
});

test('an empty list fails without consuming a choice', () => {
  const choose = createBot(1);
  expect(() => choose([])).toThrow('NO_LEGAL_MOVES');
  expect(choose(legal).move).toBe('e2e4');
});

test.each([-1, 0.5, NaN, Infinity, 2 ** 32])('rejects invalid seed %s', seed => {
  expect(() => createBot(seed)).toThrow(/uint32/);
  expect(() => runSimulation(seed)).toThrow(/uint32/);
});

test.each([-1, 0, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
  'rejects invalid ply limit %s', limit => {
    expect(() => runSimulation(0, limit)).toThrow(/maxPly/);
  },
);

test('replays the same game at the exact limit, including both successful retries', () => {
  const seed = 174700;
  const game = runSimulation(seed);
  expect(game).toEqual({
    seed, ply: 4, moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'], finalRevision: 5,
    status: 'checkmate', reason: 'Checkmate', winner: 'black', retries: 2,
  });
  expect(runSimulation(seed, game.ply)).toEqual(game);
  expect(() => runSimulation(seed, game.ply - 1)).toThrow(/^MAX_PLY_EXCEEDED$/);
});

test('white wins a longer game with one revision per ply', { timeout: 60_000 }, () => {
  const game = runSimulation(1);
  expect(game).toMatchObject({
    seed: 1, ply: 143, finalRevision: 144, retries: 2,
    status: 'checkmate', winner: 'white', reason: 'Checkmate',
  });
  expect(game.moves).toHaveLength(game.ply);
});
