import type { ChessState } from '@nantang/game-chess';
import { MatchError, type Seat } from '@nantang/match-controller';
import type { CallToolRequest, CallToolResult, Tool } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { board, command, id, match, moveSchema, type Matches } from './matches.ts';

const tokenKey = 'nantang/seat_token';
const maxWait = 20_000;

function reply(data: Record<string, unknown>): CallToolResult {
  return { structuredContent: data, content: [{ type: 'text', text: JSON.stringify(data) }] };
}

function seated({ snapshot, seatToken }: Seat<ChessState>): CallToolResult {
  return { ...reply(board(snapshot)), _meta: { [tokenKey]: seatToken } };
}

function failure(code: string): CallToolResult {
  return { ...reply({ code }), isError: true };
}

interface Context {
  token: unknown;
  signal: AbortSignal;
  cancelKey?: string;
}

function seat({ token }: Context) {
  if (typeof token !== 'string' || !token) throw new MatchError('INVALID_SEAT');
  return token;
}

function tool<S extends z.ZodObject>(
  name: string, description: string, schema: S,
  run: (args: z.output<S>, context: Context) => CallToolResult | Promise<CallToolResult>,
) {
  const inputSchema = z.toJSONSchema(schema, { io: 'input' }) as Tool['inputSchema'];
  return {
    definition: { name, description, inputSchema },
    async call(args: unknown, context: Context) {
      try {
        const parsed = schema.safeParse(args);
        if (!parsed.success) return failure('INVALID_INPUT');
        return await run(parsed.data, context);
      } catch (error) {
        return failure(error instanceof MatchError ? error.code : 'INTERNAL_ERROR');
      }
    },
  };
}

interface Waiter {
  matchId: string;
  cancelKey?: string;
  wake: () => void;
  cancel: () => void;
}

export function createTools(matches: Matches) {
  const waits = new Set<Waiter>();

  matches.onChange = matchId => {
    for (const wait of waits) {
      if (wait.matchId === matchId) wait.wake();
    }
  };

  async function waitForTurn(matchId: string, timeout: number, context: Context) {
    const token = seat(context);
    const { signal, cancelKey } = context;
    const deadline = performance.now() + timeout;
    while (!signal.aborted) {
      // The controller authenticates even when the match is waiting or finished.
      const legal_moves = matches.legalMoves(matchId, token);
      const snapshot = matches.getMatch(matchId);
      const ready = legal_moves.length > 0 || snapshot.phase === 'finished';
      const remaining = deadline - performance.now();
      if (ready || remaining <= 0) {
        return reply({ ...board(snapshot), legal_moves, timed_out: !ready });
      }
      if (waits.size >= 128) return failure('TOO_MANY_WAITS');

      // Subscribe synchronously after the read. A cached retry can wake us without a new turn.
      const cancelled = await new Promise<boolean>(resolve => {
        function finish(cancelled: boolean) {
          clearTimeout(timer);
          signal.removeEventListener('abort', waiter.cancel);
          waits.delete(waiter);
          resolve(cancelled);
        }
        const waiter = {
          matchId, cancelKey, wake: () => finish(false), cancel: () => finish(true),
        };
        const timer = setTimeout(waiter.wake, Math.ceil(remaining));
        signal.addEventListener('abort', waiter.cancel, { once: true });
        waits.add(waiter);
      });
      if (cancelled) break;
    }
    return failure('CANCELLED');
  }

  const tools = [
    tool('create_match', 'Create a chess match as White.', z.strictObject({ player_id: id }),
      ({ player_id }) => seated(matches.createMatch(player_id))),
    tool('join_match', 'Join a waiting match as Black.', z.strictObject({ ...match, player_id: id }),
      ({ match_id, player_id }) => seated(matches.joinMatch(match_id, player_id))),
    tool('get_board', 'Read the public board and revision.', z.strictObject(match),
      ({ match_id }) => reply(board(matches.getMatch(match_id)))),
    tool('list_legal_moves', 'List UCI moves for your seat.', z.strictObject(match),
      ({ match_id }, ctx) => reply({ legal_moves: matches.legalMoves(match_id, seat(ctx)) })),
    tool('make_move', 'Play a lowercase UCI move at the given revision.', moveSchema,
      ({ match_id, move, revision, request_id }, ctx) => reply(board(matches.makeMove({
        matchId: match_id, move, expectedRevision: revision, request_id, seatToken: seat(ctx),
      })))),
    tool('wait_for_turn', 'Wait up to 20 seconds for your turn or the end of play.', z.strictObject({
      ...match, timeout_ms: z.int().min(1).max(maxWait).default(maxWait),
    }), ({ match_id, timeout_ms }, ctx) => waitForTurn(match_id, timeout_ms, ctx)),
    tool('resign', 'Resign at the given revision.', z.strictObject(command),
      ({ match_id, revision, request_id }, ctx) => reply(board(matches.resign({
        matchId: match_id, expectedRevision: revision, request_id, seatToken: seat(ctx),
      })))),
  ];

  return {
    definitions: tools.map(tool => tool.definition),
    call({ name, arguments: args, _meta }: CallToolRequest['params'], signal: AbortSignal, cancelKey?: string) {
      const tool = tools.find(tool => tool.definition.name === name);
      if (!tool) return failure('UNKNOWN_TOOL');
      return tool.call(args, { token: _meta?.[tokenKey], signal, cancelKey });
    },
    cancel(key: string) {
      for (const wait of waits) {
        if (wait.cancelKey === key) wait.cancel();
      }
    },
  };
}
