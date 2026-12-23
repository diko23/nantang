import { randomBytes, randomUUID } from 'node:crypto';
import type {
  GameAdapter, GameId, GameResult, LegalMove, PlayerId,
} from '@nantang/game-core';

export interface MatchSnapshot<State> {
  matchId: string;
  gameId: GameId;
  playerIds: PlayerId[];
  phase: 'waiting' | 'active' | 'finished';
  revision: number;
  currentPlayerId: PlayerId | null;
  state: State | null;
  result: GameResult | null;
}

export interface Seat<State> {
  matchId: string;
  seatToken: string;
  snapshot: MatchSnapshot<State>;
}

interface MatchRequest {
  matchId: string;
  expectedRevision: number;
  request_id: string;
}

export interface SeatRequest extends MatchRequest {
  seatToken: string;
}

export interface MoveRequest extends SeatRequest {
  move: string;
}

export interface TimeoutRequest extends MatchRequest {
  playerId: PlayerId;
}

type Command =
  | (MoveRequest & { kind: 'move' })
  | (SeatRequest & { kind: 'resign' })
  | (TimeoutRequest & { kind: 'timeout' });

export type MatchErrorCode =
  | 'MATCH_NOT_FOUND' | 'INVALID_INPUT' | 'INVALID_SEAT' | 'DUPLICATE_PLAYER'
  | 'MATCH_FULL' | 'WRONG_PHASE' | 'STALE_REVISION' | 'REQUEST_ID_CONFLICT'
  | 'WRONG_TURN' | 'ILLEGAL_MOVE';

export class MatchError extends Error {
  readonly code: MatchErrorCode;

  constructor(code: MatchErrorCode) {
    super(code);
    this.name = 'MatchError';
    this.code = code;
  }
}

interface Match<State> {
  snapshot: MatchSnapshot<State>;
  seats: Map<string, PlayerId>;
  successes: Map<string, {
    kind: Command['kind'];
    expectedRevision: number;
    payload: string | null;
    snapshot: MatchSnapshot<State>;
  }>;
}

function checkId(id: string): void {
  if (typeof id !== 'string' || !id.trim()) throw new MatchError('INVALID_INPUT');
}

function authenticate<State>(match: Match<State>, seatToken: string): PlayerId {
  const playerId = match.seats.get(seatToken);
  if (playerId === undefined) throw new MatchError('INVALID_SEAT');
  return playerId;
}

function seat<State>(match: Match<State>, playerId: PlayerId): Seat<State> {
  const seatToken = randomBytes(32).toString('base64url');
  const snapshot = structuredClone(match.snapshot);
  match.seats.set(seatToken, playerId);
  return { matchId: snapshot.matchId, seatToken, snapshot };
}

export class MatchController<State> {
  readonly #adapter: GameAdapter<State, string>;
  readonly #matches = new Map<string, Match<State>>();

  constructor(adapter: GameAdapter<State, string>) {
    this.#adapter = adapter;
  }

  createMatch(playerId: PlayerId): Seat<State> {
    checkId(playerId);
    const matchId = randomUUID();
    const match: Match<State> = {
      snapshot: {
        matchId, gameId: this.#adapter.gameId, playerIds: [playerId],
        phase: 'waiting', revision: 0, currentPlayerId: null, state: null, result: null,
      },
      seats: new Map(),
      successes: new Map(),
    };
    this.#matches.set(matchId, match);
    return seat(match, playerId);
  }

  joinMatch(matchId: string, playerId: PlayerId): Seat<State> {
    checkId(playerId);
    const match = this.#find(matchId);
    const { snapshot } = match;
    if (snapshot.playerIds.includes(playerId)) throw new MatchError('DUPLICATE_PLAYER');
    if (snapshot.phase !== 'waiting') throw new MatchError('MATCH_FULL');

    const playerIds = [...snapshot.playerIds, playerId];
    const state = this.#adapter.createInitialState([...playerIds]);
    match.snapshot = this.#position({ ...snapshot, playerIds, revision: 1 }, state, playerIds[0]);
    return seat(match, playerId);
  }

