import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'

const previewOnly = ['preview-badge', 'preview-discussion-note', 'preview-tools', 'community-cite', '先锋体验版', '仅本机草稿']
const formalOnly = ['https://giscus.app/client.js']

export function checkSiteMode(outDir, preview) {
  const home = readFileSync(path.join(outDir, 'index.html'), 'utf8')
  if (!home.includes('class="research-home association-home"')) {
    throw new Error('Site mode check requires the built association homepage')
  }

  const files = readdirSync(outDir, { recursive: true })
    .filter(file => /\.(?:html|m?js|css|json)$/i.test(file))

  if (preview && !home.includes('class="preview-badge"')) {
    throw new Error('Preview build is missing its site-wide badge')
  }

  const forbidden = preview ? formalOnly : previewOnly
  for (const file of files) {
    const contents = readFileSync(path.join(outDir, file), 'utf8')
    const unexpected = forbidden.find(value => contents.includes(value))
    if (unexpected) throw new Error(`Unexpected ${preview ? 'formal' : 'preview'} marker in ${file}: ${unexpected}`)
  }
  return files.length
}
