import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {
  CallToolRequestSchema, CancelledNotificationSchema, ListToolsRequestSchema,
  SUPPORTED_PROTOCOL_VERSIONS,
} from '@modelcontextprotocol/sdk/types.js';
import type { FastifyError, FastifyInstance } from 'fastify';
import { z } from 'zod';
import { createTools } from './mcp-tools.ts';

// The SDK can include validation details in errors before a tool handler runs.
class LocalTransport extends StreamableHTTPServerTransport {
  override send(...[message, options]: Parameters<StreamableHTTPServerTransport['send']>) {
    if ('error' in message) {
      const error = { code: message.error.code, message: 'Invalid request' };
      return super.send({ jsonrpc: '2.0', id: message.id, error }, options);
    }
    return super.send(message, options);
  }
}

export async function registerMcp(server: FastifyInstance) {
  const tools = createTools();

  server.addHook('onRequest', async (request, reply) => {
    const { host, origin } = request.headers;
    const expected = `127.0.0.1:${request.socket.localPort}`;
    if (host !== expected || (origin !== undefined && origin !== `http://${expected}`)) {
      return reply.code(403).send({ error: 'Forbidden' });
    }
    if (request.method !== 'POST') {
      return reply.header('Allow', 'POST').code(405).send({ error: 'Method not allowed' });
    }
  });
  server.setErrorHandler<FastifyError>((error, _request, reply) => {
    reply.code(error.statusCode ?? 500).send({ error: 'Request failed' });
  });

  server.all('/mcp', async (request, reply) => {
    const version = request.headers['mcp-protocol-version'];
    if (Array.isArray(request.body) || request.body === undefined ||
        (version !== undefined && (typeof version !== 'string' || !SUPPORTED_PROTOCOL_VERSIONS.includes(version)))) {
      return reply.code(400).send({ error: 'Invalid request' });
    }

    const mcp = new Server({ name: 'nantang', version: '1.0.0' }, { capabilities: { tools: {} } });
    const transport = new LocalTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    // Request IDs alone collide across stateless SDK clients.
    const clientId = z.uuid().safeParse(request.headers['nantang-client-id']).data;
    const cancelKey = (id: string | number) => clientId && JSON.stringify([clientId, id]);
    mcp.setRequestHandler(ListToolsRequestSchema, () => ({ tools: tools.definitions }));
    mcp.setRequestHandler(CallToolRequestSchema, ({ params }, { signal, requestId }) =>
      tools.call(params, signal, cancelKey(requestId)));
    mcp.setNotificationHandler(CancelledNotificationSchema, ({ params }) => {
      if (params.requestId === undefined) return;
      const key = cancelKey(params.requestId);
      if (key) tools.cancel(key);
    });

    reply.hijack();
    const response = reply.raw;
    const close = () => { void mcp.close(); };
    response.once('close', close);
    try {
      await mcp.connect(transport);
      if (response.destroyed) return close();
      await transport.handleRequest(request.raw, response, request.body);
    } catch {
      if (!response.headersSent) response.writeHead(500);
      response.end();
    }
  });
}
