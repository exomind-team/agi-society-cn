import assert from 'node:assert/strict'
import path from 'node:path'
import { chromium } from 'playwright'
import { expect } from '@playwright/test'

const origin = new URL(process.env.TEST_BASE || 'http://127.0.0.1:4197/').origin
const base = (process.env.TEST_BASE || `${origin}/`).replace(/\/$/, '')
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'msedge' })
const snapshots = process.env.TEST_SCREENSHOTS
const errors = []

const luminance = rgb => rgb.match(/[\d.]+/g).slice(0, 3).map(Number).map(value => {
  const s = value / 255
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
}).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0)
const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05)

try {
  for (const sample of [
    { name: 'desktop-light', viewport: { width: 1440, height: 900 }, colorScheme: 'light' },
    { name: 'desktop-dark', viewport: { width: 1600, height: 720 }, colorScheme: 'dark' },
    { name: 'mobile-light', viewport: { width: 375, height: 812 }, colorScheme: 'light', hasTouch: true },
    { name: 'mobile-dark', viewport: { width: 320, height: 700 }, colorScheme: 'dark', hasTouch: true },
  ]) {
    const { name, ...options } = sample
    const context = await browser.newContext(options)
    try {
      // Only the local artifact is exercised. No live comment widgets or third-party requests.
      await context.route('**/*', request => new URL(request.request().url()).origin === origin ? request.continue() : request.abort())
      const page = await context.newPage()
      page.on('pageerror', error => errors.push(`${name}: ${error.message}`))
      await page.goto(`${base}/`)
      await expect(page.locator('.VPNavBar')).toBeVisible()
      const home = page.locator('.association-home')
      await expect(home.getByRole('heading', { level: 1 })).toHaveText('中国通用人工智能协会')
      await expect(home.getByRole('heading', { name: '最新动态' })).toHaveCount(1)
      await expect(page.locator('.preview-badge, .community-cite')).toHaveCount(0)
      const headlineFont = await home.locator('h1').evaluate(el => getComputedStyle(el).fontFamily)
      const bodyColor = await page.locator('body').evaluate(el => getComputedStyle(el).backgroundColor)
      const meta = await home.locator('.research-meta').evaluate(el => ({ color: getComputedStyle(el).color, size: parseFloat(getComputedStyle(el).fontSize) }))
      assert.ok(meta.size >= 12 && contrast(meta.color, bodyColor) >= 4.5, `${name}: metadata size/contrast`)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name}: home overflows`)
      assert.ok(await page.locator('.feature-poster img').evaluate(img => img.complete && img.naturalWidth > 0), `${name}: poster did not load`)
      if (snapshots) await page.screenshot({ path: path.join(snapshots, `home-${name}.png`) })

      await home.getByRole('link', { name: '人物目录', exact: true }).click()
      await page.waitForURL(/\/wiki\/people\/$/)
      await expect(page.locator('.VPDoc .aside, .news-return')).toHaveCount(0)
      await expect(page.locator('.people-directory h2')).toHaveCount(5)
      assert.equal(await page.locator('.vp-doc h1').evaluate(el => getComputedStyle(el).fontFamily), headlineFont)
      assert.equal(await page.locator('body').evaluate(el => getComputedStyle(el).backgroundColor), bodyColor)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${name}: directory overflows`)
      if (snapshots) await page.screenshot({ path: path.join(snapshots, `people-${name}.png`) })

      const personLink = page.locator('.people-directory').getByRole('link', { name: '刘凯', exact: true })
      if (options.hasTouch) await personLink.tap()
      else { await personLink.focus(); await page.keyboard.press('Enter') }
      await page.waitForURL(/\/wiki\/people\/liu-kai$/)
      await expect(page.locator('.person-continuation').getByRole('link', { name: '人物目录' })).toBeVisible()
      const paper = page.locator('.page-relations').getByRole('link', { name: /双重/ }).first()
      await expect(paper).toBeVisible()
      await paper.click()
      await page.waitForURL(/\/wiki\/papers\/liu-2023-dual-paradigm$/)
      await expect(page.locator('.vp-doc').getByRole('link', { name: '刘凯', exact: true }).first()).toBeVisible()
      console.log(`PASS ${name}: one news list, palette and title consistency, contrast, poster, directory and paper links`)

      if (options.hasTouch) continue
      await page.goto(`${base}/news`)
      await page.getByRole('button', { name: '工程实现', exact: true }).click()
      await page.getByRole('searchbox', { name: '筛选本页资料' }).fill('OpenNARS')
      const entry = page.locator('.research-entry h3 a')
      await expect(entry).toHaveCount(1)
      await entry.click()
      await page.waitForURL(/\/projects\/nars_impl\/ona$/)
      await expect(page.locator('.news-return')).toBeVisible()
      await page.locator('.news-return').click()
      await page.waitForURL(/\/news\?.*#research-index$/)
      await expect(page.getByRole('searchbox', { name: '筛选本页资料' })).toHaveValue('OpenNARS')
      await expect(page.getByRole('button', { name: '工程实现', exact: true })).toHaveAttribute('aria-pressed', 'true')
      await expect(entry).toBeFocused()
      await page.goto(`${base}/projects/nars_impl/ona`)
      await expect(page.locator('.news-return')).toHaveCount(0)
      await page.goto(`${base}/wiki/people/wang-pei`)
      await expect(page.locator('.VPDoc .aside')).toBeHidden()
      await page.getByRole('link', { name: '跳至正文' }).focus()
      await page.keyboard.press('Enter')
      await expect(page.locator('#VPContent')).toBeFocused()
      await page.goto(`${base}/research/nars/theory/gti/`)
      await expect(page.locator('.aside .has-outline')).toBeVisible()
      const articleWidth = await page.locator('.content-container').evaluate(el => el.getBoundingClientRect().width)
      await page.setViewportSize({ ...options.viewport, height: 540 })
      assert.equal(await page.locator('.content-container').evaluate(el => el.getBoundingClientRect().width), articleWidth)
      console.log(`PASS ${name}: source-scoped news return, filter/focus restore, direct article, and height-independent reading width`)
    } finally {
      await context.close()
    }
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
