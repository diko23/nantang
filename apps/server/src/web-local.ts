import { readFile, readdir } from 'node:fs/promises';
import { webAssetType } from './web-assets.ts';
import { buildServer } from './app.ts';

const server = buildServer({ web: true });
const dist = new URL('../../web/dist/', import.meta.url);
for (const [path, file, type] of [
  ['/', 'index.html', 'text/html; charset=utf-8'],
  ['/fredoka.txt', 'fredoka.txt', 'text/plain; charset=utf-8'],
  ['/ibmplexmono.txt', 'ibmplexmono.txt', 'text/plain; charset=utf-8'],
  ['/knight.svg', 'knight.svg', 'image/svg+xml'],
  ['/plus-jakarta-sans-license.txt', 'plus-jakarta-sans-license.txt', 'text/plain; charset=utf-8'],
]) {
  const contents = await readFile(new URL(file, dist));
  server.get(path, async (_request, reply) => reply.type(type).send(contents));
}

for (const file of await readdir(new URL('assets/', dist), { withFileTypes: true })) {
  const type = webAssetType(file.name);
  if (!type || !file.isFile()) continue;
  const contents = await readFile(new URL(`assets/${file.name}`, dist));
  server.get(`/assets/${file.name}`, async (_request, reply) => reply.type(type).send(contents));
}
await server.listen({ host: '127.0.0.1', port: 38732 });
