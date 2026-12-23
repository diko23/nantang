import { Chess, type PieceSymbol } from 'chess.js';
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Piece, pieceNames } from './Piece';
import type { Game } from './api';

interface Props {
  game?: Game;
  enabled: boolean;
  onMove: (move: string) => void;
}

const files = 'abcdefgh';
const steps: Record<string, number> = { ArrowUp: -8, ArrowDown: 8, ArrowLeft: -1, ArrowRight: 1 };

export function Chessboard({ game, enabled, onMove }: Props) {
  const [selected, select] = useState('');
  const [options, setOptions] = useState<string[]>([]);
  const [focus, setFocus] = useState(52);
  const initialSquare = useRef<HTMLButtonElement>(null);
  const started = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const fen = game?.board.fen;
  const cells = useMemo(() => new Chess(fen).board().flat(), [fen]);
  const moves = game?.legal ?? [];
  const last = game?.board.history.at(-1);
  const destinations = selected ? moves.filter(move => move.startsWith(selected)) : [];
  const pawn = cells.some(piece => piece?.square === selected && piece.type === 'p');

  useEffect(() => {
    if (enabled && !started.current) {
      initialSquare.current?.focus({ preventScroll: true });
      started.current = true;
    }
  }, [enabled]);

  function choose(square: string) {
    const candidates = destinations.filter(move => move.slice(2, 4) === square);
    if (candidates.length > 1) {
      setOptions(candidates);
      dialog.current?.showModal();
    } else if (candidates.length === 1) {
      select('');
      onMove(candidates[0]);
    } else {
      select(square !== selected && moves.some(move => move.startsWith(square)) ? square : '');
    }
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === 'Escape') select('');
    const step = steps[event.key];
    if (!step) return;
    event.preventDefault();
    const next = index + step;
    if (Math.abs(step) === 1 && Math.floor(next / 8) !== Math.floor(index / 8)) return;
    event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus();
  }

  return <>
    <div className="board" role="group" aria-label="Papan catur, gunakan tombol panah untuk berpindah">
      {cells.map((piece, index) => {
        const row = Math.floor(index / 8);
        const col = index % 8;
        const square = files[col] + (8 - row);
        const target = destinations.some(move => move.slice(2, 4) === square);
        const capture = target && (piece || (pawn && selected[0] !== square[0]));
        const recent = last?.slice(0, 2) === square || last?.slice(2, 4) === square;
        const label = piece ? pieceNames[piece.type] + (piece.color === 'w' ? ' putih' : ' hitam') : 'kosong';
        return <button key={square} disabled={game?.board.phase !== 'active'} data-square={square}
          ref={square === 'e2' ? initialSquare : undefined}
          aria-disabled={!enabled}
          className={['square', (row + col) % 2 ? 'dark' : 'light', recent && 'last',
            target && (capture ? 'capture' : 'destination')].filter(Boolean).join(' ')}
          aria-label={`${square}, ${label}${target ? capture ? ', tangkap' : ', tujuan' : ''}`}
          aria-pressed={square === selected} tabIndex={index === focus ? 0 : -1}
          onFocus={() => setFocus(index)} onKeyDown={event => navigate(event, index)}
          onClick={() => enabled && choose(square)}>
          {col === 0 && <span className="rank">{8 - row}</span>}
          {row === 7 && <span className="file">{files[col]}</span>}
          {piece && <Piece {...piece} />}
        </button>;
      })}
    </div>
    <dialog ref={dialog} aria-label="Promosi pion">
      <h2>Promosikan pion menjadi</h2>
      <div className="promotions">
        {options.map(move => {
          const type = move[4] as PieceSymbol;
          return <button key={move} aria-label={pieceNames[type]} onClick={() => {
            dialog.current?.close();
            select('');
            onMove(move);
          }}><Piece type={type} color="w" /></button>;
        })}
      </div>
      <button className="secondary" onClick={() => dialog.current?.close()}>Batal</button>
    </dialog>
  </>;
}
