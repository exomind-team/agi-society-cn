import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

test('standalone demo embeds each script intact', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'agi-demo-build-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  // Copy only what build-demo needs into a temp dir, then build there.
  const tool = path.resolve('.');
  for (const dir of ['web', 'scripts']) {
    await fs.cp(path.join(tool, dir), path.join(root, dir), { recursive: true });
  }
  await fs.writeFile(path.join(root, 'package.json'), '{"type":"module"}');
  const out = execFileSync(process.execPath, [path.join(root, 'scripts', 'build-demo.mjs')], { cwd: root, encoding: 'utf8' });
  assert.match(out, /Built standalone demo/);

  const html = await fs.readFile(path.join(root, 'admin-editor-demo.html'), 'utf8');
  const checkedIn = await fs.readFile(path.join(tool, 'admin-editor-demo.html'), 'utf8');
  assert.equal(html, checkedIn, 'checked-in demo must match a fresh build from web/');
  assert.match(html, /<body data-demo="true">/);
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  assert.equal(scripts.length, 3);
  for (const [index, code] of scripts.entries()) {
    assert.doesNotThrow(() => new Function(code), `script ${index} must parse`);
    assert.equal(code.includes('<!doctype'), false, `script ${index} must not contain inserted HTML`);
  }
  assert.equal(html.includes('<script src="'), false);
  assert.equal(/<link\b[^>]*rel="stylesheet"/i.test(html), false);
});
