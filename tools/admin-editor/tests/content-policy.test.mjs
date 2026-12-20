import test from 'node:test';
import assert from 'node:assert/strict';
import { validateEditableMarkdown, isAllowedLinkTarget } from '../server/content-policy.mjs';
import markdown from '../web/markdown.js';

test('preview and storage reject control characters inside an executable scheme', () => {
  for (const target of ['java\nscript:void', 'Jav\taScript:void', 'Da\r\nta:text/plain,x', 'vb\rscript:void']) {
    const input = `[说明](${target})`;
    assert.match(validateEditableMarkdown(input), /协议/);
    assert.equal(isAllowedLinkTarget(target), false);
    assert.equal(markdown.isSafeHref(target), false);
    assert.equal(markdown.render(input)[0].children[0].type, 'text');
  }
  assert.equal(markdown.render('[资料](https://example.org/wiki)')[0].children[0].type, 'link');
});

test('body horizontal rule is allowed', () => {
  assert.equal(validateEditableMarkdown('# 标题\n\n第一行\n---\n第三行\n'), null);
  assert.equal(validateEditableMarkdown('正文\n\n---\n\n结尾\n'), null);
});

test('document leading frontmatter is rejected', () => {
  assert.match(validateEditableMarkdown('---\ntitle: x\n---\n正文\n'), /frontmatter/);
});

test('raw HTML, Vue interpolation and module syntax are rejected', () => {
  assert.match(validateEditableMarkdown('<script>alert(1)</script>'), /HTML/);
  assert.match(validateEditableMarkdown('<div class="x">y</div>'), /HTML/);
  assert.match(validateEditableMarkdown('{{ 1 + 1 }}'), /Vue/);
  assert.match(validateEditableMarkdown('import x from "y"'), /模块/);
});

test('executable link schemes are rejected, normal schemes allowed', () => {
  assert.match(validateEditableMarkdown('[x](javascript:alert(1))'), /协议/);
  assert.match(validateEditableMarkdown('[x](data:text/html;base64,AA)'), /协议/);
  assert.equal(validateEditableMarkdown('[x](https://example.com)'), null);
  assert.ok(isAllowedLinkTarget('https://example.com'));
  assert.ok(isAllowedLinkTarget('/wiki/'));
  assert.ok(isAllowedLinkTarget('#section'));
  assert.ok(isAllowedLinkTarget('mailto:a@b.c'));
  assert.equal(isAllowedLinkTarget('javascript:alert(1)'), false);
  assert.equal(isAllowedLinkTarget('data:text/html,x'), false);
});

test('basic markdown syntax is accepted', () => {
  const sample = [
    '# 标题',
    '',
    '普通段落，包含 **强调**、*斜体*、`行内代码`。',
    '',
    '- 列表一',
    '- 列表二',
    '',
    '> 引用',
    '',
    '```js',
    'const x = 1;',
    '```',
    '',
    '[链接](https://example.com)',
    ''
  ].join('\n');
  assert.equal(validateEditableMarkdown(sample), null);
});

test('empty and control-character content rejected', () => {
  assert.ok(validateEditableMarkdown('   '));
  assert.ok(validateEditableMarkdown('a\u0000b'));
});
