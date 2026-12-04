import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { parse } from 'parse5'
import { readPeople } from '../.vitepress/relations/index.mjs'

const outDir = process.env.TEST_DIST || 'dist'
const base = process.env.VITEPRESS_BASE || '/agi-society-cn/'
const origin = 'https://site.invalid'
const urlFor = route => new URL(base + route.replace(/^\//, ''), origin)
const attr = (node, name) => node.attrs?.find(field => field.name === name)?.value
const hasClass = (node, name) => attr(node, 'class')?.split(/\s+/).includes(name)
const all = (node, predicate) => [...(predicate(node) ? [node] : []), ...(node.childNodes || []).flatMap(child => all(child, predicate))]
const text = node => node.nodeName === '#text' ? node.value : (node.childNodes || []).map(text).join('')
const links = node => all(node, child => child.tagName === 'a' && attr(child, 'href'))

function page(route, directory = outDir) {
  const file = route.endsWith('/') ? route + 'index.html' : route + '.html'
  return parse(fs.readFileSync(path.join(directory, file.replace(/^\//, '')), 'utf8'))
}

function section(doc, className) {
  const [element] = all(doc, node => hasClass(node, className))
  assert.ok(element, `Missing ${className}`)
  return element
}

function pointsTo(node, from, to) {
  const target = urlFor(to)
  return links(node).some(link => new URL(attr(link, 'href'), urlFor(from)).href === target.href)
}

test('the homepage presents one uncluttered association, news, and people path', () => {
  const doc = page('/')
  const main = section(doc, 'association-home')
  assert.deepEqual(all(main, node => node.tagName === 'h1').map(text), ['中国通用人工智能协会'])
  assert.equal(all(doc, node => node.tagName === 'main').length, 1)
  assert.equal(all(doc, node => hasClass(node, 'home-news-teaser')).length, 1)
  assert.equal(all(section(doc, 'home-news-teaser__list'), node => node.tagName === 'li').length, 3)
  assert.equal(all(doc, node => hasClass(node, 'home-explore')).length, 1)
  assert.equal(all(doc, node => attr(node, 'id') === '继续浏览').length, 1)
  for (const target of ['/wiki/people/', '/wiki/papers/', '/wiki/', '/learn/map', '/contact/contributing/formats']) {
    assert.ok(pointsTo(section(doc, 'home-explore'), '/', target), target)
  }
  for (const target of ['/news', '/conference/annual/', '/conference/group/', '/conference/annual/2026#年会海报']) {
    assert.ok(pointsTo(main, '/', target), target)
  }
  assert.equal(all(doc, node => attr(node, 'name') === 'robots' && attr(node, 'content')?.includes('noindex')).length, 0)
  assert.equal(all(doc, node => hasClass(node, 'preview-badge')).length, 0)
  assert.equal(all(doc, node => hasClass(node, 'news-return')).length, 0)
})

test('the knowledge portal, map and source-backed person pages connect in both directions', () => {
  const find = route => section(page(route), 'vp-doc')
  const portal = find('/wiki/')
  const map = find('/learn/map')
  assert.ok(pointsTo(portal, '/wiki/', '/learn/map#完整目录'))
  assert.ok(pointsTo(map, '/learn/map', '/wiki/'))
  for (const route of ['/wiki/', '/learn/map', '/about/', '/contact/', '/wiki/papers/']) {
    assert.ok(pointsTo(find(route), route, '/wiki/people/'), route)
  }
  for (const route of ['/wiki/', '/wiki/people/', '/wiki/papers/', '/learn/map', '/news']) {
    const pageShell = section(page(route), 'VPDoc')
    assert.equal(all(pageShell, node => hasClass(node, 'aside')).length, 0, route)
    assert.ok(!hasClass(pageShell, 'has-sidebar'), route)
  }
  const directory = section(page('/wiki/people/'), 'people-directory')
  const groups = all(directory, node => node.tagName === 'h2').map(text)
  assert.deepEqual(groups, ['创办人', '专家组', '秘书组', '会员组', '其他已建档人物'])
  const memberGroup = all(directory, node => attr(node, 'aria-labelledby') === '会员组')[0]
  assert.ok(all(memberGroup, node => node.tagName === 'span' && text(node) === '陈礼军').length, 'Keep listed names without inventing person pages')
  assert.equal(links(directory).length, readPeople().length)
  for (const person of readPeople()) {
    assert.ok(pointsTo(directory, '/wiki/people/', person.href), person.name)
    assert.ok(pointsTo(find(person.href), person.href, '/wiki/people/'), person.name)
  }
  const paper = '/wiki/papers/liu-2023-dual-paradigm'
  const person = '/wiki/people/liu-kai'
  assert.ok(pointsTo(find('/conference/'), '/conference/', person), 'Reused meeting notes keep the person destination')
  assert.ok(pointsTo(find(paper), paper, person))
  assert.ok(pointsTo(section(page(person), 'page-relations'), person, paper))
  for (const old of ['/about/people', '/about/team', '/contact/team', '/community']) {
    assert.ok(!pointsTo(section(page('/learn/map'), 'knowledge-groups'), '/learn/map', old), old)
    assert.ok(!pointsTo(section(page('/'), 'VPNav'), '/', old), old)
  }
})

test('old people URLs, citations and deep links still resolve without JS', () => {
  const routes = {
    '/about/people': ['协会人物资料', '照片与引用说明', 'liu-kai', 'liu-kai-source-1'],
    '/about/team': ['协会成员', '王培', '个人访谈', '那孜古力·斯拉木-那迪', 'wiki-people-naziguli-slam-那孜古力·斯拉木'],
    '/contact/team': ['研究团队', '王培', '刘凯', '徐英瑾', '那孜古力·斯拉木-那迪', '魏屹东', '李祥'],
  }
  for (const [old, anchors] of Object.entries(routes)) {
    const doc = page(old)
    const body = section(doc, 'vp-doc')
    assert.ok(pointsTo(body, old, '/wiki/people/'), old)
    for (const id of anchors) assert.equal(all(body, node => attr(node, 'id') === id).length, 1, `${old}#${id}`)
    if (!process.env.TEST_BASELINE_DIST) continue

    const previous = section(page(old, process.env.TEST_BASELINE_DIST), 'vp-doc')
    for (const before of all(previous, node => attr(node, 'id'))) {
      const id = attr(before, 'id')
      assert.ok(all(body, node => attr(node, 'id') === id).length, `${old} lost published anchor ${id}`)
    }
    const retained = new Set(links(body).map(node => attr(node, 'href')))
    for (const before of links(previous)) {
      const href = attr(before, 'href')
      if (/^(?:https?:|mailto:|tel:)/i.test(href)) assert.ok(retained.has(href), `${old} lost source ${href}`)
    }
  }
})
