import type { FastifyReply, FastifyRequest } from 'fastify';

export async function requireLoopback(request: FastifyRequest, reply: FastifyReply) {
  const { host, origin } = request.headers;
  const expected = `127.0.0.1:${request.socket.localPort}`;
  reply.header('Cache-Control', 'no-store');
  if (host !== expected || (origin !== undefined && origin !== `http://${expected}`)) {
    return reply.code(403).send({ error: 'Forbidden' });
  }
}
