// Controlled DOM tests: event/state logic only, not layout, focus, IME or browser evidence.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const Core = require('../web/core.js');
const Markdown = require('../web/markdown.js');

class Element {
  constructor(id = '') {
    this.id = id;
    this.value = '';
    this.textContent = '';
    this.children = [];
    this.dataset = {};
    this.listeners = {};
    this.attributes = {};
    this.hidden = false;
    this.disabled = false;
    this.open = false;
    this.returnValue = '';
    this.form = null;
    this.classList = {toggle() {}};
  }
  addEventListener(name, fn) { this.listeners[name] = fn; }
  querySelector(selector) { return selector === 'form' ? this.form : null; }
  setAttribute(name, value) { this.attributes[name] = value; }
  append(...children) { this.children.push(...children); }
  replaceChildren(...children) { this.children = children; }
  showModal() { this.open = true; }
  close(value = '') { this.returnValue = value; this.open = false; }
  click() { if (!this.disabled) return this.onclick?.(); }
}
function memoryStorage() {
  const map = new Map();
  return {
    getItem: key => map.has(key) ? map.get(key) : null,
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: key => map.delete(key)
  };
}
const settle = async () => {
  for (let n = 0; n < 5; n++) await new Promise(resolve => setImmediate(resolve));
};
async function host({readOnly = false, afterMutationReadFails = false, reviewWorkflow = false, demo = false,
  adapter = Core.createDemoAdapter(), timers = {setTimeout, clearTimeout}, storage = memoryStorage(),
  sharedStorage = memoryStorage(), pathname = '/'} = {}) {
  let failedRead = false, mutations = 0;
  const nodes = new Map();
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, new Element(id));
    return nodes.get(id);
  };
  const tabs = ['edit', 'changes', 'preview'].map(view => {
    const el = new Element();
    el.dataset.view = view;
    return el;
  });
  const document = {
    body: {dataset: {demo: String(demo)}},
    getElementById: node,
    createElement: tag => new Element(tag),
    createTextNode: text => Object.assign(new Element('#text'), {nodeType: 3, textContent: text}),
    querySelectorAll: selector => selector === '[data-view]' ? tabs : node('pages').children,
    addEventListener(name, fn) { this[name] = fn; }
  };
  const dialog = node('dialog');
  dialog.form = node('dialog-form');
  let dialogCloseEvents = 0;
  dialog.addEventListener('close', () => { dialogCloseEvents++; });
  const fetch = async (url, options) => {
    try {
      if (String(url).endsWith('/api/pages')) {
        return {ok: true, json: async () => ({...await adapter.list(), capabilities: {
          readOnly, reviewWorkflow: reviewWorkflow ? 'local-simulation' : false
        }})};
      }
      const {action, ...args} = JSON.parse(options.body);
      if (action === 'read' && failedRead) throw new Error('lost refresh');
      const data = await adapter.action(action, args);
      if (action === 'publish' || action === 'restore') {
        mutations++;
        failedRead = afterMutationReadFails;
      }
      return {ok: true, json: async () => data};
    } catch (e) {
      if (!e.status) throw e;
      return {ok: false, status: e.status, json: async () => ({error: {code: e.code, message: e.message}})};
    }
  };
  const context = {
    document, window: {addEventListener() {}}, EditorCore: Core, EditorMarkdown: Markdown,
    Blob, URL, ...timers, location: {pathname}, localStorage: sharedStorage, sessionStorage: storage, fetch
  };
  context.window.EditorMarkdown = Markdown;
  const downloads = [];
  context.URL = {createObjectURL: blob => (downloads.push(blob), 'blob:local-test'), revokeObjectURL() {}};
  // Ensure adapter closes over this injected transport, not Node's global fetch.
  context.EditorCore = {...Core, createHttpAdapter: () => Core.createHttpAdapter(fetch, { origin: 'http://127.0.0.1:0', pathname: '/' })};
  vm.runInNewContext(fs.readFileSync('web/app.js', 'utf8'), context);
  await settle();
  return {
    node, tabs, document, downloads, storage, get mutations() { return mutations; },
    get dialogCloseEvents() { return dialogCloseEvents; },
    async input(text) { node('editor').value = text; node('editor').listeners.input(); await settle(); },
    async confirm() {
      const event = {
        submitter: {value: 'confirm'},
        defaultPrevented: false,
        preventDefault() { this.defaultPrevented = true; }
      };
      node('dialog').form.listeners.submit(event);
      await settle();
      return event.defaultPrevented;
    }
  };
}

