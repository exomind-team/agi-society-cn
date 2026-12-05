import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'
import { parse } from 'parse5'
import { buildRelations, readPages, readPeople } from '../.vitepress/relations/index.mjs'
import { editorialPaper, editorialPerson, industrialPaper } from './fixtures/editorial-additions.mjs'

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

test('Zhang Tao is listed in the member group and linked to the six original report rows', () => {
  const person = `/wiki/people/${editorialPerson.id}`
  const directory = section(page('/wiki/people/'), 'people-directory')
  const [members] = all(directory, node => attr(node, 'aria-labelledby') === '会员组')
  assert.ok(pointsTo(members, '/wiki/people/', person))

  const reports = [
    ['/conference/annual/2023', 'report-fce713f5104f', '人工智能与语言理论的双向回归'],
    ['/conference/annual/2024', 'report-87258b9231d9', 'AGI主动视觉研究进展'],
    ['/conference/annual/2025', 'report-4590aa33cf5f', '觉之源'],
    ['/conference/annual/2026', 'report-3ccf0e165731', '脑机接口技术发展预测'],
    ['/conference/group/2023-2024', 'report-f47fa8481005', '基于整体视角的尝试（一）'],
    ['/conference/group/2023-2024', 'report-0bb3ac9b5e95', '基于整体视角的尝试（二）'],
  ]
  const doc = page(person)
  const profile = section(doc, 'vp-doc')
  const relations = section(doc, 'page-relations')
  assert.match(text(profile), /中国通用人工智能协会会员/)
  assert.ok(pointsTo(profile, person, '/conference/annual/2023#年会海报'))
  assert.match(text(profile), /研究方向包括心理健康、心理学、认知科学、哲学、教育学和脑机接口/)
  assert.ok(all(profile, node => node.tagName === 'h2' && attr(node, 'id') === '从报告读起' && text(node).includes('参会与报告')).length)
  for (const [route, anchor, title] of reports) {
    const [row] = all(page(route), node => node.tagName === 'tr' && attr(node, 'id') === anchor)
    assert.ok(row, `${route}#${anchor}`)
    assert.ok(text(row).includes(title), title)
    assert.ok(pointsTo(row, route, person), route)
    assert.ok(pointsTo(profile, person, `${route}#${anchor}`), anchor)
    assert.ok(pointsTo(relations, person, `${route}#${anchor}`), anchor)
  }
  assert.ok(pointsTo(section(page('/research/aca'), 'vp-doc'), '/research/aca', person))
  assert.ok(pointsTo(section(page('/about/team'), 'vp-doc'), '/about/team', person))
})

test('the confirmed paper links both authors and the index; same-name records stay off the person page', () => {
  const person = `/wiki/people/${editorialPerson.id}`
  const profile = section(page(person), 'vp-doc')
  const paper = section(page(editorialPaper), 'vp-doc')
  assert.ok(pointsTo(section(page('/wiki/papers/'), 'vp-doc'), '/wiki/papers/', editorialPaper))
  assert.ok(pointsTo(profile, person, editorialPaper))
  assert.ok(pointsTo(paper, editorialPaper, person))
  assert.ok(pointsTo(paper, editorialPaper, '/wiki/people/liu-kai'))
  assert.ok(pointsTo(section(page('/wiki/people/liu-kai'), 'page-relations'), '/wiki/people/liu-kai', editorialPaper))
  assert.match(text(paper), /渤海大学教育科学学院/)
  assert.ok(text(paper).includes('10.13831/j.cnki.issn.1672-8254.2023.05.018'))
  assert.ok(links(paper).some(link => attr(link, 'href') === 'https://www.cnki.com.cn/Article/CJFDTotal-ZAIE202305019.htm'))
  assert.doesNotMatch(text(profile), /同校同名题录/)
  const profileLinks = links(profile).map(link => new URL(attr(link, 'href'), urlFor(person)))
  assert.ok(!profileLinks.some(url => url.hostname.endsWith('.cnki.com.cn') && url.pathname.startsWith('/Article/')))
  const relationPanel = section(page(person), 'page-relations')
  assert.ok(pointsTo(relationPanel, person, editorialPaper))
  assert.ok(pointsTo(relationPanel, person, `${editorialPaper}#署名与来源`))
  const authorships = buildRelations({ pages: readPages('content'), people: readPeople() }).edges
    .filter(edge => edge.role === 'author' && edge.to === person)
  assert.deepEqual(authorships.map(({ from, status, confidence }) => ({ from, status, confidence })), [
    { from: editorialPaper, status: 'confirmed', confidence: 'cnki-record' },
    { from: industrialPaper, status: 'confirmed', confidence: 'publisher-record' },
  ])
})

