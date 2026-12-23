import { expect, test, type TestContext } from 'vitest';
import { buildServer } from './app.ts';

async function setup({ onTestFinished }: TestContext) {
  const server = buildServer({ web: true });
  onTestFinished(() => server.close());
  const origin = await server.listen({ host: '127.0.0.1', port: 0 });
  const secrets = new Set<string>();
  async function post(path: string, body: object, token?: string, status = 200) {
    const response = await fetch(origin + '/api/' + path, {
      method: 'POST', body: JSON.stringify(body),
      headers: { origin, 'content-type': 'application/json', ...(token && { authorization: 'Bearer ' + token }) },
    });
    expect(response.status).toBe(status);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const { seat_token, ...data } = await response.json();
    if (status === 200 && ['create', 'join'].includes(path)) {
      expect(typeof seat_token === 'string' && seat_token.length > 32 && !secrets.has(seat_token)).toBe(true);
      secrets.add(seat_token);
    } else {
      expect(seat_token === undefined).toBe(true);
    }
    const visible = JSON.stringify(data) + JSON.stringify([...response.headers]);
    expect([...secrets].some(secret => visible.includes(secret))).toBe(false);
    expect(/token/i.test(visible)).toBe(false);
    if (status === 200 && path !== 'legal-moves') {
      expect(Object.keys(data).sort()).toEqual([
        'fen', 'history', 'match_id', 'phase', 'reason', 'revision', 'status', 'turn', 'winner',
      ]);
    }
    return { data, token: seat_token as string };
  }
  return { origin, post };
}

test('bot seats immediately, answers once and replays the original pair even after later turns', async ctx => {
  const { post } = await setup(ctx);
  const { data, token } = await post('create', { mode: 'bot', player_id: 'human' });
  const match = { match_id: data.match_id };
  expect(data).toMatchObject({ revision: 1, phase: 'active', turn: 'human', history: [] });
  expect((await post('join', { ...match, player_id: 'other' }, undefined, 409)).data.code).toBe('MATCH_FULL');
  expect((await post('legal-moves', match, token)).data.legal_moves).toHaveLength(20);
  const first = { ...match, revision: 1, request_id: 'one', move: 'e2e4' };
  const reply = (await post('move', first, token)).data;
  expect(reply).toMatchObject({ revision: 3, turn: 'human', history: ['e2e4', expect.any(String)] });
  expect((await post('move', first, token)).data).toEqual(reply);
  expect((await post('move', { ...first, move: 'd2d4' }, token, 409)).data.code).toBe('REQUEST_ID_CONFLICT');
  const [move] = (await post('legal-moves', match, token)).data.legal_moves;
  const second = await post('move', { ...match, revision: 3, request_id: 'two', move }, token);
  expect(second.data.revision).toBe(5);
  expect((await post('move', first, token)).data).toEqual(reply);
  expect((await post('board', match)).data).toEqual(second.data);
});

test('rejects malformed, illegal, stale and unauthorized commands without mutation or disclosure', async ctx => {
  const { post } = await setup(ctx);
  const { data, token } = await post('create', { mode: 'bot', player_id: 'w' });
  const foreign = await post('create', { mode: 'open', player_id: 'w' });
  const match = { match_id: data.match_id };
  const resign = { ...match, revision: 1, request_id: 'r' };
  const move = { ...resign, move: 'e2e4' };
  for (const seat of [undefined, foreign.token]) {
    for (const [path, body] of [['move', move], ['legal-moves', match], ['resign', resign]] as const) {
      expect((await post(path, body, seat, 401)).data).toEqual({ code: 'INVALID_SEAT' });
    }
  }
  for (const invalid of [{ seat_token: token }, { move: 'e4' }, { request_id: '' }, { revision: '1' }]) {
    expect((await post('move', { ...move, ...invalid }, token, 400)).data).toEqual({ code: 'INVALID_INPUT' });
  }
  expect((await post('move', { ...move, move: 'e2e5' }, token, 422)).data.code).toBe('ILLEGAL_MOVE');
  expect((await post('move', { ...move, revision: 0 }, token, 409)).data.code).toBe('STALE_REVISION');
  expect((await post('board', match)).data).toEqual(data);
  const end = (await post('resign', resign, token)).data;
  expect(end).toMatchObject({ revision: 2, phase: 'finished', status: 'resigned', winner: 'bot', history: [] });
  expect((await post('resign', resign, token)).data).toEqual(end);
  expect((await post('legal-moves', match, token)).data.legal_moves).toEqual([]);
});

test('open seats play independently without automatic replies', async ctx => {
  const { post } = await setup(ctx);
  const white = await post('create', { mode: 'open', player_id: 'w' });
  expect(white.data.phase).toBe('waiting');
  const match = { match_id: white.data.match_id };
  const black = await post('join', { ...match, player_id: 'b' });
  const play = { ...match, revision: 1, move: 'e2e4', request_id: 'one' };
  expect((await post('move', play, black.token, 409)).data.code).toBe('WRONG_TURN');
  expect((await post('move', play, white.token)).data).toMatchObject({ turn: 'b', history: ['e2e4'] });
  expect((await post('legal-moves', match, black.token)).data.legal_moves).toContain('e7e5');
});

test('only opt-in web accepts API requests and rejects foreign origins before parsing', async ctx => {
  for (const mcp of [true, false]) {
    const server = buildServer({ mcp });
    ctx.onTestFinished(() => server.close());
    expect((await server.inject({ method: 'POST', url: '/api/create' })).statusCode).toBe(404);
  }
  const { origin } = await setup(ctx);
  for (const path of ['/healthz', '/api/create', '/mcp', '/unknown']) {
    const res = await fetch(origin + path, { headers: { origin: origin + '1' } });
    expect(res.status).toBe(403);
    expect(res.headers.has('access-control-allow-origin')).toBe(false);
  }
  const bad = await fetch(origin + '/api/create', {
    method: 'POST', body: '{"secret":', headers: { 'content-type': 'application/json' },
  });
  expect(bad.status).toBe(400);
  expect(await bad.json()).toEqual({ code: 'INVALID_INPUT' });
  const malformed = await fetch(origin + '/api/%zzmarker');
  expect(malformed.status).toBe(400);
  expect(malformed.headers.get('cache-control')).toBe('no-store');
  expect(await malformed.text()).not.toContain('marker');
});
