import { expect, test } from 'vitest';
import { notation, result } from './presentation';
import type { Board } from './api';

const board: Board = {
  match_id: 'example',
  revision: 1,
  phase: 'finished',
  turn: null,
  fen: '',
  history: [],
  status: 'resigned',
  winner: 'bot',
  reason: null,
};

test('renders SAN including resignation without fabricating a ply', () => {
  expect(notation(['e2e4', 'd7d5', 'e4d5'])).toEqual(['e4', 'd5', 'exd5']);
  expect(result(board)).toEqual({ score: '0 – 1', title: 'Baut menang', detail: 'Anda menyerah.' });
});
test('only completed matches get a report', () => {
  expect(result({ ...board, phase: 'active', winner: null, status: 'ongoing' })).toBeNull();
  expect(result({ ...board, winner: 'white', status: 'checkmate' })).toMatchObject({
    score: '1 – 0',
    detail: 'Skakmat.',
  });
  expect(notation(['f2f3', 'e7e5', 'g2g4', 'd8h4']).at(-1)).toBe('Qh4#');
});
test.each(['Stalemate', 'Insufficient material', 'Threefold repetition', 'Fifty-move rule'])(
  'explains %s',
  (reason) => {
    const outcome = result({ ...board, winner: null, status: 'draw', reason });
    expect(outcome?.score).toBe('½ – ½');
    expect(outcome?.detail).not.toBe('Permainan selesai.');
  },
);

test('distinguishes a server timeout or bot resignation from checkmate', () => {
  expect(result({ ...board, status: 'timeout' })).toMatchObject({ detail: 'Waktu habis.' });
  expect(result({ ...board, winner: 'white' })).toMatchObject({ detail: 'Baut menyerah.' });
});
