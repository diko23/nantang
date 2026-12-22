import Fastify from 'fastify';

export function buildServer() {
  const server = Fastify();
  server.get('/healthz', async () => ({ ok: true, service: 'nantang' }));
  return server;
}
