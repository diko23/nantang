import { Chess } from 'chess.js';
import { expect, test } from 'vitest';
import { continuation, jump, secondarySquares } from './motion';

function snapshot(game: Chess) {
  return { fen: game.fen(), history: game.history({ verbose: true }).map((move) => move.lan) };
}
test('plays white and the authoritative bot reply once, in order', () => {
  const game = new Chess();
  const initial = snapshot(game);
  game.move('e4');
  game.move('c5');
  const updated = snapshot(game);
  expect(continuation(initial, updated).map((move) => move.san)).toEqual(['e4', 'c5']);
  expect(continuation(updated, updated)).toEqual([]);
  expect(continuation(undefined, updated)).toEqual([]);
  game.move('Nf3');
  expect(continuation(initial, snapshot(game))).toEqual([]);
});
test('never extrapolates a stale or divergent server position', () => {
  const game = new Chess();
  game.move('e4');
  const start = snapshot(game);
  game.move('e5');
  const end = snapshot(game);
  expect(continuation(start, { ...end, fen: start.fen })).toEqual([]);
  expect(continuation(start, { ...end, history: ['d2d4', 'e7e5'] })).toEqual([]);
  expect(continuation(start, { ...end, history: ['e2e4', 'e7e4'] })).toEqual([]);
});
test('captures the en passant victim on its own square', () => {
  const game = new Chess();
  for (const uci of ['e4', 'a6', 'e5', 'd5']) game.move(uci);
  const start = snapshot(game);
  game.move('exd6');
  const [move] = continuation(start, snapshot(game));
  expect(secondarySquares(move)).toEqual({ victim: 'd5', rook: null });
});
test('animates both castling pieces and both colors', () => {
  const game = new Chess('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  expect(secondarySquares(game.move('O-O')).rook).toEqual(['h1', 'f1']);
  expect(secondarySquares(game.move('O-O-O')).rook).toEqual(['a8', 'd8']);
});
test.each(['n', 'b', 'r', 'q'])('preserves server underpromotion choice %s', (type) => {
  const game = new Chess('7k/P7/8/8/8/8/8/7K w - - 0 1');
  const start = snapshot(game);
  game.move('a7a8' + type);
  const [move] = continuation(start, snapshot(game));
  expect(move.promotion).toBe(type);
  expect(move.after).toBe(game.fen());
});
test('anticipation, flight and landing settle without a lingering transform', () => {
  expect(jump(0.037, 0.3, 1).squash).toBeLessThan(1);
  expect(jump(0.225, 0.3, 1).lift).toBeCloseTo(1);
  expect(jump(0.375, 0.3, 1).squash).toBeCloseTo(0.75);
  expect(jump(1, 0.3, 1)).toMatchObject({ lift: 0, squash: 1, progress: 1 });
});
