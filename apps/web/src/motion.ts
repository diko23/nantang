import { Chess, type Move } from 'chess.js';

export interface Position {
  fen: string;
  history: readonly string[];
}

/** Animate only a verified continuation. Initial loads, refreshes with gaps and
 * replacements snap to the server FEN, even if the last move looks familiar. */
export function continuation(before: Position | undefined, after: Position): Move[] {
  if (!before) return [];
  const count = after.history.length - before.history.length;
  if (count < 1 || count > 2 || !before.history.every((ply, i) => after.history[i] === ply)) return [];
  try {
    const replay = new Chess(before.fen);
    const moves = after.history.slice(-count).map((uci) => replay.move(uci));
    return replay.fen() === after.fen ? moves : [];
  } catch {
    return [];
  }
}

export function secondarySquares(move: Move) {
  const rank = move.from[1];
  return {
    victim: move.isEnPassant() ? move.to[0] + rank : move.to,
    rook: move.isKingsideCastle()
      ? ['h' + rank, 'f' + rank]
      : move.isQueensideCastle()
        ? ['a' + rank, 'd' + rank]
        : null,
  };
}

export function jump(seconds: number, duration: number, height: number) {
  const u = Math.max(0, Math.min(1, (seconds - 0.075) / duration));
  const landed = seconds - (0.075 + duration);
  const anticipation = seconds < 0.075 ? Math.sin((Math.PI * seconds) / 0.075) : 0;
  const squash =
    landed < 0
      ? 1 - anticipation * 0.19 + Math.sin(2 * Math.PI * u) * 0.065
      : 1 - 0.25 * Math.max(0, 1 - landed / 0.22) ** 2 * Math.cos(46 * landed);
  return {
    progress: u * u * (3 - 2 * u),
    lift: 4 * height * u * (1 - u),
    squash,
    landed,
    lean: Math.sin(2 * Math.PI * u),
  };
}
