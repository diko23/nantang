import { expectTypeOf, test } from 'vitest';
import type { GameAdapter, GameResult, LegalMove, Move, PlayerId } from './index.ts';

test('adapters share a state type and can specialize move input', () => {
  type State = { turn: PlayerId };
  type Adapter = GameAdapter<State>;
  expectTypeOf<Adapter['createInitialState']>().toEqualTypeOf<(players: readonly PlayerId[]) => State>();
  expectTypeOf<Adapter['getLegalMoves']>().returns.toEqualTypeOf<LegalMove[]>();
  expectTypeOf<Adapter['applyMove']>().toEqualTypeOf<(s: State, id: PlayerId, m: Move) => State>();
  expectTypeOf<Adapter['getStatus']>().returns.toEqualTypeOf<GameResult>();
  expectTypeOf<GameAdapter<State, number>['applyMove']>().parameter(2).toEqualTypeOf<number>();
});
