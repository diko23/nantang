import { randomUUID } from 'node:crypto';
import { request } from 'node:http';
import type { Socket } from 'node:net';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js';
import { expect, test, type TestContext } from 'vitest';
import { buildServer } from './app.ts';

const key = 'nantang/seat_token';
const names = [
  'create_match', 'join_match', 'get_board', 'list_legal_moves',
  'make_move', 'wait_for_turn', 'resign',
];

async function setup({ onTestFinished }: TestContext, web = false) {
  const server = buildServer({ mcp: true, web });
  const sockets = new Set<Socket>();
  server.server.on('connection', socket => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  });
  server.addHook('preClose', async () => {
    for (const socket of sockets) {
      if (socket.bytesRead === 0) socket.destroy();
    }
  });

  const clients: Client[] = [];
  const tokens = new Set<string>();
  onTestFinished(async () => {
    await Promise.all(clients.map(client => client.close()));
    await server.close();
  });

  let observe: ((closed: { closed: Promise<boolean> }) => void) | undefined;
  server.addHook('preHandler', async (req, reply) => {
    const body = req.body as { params?: { name?: string } } | undefined;
    if (!observe || body?.params?.name !== 'wait_for_turn') return;
    const started = observe;
    observe = undefined;
    const closed = new Promise<boolean>(resolve => {
      reply.raw.once('close', () => resolve(reply.raw.writableFinished));
    });
    // Let the synchronous board check and waiter registration finish before sending the next POST.
    setImmediate(() => started({ closed }));
  });

  const origin = await server.listen({ host: '127.0.0.1', port: 0 });
  const url = new URL('/mcp', origin);
  async function connect(cancellable = false) {
    const client = new Client({ name: 'conformance', version: '1' });
    clients.push(client);
    await client.connect(new StreamableHTTPClientTransport(url, cancellable ? {
      requestInit: { headers: { 'nantang-client-id': randomUUID() } },
    } : {}));
    return client;
  }

  async function call(
    client: Client, name: string, args: Record<string, unknown>, token?: unknown,
    error?: string, signal?: AbortSignal,
  ) {
    const raw = await client.callTool({
      name, arguments: args, ...(token !== undefined && { _meta: { [key]: token } }),
    }, CallToolResultSchema, { signal });
    const { _meta, ...visible } = CallToolResultSchema.parse(raw);
    const issued = _meta?.[key];
    if (!error && (name === 'create_match' || name === 'join_match')) {
      expect(Object.keys(_meta ?? {})).toEqual([key]);
      if (typeof issued !== 'string' || !issued || tokens.has(issued)) throw Error('Expected fresh seat');
      tokens.add(issued);
    } else {
      expect(_meta === undefined).toBe(true);
    }
    const serialized = JSON.stringify(visible);
    expect([...tokens].some(secret => serialized.includes(secret))).toBe(false);
    expect(serialized.includes('seat_token') || serialized.includes('seatToken')).toBe(false);
    const data = visible.structuredContent!;
    expect(visible.content).toEqual([{ type: 'text', text: JSON.stringify(data) }]);
    expect(Boolean(visible.isError)).toBe(Boolean(error));
    if (error) expect(data).toEqual({ code: error });
    return { data, token: issued };
  }

  async function start() {
    const white = await connect();
    const black = await connect();
    const first = await call(white, 'create_match', { player_id: 'white' });
    const match = { match_id: first.data.match_id };
    const second = await call(black, 'join_match', { ...match, player_id: 'black' });
    return { white, black, match, w: first.token, b: second.token, initial: second.data };
  }
  function nextWait() {
    return new Promise<{ closed: Promise<boolean> }>(resolve => { observe = resolve; });
  }
  return { url, connect, call, start, nextWait };
}

