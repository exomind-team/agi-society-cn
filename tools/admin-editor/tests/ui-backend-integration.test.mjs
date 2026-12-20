import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {createRequire} from 'node:module';
import {ContentStore} from '../server/store.mjs';
const require=createRequire(import.meta.url);
const {Session}=require('../web/core.js');

test('UI Session interoperates with actual Git store including retained draft and restore',async t=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'agi-ui-real-'));
  t.after(()=>fs.rm(root,{recursive:true,force:true}));
  const store=new ContentStore(root),id='content/wiki/test.md';
  await store.initialize({[id]:'原始文字。\n'});
  const adapter={action:(action,args)=>store[action](args)};
  const s=new Session(adapter);
  await s.load(id);
  const original=s.page.revision;
  s.text='更新文字。\n';
  await s.save();
  assert.equal(store.head(),original);
  assert.equal(store.text(id),'原始文字。\n');
  const outcome=await s.commitAndReload(()=>s.publish());
  assert.equal(outcome.refreshError,null);
  assert.equal(outcome.result.publishedToWebsite,false);
  assert.equal(s.page.draft.status,'matches-published');
  assert.equal(s.page.content,'更新文字。\n');
  await s.commitAndReload(()=>adapter.action('restore',{id,targetRevision:original,expectedRevision:s.page.revision}));
  assert.equal(s.page.content,'原始文字。\n');
  assert.equal(s.page.draft.stale,true);
  assert.equal(s.text,'更新文字。\n');
  // Explicitly rebase the retained draft through the latest canonical revision.
  await s.save();
  assert.equal(s.page.draft.baseRevision,s.page.revision);
});

test('restoring a version preserves past approval but requires a fresh review to commit again', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'agi-review-restore-'));
  t.after(() => fs.rm(root, {recursive: true, force: true}));
  const store = new ContentStore(root, {reviewWorkflow: true});
  const id = 'content/wiki/test.md';
  const {revision: initial} = await store.initialize({[id]: '原始文字。'});
  const adapter = {action: (action, args) => store[action](args)};
  const session = new Session(adapter);
  await session.load(id);
  session.text = '候选正文。';
  await session.save();
  const approve = async () => {
    const expectedDraftRevision = session.page.draft.draftRevision;
    await store.submitForReview({id, expectedRevision: session.page.revision, expectedDraftRevision});
    await store.decideReview({id, expectedDraftRevision, decision: 'approve'});
    await session.load(id);
  };
  await approve();
  const approved = await store.draft(id);
  await assert.rejects(store.restore({id, targetRevision: initial, expectedRevision: initial, expectedDraftRevision: approved.draftRevision}),
    {code: 'REVIEW_REQUIRED', status: 409});
  assert.equal(store.head(), initial);
  await session.commitAndReload(() => session.publish());
  const published = store.head();
  await assert.rejects(store.restore({id, targetRevision: initial, expectedRevision: published, expectedDraftRevision: 'other'}),
    {code: 'DRAFT_CONFLICT', status: 409});
  await store.restore({id, targetRevision: initial, expectedRevision: published, expectedDraftRevision: approved.draftRevision});
  await session.load(id);
  const restored = store.head();
  await assert.rejects(session.publish(), {code: 'STALE_DRAFT'});
  await assert.rejects(store.publish({id, expectedRevision: restored, expectedDraftRevision: approved.draftRevision}),
    {code: 'VERSION_CONFLICT', status: 409});
  assert.equal(store.head(), restored);
  assert.equal(session.text, approved.content);
  await session.save();
  const revised = await store.draft(id);
  assert.notEqual(revised.draftRevision, approved.draftRevision);
  assert.deepEqual(revised.reviewEvents.slice(0, -1), approved.reviewEvents);
  await assert.rejects(session.publish(), {code: 'REVIEW_REQUIRED', status: 409});
  await approve();
  await session.commitAndReload(() => session.publish());
  assert.equal(store.text(id), approved.content);
  assert.deepEqual((await store.history({id})).versions.map(v => v.revision), [store.head(), restored, published, initial]);
});
