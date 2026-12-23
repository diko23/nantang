export interface Board {
  match_id: string;
  revision: number;
  phase: 'active' | 'finished';
  turn: string | null;
  fen: string;
  history: string[];
  status: string;
  winner: string | null;
  reason: string | null;
}

export interface Game {
  board: Board;
  token: string;
  legal: string[];
}

async function post<T>(action: string, payload: object, token?: string): Promise<T> {
  const response = await fetch('/api/' + action, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: 'Bearer ' + token }),
    },
    body: JSON.stringify(payload),
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('Request failed');
  return response.json();
}

export async function start() {
  const { seat_token, ...board } = await post<Board & { seat_token: string }>('create', {
    mode: 'bot', player_id: 'white',
  });
  return { board, token: seat_token };
}

export async function refresh({ board, token }: Game) {
  return { board: await post<Board>('board', { match_id: board.match_id }), token };
}

export async function play({ board: { match_id, revision }, token }: Game, move?: string) {
  const board = await post<Board>(move ? 'move' : 'resign', {
    match_id, revision, request_id: crypto.randomUUID(), move,
  }, token);
  return { board, token };
}

export async function legalMoves(board: Board, token: string) {
  if (board.phase === 'finished') return [];
  const data = await post<{ legal_moves: string[] }>('legal-moves', { match_id: board.match_id }, token);
  return data.legal_moves;
}
