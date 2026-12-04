import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ContentStore } from '../server/store.mjs';
import { createHandler } from '../server/http.mjs';

test('serves every file referenced by index.html', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'agi-static-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const store = new ContentStore(root);
  await store.initialize({ 'content/wiki/demo.md': '# demo\n' });
  const probe = http.createServer();
  await new Promise(resolve => probe.listen(0, '127.0.0.1', resolve));
  const port = probe.address().port;
  await new Promise(resolve => probe.close(resolve));
  const handler = createHandler(store, { origin: `http://127.0.0.1:${port}` });
  const server = http.createServer((req, res) => handler(req, res));
  await new Promise(resolve => server.listen(port, '127.0.0.1', resolve));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${port}`;

  const html = await (await fetch(base + '/')).text();
  const assets = [...html.matchAll(/<script src="([^"]+)">/g)].map(m => m[1])
    .concat([...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(m => m[1]));
  assert.ok(assets.length >= 3, `found assets: ${assets.join(', ')}`);
  for (const asset of assets) {
    const res = await fetch(`${base}/${asset}`);
    assert.equal(res.status, 200, `${asset} must be served`);
    assert.ok((await res.text()).length > 0);
  }
});
