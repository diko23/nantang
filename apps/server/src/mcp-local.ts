import { buildServer } from './app.ts';

const server = buildServer({ mcp: true });
await server.listen({ host: '127.0.0.1', port: 38731 });
