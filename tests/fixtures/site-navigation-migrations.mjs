// Old audits freeze graph keys, including the link syntax. Only these navigation
// edges changed when the directory became the single entry. Content/evidence edges
// still match exactly. Site design tests verify the corresponding rendered links.
const directory = '/wiki/people/'
const moved = new Map([
  ['/', ['/contact/team']],
  ['/about/', ['/contact/team']],
  ['/about/people', ['/about/team']],
  ['/about/team', ['/about/people', directory]],
  ['/contact/', ['/contact/team', '/about/people']],
  ['/contact/documents_and_qq_group', ['/about/people']],
])
const converted = new Map([
  ['/', ['/wiki/', '/learn/map', '/contact/contributing/formats']],
  ['/learn/map', ['/wiki/']],
])

export function isSiteNavigationMigration(key, current) {
  const [from, to, role, rule, source, status, confidence] = JSON.parse(key)
  if (role !== 'link' || !['explicit-wikilink', 'explicit-markdown-link'].includes(rule) || source !== from || status !== 'confirmed' || confidence !== 'explicit') return false
  const next = moved.get(from)?.includes(to) ? directory : converted.get(from)?.includes(to) ? to : null
  return next !== null && current.has(JSON.stringify([from, next, role, 'explicit-wikilink', source, status, confidence]))
}
