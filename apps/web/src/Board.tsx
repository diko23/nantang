import { Chess, type PieceSymbol } from 'chess.js';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Piece, pieceNames } from './Piece';
import type { Game } from './api';

interface Props {
  game: Game;
  clay: boolean;
  onFailure: () => void;
  onMotion: (active: boolean) => void;
  enabled: boolean;
  onMove: (move: string) => void;
}

const files = 'abcdefgh';
const steps: Record<string, number> = { ArrowUp: -8, ArrowDown: 8, ArrowLeft: -1, ArrowRight: 1 };

type Renderer = ReturnType<typeof import('./clay').createClay>;

export function Chessboard({ game, enabled, onMove, clay, onFailure, onMotion }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const board = useRef<HTMLDivElement>(null);
  const renderer = useRef<Renderer | null>(null);
  const [ready, setReady] = useState(false);
  const [selected, select] = useState('');
  const [options, setOptions] = useState<string[]>([]);
  const [focus, setFocus] = useState(52);
  const initialSquare = useRef<HTMLButtonElement>(null);
  const started = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const { fen, history } = game.board;
  const cells = useMemo(() => new Chess(fen).board().flat(), [fen]);
  const moves = game.legal;
  const last = history.at(-1);
  const destinations = selected ? moves.filter((move) => move.startsWith(selected)) : [];
  const pawn = cells.some((piece) => piece?.square === selected && piece.type === 'p');

  useLayoutEffect(() => {
    if (!clay) return;
    let live = true;
    const fail = () => {
      if (live) {
        setReady(false);
        onFailure();
      }
    };
    // Keep the keyboard/2D board usable during import, and abandon late imports
    // when switching display mode or replacing a match.
    import('./clay')
      .then(({ createClay }) => {
        if (!live || !canvas.current || !board.current) return;
        renderer.current = createClay(canvas.current, board.current, onMotion, fail);
        setReady(true);
      })
      .catch(fail);
    return () => {
      live = false;
      renderer.current?.dispose();
      renderer.current = null;
      setReady(false);
      onMotion(false);
    };
  }, [clay, onFailure, onMotion]);

  useLayoutEffect(() => {
    if (ready) renderer.current?.update({ fen, history, selected, legal: moves });
  }, [ready, fen, history, selected, moves]);

  useEffect(() => {
    if (enabled && !started.current) {
      initialSquare.current?.focus({ preventScroll: true });
      started.current = true;
    }
  }, [enabled]);

  function choose(square: string) {
    const candidates = destinations.filter((move) => move.slice(2, 4) === square);
    if (candidates.length > 1) {
      setOptions(candidates);
      dialog.current?.showModal();
    } else if (candidates.length === 1) {
      select('');
      onMove(candidates[0]);
    } else {
      select(square !== selected && moves.some((move) => move.startsWith(square)) ? square : '');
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

  return (
    <>
      {clay && <canvas ref={canvas} className="stage" aria-hidden="true" />}
      <div
        ref={board}
        className={ready && clay ? 'board spatial' : 'board flat'}
        role="group"
        aria-label="Papan catur, gunakan tombol panah untuk berpindah"
      >
        {cells.map((piece, index) => {
          const row = Math.floor(index / 8);
          const col = index % 8;
          const square = files[col] + (8 - row);
          const target = destinations.some((move) => move.slice(2, 4) === square);
          const capture = target && (piece || (pawn && selected[0] !== square[0]));
          const recent = last?.slice(0, 2) === square || last?.slice(2, 4) === square;
          const label = piece
            ? pieceNames[piece.type] + (piece.color === 'w' ? ' putih' : ' hitam')
            : 'kosong';
          return (
            <button
              key={square}
              disabled={game.board.phase !== 'active'}
              data-square={square}
              ref={square === 'e2' ? initialSquare : undefined}
              aria-disabled={!enabled}
              className={[
                'square',
                (row + col) % 2 ? 'dark' : 'light',
                recent && 'last',
                target && (capture ? 'capture' : 'destination'),
              ]
                .filter(Boolean)
                .join(' ')}
              aria-label={`${square}, ${label}${target ? (capture ? ', tangkap' : ', tujuan') : ''}`}
              aria-pressed={square === selected}
              tabIndex={index === focus ? 0 : -1}
              onFocus={() => setFocus(index)}
              onKeyDown={(event) => navigate(event, index)}
              onClick={(event) => {
                if (!enabled) return;
                const hit =
                  event.detail && renderer.current
                    ? renderer.current.hit(event.clientX, event.clientY, square)
                    : square;
                choose(hit);
              }}
            >
              {col === 0 && <span className="rank">{8 - row}</span>}
              {row === 7 && <span className="file">{files[col]}</span>}
              {piece && <Piece {...piece} />}
            </button>
          );
        })}
      </div>
      <dialog ref={dialog} aria-label="Promosi pion">
        <h2>Promosikan pion menjadi</h2>
        <div className="promotions">
          {options.map((move) => {
            const type = move[4] as PieceSymbol;
            return (
              <button
                key={move}
                aria-label={pieceNames[type]}
                onClick={() => {
                  if (!enabled || !moves.includes(move)) return;
                  dialog.current?.close();
                  select('');
                  onMove(move);
                }}
              >
                <Piece type={type} color="w" />
              </button>
            );
          })}
        </div>
        <button className="secondary" onClick={() => dialog.current?.close()}>
          Batal
        </button>
      </dialog>
    </>
  );
}
