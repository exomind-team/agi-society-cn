import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createAccountHandler } from '../server/account-server.mjs';
import { apr1, verifyPassword, parseHtpasswd, formatHtpasswd } from '../server/password.mjs';

function fakeReq({ method = 'POST', url = '/api/password', headers = {}, body = '', ip = '127.0.0.1' }) {
  const req = {
    method, url, headers, socket: { remoteAddress: ip },
    async *[Symbol.asyncIterator]() {
      if (body) yield Buffer.from(body);
    }
  };
  return req;
}

function fakeRes() {
  const res = {
    statusCode: 0, headers: {}, body: '',
    writeHead(status, headers) { this.statusCode = status; Object.assign(this.headers, headers); },
    end(value) { this.body = String(value ?? ''); },
    json() { return JSON.parse(this.body); }
  };
  return res;
}

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'agi-account-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const htpasswd = path.join(root, '.htpasswd');
  await fs.writeFile(htpasswd, formatHtpasswd(new Map([['admin', apr1('OldPassword123!', 'abcdefgh')]])), { mode: 0o644 });
  return { root, htpasswd, handler: createAccountHandler({ htpasswdPath: htpasswd }) };
}

const auth = password => 'Basic ' + Buffer.from(`admin:${password}`).toString('base64');

test('rejects missing auth and wrong current password', async t => {
  const { handler, htpasswd } = await fixture(t);
  const before = await fs.readFile(htpasswd, 'utf8');

  let res = fakeRes();
  await handler(fakeReq({ headers: { 'content-type': 'application/json' }, body: JSON.stringify({ newPassword: 'NewPassword123!', confirmPassword: 'NewPassword123!' }) }), res);
  assert.equal(res.statusCode, 401);

  res = fakeRes();
  await handler(fakeReq({
    headers: { 'content-type': 'application/json', authorization: auth('WrongPassword1!') },
    body: JSON.stringify({ newPassword: 'NewPassword123!', confirmPassword: 'NewPassword123!' })
  }), res);
  assert.equal(res.statusCode, 401);
  assert.equal(res.json().error.code, 'BAD_CURRENT_PASSWORD');
  assert.equal(await fs.readFile(htpasswd, 'utf8'), before);
});

test('changes password atomically and old password stops working', async t => {
  const { handler, htpasswd } = await fixture(t);
  let changed = 0;
  const h = createAccountHandler({ htpasswdPath: htpasswd, onChanged: () => { changed++; } });

  const res = fakeRes();
  await h(fakeReq({
    headers: { 'content-type': 'application/json', authorization: auth('OldPassword123!') },
    body: JSON.stringify({ newPassword: 'NewPassword456!', confirmPassword: 'NewPassword456!' })
  }), res);
  assert.equal(res.statusCode, 200);
  assert.equal(changed, 1);

  const users = parseHtpasswd(await fs.readFile(htpasswd, 'utf8'));
  assert.equal(verifyPassword('OldPassword123!', users.get('admin')), false);
  assert.equal(verifyPassword('NewPassword456!', users.get('admin')), true);
  assert.equal((await fs.readFile(htpasswd, 'utf8')).includes('NewPassword456!'), false);
});

test('enforces policy and JSON/content-type checks', async t => {
  const { handler, htpasswd } = await fixture(t);
  const headers = { 'content-type': 'application/json', authorization: auth('OldPassword123!') };

  let res = fakeRes();
  await handler(fakeReq({ headers: { authorization: auth('OldPassword123!') }, body: '{}' }), res);
  assert.equal(res.statusCode, 415);

  res = fakeRes();
  await handler(fakeReq({ headers, body: JSON.stringify({ newPassword: 'short', confirmPassword: 'short' }) }), res);
  assert.equal(res.statusCode, 400);
  assert.equal(res.json().error.code, 'PASSWORD_POLICY');

  res = fakeRes();
  await handler(fakeReq({ headers, body: JSON.stringify({ newPassword: 'LongEnough123!', confirmPassword: 'Different123!' }) }), res);
  assert.equal(res.statusCode, 400);

  assert.equal(verifyPassword('OldPassword123!', parseHtpasswd(await fs.readFile(htpasswd, 'utf8')).get('admin')), true);
});

test('serves the account page and blocks traversal', async t => {
  const { handler } = await fixture(t);
  let res = fakeRes();
  await handler(fakeReq({ method: 'GET', url: '/account.html' }), res);
  assert.equal(res.statusCode, 200);
  assert.match(res.body, /修改管理员密码/);
  assert.match(res.body, /<form id="account-form" method="post" action="api\/password"/);
  assert.doesNotMatch(res.body, /action="javascript:/);
  // CSP is script-src 'self': the page must not rely on inline scripts.
  assert.doesNotMatch(res.body, /<script>(?![\s\S]*src=)/);
  assert.match(res.body, /<script src="account\.js"><\/script>/);

  res = fakeRes();
  await handler(fakeReq({ method: 'GET', url: '/account.js' }), res);
  assert.equal(res.statusCode, 200);
  assert.match(res.headers["Content-Type"], /javascript/);
  assert.match(res.body, /preventDefault/);

  res = fakeRes();
  await handler(fakeReq({ method: 'GET', url: '/../package.json' }), res);
  assert.equal(res.statusCode, 404);
});

test('rate-limits ingress per address', async t => {
  const { htpasswd } = await fixture(t);
  let now = 1000;
  const handler = createAccountHandler({ htpasswdPath: htpasswd, now: () => now });
  let last;
  for (let i = 0; i < 31; i++) {
    last = fakeRes();
    await handler(fakeReq({ method: 'GET', url: '/', ip: '10.0.0.9' }), last);
  }
  assert.equal(last.statusCode, 429);
});
