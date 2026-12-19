(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EditorCore = api;
})(globalThis, function () {
  'use strict';
  const clone = x => JSON.parse(JSON.stringify(x));

  // Longest-common-subsequence line diff with context hunks, similar to Git.
  // Returns an array of hunks: {oldStart, newStart, rows:[{kind,line,text}]}.
  function lineDiff(before, after, context = 3) {
    const a = String(before ?? '').split('\n');
    const b = String(after ?? '').split('\n');
    const n = a.length, m = b.length;

    // Trim common prefix/suffix to keep the DP table small for large pages.
    let prefix = 0;
    while (prefix < n && prefix < m && a[prefix] === b[prefix]) prefix++;
    let suffix = 0;
    while (suffix < n - prefix && suffix < m - prefix && a[n - 1 - suffix] === b[m - 1 - suffix]) suffix++;

    const aMid = a.slice(prefix, n - suffix);
    const bMid = b.slice(prefix, m - suffix);
    const p = aMid.length, q = bMid.length;

    // LCS DP over the changed middle only.
    const dp = Array.from({length: p + 1}, () => new Uint32Array(q + 1));
    for (let i = p - 1; i >= 0; i--) {
      for (let j = q - 1; j >= 0; j--) {
        dp[i][j] = aMid[i] === bMid[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }

    const ops = [];
    let i = 0, j = 0;
    while (i < p && j < q) {
      if (aMid[i] === bMid[j]) { ops.push({kind: 'context', text: aMid[i]}); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push({kind: 'removed', text: aMid[i]}); i++; }
      else { ops.push({kind: 'added', text: bMid[j]}); j++; }
    }
    while (i < p) { ops.push({kind: 'removed', text: aMid[i]}); i++; }
    while (j < q) { ops.push({kind: 'added', text: bMid[j]}); j++; }

    // Re-add prefix/suffix as context so hunks can show surrounding lines.
    const all = [
      ...a.slice(0, prefix).map(text => ({kind: 'context', text})),
      ...ops,
      ...a.slice(n - suffix).map(text => ({kind: 'context', text}))
    ];

    let oldLine = 1, newLine = 1;
    for (const op of all) {
      op.line = op.kind === 'added' ? newLine : oldLine;
      op.oldLine = op.kind === 'added' ? null : oldLine;
      op.newLine = op.kind === 'removed' ? null : newLine;
      if (op.kind !== 'added') oldLine++;
      if (op.kind !== 'removed') newLine++;
    }

    const changed = all.map((op, index) => op.kind === 'context' ? -1 : index).filter(index => index >= 0);
    if (!changed.length) return [];

    // Group changed lines into hunks with up to `context` lines around them.
    const hunks = [];
    let start = Math.max(0, changed[0] - context);
    let end = Math.min(all.length, changed[0] + context + 1);
    for (const index of changed.slice(1)) {
      if (index - context <= end) end = Math.min(all.length, index + context + 1);
      else {
        hunks.push({rows: all.slice(start, end)});
        start = Math.max(0, index - context);
        end = Math.min(all.length, index + context + 1);
      }
    }
    hunks.push({rows: all.slice(start, end)});

    for (const hunk of hunks) {
      const firstOld = hunk.rows.find(row => row.oldLine !== null)?.oldLine ?? oldLine;
      const firstNew = hunk.rows.find(row => row.newLine !== null)?.newLine ?? newLine;
      const oldCount = hunk.rows.filter(row => row.oldLine !== null).length;
      const newCount = hunk.rows.filter(row => row.newLine !== null).length;
      hunk.oldStart = firstOld;
      hunk.newStart = firstNew;
      hunk.oldCount = oldCount;
      hunk.newCount = newCount;
      hunk.header = `@@ -${firstOld},${oldCount} +${firstNew},${newCount} @@`;
    }
    return hunks;
  }

  function diffStats(hunks) {
    let added = 0, removed = 0;
    for (const hunk of hunks) for (const row of hunk.rows) {
      if (row.kind === 'added') added++;
      else if (row.kind === 'removed') removed++;
    }
    return {added, removed};
  }

  // Kept for tests and callers that only need flat changed rows.
  function changedLines(before, after) {
    const rows = [];
    for (const hunk of lineDiff(before, after)) {
      for (const row of hunk.rows) if (row.kind !== 'context') rows.push({kind: row.kind, line: row.line, text: row.text});
    }
    return rows;
  }

  // Resolve an API path to an absolute URL that never inherits credentials.
  // When a page is opened as https://user:pass@host/path/, relative fetch URLs
  // resolve against a base that contains credentials and fetch() throws.
  function apiUrl(path, loc = globalThis.location) {
    if (!loc || typeof loc.origin !== 'string' || !loc.origin || loc.origin === 'null') return path;
    const name = String(path).replace(/^\.?\//, '');
    const dir = loc.pathname.endsWith('/') ? loc.pathname : loc.pathname.replace(/[^/]*$/, '');
    return `${loc.origin}${dir}${name}`;
  }

  function createHttpAdapter(fetcher = fetch, loc = globalThis.location) {
    return {
      async list() { return request(apiUrl('api/pages', loc)); },
      async action(action, args = {}) {
        return request(apiUrl('api/action', loc), {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({action, ...args})
        });
      }
    };
    async function request(url, options) {
      const response = await fetcher(url, options);
      let data;
      try {
        data = await response.json();
      } catch {
        throw Object.assign(new Error('服务器返回了无法读取的结果，输入仍保留。'), {code: 'INVALID_RESPONSE'});
      }
      if (!response.ok) {
        const error = new Error(data.error?.message || '操作未完成，输入仍保留。');
        error.code = data.error?.code || 'REQUEST_FAILED';
        error.status = response.status;
        throw error;
      }
      return data;
    }
  }

  function createDemoAdapter() {
    let revision = 1, draftSeq = 0;
    const pages = [
      {id: 'wiki/about.md', title: '关于协会', content: '# 关于协会\n\n这是管理员编辑流程的示例内容，不是官网正式内容。\n\n我们连接通用人工智能研究者与实践者。\n'},
      {id: 'wiki/meeting.md', title: '学术活动', content: '# 学术活动\n\n在这里试写一则活动介绍。\n\n来源：https://www.agi-society.cn/\n'}
    ];
    const drafts = new Map(), versions = [];
    function snapshot(summary) {
      versions.unshift({revision: String(revision), summary, date: new Date().toISOString(),
        contents: Object.fromEntries(pages.map(p => [p.id, p.content]))});
    }
    snapshot('示例初始内容');
    const fail = (code, message) => { throw Object.assign(new Error(message), {code, status: 409}); };
    return {
      async list() {
        return {pages: pages.map(({id, title}) => ({id, title})), revision: String(revision)};
      },
      async action(action, args = {}) {
        if (action === 'syncStatus') return {state: 'disabled', reason: '演示内容仅保留在当前页面内，未连接服务器或外部托管。'};
        const p = pages.find(p => p.id === args.id);
        if (!p) throw Error('页面不存在');
        const draft = drafts.get(p.id);
        if (action === 'read') {
          const annotated = draft ? {...draft, status: draft.content === p.content ? 'matches-published' : 'draft', stale: draft.baseRevision !== String(revision)} : null;
          return clone({id: p.id, content: p.content, revision: String(revision), draft: annotated});
        }
        if (action === 'saveDraft') {
          if (args.baseRevision !== String(revision)) fail('CONFLICT', '正式内容已有更新，请先比较并重新保存。');
          if ((draft?.draftRevision || null) !== args.expectedDraftRevision) fail('DRAFT_CONFLICT', '草稿已有更新，请先查看最新版。');
          const value = {id: p.id, content: args.content, baseRevision: String(revision), draftRevision: String(++draftSeq)};
          drafts.set(p.id, value);
          return clone(value);
        }
        if (action === 'preview') {
          if (!draft) throw Error('请先保存草稿');
          return clone(draft);
        }
        if (action === 'history') return {versions: versions.map(({revision, summary, date}) => ({revision, summary, date}))};
        if (action === 'readVersion') {
          const v = versions.find(v => v.revision === args.targetRevision);
          if (!v) throw Error('版本不存在');
          return {content: v.contents[p.id], revision: v.revision};
        }
        if (action === 'publish') {
          if (args.expectedRevision !== String(revision)) fail('CONFLICT', '正式内容已有更新，尚未发布。');
          if (!draft || draft.draftRevision !== args.expectedDraftRevision) fail('DRAFT_CONFLICT', '草稿已有更新，尚未发布。');
          p.content = draft.content;
          revision++;
          snapshot('发布内容');
          return {revision: String(revision), publishedToWebsite: false, synced: false};
        }
        if (action === 'restore') {
          if (args.expectedRevision !== String(revision)) fail('CONFLICT', '正式内容已有更新，尚未恢复。');
          const v = versions.find(v => v.revision === args.targetRevision);
          if (!v) throw Error('版本不存在');
          p.content = v.contents[p.id];
          revision++;
          snapshot('恢复历史内容');
          return {revision: String(revision), publishedToWebsite: false, synced: false};
        }
        throw Error('不支持此操作');
      }
    };
  }

  class Session {
    constructor(adapter) {
      this.adapter = adapter;
      this.page = null;
      this.text = '';
      this.savedText = '';
      this.generation = 0;
      this.reconcileRequired = false;
      this.lastMutationResult = null;
      this.mutationOutcomeUnknown = false;
    }
    get dirty() { return this.text !== this.savedText; }
    get draftRelation() {
      const draft = this.page?.draft;
      if (!draft) return 'none';
      if (draft.content === this.page.content) return 'matching';
      if (draft.stale || draft.baseRevision !== this.page.revision) return 'stale';
      return 'current';
    }
    assertWritable() {
      if (this.reconcileRequired) throw Object.assign(new Error('请先载入最新版确认写入结果，不要重复提交。'), {code: 'RECONCILE_REQUIRED'});
    }
    async load(id) {
      const gen = ++this.generation;
      const data = await this.adapter.action('read', {id});
      if (gen !== this.generation) return false;
      this.page = data;
      this.text = data.draft?.content ?? data.content;
      this.savedText = this.text;
      this.reconcileRequired = false;
      this.mutationOutcomeUnknown = false;
      return true;
    }
    async save() {
      this.assertWritable();
      if (!this.page) throw Error('请先选择页面');
      const captured = this.text, id = this.page.id, gen = this.generation;
      let result;
      try {
        result = await this.adapter.action('saveDraft', {
          id, content: captured, baseRevision: this.page.revision,
          expectedDraftRevision: this.page.draft?.draftRevision ?? null
        });
      } catch (error) {
        if (gen !== this.generation) return false;
        if (!error.status || error.status >= 500) {
          this.reconcileRequired = true;
          this.mutationOutcomeUnknown = true;
        }
        throw error;
      }
      if (gen !== this.generation) return false;
      this.page.draft = result;
      this.savedText = captured;
      return true;
    }
    async publish() {
      this.assertWritable();
      if (this.dirty) throw Error('请先保存当前修改，再发布。');
      if (!this.page?.draft) throw Error('没有待发布草稿');
      if (this.draftRelation === 'matching') throw Object.assign(new Error('草稿与正式内容相同，无需重复确认。'), {code: 'NO_CHANGES'});
      if (this.draftRelation === 'stale') throw Object.assign(new Error('草稿基于旧正式版本，请查看变化后保存新修订。'), {code: 'STALE_DRAFT'});
      return this.adapter.action('publish', {
        id: this.page.id, expectedRevision: this.page.revision,
        expectedDraftRevision: this.page.draft.draftRevision
      });
    }
    async commitAndReload(mutation) {
      this.assertWritable();
      const id = this.page.id;
      let result;
      try {
        result = await mutation();
      } catch (error) {
        if (error.code === 'STALE_DRAFT' || error.code === 'NO_CHANGES') throw error;
        if (!error.status || error.status >= 500) {
          this.reconcileRequired = true;
          this.mutationOutcomeUnknown = true;
        }
        throw error;
      }
      this.lastMutationResult = result;
      this.reconcileRequired = true;
      this.mutationOutcomeUnknown = false;
      try {
        await this.load(id);
        return {result, refreshError: null};
      } catch (refreshError) {
        return {result, refreshError};
      }
    }
  }
  return {changedLines, lineDiff, diffStats, apiUrl, createHttpAdapter, createDemoAdapter, Session};
});
