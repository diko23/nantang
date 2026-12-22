import { buildServer } from './app.ts';

const server = buildServer();
await server.listen({
  host: '0.0.0.0',
  port: Number(process.env.PORT ?? 3000),
});