test('actual app readonly capability keeps text viewing but disables mutations', async () => {
  const h = await host({readOnly: true});
  assert.equal(h.node('editor').disabled, true);
  assert.equal(h.node('save').disabled, true);
  assert.equal(h.node('publish').disabled, true);
  assert.match(h.node('state').textContent, /只读/);
  h.document.keydown({ctrlKey: true, key: 's', preventDefault() {}});
  h.node('publish').onclick();
  assert.equal(h.node('dialog').open, false);
  assert.equal(h.mutations, 0);
});

test('conflict retains the losing input until an explicit reload actually shows the winning draft', async () => {
  const adapter = Core.createDemoAdapter();
  const first = await host({adapter});
  const second = await host({adapter});
  await first.input('另一窗口的新稿');
  await first.node('save').click();
  await second.input('仍需保留的输入');
  await second.node('save').click();
  assert.equal(second.node('conflict').hidden, false);
  assert.equal(second.node('editor').value, '仍需保留的输入');
  assert.equal(second.node('save').disabled, true);
  second.node('reload').click();
  assert.equal(second.node('editor').value, '仍需保留的输入');
  await second.confirm();
  assert.equal(second.node('editor').value, '另一窗口的新稿');
  assert.equal(second.node('conflict').hidden, true);
  assert.equal(second.node('save').disabled, true);
});

test('conflict followed by abandoning a page cannot restore the rejected local draft', async () => {
  const adapter = Core.createDemoAdapter();
  const winner = await host({adapter});
  const loser = await host({adapter});
  await winner.input('另一窗口的新稿');
  await winner.node('save').click();
  await loser.input('冲突窗口的旧稿');
  await loser.node('save').click();
  assert.equal(loser.node('conflict').hidden, false);
  loser.node('pages').children[1].click();
  await loser.confirm();
  loser.node('pages').children[0].click();
  await loser.confirm();
  assert.equal(loser.node('editor').value, '另一窗口的新稿');
  assert.notEqual(loser.node('editor').value, '冲突窗口的旧稿');
});

test('static demo never touches browser storage; abandoning a page actually discards its edits', async () => {
  const accesses = [];
  const forbidden = new Proxy({}, {get(_, prop) { accesses.push(prop); throw Error('unexpected storage'); }});
  const h = await host({demo: true, storage: forbidden, sharedStorage: forbidden});
  const original = h.node('editor').value;
  await h.input('演示中的一次性输入');
  h.node('pages').children[1].click();
  await h.confirm();
  h.node('pages').children[0].click();
  await settle();
  assert.equal(h.node('editor').value, original);
  await h.input('一次性草稿');
  await h.node('save').click();
  assert.deepEqual(accesses, []);
});

test('server mode: switching after explicit discard cannot resurrect unsaved input', async () => {
  const h = await host();
  const original = h.node('editor').value;
  await h.input('放弃本次修改');
  h.node('pages').children[1].click();
  await h.confirm();
  h.node('pages').children[0].click();
  await settle();
  assert.equal(h.node('editor').value, original);
  assert.equal(h.node('save').disabled, true);
});

