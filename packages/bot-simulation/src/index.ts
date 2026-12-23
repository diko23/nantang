import { isDeepStrictEqual } from 'node:util';
import { ChessAdapter, type ChessState } from '@nantang/game-chess';
import { MatchController, type MatchSnapshot } from '@nantang/match-controller';
import { createBot } from './bot.ts';

export { createBot };

export interface SimulationResult {
  seed: number;
  ply: number;
  moves: string[];
  finalRevision: number;
  status: 'checkmate' | 'stalemate' | 'draw';
  reason: string;
  winner: 'white' | 'black' | null;
  retries: number;
}

function check(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function verifyPosition(snapshot: MatchSnapshot<ChessState>, moves: string[], next: string) {
  const { revision, state, phase, currentPlayerId, result } = snapshot;
  check(revision === 1 + moves.length, 'Unexpected revision');
  check(state !== null && isDeepStrictEqual(state.history, moves), 'Unexpected move history');
  check(state.turn === next, 'Unexpected turn');
  if (phase === 'active') {
    check(currentPlayerId === next && result === null && state.status === 'ongoing',
      'Invalid active match');
  } else {
    check(phase === 'finished' && currentPlayerId === null, 'Invalid finished match');
  }
  return state;
}

export function runSimulation(seed: number, maxPly = 1000): SimulationResult {
  const chooseMove = createBot(seed);
  if (!Number.isSafeInteger(maxPly) || maxPly < 1) {
    throw new RangeError('maxPly must be a positive safe integer');
  }

  const adapter = new ChessAdapter();
  const controller = new MatchController(adapter);
  const players = ['bot-white', 'bot-black'];
  const { matchId, seatToken: white } = controller.createMatch(players[0]);
  const black = controller.joinMatch(matchId, players[1]);
  const tokens = [white, black.seatToken];
  let snapshot = black.snapshot;
  check(white !== black.seatToken && snapshot.phase === 'active', 'Invalid start');

  const moves: string[] = [];
  let retries = 0;
  let state = verifyPosition(snapshot, moves, players[0]);
  while (snapshot.phase === 'active') {
    if (moves.length === maxPly) throw new Error('MAX_PLY_EXCEEDED');
    const seatToken = tokens[moves.length % 2];
    const legal = controller.listLegalMoves(matchId, seatToken);
    const { move } = chooseMove(legal);
    check(legal.some(entry => entry.move === move), 'Move missing from legal list');
    const request = {
      matchId, seatToken, move, expectedRevision: snapshot.revision, request_id: String(moves.length + 1),
    };
    snapshot = controller.makeMove(request);
    moves.push(move);
    state = verifyPosition(snapshot, moves, players[moves.length % 2]);

    if (moves.length === 1 || snapshot.phase === 'finished') {
      check(isDeepStrictEqual(controller.getMatch(matchId), snapshot), 'Unexpected live snapshot');
      check(isDeepStrictEqual(controller.makeMove(request), snapshot), 'Retry response changed');
      check(isDeepStrictEqual(controller.getMatch(matchId), snapshot), 'Retry changed match');
      retries++;
    }
  }

  const result = adapter.getStatus(state);
  const { status, winner, reason } = result;
  check(isDeepStrictEqual(snapshot.result, result) && state.status === status &&
    state.winner === winner && state.reason === reason, 'Inconsistent result');
  check(reason !== null && (status === 'checkmate' || status === 'stalemate' || status === 'draw'),
    'Unexpected outcome');
  const lastSeat = (moves.length - 1) % 2;
  check(winner === (status === 'checkmate' ? players[lastSeat] : null), 'Unexpected winner');
  for (const token of tokens) {
    check(controller.listLegalMoves(matchId, token).length === 0, 'Moves after game over');
  }
  return {
    seed, ply: moves.length, moves, finalRevision: snapshot.revision, status, reason,
    winner: winner === null ? null : lastSeat === 0 ? 'white' : 'black', retries,
  };
}
