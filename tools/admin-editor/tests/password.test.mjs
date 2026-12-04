import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  apr1, verifyPassword, isApr1, parseHtpasswd, formatHtpasswd, checkPasswordPolicy
} from '../server/password.mjs';

test('apr1 matches openssl vectors', () => {
  assert.equal(apr1('Test1234!', 'abcdefgh'), '$apr1$abcdefgh$wElV.xFzm4qVSjJ9rqxq1/');
  assert.equal(apr1('Test1234!', 'A1b2C3d4'), '$apr1$A1b2C3d4$NtwH4U245zRAvkS5AjoPi/');
});

test('apr1 verifies and rejects wrong passwords', () => {
  const hash = apr1('correct horse battery staple', 'sAlTsAlT');
  assert.ok(isApr1(hash));
  assert.equal(verifyPassword('correct horse battery staple', hash), true);
  assert.equal(verifyPassword('wrong', hash), false);
  assert.equal(verifyPassword('x', 'not-a-hash'), false);
});

test('apr1 uses random salt and never returns the plaintext', () => {
  const a = apr1('same-password-123');
  const b = apr1('same-password-123');
  assert.notEqual(a, b);
  assert.equal(a.includes('same-password-123'), false);
  assert.equal(verifyPassword('same-password-123', a), true);
});

test('htpasswd parse/format round-trips one admin user', () => {
  const hash = apr1('tmp-password-1234', 'abcdefgh');
  const text = formatHtpasswd(new Map([['admin', hash]]));
  const parsed = parseHtpasswd(text);
  assert.equal(parsed.get('admin'), hash);
  assert.equal(parsed.size, 1);
});

test('password policy requires current password, confirmation and 12+ chars', () => {
  assert.match(checkPasswordPolicy('', 'a'.repeat(12), 'a'.repeat(12)), /当前密码/);
  assert.match(checkPasswordPolicy('old', 'short', 'short'), /至少 12/);
  assert.match(checkPasswordPolicy('old', 'a'.repeat(12), 'b'.repeat(12)), /不一致/);
  assert.equal(checkPasswordPolicy('old', 'a'.repeat(12), 'a'.repeat(12)), null);
  const same = 'a'.repeat(12);
  assert.match(checkPasswordPolicy(same, same, same), /相同/);
});