test('reloading after conflict keeps the losing copy blocked and downloadable until server reload', async () => {
  const adapter = Core.createDemoAdapter();
  const storage = memoryStorage();
  const winner = await host({adapter});
  const loser = await host({adapter, storage});
  await winner.input('另一窗口的新稿');
  await winner.node('save').click();
  await loser.input('刷新后仍需保留的冲突稿');
  await loser.node('save').click();
  const otherTab = await host({adapter});
  await otherTab.input('独立标签页继续录入');
  await otherTab.node('save').click();
  const reopened = await host({adapter, storage});
  assert.equal(reopened.node('editor').value, '独立标签页继续录入');
  assert.equal(reopened.node('editor').readOnly, true);
  assert.match(reopened.node('state').textContent, /版本发生冲突/);
  assert.equal(reopened.node('conflict').hidden, false);
  assert.equal(reopened.node('save').disabled, true);
  assert.equal(reopened.node('publish').disabled, true);
  reopened.node('download-local').click();
  assert.equal(await reopened.downloads[0].text(), '刷新后仍需保留的冲突稿');
  reopened.node('reload').click();
  await reopened.confirm();
  assert.equal(reopened.node('editor').value, '独立标签页继续录入');
  assert.equal(reopened.node('editor').readOnly, false);
  assert.equal(reopened.node('conflict').hidden, true);
  const again = await host({adapter, storage});
  assert.equal(again.node('conflict').hidden, true);
});

test('unsent edits are isolated by editor path and never rebased automatically on a newer draft', async () => {
  const adapter = Core.createDemoAdapter();
  const storage = memoryStorage();
  const tab = await host({adapter, storage, pathname:'/plain/'});
  await tab.input('来不及保存的文字');
  const other = await host({adapter, storage, pathname:'/review/'});
  assert.notEqual(other.node('editor').value, '来不及保存的文字');
  const reopened = await host({adapter, storage, pathname:'/plain/index.html'});
  assert.equal(reopened.node('editor').value, '来不及保存的文字');
  await other.input('另一位作者的修订');
  await other.node('save').click();
  const later = await host({adapter, storage, pathname:'/plain/'});
  assert.equal(later.node('editor').value, '另一位作者的修订');
  assert.equal(later.node('save').disabled, true);
  later.node('download-local').click();
  assert.equal(await later.downloads[0].text(), '来不及保存的文字');
  await tab.node('save').click(); // cancel the simulated tab's pending timer
});

test('autosave keeps later edits queued until the first write finishes', async () => {
  const base = Core.createDemoAdapter();
  let release;
  let started = false;
  const adapter = {
    list: base.list,
    async action(action, args) {
      if (action === 'saveDraft' && !started) {
        started = true;
        await new Promise(resolve => { release = resolve; });
      }
      return base.action(action, args);
    }
  };
  const timers = [];
  const h = await host({adapter, timers: {
    setTimeout(fn) { timers.push(fn); return fn; },
    clearTimeout(fn) { const index = timers.indexOf(fn); if (index >= 0) timers.splice(index, 1); }
  }});
  await h.input('第一版');
  const firstSave = timers.shift()();
  await settle();
  assert.equal(h.node('autosave-state').textContent, '正在自动保存…');
  await h.input('第二版');
  assert.equal(h.node('save').disabled, true);
  assert.equal(h.node('pages').children[1].disabled, true);
  assert.equal(h.node('history').disabled, true);
  release();
  await firstSave;
  await settle();
  assert.equal(h.node('autosave-state').textContent, '自动保存待写入…');
  const secondSave = timers.shift()();
  await secondSave;
  const latest = await base.action('read', {id: 'wiki/about.md'});
  assert.equal(latest.draft.content, '第二版');
  assert.equal(h.node('conflict').hidden, true);
});

test('confirm submit commits even when the host emits no dialog close event', async () => {
  const h = await host();
  await h.input('管理员修改后的正文。');
  await h.node('save').click();
  assert.equal(h.node('publish').disabled, false);
  h.node('publish').click();
  assert.equal(await h.confirm(), true);
  assert.equal(h.dialogCloseEvents, 0);
  assert.equal(h.mutations, 1);
  assert.match(h.node('state').textContent, /草稿与正式内容相同/);
  assert.match(h.node('notice').textContent, /本机内容版本已保存.*网站尚未更新.*未对外同步/);
  assert.equal(h.node('publish').disabled, true);
});

test('review message box is visible while editing', async () => {
  const h = await host({reviewWorkflow: true});
  assert.equal(h.node('review-message-box').hidden, false);
});

