import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { legalMoves, play, refresh, start, type Game } from './api';
import { Chessboard } from './Board';
import { Icon } from './Icons';
import { notation, result } from './presentation';
import './style.css';

function History({ moves }: { moves: string[] }) {
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [moves.length]);
  return (
    <section className="history" aria-label="Riwayat langkah">
      <h2>Riwayat langkah</h2>
      {!moves.length ? (
        <p className="empty">Belum ada langkah</p>
      ) : (
        <div className="scroll" ref={scroll} tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">No.</th>
                <th scope="col">Putih</th>
                <th scope="col">Hitam</th>
              </tr>
            </thead>
            <tbody>
              {moves.map((move, i) =>
                i % 2 ? null : (
                  <tr key={i}>
                    <th scope="row">{i / 2 + 1}.</th>
                    <td>{move}</td>
                    <td>{moves[i + 1]}</td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function Clock({ since, until }: { since: number; until?: number }) {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (until !== undefined) return;
    const id = setInterval(() => setNow(performance.now()), 1000);
    return () => clearInterval(id);
  }, [until]);
  const seconds = Math.floor(Math.max(0, (until ?? now) - since) / 1000);
  const two = (n: number) => String(n).padStart(2, '0');
  return (
    <div className="clock" role="timer" aria-label="Durasi sesi">
      <span>Durasi sesi</span>
      <b>
        {two(Math.floor(seconds / 60))}:{two(seconds % 60)}
      </b>
    </div>
  );
}

function preferClay() {
  const device = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return (
    (device.deviceMemory ?? 4) > 2 &&
    !device.connection?.saveData &&
    typeof WebGL2RenderingContext !== 'undefined'
  );
}

function App() {
  const [game, setGame] = useState<Game>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [motion, setMotion] = useState(false);
  const [clay, setClay] = useState(preferClay);
  const [unavailable, setUnavailable] = useState(false);
  const [clock, setClock] = useState<{ since: number; until?: number }>({ since: 0 });
  const [restart, setRestart] = useState(false);
  const help = useRef<HTMLDialogElement>(null);
  const confirm = useRef<HTMLDialogElement>(null);
  const report = useRef<HTMLDialogElement>(null);
  const log = useRef<HTMLDialogElement>(null);
  const shown = useRef('');
  const board = game?.board;
  const active = board?.phase === 'active';
  const moves = useMemo(() => (board ? notation(board.history) : []), [board]);
  const outcome = board && result(board);
  const fallback = useCallback(() => {
    setClay(false);
    setUnavailable(true);
  }, []);
  const locked = busy || motion;

  useEffect(() => {
    if (!board || !outcome || locked || shown.current === board.match_id) return;
    // The renderer can start replaying the last pair of plies in a layout effect.
    const id = requestAnimationFrame(() => {
      shown.current = board.match_id;
      report.current?.showModal();
    });
    return () => cancelAnimationFrame(id);
  }, [board, outcome, locked]);

  async function run(action: () => Promise<Omit<Game, 'legal'>>) {
    if (locked) return;
    setBusy(true);
    setFailed(false);
    try {
      const next = await action();
      if (next.board.match_id !== board?.match_id) setClock({ since: performance.now() });
      if (next.board.phase === 'finished') {
        const until = performance.now();
        setClock((c) => ({ ...c, until: c.until ?? until }));
      }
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

  const turn = failed
    ? 'Koneksi terputus'
    : busy
      ? 'Menyinkronkan…'
      : motion
        ? 'Melangkah…'
        : (outcome?.title ??
          (moves.at(-1)?.endsWith('+')
            ? 'Skak! Lindungi raja.'
            : board?.turn === 'white'
              ? 'Giliran Anda'
              : 'Giliran Baut'));

  return (
    <>
      <header>
        <div className="brand">
          <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true">
            <path d="M5 11Q2 9 3 14l4 13q.5 2 3 2h20q2 0 3-2l4-13q1-5-2-3l-8 5-5-10q-2-4-4 0l-5 10zM9 32h22q2 0 2 2t-2 2H9q-2 0-2-2t2-2Z" />
          </svg>
          Nantang
        </div>
        <nav aria-label="Tampilan dan bantuan">
          {game && (
            <button
              disabled={unavailable || motion}
              className="mode"
              title={unavailable ? '3D tidak tersedia' : clay ? 'Ganti ke papan 2D' : 'Ganti ke papan 3D'}
              onClick={() => setClay(!clay)}
            >
              {unavailable ? '2D' : clay ? '2D' : '3D'}
            </button>
          )}
          <button className="help" aria-label="Cara bermain" onClick={() => help.current?.showModal()}>
            <Icon name="help" />
            <span>Cara bermain</span>
          </button>
        </nav>
      </header>
      {!game ? (
        <main className="intro">
          <h1 className="versus" aria-label="Anda melawan Baut">
            VS
          </h1>
          <div className="who human">
            <strong>Anda</strong>
            <span>Manusia · Putih</span>
          </div>
          <div className="who machine">
            <strong>Baut</strong>
            <span>Mesin · Hitam</span>
          </div>
          <div className="start">
            {failed && <p role="alert">Gagal memulai. Coba lagi.</p>}
            <button className="primary" disabled={busy} onClick={() => run(start)}>
              {busy ? 'Memuat…' : 'Mulai bermain'}
              <Icon name="play" />
            </button>
          </div>
        </main>
      ) : (
        <main className="arena" aria-label="Permainan catur">
          <div className="opponent">
            <strong>Baut</strong>
            <span>Mesin · Hitam</span>
          </div>
          <Chessboard
            key={game.board.match_id}
            game={game}
            clay={clay}
            onFailure={fallback}
            onMotion={setMotion}
            enabled={active && board?.turn === 'white' && !locked && !failed}
            onMove={(move) => run(() => play(game, move))}
          />
          <aside className="sheet">
            <History moves={moves} />
            <i className="pencil" />
          </aside>
          <Clock key={game.board.match_id} {...clock} />
          <div className="player">
            <div className="portrait" />
            <div>
              <strong>Anda</strong>
              <span role="status">{turn}</span>
            </div>
          </div>
          <div className="actions">
            <button aria-label="Riwayat langkah" className="log" onClick={() => log.current?.showModal()}>
              <Icon name="history" />
            </button>
            {active && !failed && (
              <button className="resign" disabled={locked} onClick={() => ask(false)} aria-label="Menyerah">
                <Icon name="flag" />
                <span>Menyerah</span>
              </button>
            )}
            {outcome && (
              <button className="details" disabled={locked} onClick={() => report.current?.showModal()}>
                Laporan
              </button>
            )}
            <button
              className="new"
              aria-label="Permainan baru"
              disabled={locked}
              onClick={() => (active ? ask(true) : run(start))}
            >
              <Icon name="new" />
              <span>Permainan baru</span>
            </button>
          </div>
          {failed && (
            <div className="recovery" role="alert">
              <span>Permainan belum tersinkron.</span>
              <button className="primary" disabled={locked} onClick={() => run(() => refresh(game))}>
                Muat ulang posisi
              </button>
            </div>
          )}
        </main>
      )}
      <dialog ref={log} aria-label="Riwayat langkah">
        <History moves={moves} />
        <button className="primary" onClick={() => log.current?.close()}>
          Kembali
        </button>
      </dialog>
      <dialog className="report" ref={report} aria-label="Laporan pertandingan">
        {outcome && (
          <>
            <div className="trophy" aria-hidden="true" />
            <small>Laporan pertandingan</small>
            <h2>{outcome.title}</h2>
            <p>{outcome.detail}</p>
            <div className="score">
              <div>
                <div className="portrait" />
                Anda
              </div>
              <b>{outcome.score}</b>
              <div>
                <div className="portrait bot" />
                Baut
              </div>
            </div>
            {moves.length > 0 && (
              <p className="final">
                Langkah terakhir <b>{moves.at(-1)}</b>
              </p>
            )}
            <button
              className="primary"
              disabled={locked}
              onClick={() => {
                report.current?.close();
                void run(start);
              }}
            >
              Main lagi
            </button>
            <button className="plain" onClick={() => report.current?.close()}>
              Lihat papan
            </button>
          </>
        )}
      </dialog>
      <dialog ref={help} aria-label="Cara bermain">
        <h2>Cara bermain</h2>
        <p>Anda memegang Putih. Baut langsung membalas setiap langkah Anda.</p>
        <p>
          Pilih bidak, lalu pilih tujuan. Titik menandai petak yang bisa dituju. Lingkaran menandai tangkapan.
        </p>
        <p>
          Untuk rokade, pindahkan raja dua petak ke arah benteng. Saat pion mencapai baris terakhir, pilih
          bidak pengganti.
        </p>
        <p>Gunakan tombol panah untuk berpindah, Enter untuk memilih, dan Esc untuk membatalkan pilihan.</p>
        <p>Jika Anda memuat ulang halaman, Anda tidak bisa melanjutkan permainan ini.</p>
        <button className="primary" onClick={() => help.current?.close()}>
          Mengerti
        </button>
      </dialog>
      <dialog ref={confirm} aria-labelledby="confirm">
        <h2 id="confirm">{restart ? 'Mulai permainan baru?' : 'Menyerah?'}</h2>
        <p>
          {restart ? 'Anda tidak bisa kembali ke permainan ini.' : 'Baut akan menang dan permainan berakhir.'}
        </p>
        <button className="secondary" onClick={() => confirm.current?.close()}>
          Batal
        </button>
        <button
          className="primary"
          onClick={() => {
            confirm.current?.close();
            if (restart) void run(start);
            else if (game) void run(() => play(game));
          }}
        >
          {restart ? 'Mulai lagi' : 'Ya, menyerah'}
        </button>
      </dialog>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
