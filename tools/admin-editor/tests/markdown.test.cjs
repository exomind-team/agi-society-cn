const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../web/markdown.js');

test('fenced code with a filename consumes the opening line and preserves the following paragraph', () => {
  const blocks = M.render('```js title="demo.js"\nconst x = 1;\n```\n正文');
  assert.deepEqual(blocks.map(block => block.type), ['codeblock', 'paragraph']);
  assert.equal(blocks[0].value, 'const x = 1;');
});

test('headings, paragraphs, lists, quotes, code, hr', () => {
  const blocks = M.render('# 标题\n\n段落一\n\n- 甲\n- 乙\n\n> 引用\n\n```js\nconst x = 1;\n```\n\n---\n');
  assert.deepEqual(blocks.map(b => b.type), [
    'heading', 'paragraph', 'list', 'blockquote', 'codeblock', 'hr'
  ]);
  assert.equal(blocks[0].level, 1);
  assert.equal(blocks[2].items.length, 2);
  assert.equal(blocks[4].lang, 'js');
  assert.equal(blocks[4].value, 'const x = 1;');
});

test('inline strong, emphasis, code and safe links', () => {
  const [p] = M.render('**粗** 和 *斜* 和 `码` 和 [站](https://example.com)');
  assert.deepEqual(p.children.map(n => n.type), ['strong', 'text', 'emphasis', 'text', 'code', 'text', 'link']);
  assert.equal(p.children.at(-1).href, 'https://example.com');
});

test('unsafe link schemes stay literal text', () => {
  for (const bad of ['[x](javascript:alert(1))', '[x](data:text/html,x)', '[x](vbscript:msgbox)']) {
    const blocks = M.render(bad);
    assert.equal(blocks[0].type, 'paragraph');
    assert.equal(blocks[0].children.every(n => n.type === 'text'), true);
    assert.equal(blocks[0].children.map(n => n.value).join(''), bad);
  }
});

test('raw HTML and Vue templates remain literal text', () => {
  const [p] = M.render('<script>alert(1)</script> {{ 1 + 1 }}');
  assert.equal(p.children.every(n => n.type === 'text'), true);
  const text = p.children.map(n => n.value).join('');
  assert.equal(text, '<script>alert(1)</script> {{ 1 + 1 }}');
});

test('ordered vs unordered lists do not merge', () => {
  const blocks = M.render('- 甲\n1. 一\n2. 二\n');
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].orderedText, undefined);
  assert.equal(blocks[0].ordered, false);
  assert.equal(blocks[1].ordered, true);
});

test('no HTML string is produced anywhere', () => {
  const blocks = M.render('# <b>x</b>\n\n[a](javascript:x)\n');
  const serialized = JSON.stringify(blocks);
  assert.equal(serialized.includes('<b>'), true, 'raw HTML should be kept as literal text');
  assert.equal(blocks[0].children[0].type, 'text');
});

test('plainText flattens without markup', () => {
  const text = M.plainText(M.render('# 标题\n\n**粗** 文本\n'));
  assert.equal(text.includes('标题'), true);
  assert.equal(text.includes('粗'), true);
  assert.equal(text.includes('#'), false);
  assert.equal(text.includes('**'), false);
});
