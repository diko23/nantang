import { readFile, readdir } from 'node:fs/promises';
import { buildServer } from './app.ts';

const server = buildServer({ web: true });
const dist = new URL('../../web/dist/', import.meta.url);
for (const [path, file, type] of [
  ['/', 'index.html', 'text/html; charset=utf-8'],
  ['/knight.svg', 'knight.svg', 'image/svg+xml'],
  ['/plus-jakarta-sans-license.txt', 'plus-jakarta-sans-license.txt', 'text/plain; charset=utf-8'],
]) {
  const contents = await readFile(new URL(file, dist));
  server.get(path, async (_request, reply) => reply.type(type).send(contents));
}

const types = new Map([
  ['css', 'text/css'], ['js', 'text/javascript'], ['woff2', 'font/woff2'],
]);
for (const file of await readdir(new URL('assets/', dist), { withFileTypes: true })) {
  const name = /^index-[\w-]+\.(js|css)$|^plus-jakarta-sans-[\w-]+\.(woff2)$/.exec(file.name);
  if (!name || !file.isFile()) continue;
  const type = types.get(name[1] ?? name[2])!;
  const contents = await readFile(new URL(`assets/${file.name}`, dist));
  server.get(`/assets/${file.name}`, async (_request, reply) => reply.type(type).send(contents));
}
await server.listen({ host: '127.0.0.1', port: 38732 });
