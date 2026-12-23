# @nantang/game-chess

`ChessAdapter` memakai chess.js untuk memeriksa langkah dan menentukan hasil
partai. Pemain pertama memegang buah putih dan melangkah lebih dulu.

```ts
import { ChessAdapter } from '@nantang/game-chess';

const chess = new ChessAdapter();
const start = chess.createInitialState(['alice', 'bob']);
const next = chess.applyMove(start, 'alice', 'e2e4');
const restored = chess.deserialize(chess.serialize(next));
const replies = chess.getLegalMoves(restored, 'bob');
```

Tulis langkah dalam UCI dengan huruf kecil tanpa spasi. Untuk rokade, tulis
langkah raja, misalnya `e1g1`. Untuk promosi, tambahkan `q`, `r`, `b`, atau `n`,
misalnya `e7e8q`. Adaptor menolak SAN seperti `Nf3` dan `O-O`.

FEN menentukan posisi saat ini. Adaptor menghitung pengulangan posisi dengan
memutar ulang riwayat dari posisi awal standar. Jika riwayat kosong, Anda
bisa memuat FEN khusus dan posisi itu dihitung sekali. Jika riwayat berisi
langkah, `deserialize` hanya menerima riwayat yang menghasilkan FEN tersebut
dari posisi awal standar.

Jalankan tes dari direktori utama repo dengan `pnpm test packages/game-chess`.
