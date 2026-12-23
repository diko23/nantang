import Fastify from 'fastify';
import { registerMcp } from './mcp.ts';

export function buildServer({ mcp = false }: { mcp?: boolean } = {}) {
  const server = Fastify();
  server.get('/healthz', async () => ({ ok: true, service: 'nantang' }));
  if (mcp) server.register(registerMcp);
  return server;
}
