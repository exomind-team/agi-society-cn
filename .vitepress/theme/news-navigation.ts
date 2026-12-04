import { shallowRef } from 'vue'

interface NewsVisit {
  destination: string
  returnTo: string
  focusId: string
}

// A navigation context in the current tab, not a site-wide back link.
export const newsVisit = shallowRef<NewsVisit | null>(null)

export function samePage(path: string, other?: string) {
  const clean = (value: string) => value.replace(/(?:\/index)?\.html$/, '').replace(/\/$/, '')
  return other !== undefined && clean(path) === clean(other)
}
