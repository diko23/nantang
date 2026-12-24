import { Chess } from 'chess.js';
import type { Board } from './api';

export function notation(history: string[]) {
  const chess = new Chess();
  return history.map((move) => chess.move(move).san);
}

export function result(board: Board) {
  if (board.phase !== 'finished') return null;
  const score = board.winner === 'white' ? '1 – 0' : board.winner ? '0 – 1' : '½ – ½';
  if (board.winner) {
    return {
      score,
      title: board.winner === 'white' ? 'Anda menang!' : 'Baut menang',
      detail:
        board.status === 'resigned'
          ? board.winner === 'white'
            ? 'Baut menyerah.'
            : 'Anda menyerah.'
          : board.status === 'timeout'
            ? 'Waktu habis.'
            : 'Skakmat.',
    };
  }
  const draws: Record<string, string> = {
    'Fifty-move rule': 'Aturan 50 langkah.',
    'Insufficient material': 'Bidak yang tersisa tidak cukup untuk skakmat.',
    'Threefold repetition': 'Posisi yang sama terjadi tiga kali.',
    Stalemate: 'Pat. Tidak ada langkah yang sah.',
  };
  return { score, title: 'Remis', detail: draws[board.reason ?? ''] ?? 'Permainan selesai.' };
}
