# @nantang/game-core

Paket ini mendefinisikan kontrak TypeScript untuk permainan bergiliran.
Setiap adaptor menyimpan posisi dalam state yang bisa Anda simpan sebagai JSON.
Perlakukan state sebagai data yang tidak berubah. Gunakan hasil `applyMove`
untuk melanjutkan permainan.

```ts
import type { GameAdapter, PlayerId } from '@nantang/game-core';

function openingMoves<State>(game: GameAdapter<State>, white: PlayerId, black: PlayerId) {
  const state = game.createInitialState([white, black]);
  return game.getLegalMoves(state, white);
}
```

`Move` berupa string. Adaptor menentukan formatnya. Catur memakai UCI,
misalnya `e2e4` atau `e7e8q` untuk promosi. Gunakan parameter tipe kedua
pada `GameAdapter<State, MoveInput>` jika permainan memerlukan input lain.

Jalankan tes dari direktori utama repo dengan `pnpm test packages/game-core`.
Untuk memeriksa tipe, jalankan `pnpm --filter @nantang/game-core typecheck`.
