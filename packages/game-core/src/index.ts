export type PlayerId = string;
export type GameId = string;
export type Move = string;
export type GameStatus = 'ongoing' | 'checkmate' | 'stalemate' | 'draw' | 'resigned' | 'timeout';

export interface GameResult {
  status: GameStatus;
  winner: PlayerId | null;
  reason: string | null;
}

export interface LegalMove {
  move: Move;
  from: string;
  to: string;
  promotion?: string;
}

export interface GameAdapter<State, MoveInput = Move> {
  readonly gameId: GameId;
  createInitialState(players: readonly PlayerId[]): State;
  getLegalMoves(state: State, playerId: PlayerId): LegalMove[];
  applyMove(state: State, playerId: PlayerId, move: MoveInput): State;
  getStatus(state: State): GameResult;
  serialize(state: State): string;
  deserialize(payload: string): State;
}