  getMatch(matchId: string): MatchSnapshot<State> {
    return structuredClone(this.#find(matchId).snapshot);
  }

  listLegalMoves(matchId: string, seatToken: string): LegalMove[] {
    const match = this.#find(matchId);
    const playerId = authenticate(match, seatToken);
    const { phase, currentPlayerId, state } = match.snapshot;
    if (phase !== 'active' || currentPlayerId !== playerId || state === null) return [];
    return structuredClone(this.#adapter.getLegalMoves(structuredClone(state), playerId));
  }

  makeMove(request: MoveRequest): MatchSnapshot<State> {
    return this.#execute({ ...request, kind: 'move' });
  }

  resign(request: SeatRequest): MatchSnapshot<State> {
    return this.#execute({ ...request, kind: 'resign' });
  }

  timeout(request: TimeoutRequest): MatchSnapshot<State> {
    return this.#execute({ ...request, kind: 'timeout' });
  }

  #find(matchId: string): Match<State> {
    checkId(matchId);
    const match = this.#matches.get(matchId);
    if (!match) throw new MatchError('MATCH_NOT_FOUND');
    return match;
  }

  #position(snapshot: MatchSnapshot<State>, state: State, next: PlayerId): MatchSnapshot<State> {
    const result = this.#adapter.getStatus(structuredClone(state));
    const active = result.status === 'ongoing';
    return {
      ...snapshot, state: structuredClone(state),
      phase: active ? 'active' : 'finished',
      currentPlayerId: active ? next : null,
      result: active ? null : structuredClone(result),
    };
  }

  #execute(command: Command): MatchSnapshot<State> {
    const { kind, matchId, request_id, expectedRevision } = command;
    const match = this.#find(matchId);
    const playerId = kind === 'timeout' ? command.playerId : authenticate(match, command.seatToken);
    checkId(playerId);
    checkId(request_id);
    if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
      throw new MatchError('INVALID_INPUT');
    }

    // The server has its own request namespace, even for a player named "system".
    const key = JSON.stringify([kind === 'timeout' ? null : playerId, request_id]);
    const payload = kind === 'move' ? command.move : kind === 'timeout' ? playerId : null;
    const cached = match.successes.get(key);
    if (cached) {
      if (
        cached.kind !== kind || cached.expectedRevision !== expectedRevision ||
        cached.payload !== payload
      ) {
        throw new MatchError('REQUEST_ID_CONFLICT');
      }
      return structuredClone(cached.snapshot);
    }

    const snapshot = this.#advance(match.snapshot, playerId, command);
    match.snapshot = snapshot;
    match.successes.set(key, { kind, expectedRevision, payload, snapshot });
    return structuredClone(snapshot);
  }

  #advance(current: MatchSnapshot<State>, playerId: PlayerId, command: Command): MatchSnapshot<State> {
    const { kind, expectedRevision } = command;
    if (current.revision !== expectedRevision) throw new MatchError('STALE_REVISION');
    if (current.phase !== 'active' || current.state === null) throw new MatchError('WRONG_PHASE');
    if (!current.playerIds.includes(playerId)) throw new MatchError('INVALID_SEAT');
    if (kind !== 'resign' && playerId !== current.currentPlayerId) throw new MatchError('WRONG_TURN');

    const [first, second] = current.playerIds;
    const opponent = playerId === first ? second : first;
    const next = { ...current, revision: current.revision + 1 };
    if (kind !== 'move') {
      const result: GameResult = kind === 'resign'
        ? { status: 'resigned', winner: opponent, reason: 'Resignation' }
        : { status: 'timeout', winner: opponent, reason: 'Timeout' };
      return { ...next, phase: 'finished', currentPlayerId: null, result };
    }

    const moves = this.#adapter.getLegalMoves(structuredClone(current.state), playerId);
    if (!moves.some(({ move }) => move === command.move)) throw new MatchError('ILLEGAL_MOVE');
    let state: State;
    try {
      state = this.#adapter.applyMove(structuredClone(current.state), playerId, command.move);
    } catch {
      throw new MatchError('ILLEGAL_MOVE');
    }
    return this.#position(next, state, opponent);
  }
}