test('SDK lists only seven strict tools and plays Fool\'s Mate using private seats', async ctx => {
  const { connect, call } = await setup(ctx);
  const white = await connect();
  const black = await connect();
  const viewer = await connect();
  const { tools } = await viewer.listTools();
  expect(tools.map(tool => tool.name).sort()).toEqual([...names].sort());
  for (const tool of tools) {
    expect(tool.inputSchema.additionalProperties).toBe(false);
    expect(JSON.stringify(tool)).not.toContain('token');
  }
  const first = await call(white, 'create_match', { player_id: 'white' });
  const match = { match_id: first.data.match_id };
  expect(first.data).toEqual({
    match_id: expect.any(String), phase: 'waiting', fen: null, turn: null,
    status: null, winner: null, reason: null, history: [], revision: 0,
  });
  expect((await call(viewer, 'get_board', match)).data).toEqual(first.data);
  await call(black, 'join_match', { ...match, player_id: 'white' }, undefined, 'DUPLICATE_PLAYER');
  const second = await call(black, 'join_match', { ...match, player_id: 'black' });
  expect(second.data).toEqual({
    ...match, phase: 'active', turn: 'white', status: 'ongoing', winner: null, reason: null,
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', history: [], revision: 1,
  });
  const seats = [[white, first.token], [black, second.token]] as const;
  const history = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];
  for (const [i, move] of history.entries()) {
    const [player, token] = seats[i % 2];
    const legal = await call(player, 'list_legal_moves', match, token);
    expect(legal.data.legal_moves).toContain(move);
    const { data } = await call(player, 'make_move', {
      ...match, revision: i + 1, request_id: String(i), move,
    }, token);
    expect(data.revision).toBe(i + 2);
  }
  const { data } = await call(viewer, 'get_board', match);
  expect(data).toEqual({
    ...match, phase: 'finished', status: 'checkmate', turn: null, winner: 'black',
    reason: 'Checkmate', history, revision: 5, fen: expect.any(String),
  });
  for (const [player, token] of seats) {
    expect((await call(player, 'list_legal_moves', match, token)).data).toEqual({ legal_moves: [] });
    expect((await call(player, 'wait_for_turn', match, token)).data)
      .toEqual({ ...data, legal_moves: [], timed_out: false });
  }
});

test('plays six plies by selecting the first legal move from each SDK reply', async ctx => {
  const { start, call } = await setup(ctx);
  const { white, black, match, w, b } = await start();
  const history: string[] = [];
  for (let i = 0; i < 6; i++) {
    const [player, token] = i % 2 ? [black, b] as const : [white, w] as const;
    const { data } = await call(player, 'list_legal_moves', match, token);
    const [move] = data.legal_moves as string[];
    expect(move).toMatch(/^[a-h][1-8][a-h][1-8][qrbn]?$/);
    history.push(move);
    const played = await call(player, 'make_move', {
      ...match, move, request_id: String(i), revision: i + 1,
    }, token);
    expect(played.data).toMatchObject({ history, revision: i + 2 });
  }
});

test('rejects invalid moves without mutation and returns the original reply on a late retry', async ctx => {
  const { start, call } = await setup(ctx);
  const { white, black, match, w, b, initial } = await start();
  const open = { ...match, move: 'e2e4', revision: 1, request_id: 'opening' };
  await call(white, 'make_move', { ...open, move: 'e2e5' }, w, 'ILLEGAL_MOVE');
  await call(black, 'make_move', { ...open, move: 'e7e5' }, b, 'WRONG_TURN');
  await call(white, 'make_move', { ...open, revision: 0 }, w, 'STALE_REVISION');
  expect((await call(black, 'get_board', match)).data).toEqual(initial);
  const first = await call(white, 'make_move', open, w);
  const later = await call(black, 'make_move', { ...open, move: 'e7e5', revision: 2 }, b);
  expect(await call(white, 'make_move', open, w)).toEqual(first);
  await call(white, 'make_move', { ...open, move: 'd2d4' }, w, 'REQUEST_ID_CONFLICT');
  await call(white, 'resign', { ...match, revision: 1, request_id: 'opening' }, w, 'REQUEST_ID_CONFLICT');
  expect(await call(white, 'get_board', match)).toEqual(later);
});

test('requires the correct private metadata for every protected tool, including retries', async ctx => {
  const { start, call } = await setup(ctx);
  const { white, black, match, w, initial } = await start();
  const other = await call(white, 'create_match', { player_id: 'white' });
  const command = { ...match, request_id: 'open', revision: 1 };
  const move = { ...command, move: 'e2e4' };
  for (const token of [undefined, randomUUID(), other.token, 42]) {
    await call(black, 'list_legal_moves', match, token, 'INVALID_SEAT');
    await call(black, 'wait_for_turn', match, token, 'INVALID_SEAT');
    await call(black, 'make_move', move, token, 'INVALID_SEAT');
    await call(black, 'resign', command, token, 'INVALID_SEAT');
  }
  expect((await call(white, 'get_board', match)).data).toEqual(initial);
  await call(white, 'make_move', move, w);
  await call(white, 'make_move', move, other.token, 'INVALID_SEAT');
});

