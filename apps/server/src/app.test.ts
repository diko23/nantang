import { expect, test } from 'vitest';
import { buildServer } from './app.ts';

test('GET /healthz returns the Nantang service status', async ({ onTestFinished }) => {
  const server = buildServer();
  onTestFinished(() => server.close());

  const response = await server.inject({ method: 'GET', url: '/healthz' });
  expect(response.statusCode).toBe(200);
  expect(response.json()).toEqual({ ok: true, service: 'nantang' });
});

test('default server has no MCP endpoint', async ({ onTestFinished }) => {
  const server = buildServer();
  onTestFinished(() => server.close());
  for (const method of ['GET', 'POST', 'DELETE'] as const) {
    const response = await server.inject({ method, url: '/mcp' });
    expect(response.statusCode).toBe(404);
  }
});