for (const reviewStatus of ['in-review', 'approved']) {
  test(`${reviewStatus} draft pauses autosave and requires confirmation for another revision`, async () => {
    const base = Core.createDemoAdapter();
    const id = 'wiki/about.md';
    const draft = await base.action('saveDraft', {id, content:'受审修订', baseRevision:'1', expectedDraftRevision:null});
    const timers = new Set();
    const h = await host({reviewWorkflow:true, timers:{
      setTimeout(fn) { timers.add(fn); return fn; }, clearTimeout(fn) { timers.delete(fn); }
    }, adapter:{list:base.list, async action(action, args) {
      const result = await base.action(action, args);
      if (action === 'read') Object.assign(result.draft, {reviewStatus, reviewRevision:draft.draftRevision});
      return result;
    }}});
    await h.input('修订后的文字');
    assert.equal(timers.size, 0);
    assert.equal(h.node('review-submit').disabled, true);
    await h.node('save').click();
    assert.match(h.node('dialog-title').textContent, /审核失效/);
    assert.equal((await base.action('read', {id})).draft.draftRevision, draft.draftRevision);
    await h.confirm();
    assert.equal((await base.action('read', {id})).draft.content, '修订后的文字');
    assert.equal(h.node('publish').disabled, true);
  });
}

test('closing help reschedules an autosave that expired while the dialog was open', async () => {
  const timers = new Set();
  const adapter = Core.createDemoAdapter();
  const h = await host({adapter, timers:{
    setTimeout(fn) { timers.add(fn); return fn; }, clearTimeout(fn) { timers.delete(fn); }
  }});
  const fire = async () => {
    const [next] = timers;
    timers.delete(next);
    next();
    await settle();
  };
  await h.input('帮助关闭后保存');
  h.node('help').click();
  await fire();
  assert.equal((await adapter.action('read', {id:'wiki/about.md'})).draft, null);
  h.node('dialog').close();
  h.node('dialog').listeners.close();
  await fire();
  assert.equal((await adapter.action('read', {id:'wiki/about.md'})).draft.content, '帮助关闭后保存');
});

test('editor help contains the teacher and mentor title rule', async () => {  const h = await host();
  await h.node('help').click();
  const help = h.node('dialog-body').children.map(child => child.textContent).join(' ');
  assert.match(help, /不得用面向学生\/下级的称谓称呼教师、导师/);
  assert.match(help, /已毕业且具有导师头衔者，不写“博士”头衔/);
});

test('actual app preserves successful receipt on failed refresh and blocks duplicate commit', async () => {
  const h = await host({afterMutationReadFails: true});
  await h.input('管理员修改后的正文。');
  await h.node('save').click();
  h.node('publish').click();
  await h.confirm();
  assert.equal(h.mutations, 1);
  assert.match(h.node('notice').textContent, /本机内容版本已保存/);
  assert.match(h.node('notice').textContent, /版本凭据：2/);
  assert.equal(h.node('conflict').hidden, false);
  assert.equal(h.node('save').disabled, true);
  assert.equal(h.node('publish').disabled, true);
  await h.node('publish').click();
  assert.equal(h.mutations, 1);
});

test('actual app composition click save is ignored, normal save works afterwards', async () => {
  const h = await host();
  await h.input('正在输入');
  h.node('editor').listeners.compositionstart();
  await h.node('save').click();
  assert.match(h.node('state').textContent, /未保存/);
  h.node('editor').listeners.compositionend();
  await h.node('save').click();
  assert.match(h.node('state').textContent, /草稿已保存/);
});

test('actual app preview treats potentially executable strings as literal text', async () => {
  const h = await host();
  const text = '<img src=x onerror=alert(1)>{{danger}}';
  await h.input(text);
  h.tabs[2].click();
  const preview = h.node('preview');
  // Markdown renders one paragraph, but raw HTML/Vue remains text nodes only.
  assert.equal(preview.children.length, 1);
  const paragraph = preview.children[0];
  assert.equal(paragraph.children.every(child => child.nodeType === 3 || !child.tagName), true);
  const rendered = paragraph.children.map(child => child.textContent).join('');
  assert.equal(rendered, text);
  assert.equal(paragraph.children.some(child => child.tagName === 'img'), false);
});

