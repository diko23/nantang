import type { Color, PieceSymbol } from 'chess.js';

export const pieceNames = {
  r: 'Benteng', n: 'Kuda', b: 'Gajah', q: 'Menteri', k: 'Raja', p: 'Pion',
};

export function Piece({ type, color }: { type: PieceSymbol; color: Color }) {
  const ink = '#101924';
  const fill = color === 'w' ? '#fffdf4' : '#182535';
  const detail = color === 'w' ? ink : '#c2d4dc';
  const pawn = type === 'p';
  return (
    <svg className="piece" viewBox="0 0 64 64" width="64" height="64" aria-hidden="true"
      fill={fill} stroke={ink} strokeWidth="2.7" strokeLinejoin="round" strokeLinecap="round">
      {pawn && <>
        <path d="M18 50c0-8 8-9 8-20a10 10 0 1 1 12 0c0 11 8 12 8 20Z" />
        <path d="M24 32h16" stroke={detail} strokeWidth="2.2" />
      </>}
      {type === 'r' && <>
        <path d="M14 10h8v7h6v-7h8v7h6v-7h8v14l-6 6 2 14 4 5H14l4-5 2-14-6-6Z" />
        <path d="M17 24h30M21 29h22M19 44h26" stroke={detail} strokeWidth="2" />
      </>}
      {type === 'n' && <>
        <path d="M16 50c1-10 14-12 14-24l-6 5-5 1-5 6-7-5 5-11 8-8-1-9 9 6C49 12 55 34 51 50Z" />
        <path d="M31 17q14 6 14 26M29 26l2-4M13 31l1-1" stroke={detail} fill="none" strokeWidth="2.2" />
        <path d="M18 22l5-4-1 4Z" stroke="none" fill={detail} />
      </>}
      {type === 'b' && <>
        <circle cx="32" cy="10" r="4" />
        <path d="M22 37c-11-8 0-18 10-25 10 7 21 17 10 25l-2 3q1 5 11 9H13q10-4 11-9Z" />
        <path d="M32 28l8-9M23 36q9-3 18 0M25 40h14" stroke={detail} fill="none" strokeWidth="2.3" />
      </>}
      {type === 'q' && <>
        <path d="M15 50l4-9L9 18l13 11-1-16 8 14 3-18 4 18 8-14-2 16 13-11-10 23 4 9Z" />
        {[[9, 18], [20, 12], [32, 8], [44, 12], [55, 18]].map(([cx, cy]) =>
          <circle key={cx} cx={cx} cy={cy} r="3.1" strokeWidth="2.3" />)}
        <path d="M18 36q14-5 28 0M20 41q12-4 24 0" stroke={detail} fill="none" strokeWidth="2.2" />
      </>}
      {type === 'k' && <>
        <path d="M32 5v13m-5-8h10" strokeWidth="4" />
        <path d="M17 49l2-8C-1 19 17 14 25 23q1-7 7-7t7 7c8-9 26-4 6 18l2 8Z" />
        <path d="M24 22q5 4 8 12 3-8 8-12M18 39q14-6 28 0M20 44q12-5 24 0"
          stroke={detail} fill="none" strokeWidth="2.2" />
      </>}
      <path d={pawn
        ? 'M15 56q0-8 6-8h22q6 0 6 8v1H15Z'
        : 'M10 56q0-8 7-8h30q7 0 7 8v1H10Z'} />
      {color === 'b' && <path d={pawn ? 'M20 49h24' : 'M16 49h32'} stroke={detail} strokeWidth="2" />}
    </svg>
  );
}
