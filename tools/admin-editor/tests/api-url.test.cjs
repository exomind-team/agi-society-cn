const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../web/core.js');

const loc = (pathname, origin = 'https://agi-society.cn') => ({ origin, pathname });

test('apiUrl never inherits credentials from the page URL', () => {
  // Page opened as https://user:pass@host/admin-editor/ still has origin without credentials.
  assert.equal(C.apiUrl('api/pages', loc('/admin-editor/')), 'https://agi-society.cn/admin-editor/api/pages');
  assert.equal(C.apiUrl('/api/action', loc('/admin-editor/')), 'https://agi-society.cn/admin-editor/api/action');
  assert.equal(C.apiUrl('api/pages', loc('/admin-editor')), 'https://agi-society.cn/api/pages');
  assert.equal(C.apiUrl('api/pages', loc('/')), 'https://agi-society.cn/api/pages');
  assert.equal(C.apiUrl('api/pages', {origin: 'null', pathname: '/admin-editor/'}), 'api/pages');
});

test('http adapter calls absolute API URLs', async () => {
  const calls = [];
  const fetcher = async (url, options) => { calls.push({ url, options }); return { ok: true, json: async () => ({}) }; };
  const adapter = C.createHttpAdapter(fetcher, loc('/admin-editor/'));
  await adapter.action('read', { id: 'x' });
  assert.equal(calls[0].url, 'https://agi-society.cn/admin-editor/api/action');
  assert.equal(calls[0].options.headers['Content-Type'], 'application/json');
});