test('the industrial specialization paper has one indexed entry and five evidenced person links', () => {
  const body = section(page(industrialPaper), 'vp-doc')
  const headings = all(body, node => node.tagName === 'h1')
  assert.equal(headings.length, 1)
  const title = headings[0].childNodes.filter(node => !hasClass(node, 'header-anchor')).map(text).join('').trim()
  assert.equal(title, '“通用”的专用化：通用人工智能的工业应用探索')
  assert.match(text(body), /The Specialization of AGI: Exploration of Industrial Applications for General Artificial Intelligence/)
  const [byline] = all(body, node => node.tagName === 'p' && text(node).includes('Tao Zhang'))
  assert.ok(byline)
  assert.equal(text(byline), '张涛（Tao Zhang）、孙常新（Changxin Sun）、王涛（Tao Wang）、吴震宇（Zhenyu Wu）、莫克陶（Ketao Mo）、沈伟林（Weilin Shen）、王培（Pei Wang）、刘凯（Kai Liu）')
  assert.match(text(body), /英文正式发表稿/)
  assert.match(text(body), /中文内部版本不公开/)
  assert.match(text(body), /作者中文名由维护者确认/)
  assert.doesNotMatch(text(body), /不视为与出版排印版逐字一致|不据拼音推定中文姓名/)
  const authors = ['Tao Zhang', 'Changxin Sun', 'Tao Wang', 'Zhenyu Wu', 'Ketao Mo', 'Weilin Shen', 'Pei Wang', 'Kai Liu']
  const positions = authors.map(name => text(byline).indexOf(name))
  assert.ok(positions.every((position, index) => position >= 0 && (index === 0 || position > positions[index - 1])), 'Keep all eight authors in the published order')
  assert.match(text(body), /AILA 2024/)
  assert.match(text(body), /2248.*316–323/)
  assert.match(text(body), /2025 年 1 月 31 日/)
  assert.ok(links(body).some(link => attr(link, 'href') === 'https://doi.org/10.1007/978-981-96-0354-1_27'))
  assert.ok(links(body).some(link => attr(link, 'href') === 'https://api.crossref.org/works/10.1007/978-981-96-0354-1_27'))
  const index = section(page('/wiki/papers/'), 'vp-doc')
  assert.equal(links(index).filter(link => new URL(attr(link, 'href'), urlFor('/wiki/papers/')).href === urlFor(industrialPaper).href).length, 1)
  const authorships = buildRelations({ pages: readPages('content'), people: readPeople() }).edges
    .filter(edge => edge.from === industrialPaper && edge.role === 'author')
  assert.deepEqual(authorships.map(edge => edge.to).toSorted(), ['liu-kai', 'sun-changxin', 'wang-pei', 'wang-tao', 'zhang-tao'].map(id => `/wiki/people/${id}`))
  for (const edge of authorships) {
    assert.equal(edge.status, 'confirmed')
    assert.equal(edge.confidence, 'publisher-record')
    assert.equal(edge.source, `${industrialPaper}#署名与来源`)
    assert.ok(pointsTo(body, industrialPaper, edge.to))
    assert.ok(pointsTo(section(page(edge.to), 'page-relations'), edge.to, industrialPaper))
    assert.ok(pointsTo(section(page(edge.to), 'page-relations'), edge.to, edge.source))
  }
  assert.ok(pointsTo(section(page('/wiki/people/zhang-tao'), 'vp-doc'), '/wiki/people/zhang-tao', industrialPaper))
  assert.match(text(body), /复现/)
  assert.match(text(body), /未转载/)
  assert.ok(!links(body).some(link => /\.pdf(?:[?#]|$)/i.test(attr(link, 'href'))), 'No attachment or full-text PDF is republished')
})
