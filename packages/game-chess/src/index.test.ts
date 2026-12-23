import { expect, test } from 'vitest';
import { ChessAdapter, type ChessState } from './index.ts';

const adapter = new ChessAdapter();
const initial = adapter.createInitialState(['alice', 'bob']);
const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];

function play(moves: string[], start = initial): ChessState {
  return moves.reduce((state, move) => adapter.applyMove(state, state.turn, move), start);
}

function roundTrip(state: ChessState): ChessState {
  return adapter.deserialize(adapter.serialize(state));
}

function position(fen: string): ChessState {
  return { ...initial, fen, turn: fen.split(' ')[1] === 'w' ? 'alice' : 'bob' };
}

test('white opens with 20 moves from the standard position', () => {
  expect(adapter.gameId).toBe('chess');
  expect(initial).toEqual({
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    players: { white: 'alice', black: 'bob' },
    turn: 'alice', history: [], status: 'ongoing', winner: null, reason: null,
  });
  const moves = adapter.getLegalMoves(initial, 'alice');
  expect(moves).toHaveLength(20);
  expect(moves).toContainEqual({ move: 'e2e4', from: 'e2', to: 'e4' });
  expect(adapter.getLegalMoves(initial, 'bob')).toEqual([]);
  expect(roundTrip(initial)).toEqual(initial);
});

test('requires two distinct players', () => {
  for (const players of [[], ['a'], ['a', 'b', 'c']]) {
    expect(() => adapter.createInitialState(players)).toThrow('Expected exactly two players');
  }
  expect(() => adapter.createInitialState(['a', 'a'])).toThrow('Players must be distinct');
});

test('e2e4 advances the turn without mutating the input', () => {
  const before = structuredClone(initial);
  const next = adapter.applyMove(initial, 'alice', 'e2e4');
  expect(initial).toEqual(before);
  expect(next).toEqual({
    ...before,
    fen: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
    history: ['e2e4'], turn: 'bob',
  });
  expect(roundTrip(next)).toEqual(next);
  expect(adapter.applyMove(initial, 'alice', 'e2e4')).toEqual(next);
});

test('rejects unknown players and moves out of turn', () => {
  expect(() => adapter.getLegalMoves(initial, 'eve')).toThrow('Unknown player');
  expect(() => adapter.applyMove(initial, 'eve', 'e2e4')).toThrow('Unknown player');
  expect(() => adapter.applyMove(initial, 'bob', 'e7e5')).toThrow("Not this player's turn");
});

test.each(['e4', 'O-O', 'Nf3', 'E2E4', ' e2e4', 'e2e4\n', 'e2 e4', 'e2e9', 'i1a2', 'e7e8k'])(
  'rejects malformed or SAN input %j', move => {
    expect(() => play([move])).toThrow('Invalid move format');
  },
);

test.each(['e2e5', 'e2e4q', 'a1a1'])('rejects illegal move %s', move => {
  expect(() => play([move])).toThrow('Illegal move');
});

test('promotion requires an explicit choice and lists all four pieces', () => {
  const state = position('7k/P7/8/8/8/8/8/7K w - - 0 1');
  const moves = adapter.getLegalMoves(state, state.turn).filter(m => m.from === 'a7');
  expect(moves).toHaveLength(4);
  for (const promotion of ['q', 'r', 'b', 'n']) {
    const move = 'a7a8' + promotion;
    expect(moves).toContainEqual({ move, from: 'a7', to: 'a8', promotion });
    expect(play([move], state).fen).toBe(promotion.toUpperCase() + '6k/8/8/8/8/8/8/7K b - - 0 1');
  }
  expect(() => play(['a7a8'], state)).toThrow('Illegal move');
});

