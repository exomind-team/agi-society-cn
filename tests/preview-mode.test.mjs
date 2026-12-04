// A build/SSR contract test, not a browser or network-execution test.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import matter from 'gray-matter'
import { isDiscoverable } from '../.vitepress/relations/index.mjs'
import { parse as parseHtml } from 'parse5'
import { checkSiteMode } from '../scripts/check-site-mode.mjs'

const read = file => fs.readFileSync(file, 'utf8')
const attrs = node => Object.fromEntries((node.attrs || []).map(attr => [attr.name, attr.value]))
const all = (node, predicate) => [...(predicate(node) ? [node] : []), ...(node.childNodes || []).flatMap(child => all(child, predicate))]
const outDir = process.env.TEST_DIST || 'dist'
const branch = process.env.VITEPRESS_EDIT_BRANCH || 'dot/dev-agi-society-cn-20261019'
const expectedEdit = `https://github.com/exomind-team/agi-society-cn/edit/${branch}/content/:path`
assert.ok(checkSiteMode(outDir, true) > 0)
let pages = 0, standalone = 0, editLinks = 0
for (const file of fs.readdirSync(outDir, { recursive: true }).filter(file => file.endsWith('.html'))) {
  const html = read(path.join(outDir, file)), document = parseHtml(html)
  const match = html.match(/window\.__VP_SITE_DATA__=JSON\.parse\(("(?:\\.|[^"\\])*")\)/)
  for (const node of all(document, node => node.tagName === 'script')) assert.ok(!attrs(node).src?.includes('giscus.app'), `Live Giscus script: ${file}`)
  assert.equal(all(document, node => ['giscus-widget', 'giscus-wrapper'].includes(node.tagName) || (attrs(node).class || '').split(' ').includes('giscus-wrapper')).length, 0, `Rendered Giscus instance: ${file}`)
  if (!match) { standalone++; continue }
  const site = JSON.parse(JSON.parse(match[1]))
  assert.equal(site.base, '/', `Wrong deployment base: ${file}`)
  assert.equal(site.themeConfig.previewEnvironment, true, `Preview flag missing: ${file}`)
  assert.equal(site.themeConfig.editLink.pattern, expectedEdit, `Wrong edit branch: ${file}`)
  assert.ok(all(document, node => node.tagName === 'meta' && attrs(node).name === 'robots' && attrs(node).content.includes('noindex')).length, `Preview must not be indexed: ${file}`)
  for (const node of all(document, node => node.tagName === 'a' && attrs(node).href?.includes('/agi-society-cn/edit/'))) {
    assert.ok(attrs(node).href.startsWith(expectedEdit.replace(':path', '')), `Rendered edit link leaves feature branch: ${file}`)
    editLinks++
  }
  for (const node of all(document, node => node.tagName === 'a' && attrs(node).href?.startsWith('/agi-society-cn/'))) assert.fail(`Wrong root-relative site path: ${file}: ${attrs(node).href}`)
  pages++
}
const markdown = fs.readdirSync('content', { recursive: true }).filter(file => file.endsWith('.md')).length
assert.equal(pages, markdown + 1, 'Every Markdown page plus 404 must carry the preview configuration')
const unlisted = fs.readdirSync('content', { recursive: true }).filter(file => file.endsWith('.md') && !isDiscoverable(matter(read(path.join('content', file))).data)).length
assert.ok(editLinks >= markdown - unlisted - 2)
console.log(`PASS ${pages} VitePress HTML files: preview=true, base=/, feature-branch edit configuration; ${editLinks} rendered feature-branch edit links; ${standalone} standalone HTML; no live/rendered Giscus instance.`)

assert.match(read(path.join(outDir, 'wiki/index.html')), /class="preview-discussion-note"/)
assert.doesNotMatch(read(path.join(outDir, 'contact/index.html')), /class="preview-discussion-note"/)
assert.match(read(path.join(outDir, 'index.html')), /class="preview-tools"[^>]*><a href="\/community"/)
assert.match(read(path.join(outDir, 'community.html')), /id="community-editor"/)
console.log('PASS preview-only discussion, dedicated demo link, demo shell and comments-disabled page; no Giscus bundle.')
