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

Pasang dependensi dan jalankan server Fastify di terminal pertama.

```sh
pnpm install
pnpm dev:server
```

Server mendengarkan di `0.0.0.0:3000`. Untuk mengubah port, jalankan
`PORT=4000 pnpm dev:server`. File `.env.example` hanya berisi contoh
variabel lingkungan.

Di terminal kedua, periksa server lalu jalankan web.

```sh
curl -fsS http://localhost:3000/healthz
pnpm dev:web
```

Pada port bawaan, perintah `curl` mengembalikan
`{"ok":true,"service":"nantang"}`. Buka alamat yang ditampilkan Vite
(biasanya `http://localhost:5173`). Halaman web hanya menampilkan judul Nantang.

## Pemeriksaan lokal

```sh
pnpm typecheck
pnpm lint
pnpm test
```

Smoke test memanggil `GET /healthz` lewat Fastify `inject` sehingga
Anda bisa menjalankannya saat server mati.