async function reopenedDraft({reviewStatus, matching = false, timers} = {}) {
  const adapter = Core.createDemoAdapter();
  const id = 'wiki/about.md';
  const draft = await adapter.action('saveDraft', {id, content: '候选正文。', baseRevision: '1', expectedDraftRevision: null});
  await adapter.action('publish', {id, expectedRevision: '1', expectedDraftRevision: draft.draftRevision});
  if (!matching) await adapter.action('restore', {id, targetRevision: '1', expectedRevision: '2'});
  const calls = [];
  const h = await host({reviewWorkflow: Boolean(reviewStatus), timers, adapter: {
    list: adapter.list,
    async action(action, args) {
      calls.push(action);
      const result = await adapter.action(action, args);
      if (action === 'read' && reviewStatus && result.draft.draftRevision === draft.draftRevision) {
        Object.assign(result.draft, {reviewStatus, reviewRevision: draft.draftRevision,
          reviewEvents: [{action: 'submitted', draftRevision: draft.draftRevision}]});
      }
      return result;
    }
  }});
  return {h, calls, read: () => adapter.action('read', {id})};
}

for (const reviewStatus of [undefined, 'approved', 'in-review', 'returned']) {
  test(`reopening a restored draft blocks all stale actions: ${reviewStatus ?? 'plain'}`, async () => {
    const {h, calls} = await reopenedDraft({reviewStatus});
    assert.match(h.node('state').textContent, /旧正式版本.*查看变化/);
    assert.equal(h.node('publish').disabled, true);
    assert.equal(h.node('save').disabled, false);
    assert.equal(h.node('editor').value, '候选正文。');
    h.node('publish').onclick();
    assert.equal(h.node('dialog').open, false);
    if (reviewStatus) {
      assert.match(h.node('review-status').textContent, /旧正式版本.*保存新修订.*重新提交审核/);
      assert.doesNotMatch(h.node('review-status').textContent, /可确认/);
      assert.equal(h.node('review-events').children.length, 1);
      assert.equal(h.node('review-submit').disabled, true);
      h.node('review-submit').onclick();
      h.node('review-role').value = 'reviewer';
      h.node('review-role').listeners.change();
      for (const id of ['review-approve', 'review-return']) {
        assert.equal(h.node(id).hidden, true);
        h.node(id).onclick();
      }
      h.document.keydown({ctrlKey: true, key: 's', preventDefault() {}});
      assert.equal(h.node('dialog').open, false);
    }
    await settle();
    assert.deepEqual(calls, ['read']);
  });
}

test('a retained matching approval is neither stale work nor a new publication receipt', async () => {
  const {h} = await reopenedDraft({reviewStatus: 'approved', matching: true});
  assert.match(h.node('review-status').textContent, /相同/);
  assert.doesNotMatch(h.node('review-status').textContent, /已写入|旧正式版本|可确认/);
  assert.equal(h.node('save').disabled, true);
  assert.equal(h.node('publish').disabled, true);
  h.document.keydown({ctrlKey: true, key: 's', preventDefault() {}});
  assert.equal(h.node('dialog').open, false);
});

test('stale draft pauses autosave until an explicit rebase save', async () => {
  const timers = new Set();
  const {h, read} = await reopenedDraft({timers: {
    setTimeout(fn) { timers.add(fn); return fn; }, clearTimeout(fn) { timers.delete(fn); }
  }});
  await h.input('候选正文，已补充来源。');
  assert.match(h.node('autosave-state').textContent, /不会自动覆盖/);
  assert.equal(timers.size, 0);
  assert.equal((await read()).draft.content, '候选正文。');
  await h.node('save').click();
  assert.equal(h.node('dialog').open, true);
  await h.confirm();
  const rebased = await read();
  assert.equal(rebased.draft.content, '候选正文，已补充来源。');
  assert.equal(rebased.draft.stale, false);
  assert.equal(h.node('publish').disabled, false);
});
