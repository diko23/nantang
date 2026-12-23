import { Chess } from 'chess.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { legalMoves, play, refresh, start, type Board, type Game } from './api';
import { Chessboard } from './Board';
import { Icon } from './Icons';
import './style.css';

function Player({ white = false, active }: { white?: boolean; active: boolean }) {
  return <div className={`player ${white ? 'white' : 'black'}`}>
    <span className="avatar"><Icon name={white ? 'user' : 'bot'} /></span>
    <strong>{white ? 'Anda' : 'Bot Nantang'}</strong>
    <span className="color">{white ? 'Putih' : 'Hitam'}</span>
    {active && <span className="turn">Giliran {white ? 'Anda' : 'bot'}</span>}
  </div>;
}

function History({ moves }: { moves: string[] }) {
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [moves.length]);
  return <section className="history" aria-label="Riwayat langkah">
    <h2><Icon name="history" />Riwayat langkah</h2>
    {!moves.length ? <div className="empty">
      <svg width="72" height="58" viewBox="0 0 72 58" fill="none" aria-hidden="true"
        stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M41 42h20q0-6-3-6H44q-3 0-3 6Zm4-6q0-5 3-9a6 6 0 1 1 6 0q3 4 3 9m-10-8h8"/>
        <path d="M34 42H18a7 7 0 0 1 0-14h5a7 7 0 0 0 0-14h-7" strokeDasharray="3 5" />
        <circle cx="12" cy="14" r="3" fill="currentColor" />
      </svg>
      Belum ada langkah
    </div> : <div className="scroll" ref={scroll}>
      <table>
        <thead><tr><th scope="col">No.</th><th scope="col">Putih</th><th scope="col">Hitam</th></tr></thead>
        <tbody>{moves.map((move, i) => i % 2 ? null : <tr key={i}>
          <th scope="row">{i / 2 + 1}.</th><td>{move}</td><td>{moves[i + 1]}</td>
        </tr>)}</tbody>
      </table>
    </div>}
  </section>;
}

function status(board?: Board, last?: string) {
  if (!board) return ['Catur vs bot', 'Anda bermain sebagai Putih dan melangkah lebih dulu.'];
  if (board.phase === 'active') return [
    last?.endsWith('+') ? 'Skak!' : 'Catur vs bot',
    last?.endsWith('+') ? 'Lindungi raja Anda.' : 'Pilih bidak, lalu pilih petak tujuan.',
  ];
  if (board.status === 'resigned') return ['Bot menang', 'Anda menyerah.'];
  if (board.winner) return [board.winner === 'white' ? 'Anda menang!' : 'Bot menang', 'Skakmat.'];
  const draws: Record<string, string> = {
    'Fifty-move rule': 'Aturan 50 langkah.',
    'Insufficient material': 'Bidak yang tersisa tidak cukup untuk skakmat.',
    'Threefold repetition': 'Posisi yang sama terjadi tiga kali.',
    Stalemate: 'Pat. Tidak ada langkah yang sah.',
  };
  return ['Remis', draws[board.reason ?? ''] ?? 'Permainan selesai.'];
}

function App() {
  const [game, setGame] = useState<Game>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const help = useRef<HTMLDialogElement>(null);
  const confirm = useRef<HTMLDialogElement>(null);
  const [restart, setRestart] = useState(false);
  const board = game?.board;
  const active = board?.phase === 'active';
  const moves = useMemo(() => {
    const chess = new Chess();
    return board?.history.map(move => chess.move(move).san) ?? [];
  }, [board]);
  const [title, detail] = status(board, moves.at(-1));

  async function run(action: () => Promise<Omit<Game, 'legal'>>) {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const next = await action();
      setGame({ ...next, legal: [] });
      const legal = await legalMoves(next.board, next.token);
      setGame({ ...next, legal });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  function ask(newGame: boolean) {
    setRestart(newGame);
    confirm.current?.showModal();
  }

  return <>
    <header>
      <div className="masthead">
        <div className="brand"><img src="/knight.svg" alt="" width="38" height="38" />Nantang</div>
        <button className="help" onClick={() => help.current?.showModal()}><Icon name="help" />Cara bermain</button>
      </div>
    </header>
    <main>
      <section className="arena" aria-label="Permainan catur">
        <Player active={active && board.turn === 'bot'} />
        <Chessboard key={board?.match_id} enabled={active && board.turn === 'white' && !busy && !failed}
          game={game} onMove={move => game && run(() => play(game, move))} />
        <Player white active={active && board.turn === 'white'} />
      </section>
      <aside>
        <div className="summary" role="status">
          <h1>{title}</h1>
          <p>{busy ? 'Memuat permainan…' : failed ? 'Permainan belum tersinkron. Coba lagi.' : detail}</p>
        </div>
        <div className="actions">
          {failed && game && <button className="primary" onClick={() => run(() => refresh(game))}>Muat ulang posisi</button>}
          <button className={active ? 'secondary' : 'primary'} disabled={busy}
            onClick={() => active && !failed ? ask(true) : run(start)}>
            <Icon name={game ? 'new' : 'play'} />{game ? 'Permainan baru' : 'Mulai bermain'}
          </button>
          {active && !failed && <button className="resign" disabled={busy} onClick={() => ask(false)}>
            <Icon name="flag" />Menyerah
          </button>}
        </div>
        <History moves={moves} />
      </aside>
    </main>
    <dialog ref={help} aria-label="Cara bermain">
      <h2>Cara bermain</h2>
      <p>Anda memegang Putih. Bot langsung membalas setiap langkah Anda.</p>
      <p>Pilih bidak, lalu pilih tujuan. Titik menandai petak yang bisa dituju. Lingkaran menandai tangkapan.</p>
      <p>Untuk rokade, pindahkan raja dua petak ke arah benteng. Saat pion mencapai baris terakhir, pilih bidak pengganti.</p>
      <p>Gunakan tombol panah untuk berpindah, Enter untuk memilih, dan Esc untuk membatalkan pilihan.</p>
      <p>Jika Anda memuat ulang halaman, Anda tidak bisa melanjutkan permainan ini.</p>
      <button className="primary" onClick={() => help.current?.close()}>Mengerti</button>
    </dialog>
    <dialog ref={confirm} aria-labelledby="confirm">
      <h2 id="confirm">{restart ? 'Mulai permainan baru?' : 'Menyerah?'}</h2>
      <p>{restart ? 'Anda tidak bisa kembali ke permainan ini.' : 'Bot akan menang dan permainan berakhir.'}</p>
      <button className="secondary" onClick={() => confirm.current?.close()}>Batal</button>
      <button className="primary" onClick={() => {
        confirm.current?.close();
        if (restart) void run(start);
        else if (game) void run(() => play(game));
      }}>{restart ? 'Mulai lagi' : 'Ya, menyerah'}</button>
    </dialog>
  </>;
}

createRoot(document.getElementById('root')!).render(<App />);