test('sanitizes invalid arguments, unknown keys and unknown tools', async ctx => {
  const { start, call } = await setup(ctx);
  const { white, match, w, initial } = await start();
  const command = { ...match, revision: 1, request_id: 'req' };
  const valid: Record<string, Record<string, unknown>> = {
    create_match: { player_id: 'white' },
    join_match: { ...match, player_id: 'black' },
    get_board: match, list_legal_moves: match, wait_for_turn: match,
    make_move: { ...command, move: 'e2e4' }, resign: command,
  };
  for (const name of names) {
    await call(white, name, { ...valid[name], PRIVATE_MARKER: 'hidden' }, w, 'INVALID_INPUT');
    await call(white, name, {}, w, 'INVALID_INPUT');
  }
  await call(white, 'PRIVATE_MARKER', {}, w, 'UNKNOWN_TOOL');
  await call(white, 'list_legal_moves', { ...match, seat_token: 'invalid' }, undefined, 'INVALID_INPUT');
  for (const id of ['  ', 42, 'x'.repeat(129)]) {
    await call(white, 'create_match', { player_id: id }, undefined, 'INVALID_INPUT');
    await call(white, 'join_match', { ...match, player_id: id }, undefined, 'INVALID_INPUT');
    await call(white, 'get_board', { match_id: id }, undefined, 'INVALID_INPUT');
    await call(white, 'resign', { ...command, request_id: id }, w, 'INVALID_INPUT');
  }
  for (const revision of [-1, 0.5, Number.MAX_SAFE_INTEGER + 1, '1']) {
    await call(white, 'make_move', { ...valid.make_move, revision }, w, 'INVALID_INPUT');
  }
  for (const move of ['E2E4', 'e4', 'h2h9', 'a7a8k', 'e2e4 ', 'e2e4\n']) {
    await call(white, 'make_move', { ...command, move }, w, 'INVALID_INPUT');
  }
  for (const timeout_ms of [0, 1.5, 20_001, '1']) {
    await call(white, 'wait_for_turn', { ...match, timeout_ms }, w, 'INVALID_INPUT');
  }
  expect((await call(white, 'get_board', match)).data).toEqual(initial);
});

test('wait wakes on join and on the opponent move, timeout preserves the board', async ctx => {
  const { connect, nextWait, call } = await setup(ctx);
  const white = await connect();
  const black = await connect();
  const first = await call(white, 'create_match', { player_id: 'white' });
  const match = { match_id: first.data.match_id };
  const joining = nextWait();
  const waiting = call(white, 'wait_for_turn', match, first.token);
  await joining;
  const joined = await call(black, 'join_match', { ...match, player_id: 'black' });
  const ready = (await waiting).data;
  expect(ready).toMatchObject({ ...joined.data, timed_out: false });
  expect(ready.legal_moves).toHaveLength(20);
  expect((await call(white, 'wait_for_turn', match, first.token)).data).toEqual(ready);
  const timeout = await call(black, 'wait_for_turn', { ...match, timeout_ms: 15 }, joined.token);
  expect(timeout.data).toEqual({ ...joined.data, timed_out: true, legal_moves: [] });
  expect((await call(white, 'get_board', match)).data).toEqual(joined.data);

  const playing = nextWait();
  const turn = call(black, 'wait_for_turn', match, joined.token);
  await playing;
  const moved = await call(white, 'make_move', {
    ...match, move: 'e2e4', revision: 1, request_id: 'first',
  }, first.token);
  const awake = (await turn).data;
  expect(awake).toMatchObject({ ...moved.data, timed_out: false, turn: 'black' });
  expect(awake.legal_moves).toContain('e7e5');
});

test('resignation wakes the opponent and overrides the chess position on all board reads', async ctx => {
  const { start, call, nextWait } = await setup(ctx);
  const { white, black, match, w, b, initial } = await start();
  const started = nextWait();
  const waiting = call(black, 'wait_for_turn', match, b);
  await started;
  const args = { ...match, request_id: 'stop', revision: 1 };
  const finished = await call(white, 'resign', args, w);
  expect(finished.data).toEqual({
    ...initial, status: 'resigned', winner: 'black', reason: 'Resignation',
    revision: 2, phase: 'finished', turn: null,
  });
  expect((await waiting).data).toEqual({ ...finished.data, legal_moves: [], timed_out: false });
  expect(await call(white, 'resign', args, w)).toEqual(finished);
  expect(await call(black, 'get_board', match)).toEqual(finished);
  await call(black, 'make_move', { ...args, revision: 2, move: 'e7e5' }, b, 'WRONG_PHASE');
});

