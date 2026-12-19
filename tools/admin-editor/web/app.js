(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const demo = document.body.dataset.demo === 'true';
  const C = EditorCore;
  const MD = window.EditorMarkdown || (typeof EditorMarkdown !== 'undefined' ? EditorMarkdown : null);
  const adapter = demo ? C.createDemoAdapter() : C.createHttpAdapter();
  const session = new C.Session(adapter);
  let pages = [];
  let view = 'edit';
  let operation = false;
  let composing = false;
  let readOnly = false;
  let reviewWorkflow = false;
  let reviewRole = 'editor';
  let dialogAction = null;
  let autosaveTimer = null;
  let autosaveState = 'idle';
  let autosaveQueued = false;
  let conflictRequiresReload = false;
  let blockedLocalDraftId = null;
  const AUTOSAVE_DELAY_MS = 1200;
  const LOCAL_KEY = 'agi-admin-editor:autosave';
  const dialogForm = $('dialog').querySelector('form');

  $('demo-banner').hidden = true;
  $('mode').textContent = demo ? '离线交互演示' : '本机内容服务 · 非生产后台';

  // Progressive disclosure: show the demo banner only on the first actual feature use.
  let demoNoticeShown = false;
  function revealDemoDisclosure() {
    if (!demo || demoNoticeShown) return;
    demoNoticeShown = true;
    $('demo-banner').hidden = false;
  }

  function notice(text, error = false) {
    $('notice').textContent = text;
    $('notice').classList.toggle('error', error);
    $('notice').hidden = !text;
  }

  function readLocalDraft() {
    try { return JSON.parse(localStorage.getItem(LOCAL_KEY)); } catch { return null; }
  }

  function persistConflictMarker() {
    if (!session.page) return;
    try {
      const saved = readLocalDraft();
      if (saved?.id === session.page.id && saved.text === session.text) {
        localStorage.setItem(LOCAL_KEY, JSON.stringify({...saved, blockedByConflict: true}));
      }
    } catch { /* storage may be unavailable */ }
  }

  function fail(error) {
    if (/CONFLICT/.test(error.code || '') || error.status === 409) {
      conflictRequiresReload = true;
      blockedLocalDraftId = session.page?.id || blockedLocalDraftId;
      persistConflictMarker();
    }
    notice(session.mutationOutcomeUnknown
      ? '未能确认写入结果。输入仍保留；请先载入最新版核对，不要重复提交。'
      : (error.message || '操作未完成，输入仍保留。'), true);
    if (error.status === 409 || /CONFLICT/.test(error.code || '') || session.reconcileRequired) {
      $('conflict').hidden = false;
    }
  }

  function needsRevisionConfirmation() {
    const relation = session.draftRelation;
    return relation === 'stale' || (reviewWorkflow && relation === 'current'
      && ['in-review', 'approved'].includes(session.page.draft.reviewStatus));
  }

  function reviewDescription(draft, relation) {
    if (conflictRequiresReload) return '版本发生冲突，请先保留输入并查看最新版。';
    if (!draft) return '先保存草稿，再提交审核。';
    if (relation === 'stale') return '草稿基于旧正式版本。请由编辑者查看变化、保存新修订，再重新提交审核。';
    if (session.dirty) return '当前修改尚未保存。保存新修订后再提交审核。';
    if (relation === 'matching') return '草稿与正式内容相同，无需重复确认。';
    const revision = String(draft.reviewRevision || '').slice(0, 8);
    if (draft.reviewStatus === 'in-review') return `待审核修订 ${revision}；提交后修改草稿会使本次审核失效。`;
    if (draft.reviewStatus === 'approved') {
      if (draft.reviewRevision !== draft.draftRevision) return '批准记录不属于当前草稿，请保存新修订并重新提交审核。';
      const next = session.reconcileRequired ? '请先载入最新版核对。'
        : readOnly ? '当前为只读。' : '由编辑者确认后才会写入本机内容版本。';
      return `修订 ${revision} 已由模拟审核员批准。${next}`;
    }
    if (draft.reviewStatus === 'returned') return `已退回修改：${draft.reviewReason || '请修订后重新提交。'}`;
    return '草稿尚未提交审核。该状态流程仅用于本机体验，不代表真实人员身份。';
  }

  function update() {
    const p = session.page;
    const dirty = session.dirty;
    const draft = p?.draft;
    const reviewStatus = draft?.reviewStatus || 'draft';
    const relation = session.draftRelation;
    const staleDraft = relation === 'stale';
    let state = '当前为本机正式版本';
    if (relation === 'current') state = '草稿已保存，尚未成为正式版本';
    if (relation === 'matching') state = '草稿与正式内容相同';
    if (dirty) state = '有未保存修改';
    if (staleDraft) state = `${dirty ? '有未保存修改；' : ''}草稿基于旧正式版本，请查看变化后保存新修订。`;
    if (readOnly) state = '只读服务 · 可以查看，不能保存';
    if (conflictRequiresReload) state = '版本发生冲突，输入已保留。请先查看最新版。';
    if (session.reconcileRequired) state = '已完成写入，待读取确认；暂不重复提交';
    if (session.mutationOutcomeUnknown) state = '写入结果未确认，请先载入最新版';
    if (operation) state = '正在处理…';
    $('state').textContent = p ? state : '载入内容后即可开始。';
    const locked = operation || readOnly || session.reconcileRequired || composing || conflictRequiresReload || autosaveState === 'saving';
    const canEdit = !reviewWorkflow || reviewRole === 'editor';
    $('review-simulation').hidden = !reviewWorkflow;
    $('review-role').value = reviewRole;
    $('review-status').textContent = reviewDescription(draft, relation);
    const eventLabels = { 'draft-saved': '保存新草稿', submitted: '提交审核', approved: '模拟批准', returned: '模拟退回' };
    const reviewEvents = Array.isArray(draft?.reviewEvents) ? draft.reviewEvents.slice(-8).reverse() : [];
    $('review-events').replaceChildren();
    for (const event of reviewEvents) {
      const item = document.createElement('li');
      const date = new Date(event.at);
      const timestamp = Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
      item.textContent = `${timestamp} · ${eventLabels[event.action] || '审核状态更新'} · ${String(event.draftRevision || '').slice(0, 8)}${event.reason ? ' · ' + event.reason : ''}`;
      $('review-events').append(item);
    }
    $('review-submit').hidden = !reviewWorkflow || reviewRole !== 'editor';
    $('review-submit').disabled = !p || locked || !canEdit || staleDraft || (!dirty && relation !== 'current')
      || reviewStatus === 'in-review' || reviewStatus === 'approved' || (reviewStatus === 'returned' && draft?.reviewRevision === draft?.draftRevision);
    // Visible while editing; hidden only when a revision is already awaiting review.
    $('review-message-box').hidden = !reviewWorkflow || reviewRole !== 'editor' || reviewStatus === 'in-review';
    const showMessage = reviewWorkflow && reviewRole === 'reviewer' && draft?.reviewMessage;
    $('review-message-view').hidden = !showMessage;
    if (showMessage) renderMarkdown($('review-message-view'), draft.reviewMessage);
    const canDecide = reviewWorkflow && reviewRole === 'reviewer' && reviewStatus === 'in-review'
      && relation === 'current' && draft.reviewRevision === draft.draftRevision && !session.reconcileRequired;
    $('review-approve').hidden = !canDecide;
    $('review-return').hidden = !canDecide;
    $('review-approve').disabled = locked || !canDecide;
    $('review-return').disabled = locked || !canDecide;
    $('save').disabled = !p || locked || !canEdit || (!dirty && !staleDraft);
    $('save').textContent = staleDraft ? '保存新修订…' : '保存草稿';
    $('publish').disabled = relation !== 'current' || dirty || locked || !canEdit
      || (reviewWorkflow && (reviewStatus !== 'approved' || draft.reviewRevision !== draft.draftRevision));
    $('publish').textContent = reviewWorkflow ? '确认本机正式版本…' : '确认本机正式版本…';
    $('editor').disabled = !p || operation || readOnly || !canEdit;
    $('counts').textContent = Array.from(session.text).length.toLocaleString() + ' 字';
    $('history').disabled = !p || operation;
    document.querySelectorAll('.page-button').forEach(b => b.disabled = operation);
    const hunks = p ? C.lineDiff(p.content, session.text) : [];
    const stats = C.diffStats(hunks);
    $('change-count').textContent = stats.added || stats.removed ? `+${stats.added} −${stats.removed}` : '';
    if (view === 'changes') renderDiff(hunks);
    if (view === 'preview') renderPreview(session.text);
    $('autosave-state').textContent = readOnly ? ''
      : autosaveState === 'pending' ? '自动保存待写入…'
        : autosaveState === 'saving' ? '正在自动保存…'
          : autosaveState === 'paused' ? '不会自动覆盖原修订，请比较后手动保存。'
            : autosaveState === 'saved' ? '已自动保存'
              : autosaveState === 'error' ? (locked ? '自动保存未完成，请核对最新版' : '自动保存失败，请手动保存')
                : '';
  }

  function buildInline(nodes, parent) {
    for (const node of nodes) {
      if (node.type === 'text') parent.append(document.createTextNode(node.value));
      else if (node.type === 'code') {
        const code = document.createElement('code');
        code.textContent = node.value;
        parent.append(code);
      } else if (node.type === 'strong') {
        const el = document.createElement('strong');
        buildInline(node.children, el);
        parent.append(el);
      } else if (node.type === 'emphasis') {
        const el = document.createElement('em');
        buildInline(node.children, el);
        parent.append(el);
      } else if (node.type === 'link') {
        if (!MD.isSafeHref(node.href)) { parent.append(document.createTextNode(node.href)); continue; }
        const a = document.createElement('a');
        a.href = node.href;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        buildInline(node.children, a);
        parent.append(a);
      } else parent.append(document.createTextNode(String(node.value ?? '')));
    }
  }

  function renderMarkdown(target, text) {
    target.replaceChildren();
    for (const block of MD.render(text)) {
      let el;
      if (block.type === 'heading') { el = document.createElement(`h${Math.min(6, Math.max(1, block.level))}`); buildInline(block.children, el); }
      else if (block.type === 'paragraph') { el = document.createElement('p'); buildInline(block.children, el); }
      else if (block.type === 'hr') el = document.createElement('hr');
      else if (block.type === 'blockquote') { el = document.createElement('blockquote'); for (const child of block.children) { const p = document.createElement('p'); if (child.children) buildInline(child.children, p); else p.textContent = child.value ?? ''; el.append(p); } }
      else if (block.type === 'codeblock') { el = document.createElement('pre'); const code = document.createElement('code'); code.textContent = block.value; el.append(code); }
      else if (block.type === 'list') {
        el = document.createElement(block.ordered ? 'ol' : 'ul');
        for (const item of block.items) { const li = document.createElement('li'); buildInline(item.children, li); el.append(li); }
      } else { el = document.createElement('p'); el.textContent = String(block.value ?? ''); }
      target.append(el);
    }
  }

  function renderPreview(text) {
    renderMarkdown($('preview'), text);
  }

  function renderDiff(hunks) {
    $('diff').replaceChildren();
    if (!hunks.length) {
      const p = document.createElement('p');
      p.className = 'empty';
      p.textContent = '与正式内容相同。';
      $('diff').append(p);
      return;
    }
    for (const hunk of hunks) {
      const header = document.createElement('div');
      header.className = 'diff-hunk';
      header.textContent = hunk.header;
      $('diff').append(header);
      for (const row of hunk.rows) {
        const el = document.createElement('div');
        el.className = 'diff-row ' + row.kind;
        const oldNo = document.createElement('span');
        oldNo.className = 'diff-line';
        oldNo.textContent = row.oldLine ?? '';
        const newNo = document.createElement('span');
        newNo.className = 'diff-line';
        newNo.textContent = row.newLine ?? '';
        const sign = document.createElement('span');
        sign.className = 'diff-sign';
        sign.textContent = row.kind === 'added' ? '+' : row.kind === 'removed' ? '−' : ' ';
        const text = document.createElement('span');
        text.className = 'diff-text';
        text.textContent = row.text || ' ';
        el.append(oldNo, newNo, sign, text);
        $('diff').append(el);
      }
    }
  }

  function renderPages() {
    const query = $('search').value.trim().toLocaleLowerCase();
    $('pages').replaceChildren();
    for (const p of pages.filter(p => p.title.toLocaleLowerCase().includes(query))) {
      const b = document.createElement('button');
      b.className = 'page-button';
      b.textContent = p.title;
      b.setAttribute('aria-current', session.page?.id === p.id ? 'page' : 'false');
      b.disabled = operation;
      b.onclick = () => select(p.id);
      $('pages').append(b);
    }
    if (!$('pages').children.length) {
      const p = document.createElement('p');
      p.textContent = '没有匹配页面';
      p.className = 'empty';
      $('pages').append(p);
    }
  }

  async function run(fn) {
    if (operation) return;
    operation = true;
    update();
    try {
      await fn();
    } catch (error) {
      fail(error);
    } finally {
      operation = false;
      update();
    }
  }

  function showDialog(title, body, confirmLabel, action) {
    $('dialog-title').textContent = title;
    $('dialog-body').replaceChildren();
    if (typeof body === 'string') {
      const p = document.createElement('p');
      p.textContent = body;
      $('dialog-body').append(p);
    } else {
      $('dialog-body').append(body);
    }
    $('dialog-confirm').hidden = !confirmLabel;
    $('dialog-confirm').textContent = confirmLabel || '确认';
    dialogAction = action || null;
    $('dialog').returnValue = '';
    if (!$('dialog').open) $('dialog').showModal();
  }

  dialogForm.addEventListener('submit', event => {
    const action = dialogAction;
    dialogAction = null;
    if (event.submitter?.value !== 'confirm' || !action) return;
    event.preventDefault();
    $('dialog').close('confirm');
    action();
  });
  $('dialog').addEventListener('cancel', () => { dialogAction = null; });
  $('dialog').addEventListener('close', () => {
    if (session.dirty && !operation && !readOnly && !conflictRequiresReload) scheduleAutosave();
  });

  async function load(id, {serverOnly = false} = {}) {
    await run(async () => {
      const previousText = session.text;
      const blocked = blockedLocalDraftId === id;
      if (await session.load(id)) {
        clearTimeout(autosaveTimer);
        $('title').textContent = pages.find(p => p.id === id)?.title || '正文';
        $('editor').value = session.text;
        $('conflict').hidden = true;
        conflictRequiresReload = false;
        session.reconcileRequired = false;
        autosaveState = 'idle';
        notice('');
        autosaveQueued = false;
        if (blocked) {
          clearLocalDraftForId(id);
          blockedLocalDraftId = null;
        } else if (serverOnly) clearLocalDraft(previousText);
        else restoreLocalDraft();
        renderPages();
      }
    });
  }

  function select(id) {
    if (operation || id === session.page?.id) return;
    if (session.dirty) {
      showDialog('切换页面？',
        '当前文字尚未保存。返回并保存草稿，或确认放弃这次未保存的修改。',
        '放弃修改并切换', () => load(id));
    } else {
      load(id);
    }
  }

  $('search').addEventListener('input', renderPages);
  $('editor').addEventListener('input', () => {
    session.text = $('editor').value;
    saveLocalDraft();
    scheduleAutosave();
    update();
  });
  $('editor').addEventListener('compositionstart', () => { composing = true; update(); });
  $('editor').addEventListener('compositionend', () => { composing = false; scheduleAutosave(); update(); });

  function saveLocalDraft() {
    if (!session.page) return;
    try {
      const previous = readLocalDraft();
      localStorage.setItem(LOCAL_KEY, JSON.stringify({
        id: session.page.id, text: session.text, at: new Date().toISOString(),
        blockedByConflict: conflictRequiresReload || (previous?.id === session.page.id && previous.blockedByConflict === true)
      }));
    } catch { /* storage may be unavailable; server autosave is separate */ }
  }

  function clearLocalDraft(text = session.text) {
    try {
      const saved = JSON.parse(localStorage.getItem(LOCAL_KEY));
      if (saved?.id === session.page.id && saved.text === text) localStorage.removeItem(LOCAL_KEY);
    } catch { /* ignore */ }
  }

  function clearLocalDraftForId(id) {
    try {
      const saved = JSON.parse(localStorage.getItem(LOCAL_KEY));
      if (saved?.id === id) localStorage.removeItem(LOCAL_KEY);
    } catch { /* ignore */ }
  }

  function restoreLocalDraft() {
    if (!session.page) return;
    try {
      const raw = localStorage.getItem(LOCAL_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved?.id === session.page.id && saved.blockedByConflict === true) {
        blockedLocalDraftId = session.page.id;
        conflictRequiresReload = true;
        $('conflict').hidden = false;
        notice('浏览器仍保留并发冲突的本机草稿；编辑框显示服务器版本。请先下载本机副本再对照处理。', true);
        return;
      }
      if (saved?.id === session.page.id && typeof saved.text === 'string' && saved.text !== session.text) {
        notice(`检测到本地未提交的修改（${new Date(saved.at).toLocaleString()}）。已恢复到编辑框；如不需要请撤销。`);
        session.text = saved.text;
        $('editor').value = saved.text;
      }
    } catch { /* ignore malformed local data */ }
  }

  function restoreConflictState() {
    const saved = readLocalDraft();
    if (saved?.id !== session.page?.id || saved.blockedByConflict !== true) return;
    blockedLocalDraftId = session.page.id;
    conflictRequiresReload = true;
    $('conflict').hidden = false;
    notice('浏览器仍保留并发冲突的本机草稿；编辑框显示服务器版本。请先下载本机副本再对照处理。', true);
  }

  function scheduleAutosave() {
    clearTimeout(autosaveTimer);
    if (autosaveState === 'saving') {
      autosaveQueued = true;
      update();
      return;
    }
    if (demo || readOnly || !session.page || session.reconcileRequired || conflictRequiresReload) return;
    if (!session.dirty || needsRevisionConfirmation()) {
      autosaveState = session.dirty ? 'paused' : 'idle';
      return;
    }
    autosaveState = 'pending';
    autosaveTimer = setTimeout(() => { autosave(); }, AUTOSAVE_DELAY_MS);
  }

  async function autosave() {
    autosaveTimer = null;
    if (demo || readOnly || !session.page || session.reconcileRequired || conflictRequiresReload) return;
    if (!session.dirty || composing || operation || needsRevisionConfirmation() || $('dialog').open) { autosaveState = 'idle'; update(); return; }
    const page = session.page;
    autosaveQueued = false;
    autosaveState = 'saving';
    update();
    try {
      if (!await session.save()) return;
      $('conflict').hidden = true;
      if (session.dirty || autosaveQueued) {
        autosaveQueued = false;
        autosaveState = 'idle';
        scheduleAutosave();
      }
      else {
        clearLocalDraft();
        autosaveState = 'saved';
      }
    } catch (error) {
      if (session.page !== page) return;
      autosaveState = 'error';
      if (error.status === 409 || session.reconcileRequired) fail(error);
    }
    update();
  }

  async function save() {
    if ($('save').disabled || composing) return;
    const stale = session.draftRelation === 'stale';
    clearTimeout(autosaveTimer);
    autosaveTimer = null;
    autosaveState = needsRevisionConfirmation() && session.dirty ? 'paused' : 'idle';
    revealDemoDisclosure();
    const write = () => run(async () => {
      await session.save();
      $('conflict').hidden = true;
      autosaveState = 'idle';
      notice(demo ? '示例草稿已保存到当前页面内，刷新即重置。'
        : '草稿已保存到本机内容服务，未成为正式版本，也未对外同步。');
      clearLocalDraft();
    });
    if (needsRevisionConfirmation()) {
      const title = stale ? '以当前正式版本重新保存草稿？' : '修改会使当前审核失效';
      const message = stale
        ? '正式内容已变化。请先查看变化，确认保留的文字仍然适用。保存新修订不会覆盖正式内容。' + (reviewWorkflow ? '旧审核记录会保留，新修订需重新提交审核。' : '')
        : '保存会创建新的草稿修订，并撤回待审核或已批准状态。之后需要重新提交审核。';
      showDialog(title, message, stale ? '重新保存草稿' : '保存新修订', write);
    } else {
      await write();
    }
  }
  $('save').onclick = save;

  $('review-role').addEventListener('change', () => {
    const nextRole = $('review-role').value === 'reviewer' ? 'reviewer' : 'editor';
    if (session.dirty && nextRole !== reviewRole) {
      $('review-role').value = reviewRole;
      notice('请先保存草稿或下载当前文字，再切换本机模拟角色。', true);
      return;
    }
    reviewRole = nextRole;
    update();
  });

  $('review-submit').onclick = () => {
    if (!reviewWorkflow || $('review-submit').disabled || composing) return;
    revealDemoDisclosure();
    clearTimeout(autosaveTimer);
    autosaveState = 'idle';
    run(async () => {
      // Persist the latest text first; otherwise a fresh edit would keep submit disabled.
      if (session.dirty) await session.save();
      if (!session.page?.draft) {
        notice('请先保存草稿，再提交审核。', true);
        return;
      }
      const message = $('review-message').value.trim();
      const id = session.page.id;
      await mutateThenRead(() => adapter.action('submitForReview', {
        id,
        expectedRevision: session.page.revision,
        expectedDraftRevision: session.page.draft.draftRevision,
        message
      }), '已把当前草稿修订加入本机审核流程；这没有认证操作者身份。');
      $('review-message').value = '';
      clearLocalDraft();
    });
  };

  $('review-approve').onclick = () => {
    if ($('review-approve').disabled || composing) return;
    showDialog('批准此草稿修订？',
      '本机流程演示会记录一个模拟审核决定。当前服务没有真实登录或角色权限，不能把此结果用于生产审核。',
      '模拟批准', () => run(async () => {
        const id = session.page.id;
        await mutateThenRead(() => adapter.action('decideReview', {
          id,
          expectedDraftRevision: session.page.draft.draftRevision,
          decision: 'approve'
        }), '演示审核已批准；仍需编辑者切回模拟角色并确认写入本地正式版本。网站没有更新。');
      }));
  };

  $('review-return').onclick = () => {
    if ($('review-return').disabled || composing) return;
    const field = document.createElement('div');
    const label = document.createElement('label');
    label.htmlFor = 'review-return-reason';
    label.textContent = '退回原因';
    const input = document.createElement('textarea');
    input.id = 'review-return-reason';
    input.maxLength = 500;
    input.rows = 4;
    input.required = true;
    input.placeholder = '说明需要作者修改的内容';
    field.append(label, input);
    showDialog('退回草稿修改', field, '退回修改', () => run(async () => {
      const reason = input.value.trim();
      if (!reason) {
        notice('请填写退回原因。', true);
        return;
      }
      const id = session.page.id;
      await mutateThenRead(() => adapter.action('decideReview', {
        id,
        expectedDraftRevision: session.page.draft.draftRevision,
        decision: 'return',
        reason
      }), '草稿已退回模拟编辑者；该状态仅保存在本机原型。');
    }));
  };

  async function mutateThenRead(mutation, successMessage) {
    const outcome = await session.commitAndReload(mutation);
    if (outcome.refreshError) {
      if (outcome.result?.reviewStatus && session.page?.draft) {
        // The mutation reply is authoritative for that completed review event;
        // keep it visible while the failed read leaves newer state unknown.
        session.page.draft = {...session.page.draft, ...outcome.result};
      }
      $('conflict').hidden = false;
      const revision = outcome.result?.revision ?? outcome.result?.draftRevision;
      notice(successMessage + (revision ? ' 版本凭据：' + revision + '。' : '')
        + ' 但读取最新内容失败；请勿重复提交，保留当前文字并载入最新版。', true);
    } else {
      $('editor').value = session.text;
      $('conflict').hidden = true;
      notice(successMessage);
    }
    return outcome.result;
  }

  $('publish').onclick = () => {
    if ($('publish').disabled || composing) return;
    revealDemoDisclosure();
    showDialog('确认成为正式版本？',
      demo ? '这只会更新演示内的正式内容，不会修改任何网站。'
        : '这会把已保存草稿写入服务器内容仓库的正式版本。本原型尚未连接网站构建和上线流程，也不会同步到公开托管平台。',
      '确认正式版本', () => run(() => mutateThenRead(
        () => session.publish(),
        demo ? '演示内正式版本已更新，未修改官网。'
          : '本机内容版本已保存；网站尚未更新，未对外同步。'
      )));
  };

  for (const b of document.querySelectorAll('[data-view]')) {
    b.onclick = () => {
      view = b.dataset.view;
      document.querySelectorAll('[data-view]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      for (const v of ['edit', 'changes', 'preview']) $(v + '-panel').hidden = v !== view;
      update();
    };
  }

  function download() {
    const saved = readLocalDraft();
    const localText = blockedLocalDraftId === session.page?.id && saved?.id === session.page.id && typeof saved.text === 'string'
      ? saved.text : session.text;
    const blob = new Blob([localText], {type: 'text/plain;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = blockedLocalDraftId === session.page?.id ? '冲突中的本机正文.txt' : '未保存的正文.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  $('download-local').onclick = download;
  $('reload').onclick = () => showDialog('载入服务器最新版？',
    '此操作会替换编辑框中的文字。请先下载当前文字留作对照；服务器上的草稿不会被本次读取覆盖。',
    '载入最新版', () => load(session.page.id, {serverOnly: true}));

  $('sync').onclick = () => run(async () => {
    revealDemoDisclosure();
    const data = await adapter.action('syncStatus');
    showDialog('对外同步', data.state === 'disabled'
      ? '尚未启用。' + (data.reason || '')
      : '当前状态：' + data.state + '。此处不等同于官网已上线。');
  });
  $('help').onclick = () => showDialog('先保存，再确认本机正式版本',
    '保存草稿不会公开内容。“查看变化”用 + / − 展示与正式内容的不同。“确认正式版本”只写入本机内容仓库，本原型不执行网站上线或对外同步。文字预览不执行页面代码。键盘可用 Ctrl / ⌘ + S 保存。'
      + ' 全局内容称谓规则：不得用面向学生/下级的称谓称呼教师、导师；涉及上级时可写“副院长”；已毕业且具有导师头衔者，不写“博士”头衔。'
      + (reviewWorkflow ? ' 本机审核演示中的角色切换没有真实身份认证或权限保护。' : ''));

  async function showVersion(id, version) {
    await run(async () => {
      const result = await adapter.action('readVersion', {id, targetRevision: version.revision});
      const contents = document.createElement('div');
      const note = document.createElement('p');
      const pre = document.createElement('pre');
      note.textContent = '恢复会创建新的正式版本，不删除历史。不会上线或对外同步；已有草稿可能需要重新比较。';
      pre.className = 'historical-text';
      pre.textContent = result.content;
      contents.append(note, pre);
      showDialog('历史内容预览', contents, readOnly || session.reconcileRequired || conflictRequiresReload ? null : '恢复为正式版本', () => {
        if (session.dirty) {
          notice('当前仍有未保存修改，请先保存或下载，再进行版本恢复。', true);
          return;
        }
        run(() => mutateThenRead(
          () => adapter.action('restore', {
            id,
            targetRevision: version.revision,
            expectedRevision: session.page.revision
          }),
          demo ? '已恢复演示内的正式内容，未修改官网。' : '已从历史恢复并创建本机内容版本；网站尚未更新，未对外同步。'
        ));
      });
    });
  }

  $('history').onclick = () => run(async () => {
    const id = session.page.id;
    const result = await adapter.action('history', {id});
    const box = document.createElement('div');
    for (const v of result.versions) {
      const row = document.createElement('div');
      row.className = 'version-row';
      const text = document.createElement('div');
      text.textContent = v.summary || '内容更新';
      const date = document.createElement('small');
      date.textContent = new Date(v.date).toLocaleString();
      text.append(date);
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = '查看此版本';
      b.onclick = () => showVersion(id, v);
      row.append(text, b);
      box.append(row);
    }
    if (!result.versions.length) box.textContent = '暂无历史版本';
    showDialog('历史版本', box);
  });

  document.addEventListener('keydown', e => {
    if (e.defaultPrevented || composing || e.isComposing || e.altKey || e.repeat || $('dialog').open) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && session.page) {
      e.preventDefault();
      save();
    }
  });
  window.addEventListener('beforeunload', e => {
    if (session.dirty) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  run(async () => {
    const result = await adapter.list();
    readOnly = result.capabilities?.readOnly === true;
    reviewWorkflow = result.capabilities?.reviewWorkflow === 'local-simulation';
    $('review-simulation').hidden = !reviewWorkflow;
    pages = result.pages;
    renderPages();
    if (pages.length) {
      await session.load(pages[0].id);
      $('title').textContent = pages[0].title;
      $('editor').value = session.text;
      restoreConflictState();
      renderPages();
    } else {
      notice('当前没有允许编辑的页面。');
    }
  });
})();