test('replays a promotion capture from the standard start', () => {
  const promoted = play([
    'a2a4', 'b7b5', 'a4b5', 'c7c6', 'b5c6', 'h7h6', 'c6c7', 'h6h5', 'c7b8q',
  ]);
  expect(promoted.fen).toMatch(/^rQbqkbnr\//);
  expect(roundTrip(promoted)).toEqual(promoted);
});

test('castling uses the king move and cannot cross check', () => {
  const state = position('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1');
  expect(play(['e1g1'], state).fen).toBe('4k3/8/8/8/8/8/8/R4RK1 b - - 1 1');
  expect(play(['e1c1'], state).fen).toBe('4k3/8/8/8/8/8/8/2KR3R b - - 1 1');
  const attacked = position('4kr2/8/8/8/8/8/8/R3K2R w KQ - 0 1');
  expect(() => play(['e1g1'], attacked)).toThrow('Illegal move');
});

test('en passant survives serialization and removes the captured pawn', () => {
  const state = play(['e2e4', 'a7a6', 'e4e5', 'd7d5']);
  expect(state.fen).toContain(' d6 ');
  const after = play(['e5d6'], roundTrip(state));
  expect(after.fen).toBe('rnbqkbnr/1pp1pppp/p2P4/8/8/8/PPPP1PPP/RNBQKBNR b KQkq - 0 3');
  expect(roundTrip(after)).toEqual(after);
});

test('check limits legal replies while the position remains ongoing', () => {
  const state = position('4r2k/8/8/8/8/8/8/R3K3 w - - 0 1');
  expect(adapter.getStatus(state)).toEqual({ status: 'ongoing', winner: null, reason: null });
  expect(() => play(['a1a2'], state)).toThrow('Illegal move');
  expect(play(['e1d1'], state).turn).toBe('bob');
});

test("Fool's mate ends the game with black as winner", () => {
  const mate = play(['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  const expected = { status: 'checkmate', winner: 'bob', reason: 'Checkmate' };
  expect(mate).toMatchObject(expected);
  expect(adapter.getStatus(mate)).toEqual(expected);
  expect(roundTrip(mate)).toEqual(mate);
  expect(adapter.getLegalMoves(mate, 'alice')).toEqual([]);
  expect(() => adapter.getLegalMoves(mate, 'eve')).toThrow('Unknown player');
  expect(() => play(['a2a3'], mate)).toThrow('Game already finished');
});

test.each([
  ['7k/5Q2/6K1/8/8/8/8/8 b - - 0 1', 'stalemate', 'Stalemate'],
  ['7k/8/8/8/8/8/8/K7 w - - 0 1', 'draw', 'Insufficient material'],
  ['7k/8/8/8/8/8/R7/K7 w - - 100 51', 'draw', 'Fifty-move rule'],
])('recognizes %s as %s from FEN alone', (fen, status, reason) => {
  const state = position(fen);
  const result = adapter.getStatus(state);
  expect(result).toEqual({ status, reason, winner: null });
  const finished = { ...state, ...result };
  expect(roundTrip(finished)).toEqual(finished);
  expect(adapter.getLegalMoves(finished, finished.turn)).toEqual([]);
  expect(() => play(['a1b1'], finished)).toThrow('Game already finished');
});

test('a quiet move at halfmove 99 triggers the fifty-move rule', () => {
  const state = position('7k/8/8/8/8/8/R7/K7 w - - 99 51');
  expect(play(['a2a3'], state)).toMatchObject({
    status: 'draw', winner: null, reason: 'Fifty-move rule',
  });
});

test.each([false, true])('threefold repetition with mid-game round-trip %s', restore => {
  const twice = play(shuffle);
  expect(twice.status).toBe('ongoing');
  const before = play(shuffle.slice(0, 3), restore ? roundTrip(twice) : twice);
  expect(before.status).toBe('ongoing');
  const draw = play(['f6g8'], before);
  const expected = { status: 'draw', winner: null, reason: 'Threefold repetition' };
  expect(draw).toMatchObject(expected);
  expect(adapter.getStatus(draw)).toEqual(expected);
  expect(roundTrip(draw)).toEqual(draw);
  expect(adapter.getLegalMoves(draw, draw.turn)).toEqual([]);
  expect(() => play(['g1f3'], draw)).toThrow('Game already finished');
});

test('losing castling rights changes the repetition key', () => {
  const cycle = ['h1h2', 'h8h7', 'h2h1', 'h7h8'];
  const twice = play(['h2h3', 'h7h6', ...cycle, ...cycle]);
  expect(twice.status).toBe('ongoing');
  expect(play(cycle.slice(0, 2), twice).reason).toBe('Threefold repetition');
});

test('an en passant opportunity changes the repetition key', () => {
  const twice = play(['e2e4', 'a7a6', 'e4e5', 'd7d5', ...shuffle, ...shuffle]);
  expect(twice.status).toBe('ongoing');
  expect(play([shuffle[0]], twice).reason).toBe('Threefold repetition');
});

test.each(['{', 'null', '[]', '{}', '42'])('rejects invalid payload %j', payload => {
  expect(() => adapter.deserialize(payload)).toThrow('Invalid deserialize payload');
});

test.each([
  { extra: true },
  { players: null },
  { players: { white: 'alice', black: 'bob', extra: 'eve' } },
  { players: { white: 'alice', black: 'alice' } },
  { players: { white: 'alice', black: 42 } },
  { turn: 'bob' },
  { turn: 'eve' },
  { status: 'checkmate' },
  { status: 'timeout' },
  { status: 'resigned' },
  { winner: 'alice' },
  { reason: 'Stalemate' },
  { history: 'e2e4' },
  { history: [42] },
  { history: ['e4'] },
  { history: ['e2e5'] },
  { history: ['e2e4q'] },
  { history: ['e2e4', 'e7e5'] },
  { history: shuffle },
])('rejects tampering with %j', change => {
  const payload = JSON.stringify({ ...initial, ...change });
  expect(() => adapter.deserialize(payload)).toThrow('Invalid deserialize payload');
});

test.each([
  'garbage',
  '8/8/8/8/8/8/8/8 w - - 0 1',
  '7k/8/8/8/8/8/R7/K7 w - -',
  '7k/8/8/8/8/8/R7/K7 w - - 0 1x',
])(
  'rejects invalid or incomplete FEN %j', fen => {
    expect(() => roundTrip(position(fen))).toThrow('Invalid FEN');
  },
);

test('rejects inconsistent terminal metadata and moves beyond a draw', () => {
  const draw = play([...shuffle, ...shuffle]);
  expect(() => roundTrip({ ...draw, reason: null })).toThrow('Invalid deserialize payload');
  expect(() => roundTrip({ ...draw, winner: 'bob' })).toThrow('Invalid deserialize payload');
  const stale: ChessState = { ...draw, status: 'ongoing', reason: null };
  expect(() => play(['g1f3'], stale)).toThrow('Game already finished');
  expect(adapter.getLegalMoves(stale, stale.turn)).toEqual([]);
  const extra = {
    ...play(['g1f3']),
    history: [...draw.history, 'g1f3'],
    fen: 'rnbqkbnr/pppppppp/8/8/8/5N2/PPPPPPPP/RNBQKB1R b KQkq - 9 5',
  };
  expect(() => roundTrip(extra)).toThrow('Invalid deserialize payload');
});
