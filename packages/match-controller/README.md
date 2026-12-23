# @nantang/match-controller

`new MatchController(adapter)` mengelola pertandingan dua pemain secara sinkron.
Setiap instans menyimpan pertandingan dan riwayat permintaan di memori.
Semua data hilang saat proses berhenti.

`createMatch(playerId)` membuka pertandingan pada revisi 0. Pemain kedua
memanggil `joinMatch(matchId, playerId)`. Permainan dimulai dari posisi awal
standar pada revisi 1, dengan giliran pemain pertama. Simpan token kursi
masing-masing pemain secara privat. Bagikan hanya snapshot dari `getMatch(matchId)`.
`listLegalMoves` hanya menampilkan langkah untuk pemain yang sedang mendapat giliran.

`makeMove` dan `resign` menerima satu objek berisi `matchId`, `seatToken`,
`expectedRevision`, dan `request_id`. Tambahkan `move` untuk melangkah.
Pemain boleh menyerah saat giliran lawan. Hanya server tepercaya yang boleh
memanggil `timeout`, dengan `playerId` pemain yang sedang mendapat giliran
sebagai pengganti token. Untuk hasil akhir, baca `snapshot.result`. Posisi
terakhir tetap sama saat pemain menyerah atau kehabisan waktu.

Setiap perintah yang berhasil menaikkan revisi satu kali. Untuk mengulang
permintaan, kirim objek yang sama persis agar mendapat salinan respons awal.
Jika pengirim memakai kembali `request_id` dalam pertandingan yang sama dengan
perintah, revisi, atau isi berbeda, `MatchError.code` bernilai `REQUEST_ID_CONFLICT`.

Jalankan tes dari direktori utama repo dengan `pnpm test packages/match-controller`.
