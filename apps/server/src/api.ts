import { MatchError, type MatchErrorCode } from '@nantang/match-controller';
import type { FastifyError, FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { board, command, id, match, moveSchema, type Matches } from './matches.ts';

function token(request: FastifyRequest) {
  const value = /^Bearer ([\w-]+)$/i.exec(request.headers.authorization ?? '');
  if (!value) throw new MatchError('INVALID_SEAT');
  return value[1];
}

function status(code: MatchErrorCode) {
  switch (code) {
    case 'INVALID_INPUT': return 400;
    case 'INVALID_SEAT': return 401;
    case 'MATCH_NOT_FOUND': return 404;
    case 'ILLEGAL_MOVE': return 422;
    default: return 409;
  }
}

export async function registerApi(server: FastifyInstance, { matches }: { matches: Matches }) {
  server.setErrorHandler<FastifyError>((error, _request, reply) => {
    if (error instanceof MatchError) return reply.code(status(error.code)).send({ code: error.code });
    const http = error.statusCode ?? 500;
    return reply.code(http).send({ code: http >= 500 ? 'INTERNAL_ERROR' : 'INVALID_INPUT' });
  });

  function post<S extends z.ZodObject>(
    path: string, schema: S, run: (data: z.output<S>, request: FastifyRequest) => object,
  ) {
    server.post(path, { bodyLimit: 4096 }, async request => {
      const parsed = schema.safeParse(request.body);
      if (!parsed.success || Object.keys(request.query as object).length) {
        throw new MatchError('INVALID_INPUT');
      }
      return run(parsed.data, request);
    });
  }

  post('/create', z.strictObject({ mode: z.enum(['bot', 'open']), player_id: id }), data => {
    const seat = matches.createMatch(data.player_id, data.mode === 'bot');
    return { ...board(seat.snapshot), seat_token: seat.seatToken };
  });
  post('/join', z.strictObject({ ...match, player_id: id }), data => {
    const seat = matches.joinMatch(data.match_id, data.player_id);
    return { ...board(seat.snapshot), seat_token: seat.seatToken };
  });
  post('/board', z.strictObject(match), data => board(matches.getMatch(data.match_id)));
  post('/legal-moves', z.strictObject(match), (data, request) => ({
    legal_moves: matches.legalMoves(data.match_id, token(request)),
  }));
  post('/move', moveSchema, (data, request) => board(matches.makeMove({
    matchId: data.match_id, move: data.move, expectedRevision: data.revision,
    request_id: data.request_id, seatToken: token(request),
  })));
  post('/resign', z.strictObject(command), (data, request) => board(matches.resign({
    matchId: data.match_id, expectedRevision: data.revision,
    request_id: data.request_id, seatToken: token(request),
  })));
}
