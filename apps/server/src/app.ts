import Fastify from 'fastify';
import { registerApi } from './api.ts';
import { requireLoopback } from './local.ts';
import { Matches } from './matches.ts';
import { registerMcp } from './mcp.ts';

export function buildServer({ mcp = false, web = false }: { mcp?: boolean; web?: boolean } = {}) {
  const server = Fastify(web ? {
    frameworkErrors(_error, _request, reply) {
      reply.raw.writeHead(400, { 'Cache-Control': 'no-store', 'Content-Type': 'application/json' });
      reply.raw.end(JSON.stringify({ error: 'Invalid request' }));
    },
  } : {});
  server.get('/healthz', async () => ({ ok: true, service: 'nantang' }));
  if (!web && !mcp) return server;

  const matches = new Matches();
  if (web) {
    server.addHook('onRequest', requireLoopback);
    server.setErrorHandler((_, _request, reply) => reply.code(400).send({ error: 'Invalid request' }));
    server.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: 'Not found' }));
    server.register(registerApi, { matches, prefix: '/api' });
  }
  server.register(async local => {
    if (!web) local.addHook('onRequest', requireLoopback);
    await registerMcp(local, { matches });
  });
  return server;
}
