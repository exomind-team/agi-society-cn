// Runs the actual SFC setup with controlled browser state; not DOM evidence.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc'
import { transformSync } from 'esbuild'
import * as vue from 'vue'

const root = new URL('../', import.meta.url)
const read = file => fs.readFileSync(new URL(file, root), 'utf8')
const entries = JSON.parse(read('data/research-preview.json'))
const { descriptor } = parse(read('.vitepress/theme/components/ResearchNews.vue'))
const script = compileScript(descriptor, { id: 'news-test' })
const compile = source => transformSync(source, { loader: 'ts', format: 'cjs' }).code
const navigation = compile(read('.vitepress/theme/news-navigation.ts'))
const component = compile(script.content)

function harness({ href = 'https://wiki.example/news', base = '/', visit = null, targets = new Map() } = {}) {
  const location = new URL(href)
  const listeners = new Map(), mounted = [], unmounted = []
  const nav = { exports: {} }
  new Function('require', 'module', navigation)(() => vue, nav)
  nav.exports.newsVisit.value = visit
  const imports = id => {
    if (id === 'vue') return { ...vue, onMounted: fn => mounted.push(fn), onUnmounted: fn => unmounted.push(fn) }
    if (id === 'vitepress') return { withBase: value => base + value.slice(1) }
    if (id === '../news-navigation') return nav.exports
    assert.ok(id.endsWith('research-preview.json'), id)
    return entries
  }
  const history = { state: { scrollPosition: 125 }, replaceState(_, __, url) { location.href = String(url) } }
  const window = { addEventListener: (key, fn) => listeners.set(key, fn), removeEventListener: key => listeners.delete(key) }
  const document = { getElementById: id => targets.get(id) }
  const module = { exports: {} }
  new Function('require', 'module', 'location', 'history', 'window', 'document', component)(imports, module, location, history, window, document)
  const scope = vue.effectScope()
  const state = scope.run(() => module.exports.default.setup({}, { expose() {} }))
  mounted.forEach(fn => fn())
  return { state, location, history, listeners, visit: nav.exports.newsVisit, samePage: nav.exports.samePage,
    unmount() { unmounted.forEach(fn => fn()); scope.stop() } }
}

test('filters synchronize the URL, ignore invalid categories and recover from no results', async t => {
  const h = harness({ href: 'https://wiki.example/news?keep=yes' })
  t.after(h.unmount)
  assert.equal(h.state.filtered.value.length, entries.length)
  h.state.choose('工程实现'); h.state.choose('工程实现')
  assert.equal(h.location.searchParams.get('topic'), '工程实现')
  assert.deepEqual(h.state.filtered.value.map(e => e.id), entries.filter(e => e.category === '工程实现').map(e => e.id))
  h.state.choose('全部'); h.state.query.value = '  nArS  '
  assert.equal(h.location.searchParams.get('q'), '  nArS  ')
  assert.ok(h.state.filtered.value.length > 0)
  h.state.query.value = 'NO_MATCH_xyz987'
  assert.equal(h.state.filtered.value.length, 0)
  let focused = 0
  h.state.searchInput.value = { focus() { focused++ } }
  await h.state.reset()
  assert.equal(h.state.filtered.value.length, entries.length)
  assert.equal(focused, 1)
  assert.equal(h.location.search, '?keep=yes')
  assert.deepEqual(h.history.state, { scrollPosition: 125 })
  h.location.href = 'https://wiki.example/news?topic=invalid&q=NARS'
  h.listeners.get('popstate')()
  assert.equal(h.state.topic.value, '全部')
  assert.equal(h.state.query.value, 'NARS')
  h.unmount()
  assert.equal(h.listeners.size, 0)
})

test('return context survives router capture, stays on the deployment base, and ignores modified clicks', t => {
  const h = harness({ href: 'https://wiki.example/base/news?keep=yes', base: '/base/' })
  t.after(h.unmount)
  h.state.choose('工程实现'); h.state.query.value = 'nars'
  const currentTarget = { pathname: '/base/projects/nars_impl/ona', id: 'news-ona-2024' }
  h.state.remember({ button: 0, ctrlKey: true, currentTarget })
  assert.equal(h.visit.value, null)
  h.location.pathname = currentTarget.pathname
  h.location.search = ''
  h.state.remember({ button: 0, currentTarget })
  const target = new URL(h.visit.value.returnTo, h.location.origin)
  assert.equal(target.pathname, '/base/news')
  assert.equal(target.searchParams.get('keep'), 'yes')
  assert.equal(target.searchParams.get('topic'), '工程实现')
  assert.equal(target.searchParams.get('q'), 'nars')
  assert.equal(target.hash, '#research-index')
  assert.equal(h.visit.value.focusId, currentTarget.id)
  assert.ok(h.samePage('/base/projects/nars_impl/ona.html', h.visit.value.destination))
  assert.ok(!h.samePage('/base/wiki/people/', h.visit.value.destination))
})

test('return to a link in a disclosure opens it before moving focus', async t => {
  const disclosure = { open: false }
  let focused = 0
  const target = { closest: selector => selector === 'details' ? disclosure : {}, focus() { assert.ok(disclosure.open); focused++ } }
  const h = harness({ href: 'https://wiki.example/news?q=NARS#research-index',
    visit: { focusId: 'news-related' }, targets: new Map([['news-related', target]]) })
  t.after(h.unmount)
  await vue.nextTick()
  assert.equal(focused, 1)
  assert.equal(h.visit.value, null)
  assert.deepEqual(compileTemplate({ source: descriptor.template.content, filename: 'ResearchNews.vue', id: 'news-test' }).errors, [])
})
