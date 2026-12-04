const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../web/core.js');

test('identical text has no hunks', () => {
  assert.deepEqual(C.lineDiff('# a\n\nb\n', '# a\n\nb\n'), []);
  assert.deepEqual(C.changedLines('x', 'x'), []);
});

test('inserting two lines yields a git-style hunk with context', () => {
  const before = '# 标题\n\n第一段\n\n最后一段\n';
  const after = '# 标题\n\n第一段\n\n新增一\n新增二\n\n最后一段\n';
  const hunks = C.lineDiff(before, after);
  assert.equal(hunks.length, 1);
  const hunk = hunks[0];
  assert.match(hunk.header, /^@@ -\d+,\d+ \+\d+,\d+ @@$/);
  assert.deepEqual(C.diffStats(hunks), {added: 3, removed: 0});
  const added = hunk.rows.filter(row => row.kind === 'added').map(row => row.text);
  assert.deepEqual(added, ['新增一', '新增二', '']);
});

test('a horizontal rule line is a real addition, not rejected by diff', () => {
  const hunks = C.lineDiff('a\nb\n', 'a\n---\nb\n');
  assert.deepEqual(C.diffStats(hunks), {added: 1, removed: 0});
  assert.equal(hunks[0].rows.find(row => row.kind === 'added').text, '---');
});

test('separate edits produce separate hunks', () => {
  const before = Array.from({length: 30}, (_, i) => `line ${i}`).join('\n');
  const lines = before.split('\n');
  lines[2] = 'line 2 changed';
  lines[27] = 'line 27 changed';
  const hunks = C.lineDiff(before, lines.join('\n'));
  assert.equal(hunks.length, 2);
  assert.match(hunks[0].header, /^@@ -1,[67] /);
  assert.match(hunks[1].header, /^@@ -2[45],\d+ /);
});

test('large pages stay fast enough for the UI', () => {
  const before = Array.from({length: 4000}, (_, i) => `row ${i}`).join('\n');
  const after = before.replace('row 2000', 'row 2000 changed');
  const started = Date.now();
  const hunks = C.lineDiff(before, after);
  assert.equal(hunks.length, 1);
  assert.ok(Date.now() - started < 2000);
});

test('dangerous text is never escaped or rendered', () => {
  const hunks = C.lineDiff('a\n', 'a\n<script>x</script>\n');
  assert.equal(hunks[0].rows.find(row => row.kind === 'added').text, '<script>x</script>');
});