test('SDK cancellation completes the pending POST and disconnect closes an ordinary wait', async ctx => {
  const { start, connect, call, nextWait } = await setup(ctx);
  const { match, white, black, b, initial } = await start();
  const client = await connect(true);
  const controller = new AbortController();
  const started = nextWait();
  const cancelled = call(client, 'wait_for_turn', match, b, undefined, controller.signal);
  const first = await started;
  const rejected = expect(cancelled).rejects.toThrow();
  controller.abort();
  await rejected;
  expect(await first.closed).toBe(true);

  const pending = nextWait();
  const disconnected = call(black, 'wait_for_turn', match, b);
  const second = await pending;
  const closed = expect(disconnected).rejects.toThrow();
  await black.close();
  await closed;
  expect(await second.closed).toBe(false);
  expect((await call(white, 'get_board', match)).data).toEqual(initial);
});

test('local endpoint checks Host and Origin before parsing and keeps health unchanged', async ctx => {
  const { url } = await setup(ctx);
  const health = await fetch(new URL('/healthz', url));
  expect(health.status).toBe(200);
  expect(await health.json()).toEqual({ ok: true, service: 'nantang' });
  for (const method of ['GET', 'DELETE']) {
    const res = await fetch(url, { method });
    expect(res.status).toBe(405);
    expect(res.headers.get('allow')).toBe('POST');
    await res.body?.cancel();
  }
  const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
  for (const origin of ['null', 'https://invalid.example', url.origin + '/', 'http://127.0.0.1:1']) {
    const res = await fetch(url, { method: 'POST', headers: { ...headers, origin }, body: '{' });
    expect(res.status).toBe(403);
    expect(res.headers.has('access-control-allow-origin')).toBe(false);
    expect(await res.text()).not.toContain(origin);
  }
  const status = await new Promise<number | undefined>((resolve, reject) => {
    const req = request(url, { method: 'POST', headers: { ...headers, host: 'invalid.example' } }, res => {
      res.resume();
      resolve(res.statusCode);
    });
    req.on('error', reject);
    req.end('{}');
  });
  expect(status).toBe(403);
  const res = await fetch(url, {
    method: 'POST', headers: { ...headers, origin: url.origin },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
  });
  expect(res.status).toBe(200);
  expect(res.headers.get('content-type')).toContain('application/json');
  expect(res.headers.has('mcp-session-id')).toBe(false);
  expect(await res.json()).toEqual({ jsonrpc: '2.0', id: 1, result: {} });
  const malformed = await fetch(url, { method: 'POST', headers, body: '{"PRIVATE_MARKER":' });
  expect(malformed.status).toBe(400);
  expect(await malformed.text()).not.toContain('PRIVATE_MARKER');
});

test('HTTP join, move and resignation wake MCP waiters on the same match', async ctx => {
  const { connect, call, url, nextWait } = await setup(ctx, true);
  const client = await connect();
  const white = await call(client, 'create_match', { player_id: 'white' });
  const match = { match_id: white.data.match_id };
  async function post(action: string, body: object, token?: string) {
    const response = await fetch(new URL('/api/' + action, url), {
      method: 'POST', body: JSON.stringify({ ...match, ...body }),
      headers: { 'content-type': 'application/json', ...(token && { authorization: 'Bearer ' + token }) },
    });
    expect(response.status).toBe(200);
    return response.json();
  }
  async function wake(action: string, body: object, token?: string) {
    const started = nextWait();
    const wait = call(client, 'wait_for_turn', { ...match, timeout_ms: 2000 }, white.token);
    await started;
    const { seat_token, ...board } = await post(action, body, token);
    expect((await wait).data).toMatchObject({ ...board, timed_out: false });
    expect((await call(client, 'get_board', match)).data).toEqual(board);
    return seat_token;
  }
  const black = await wake('join', { player_id: 'black' });
  const play = async (move: string, revision: number) => {
    const result = await call(client, 'make_move', { ...match, move, revision, request_id: move }, white.token);
    expect(await post('board', {})).toEqual(result.data);
  };
  await play('e2e4', 1);
  await wake('move', { revision: 2, request_id: 'reply', move: 'e7e5' }, black);
  await play('g1f3', 3);
  await wake('resign', { revision: 4, request_id: 'done' }, black);
});
