import { randomInt } from 'node:crypto';
import { createBot } from '@nantang/bot-simulation';
import { ChessAdapter, type ChessState } from '@nantang/game-chess';
import {
  MatchController, type MatchSnapshot, type MoveRequest, type SeatRequest,
} from '@nantang/match-controller';
import { z } from 'zod';

export const id = z.string().min(1).max(128).regex(/\S/);
export const match = { match_id: id };
export const command = { ...match, revision: z.int().nonnegative(), request_id: id };
export const moveSchema = z.strictObject({
  ...command, move: z.string().regex(/^[a-h][1-8][a-h][1-8][qrbn]?$/),
});

type Snapshot = MatchSnapshot<ChessState>;

export function board({ matchId, phase, state, currentPlayerId, result, revision }: Snapshot) {
  const outcome = result ?? state;
  return {
    match_id: matchId, phase, fen: state?.fen ?? null, turn: currentPlayerId,
    status: outcome?.status ?? null, winner: outcome?.winner ?? null,
    reason: outcome?.reason ?? null, history: state?.history ?? [], revision,
  };
}

interface Bot {
  seatToken: string;
  choose: ReturnType<typeof createBot>;
  replies: Map<number, Snapshot>;
}

export class Matches {
  readonly #controller = new MatchController(new ChessAdapter());
  readonly #bots = new Map<string, Bot>();
  onChange?: (matchId: string) => void;

  createMatch(playerId: string, bot = false) {
    const white = this.#controller.createMatch(playerId);
    if (!bot) return white;

    const black = this.#controller.joinMatch(white.matchId, playerId === 'bot' ? 'bot-black' : 'bot');
    this.#bots.set(white.matchId, {
      seatToken: black.seatToken, choose: createBot(randomInt(2 ** 32)), replies: new Map(),
    });
    return { ...white, snapshot: black.snapshot };
  }

  joinMatch(matchId: string, playerId: string) {
    const joined = this.#controller.joinMatch(matchId, playerId);
    this.onChange?.(matchId);
    return joined;
  }

  getMatch(matchId: string) {
    return this.#controller.getMatch(matchId);
  }

  legalMoves(matchId: string, token: string) {
    return this.#controller.listLegalMoves(matchId, token).map(({ move }) => move);
  }

  makeMove(request: MoveRequest) {
    const { matchId } = request;
    const played = this.#controller.makeMove(request);
    const bot = this.#bots.get(matchId);
    let result = played;
    if (bot && played.phase === 'active') {
      // Only consult the paired response after the controller verifies the exact retry.
      const cached = bot.replies.get(played.revision);
      if (cached) return cached;
      const { move } = bot.choose(this.#controller.listLegalMoves(matchId, bot.seatToken));
      result = this.#controller.makeMove({
        matchId, seatToken: bot.seatToken, expectedRevision: played.revision,
        move, request_id: String(played.revision),
      });
      bot.replies.set(played.revision, result);
    }
    this.onChange?.(matchId);
    return result;
  }

  resign(request: SeatRequest) {
    const result = this.#controller.resign(request);
    this.onChange?.(request.matchId);
    return result;
  }
}
