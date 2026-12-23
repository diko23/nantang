import { ChessAdapter } from '@nantang/game-chess';
import { expect, test, vi } from 'vitest';
import { MatchController, type MatchErrorCode } from './index.ts';

function rejects(code: MatchErrorCode, run: () => unknown) {
  expect(run).toThrow(expect.objectContaining({ name: 'MatchError', code }));
}

function start(controller = new MatchController(new ChessAdapter()), first = 'alice') {
  const { matchId, seatToken: white } = controller.createMatch(first);
  const { seatToken: black, snapshot } = controller.joinMatch(matchId, 'bob');
  const opening = { matchId, seatToken: white, expectedRevision: 1, request_id: 'open', move: 'e2e4' };
  return { controller, matchId, white, black, snapshot, opening };
}

test('waits for a distinct opponent and starts from the standard position', () => {
  const adapter = new ChessAdapter();
  const controller = new MatchController(adapter);
  const { matchId, seatToken, snapshot } = controller.createMatch('alice');
  expect(snapshot).toEqual({
    matchId, gameId: 'chess', playerIds: ['alice'], phase: 'waiting',
    revision: 0, currentPlayerId: null, state: null, result: null,
  });
  expect(controller.listLegalMoves(matchId, seatToken)).toEqual([]);
  const early = { matchId, expectedRevision: 0, request_id: 'early' };
  const request = { ...early, seatToken };
  rejects('WRONG_PHASE', () => controller.makeMove({ ...request, move: 'e2e4' }));
  rejects('WRONG_PHASE', () => controller.resign(request));
  rejects('WRONG_PHASE', () => controller.timeout({ ...early, playerId: 'alice' }));
  rejects('DUPLICATE_PLAYER', () => controller.joinMatch(matchId, 'alice'));
  expect(controller.getMatch(matchId)).toEqual(snapshot);
  snapshot.playerIds.pop();

  const second = controller.joinMatch(matchId, 'bob');
  expect(second.matchId).toBe(matchId);
  expect(second.seatToken !== seatToken).toBe(true);
  expect(second.snapshot).toEqual({
    matchId, gameId: 'chess', playerIds: ['alice', 'bob'], phase: 'active',
    revision: 1, currentPlayerId: 'alice', result: null,
    state: adapter.createInitialState(['alice', 'bob']),
  });
  rejects('MATCH_FULL', () => controller.joinMatch(matchId, 'eve'));
  expect(controller.getMatch(matchId)).toEqual(second.snapshot);
  rejects('MATCH_NOT_FOUND', () => new MatchController(adapter).getMatch(matchId));
});

