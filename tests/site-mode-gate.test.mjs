import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import { checkSiteMode } from '../scripts/check-site-mode.mjs'

const home = '<div class="research-home association-home"></div>'

test('release gate checks HTML and bundles, not just the homepage', t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'agi-site-mode-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const write = (file, content) => writeFileSync(path.join(dir, file), content)
  write('index.html', home)
  write('app.js', 'const official = true')
  assert.equal(checkSiteMode(dir, false), 2)
  write('app.js', 'const draft = "仅本机草稿"')
  assert.throws(() => checkSiteMode(dir, false), /Unexpected preview marker in app\.js/)
  write('app.js', '')
  assert.throws(() => checkSiteMode(dir, true), /missing its site-wide badge/)
  write('index.html', home + '<span class="preview-badge">先锋体验版</span>')
  assert.equal(checkSiteMode(dir, true), 2)
  write('app.js', 'const comments = "https://giscus.app/client.js"')
  assert.throws(() => checkSiteMode(dir, true), /Unexpected formal marker in app\.js/)
})
