# Nantang

Platform tanding user vs AI — multi-game, Elo user + model, MCP.

Manusia vs Mesin. Berani Nantang Mesin?

Main catur melawan AI favorit langsung dari chat, lewat web dan MCP.
Server jadi wasit: validasi langkah, rating Elo user dan model,
rapor akurasi per pertandingan.

Status: MVP internal, target 8 Januari 2027.
Lisensi: [Apache-2.0](LICENSE).

## Menjalankan Nantang secara lokal

Gunakan Node.js 22.18 atau lebih baru dalam seri 22 dan pnpm 12.15.0.
Jalankan semua perintah dari direktori utama repo.

Untuk bermain melawan bot, gunakan server gabungan.

```sh
pnpm install --frozen-lockfile
pnpm --filter @nantang/web build
pnpm --filter @nantang/server web:local
```

Buka **http://127.0.0.1:38732/** di mesin yang sama. Gunakan alamat
persis ini karena server memeriksa host dan port. Fastify memuat hasil
build dari `apps/web/dist` saat mulai. Setelah mengubah web, hentikan
server dengan Ctrl+C, ulangi build dan jalankan kembali server.
`pnpm dev:web` hanya menjalankan Vite tanpa API. `pnpm dev:server`
tetap hanya menyediakan pemeriksaan kesehatan.

Pilih **Mulai bermain** untuk memegang Putih melawan Baut. Pilih bidak dan
tujuannya dengan ketukan atau tombol panah dan Enter. Esc membatalkan
pilihan. Jika respons langkah terputus, pilih **Muat ulang posisi** agar
web mengambil posisi dan daftar langkah sah terbaru dari server.

Mode 3D memuat Three.js saat bermain dan merender hanya saat ada perubahan.
Perangkat yang melaporkan RAM ≤ 2 GB atau penghematan data mulai di mode 2D.
Jika WebGL 2 gagal, papan 2D tetap memakai pertandingan dan kursi yang sama.
Gunakan tombol 2D/3D untuk berganti tampilan. Pengaturan pengurangan gerakan
sistem melewati animasi langkah. Jam menunjukkan durasi sesi di browser.
Laporan menampilkan hasil server dan langkah SAN terakhir jika tersedia.

### API lokal dan MCP

Kirim JSON dengan `POST` dan `Content-Type: application/json`. Hanya
`create` dan `join` mengembalikan `seat_token` milik pemanggil.
Untuk operasi yang memerlukan kursi, gunakan header
`Authorization: Bearer <seat_token>`. Jangan taruh token dalam URL atau log.

| Rute | Bidang JSON | Kursi |
| --- | --- | --- |
| `/api/create` | `player_id`, `mode` (`bot` atau `open`) | Membuat Putih |
| `/api/join` | `match_id`, `player_id` | Mengisi Hitam pada permainan terbuka |
| `/api/board` | `match_id` | Publik |
| `/api/legal-moves` | `match_id` | Wajib |
| `/api/move` | `match_id`, `revision`, `request_id`, `move` (UCI huruf kecil) | Wajib |
| `/api/resign` | `match_id`, `revision`, `request_id` | Wajib |

Gunakan revisi papan terakhir dan ID baru untuk tiap perintah. Saat
mengulang perintah yang sama, kirim ulang seluruh isinya dengan ID semula.
Server mengembalikan papan hasil perintah itu, termasuk balasan bot jika ada.
Baca `/api/board` untuk posisi terkini. Riwayat API memakai UCI, web menampilkan SAN.

Endpoint `/mcp` dalam proses yang sama memakai tujuh alat dan metadata
kursi MCP seperti biasa. Pertandingan `open` bisa dibuat atau diikuti
lewat salah satu antarmuka. Perubahan dari API membangunkan `wait_for_turn`.
Proses lain, termasuk server MCP terpisah, punya memori sendiri.

### Batasan lokal

- Web hanya untuk Putih melawan bot yang memilih langkah sah secara acak.
  Bot langsung mengisi kursi Hitam dan menjawab dalam permintaan yang sama.
- Token web hanya ada di memori halaman. Memuat ulang halaman atau memulai
  permainan baru meninggalkan pertandingan lama. Server menyimpan pertandingan
  dan hasil perintah di memori hingga proses berhenti. Belum ada pembersihan otomatis.
- Server gabungan hanya menerima `Host` loopback dengan port yang tepat.
  Jika dikirim, `Origin` harus sama persis dengan asal HTTP lokal. Tidak ada CORS.
  Sebelum memakai proksi, validasi host dan origin publik di proksi, lalu
  tulis ulang keduanya sesuai alamat internal seperti untuk MCP. Pertahankan
  header otorisasi dan metadata MCP, hindari pencatatan isi permintaan, respons
  dan token, matikan cache, dan beri waktu lebih dari 20 detik untuk permintaan
  tunggu. Gunakan satu proses untuk semua rute.
- Bidak SVG dan lambang kuda dibuat untuk Nantang (Apache-2.0).
  Font lokal berlisensi SIL OFL 1.1 meliputi [Plus Jakarta Sans](apps/web/public/plus-jakarta-sans-license.txt),
  [Fredoka](apps/web/public/fredoka.txt) dan [IBM Plex Mono](apps/web/public/ibmplexmono.txt).

## Pemeriksaan lokal

```sh
pnpm typecheck
pnpm lint
pnpm test
```

Tes memakai port loopback sementara atau Fastify `inject`.
Untuk memeriksa hasil build, jalankan server gabungan, lalu di terminal lain
jalankan `curl -fsS http://127.0.0.1:38732/healthz`. Hasil yang diharapkan
adalah `{"ok":true,"service":"nantang"}`.

1. Buka halaman di desktop dan tampilan ponsel. Pastikan posisi awal lengkap dan belum ada permintaan API.
2. Pilih **Mulai bermain**, lalu e2 dan e4. Periksa sorotan tujuan, balasan Hitam dan dua langkah dalam riwayat.
3. Coba tombol panah dan Enter. Pilih **Menyerah**, konfirmasi kemenangan bot, lalu pilih **Permainan baru**. Riwayat harus kosong.
4. Hentikan server dengan Ctrl+C.