test('rejects blank or non-string identifiers and invalid revisions', () => {
  const { controller, matchId, snapshot, opening } = start();
  for (const invalid of ['', ' \t', 42 as unknown as string]) {
    rejects('INVALID_INPUT', () => controller.createMatch(invalid));
    rejects('INVALID_INPUT', () => controller.joinMatch(matchId, invalid));
    rejects('INVALID_INPUT', () => controller.getMatch(invalid));
    rejects('INVALID_INPUT', () => controller.resign({ ...opening, request_id: invalid }));
    rejects('INVALID_INPUT', () => controller.timeout({
      matchId, expectedRevision: 1, request_id: 'timeout', playerId: invalid,
    }));
  }
  for (const expectedRevision of [-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    rejects('INVALID_INPUT', () => controller.makeMove({ ...opening, expectedRevision }));
  }
  expect(controller.getMatch(matchId)).toEqual(snapshot);
});

test('authenticates against the specific match before replaying a request', () => {
  const { controller, matchId, opening } = start();
  const other = start(controller);
  expect(other.matchId).not.toBe(matchId);
  const accepted = controller.makeMove(opening);
  for (const seatToken of ['', 'alice', other.white]) {
    rejects('INVALID_SEAT', () => controller.listLegalMoves(matchId, seatToken));
    rejects('INVALID_SEAT', () => controller.makeMove({ ...opening, seatToken }));
    rejects('INVALID_SEAT', () => controller.resign({ ...opening, seatToken }));
  }
  expect(controller.getMatch(matchId)).toEqual(accepted);
  expect(controller.makeMove({ ...other.opening, move: 'd2d4' }).matchId).toBe(other.matchId);
});

test('only the current seat can see and play legal moves, failed requests can retry', () => {
  const { controller, matchId, white, black, snapshot, opening } = start();
  const moves = controller.listLegalMoves(matchId, white);
  expect(moves).toHaveLength(20);
  moves[0].move = 'changed';
  expect(controller.listLegalMoves(matchId, white)).not.toEqual(moves);
  expect(controller.listLegalMoves(matchId, black)).toEqual([]);
  rejects('WRONG_TURN', () => controller.makeMove({ ...opening, seatToken: black, move: 'e7e5' }));
  for (const move of ['e4', 'e2e5', 'e2e4q', 'e2e4 ', '']) {
    rejects('ILLEGAL_MOVE', () => controller.makeMove({ ...opening, move }));
  }
  expect(controller.getMatch(matchId)).toEqual(snapshot);
  expect(controller.makeMove(opening)).toMatchObject({
    revision: 2, currentPlayerId: 'bob', state: { history: ['e2e4'] },
  });
  expect(controller.listLegalMoves(matchId, white)).toEqual([]);
  expect(controller.listLegalMoves(matchId, black)).toHaveLength(20);
  const reply = { ...opening, seatToken: black, move: 'e7e5' };
  rejects('STALE_REVISION', () => controller.makeMove(reply));
  expect(controller.makeMove({ ...reply, expectedRevision: 2 }).revision).toBe(3);
});

test('a rejected adapter call cannot mutate the match or reserve the request ID', () => {
  const adapter = new ChessAdapter();
  const { controller, matchId, snapshot, opening } = start(new MatchController(adapter));
  vi.spyOn(adapter, 'applyMove').mockImplementationOnce(state => {
    state.history.push('changed');
    state.players.white = 'eve';
    throw new Error('Rejected by adapter');
  });
  rejects('ILLEGAL_MOVE', () => controller.makeMove(opening));
  expect(controller.getMatch(matchId)).toEqual(snapshot);
  expect(controller.makeMove(opening).state!.history).toEqual(['e2e4']);
});

test('only one writer wins a revision and a successful request binds the exact command', () => {
  const { controller, matchId, opening } = start();
  const accepted = controller.makeMove(opening);
  const competing = { ...opening, request_id: 'second' };
  rejects('STALE_REVISION', () => controller.makeMove({ ...competing, move: 'd2d4' }));
  rejects('STALE_REVISION', () => controller.resign(competing));
  rejects('REQUEST_ID_CONFLICT', () => controller.makeMove({ ...opening, move: 'e2e4 ' }));
  rejects('REQUEST_ID_CONFLICT', () => controller.makeMove({ ...opening, expectedRevision: 2 }));
  rejects('REQUEST_ID_CONFLICT', () => controller.resign(opening));
  expect(controller.makeMove(opening)).toEqual(accepted);
  expect(controller.getMatch(matchId)).toEqual(accepted);
});

test('snapshots and replays stay independent through later moves and resignation', () => {
  const { controller, matchId, snapshot, opening, black } = start();
  snapshot.playerIds.reverse();
  snapshot.state!.players.white = 'eve';
  controller.getMatch(matchId).state!.history.push('fake');
  const result = controller.makeMove(opening);
  expect(result).toMatchObject({
    playerIds: ['alice', 'bob'], state: { players: { white: 'alice' }, history: ['e2e4'] },
  });
  const original = structuredClone(result);
  result.state!.history.pop();
  result.playerIds.pop();
  const replay = controller.makeMove(opening);
  expect(replay).toEqual(original);
  replay.state!.players.black = 'eve';
  expect(controller.getMatch(matchId)).toEqual(original);

  const reply = { ...opening, seatToken: black, move: 'e7e5', expectedRevision: 2 };
  const later = controller.makeMove(reply);
  expect(controller.makeMove(opening)).toEqual(original);
  const resign = { matchId, seatToken: black, request_id: 'stop', expectedRevision: 3 };
  const finished = controller.resign(resign);
  expect(finished).toEqual({
    ...later, phase: 'finished', currentPlayerId: null, revision: 4,
    result: { status: 'resigned', winner: 'alice', reason: 'Resignation' },
  });
  expect(controller.listLegalMoves(matchId, opening.seatToken)).toEqual([]);
  finished.result!.winner = 'eve';
  expect(controller.resign(resign).result!.winner).toBe('alice');
  expect(controller.makeMove(opening)).toEqual(original);
  expect(controller.makeMove(reply)).toEqual(later);
  expect(controller.getMatch(matchId).revision).toBe(4);
});

test('server timeout checks the current seat and has a separate request namespace', () => {
  const { controller, matchId, opening, black } = start(undefined, 'system');
  const after = controller.makeMove(opening);
  const request = { matchId, playerId: 'bob', request_id: opening.request_id, expectedRevision: 2 };
  rejects('INVALID_SEAT', () => controller.timeout({ ...request, playerId: 'eve' }));
  rejects('WRONG_TURN', () => controller.timeout({ ...request, playerId: 'system' }));
  rejects('STALE_REVISION', () => controller.timeout({ ...request, expectedRevision: 1 }));
  expect(controller.getMatch(matchId)).toEqual(after);
  const finished = controller.timeout(request);
  expect(finished).toEqual({
    ...after, revision: 3, phase: 'finished', currentPlayerId: null,
    result: { status: 'timeout', winner: 'system', reason: 'Timeout' },
  });
  expect(controller.listLegalMoves(matchId, black)).toEqual([]);
  rejects('REQUEST_ID_CONFLICT', () => controller.timeout({ ...request, playerId: 'system' }));
  expect(controller.timeout(request)).toEqual(finished);
  expect(controller.makeMove(opening)).toEqual(after);
});

const shuffle = ['g1f3', 'g8f6', 'f3g1', 'f6g8'];
test.each([
  {
    moves: ['f2f3', 'e7e5', 'g2g4', 'd8h4'],
    result: { status: 'checkmate', winner: 'bob', reason: 'Checkmate' },
  },
  {
    moves: [...shuffle, ...shuffle],
    result: { status: 'draw', winner: null, reason: 'Threefold repetition' },
  },
  {
    moves: [
      'e2e3', 'a7a5', 'd1h5', 'a8a6', 'h5a5', 'h7h5', 'a5c7', 'a6h6', 'h2h4', 'f7f6',
      'c7d7', 'e8f7', 'd7b7', 'd8d3', 'b7b8', 'd3h7', 'b8c8', 'f7g6', 'c8e6',
    ],
    result: { status: 'stalemate', winner: null, reason: 'Stalemate' },
  },
])('preserves $result.reason and freezes the match', ({ moves, result }) => {
  const { controller, matchId, white, black } = start();
  const requests = moves.map((move, i) => ({
    matchId, seatToken: i % 2 ? black : white, expectedRevision: i + 1, request_id: String(i), move,
  }));
  for (const request of requests) controller.makeMove(request);
  const finished = controller.getMatch(matchId);
  expect(finished).toMatchObject({
    phase: 'finished', revision: moves.length + 1, currentPlayerId: null,
    state: { ...result, history: moves }, result,
  });
  expect(controller.makeMove(requests.at(-1)!)).toEqual(finished);
  const late = { matchId, expectedRevision: finished.revision, request_id: 'late' };
  rejects('WRONG_PHASE', () => controller.timeout({ ...late, playerId: 'alice' }));
  for (const seatToken of [white, black]) {
    expect(controller.listLegalMoves(matchId, seatToken)).toEqual([]);
    const request = { ...late, seatToken };
    rejects('WRONG_PHASE', () => controller.makeMove({ ...request, move: 'a2a3' }));
    rejects('WRONG_PHASE', () => controller.resign(request));
  }
  expect(controller.getMatch(matchId)).toEqual(finished);
});
