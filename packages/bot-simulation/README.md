# @nantang/bot-simulation

Jalankan `pnpm --filter @nantang/bot-simulation simulate` dari direktori utama
repo untuk memainkan satu partai per seed (0 sampai 4). Perintah ini mencetak
hasil tiap partai, jumlah partai per hasil, serta jumlah ply terpendek dan
terpanjang. Jika ada simulasi yang gagal, proses keluar dengan kode 1.

`runSimulation(seed, maxPly = 1000)` memulai partai dari posisi awal standar.
Putih dan hitam memakai satu generator Mulberry32 per partai. Bot mengurutkan
langkah legal berdasarkan UCI sebelum memilih. Seed yang sama (bilangan bulat
0 sampai 4294967295) menghasilkan urutan langkah yang sama.

Satu ply berarti satu langkah oleh satu pemain. Gunakan bilangan bulat positif
yang aman di JavaScript untuk `maxPly`. Jika partai masih berjalan setelah
ply terakhir yang diizinkan, fungsi melempar galat `MAX_PLY_EXCEEDED`.
Partai yang selesai tepat pada batas tetap sah.

Hasil memuat `seed`, jumlah `ply`, riwayat UCI `moves`, `finalRevision`, `status`,
`reason`, `winner` (white, black, atau null), dan `retries`. Simulasi mengirim
ulang permintaan langkah pertama dan terakhir untuk memastikan riwayat dan
revisi tetap sama.
