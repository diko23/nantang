import type {
  GameAdapter, GameResult, GameStatus, LegalMove, Move, PlayerId,
} from '@nantang/game-core';
import { Chess } from 'chess.js';

export interface ChessState {
  fen: string;
  turn: PlayerId;
  players: { white: PlayerId; black: PlayerId };
  history: Move[];
  status: GameStatus;
  winner: PlayerId | null;
  reason: string | null;
}

type Players = ChessState['players'];

function loadPosition(fen: string): Chess {
  let board;
  try {
    board = new Chess(fen);
  } catch (cause) {
    throw new Error('Invalid FEN', { cause });
  }
  // chess.js fills in missing fields and accepts partial numbers.
  if (board.fen({ forceEnpassantSquare: true }) !== fen) throw new Error('Invalid FEN');
  return board;
}

function turn(board: Chess, players: Players): PlayerId {
  return board.turn() === 'w' ? players.white : players.black;
}

function checkPlayer(players: Players, playerId: PlayerId): void {
  if (playerId !== players.white && playerId !== players.black) {
    throw new Error('Unknown player');
  }
}

function isUci(move: unknown): move is Move {
  return typeof move === 'string' && /^[a-h][1-8][a-h][1-8][qrbn]?$/.test(move);
}

function play(board: Chess, move: Move): void {
  if (!isUci(move)) throw new Error('Invalid move format');

  let played;
  try {
    played = board.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] });
  } catch (cause) {
    throw new Error('Illegal move', { cause });
  }
  // chess.js accepts a surplus promotion letter on ordinary moves.
  if (played.lan !== move) throw new Error('Illegal move');
}

function positionKey(fen: string): string {
  return fen.split(' ', 4).join(' ');
}

type Counts = Map<string, number>;

function record(counts: Counts, fen: string): number {
  const key = positionKey(fen);
  const count = (counts.get(key) ?? 0) + 1;
  counts.set(key, count);
  return count;
}

function replay(history: Move[], fen: string): Counts | Error {
  if (history.length === 0) return new Map([[positionKey(fen), 1]]);

  const board = new Chess();
  const counts = new Map([[positionKey(board.fen()), 1]]);
  let occurrences = 1;
  for (const move of history) {
    if (occurrences >= 3 || board.isDrawByFiftyMoves() || board.isInsufficientMaterial()) {
      return new Error('History continues after draw');
    }
    try {
      play(board, move);
    } catch (cause) {
      return new Error('Invalid history move', { cause });
    }
    occurrences = record(counts, board.fen());
  }
  if (board.fen() !== fen) return new Error('History does not match FEN');
  return counts;
}

function result(board: Chess, players: Players, occurrences: number): GameResult {
  if (board.isCheckmate()) {
    const winner = board.turn() === 'w' ? players.black : players.white;
    return { status: 'checkmate', winner, reason: 'Checkmate' };
  }
  if (board.isStalemate()) {
    return { status: 'stalemate', winner: null, reason: 'Stalemate' };
  }
  if (board.isInsufficientMaterial()) {
    return { status: 'draw', winner: null, reason: 'Insufficient material' };
  }
  if (board.isDrawByFiftyMoves()) {
    return { status: 'draw', winner: null, reason: 'Fifty-move rule' };
  }
  if (occurrences >= 3) {
    return { status: 'draw', winner: null, reason: 'Threefold repetition' };
  }
  return { status: 'ongoing', winner: null, reason: null };
}

function inspect(state: ChessState) {
  const board = loadPosition(state.fen);
  const replayed = replay(state.history, state.fen);
  const key = positionKey(state.fen);
  // A custom starting FEN is absent from the move log. Only count verified positions.
  const counts = replayed instanceof Error ? new Map([[key, 1]]) : replayed;
  const outcome = result(board, state.players, counts.get(key) ?? 1);
  return { board, counts, outcome };
}

function snapshot(board: Chess, players: Players, history: Move[], counts: Counts): ChessState {
  const fen = board.fen();
  return {
    fen,
    turn: turn(board, players),
    players: { ...players },
    history,
    ...result(board, players, record(counts, fen)),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function invalidPayload(cause?: unknown): never {
  throw new Error('Invalid deserialize payload', { cause });
}

export class ChessAdapter implements GameAdapter<ChessState> {
  readonly gameId = 'chess';

  createInitialState(players: readonly PlayerId[]): ChessState {
    if (players.length !== 2) throw new Error('Expected exactly two players');
    const [white, black] = players;
    if (white === black) throw new Error('Players must be distinct');
    return snapshot(new Chess(), { white, black }, [], new Map());
  }

  getLegalMoves(state: ChessState, playerId: PlayerId): LegalMove[] {
    checkPlayer(state.players, playerId);
    if (state.status !== 'ongoing') return [];
    const { board, outcome } = inspect(state);
    if (outcome.status !== 'ongoing' || playerId !== turn(board, state.players)) return [];

    return board.moves({ verbose: true }).map(({ lan, from, to, promotion }) => ({
      move: lan, from, to, ...(promotion && { promotion }),
    }));
  }

  applyMove(state: ChessState, playerId: PlayerId, move: Move): ChessState {
    checkPlayer(state.players, playerId);
    const { board, counts, outcome } = inspect(state);
    if (state.status !== 'ongoing' || outcome.status !== 'ongoing') {
      throw new Error('Game already finished');
    }
    if (playerId !== turn(board, state.players)) throw new Error("Not this player's turn");
    play(board, move);
    return snapshot(board, state.players, [...state.history, move], counts);
  }

  getStatus(state: ChessState): GameResult {
    return inspect(state).outcome;
  }

  serialize(state: ChessState): string {
    return JSON.stringify(state);
  }

  deserialize(payload: string): ChessState {
    let data: unknown;
    try {
      data = JSON.parse(payload);
    } catch (cause) {
      invalidPayload(cause);
    }
    if (
      !isRecord(data) || Object.keys(data).length !== 7 ||
      typeof data.fen !== 'string' ||
      !isRecord(data.players) || Object.keys(data.players).length !== 2 ||
      !Array.isArray(data.history) || !data.history.every(isUci)
    ) {
      invalidPayload();
    }

    const { fen, history } = data;
    const { white, black } = data.players;
    if (typeof white !== 'string' || typeof black !== 'string' || white === black) invalidPayload();

    const players = { white, black };
    const board = loadPosition(fen);
    const player = turn(board, players);
    if (data.turn !== player) invalidPayload();

    const counts = replay(history, fen);
    if (counts instanceof Error) invalidPayload(counts);
    const expected = result(board, players, counts.get(positionKey(fen)) ?? 1);
    if (
      data.status !== expected.status ||
      data.winner !== expected.winner ||
      data.reason !== expected.reason
    ) {
      invalidPayload();
    }

    return { fen, turn: player, players, history, ...expected };
  }
}
