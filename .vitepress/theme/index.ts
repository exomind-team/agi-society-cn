import DefaultTheme from 'vitepress/theme'
import type { Theme } from 'vitepress'
import { defineAsyncComponent, defineComponent, h, watch } from 'vue'
import { useData, useRoute, withBase } from 'vitepress'
import { presetClient } from '@nolebase/integrations/vitepress/client'
import DocFooterLicense from './components/DocFooterLicense.vue'
import ResearchHome from './components/ResearchHome.vue'
import ResearchNews from './components/ResearchNews.vue'
import KnowledgeMap from './components/KnowledgeMap.vue'
import PeopleProfiles from './components/PeopleProfiles.vue'
import PeopleDirectory from './components/PeopleDirectory.vue'
import ConferenceCoverage from './components/ConferenceCoverage.vue'
import PageRelations from './components/PageRelations.vue'
import PersonProfile from './components/PersonProfile.vue'
import PaperIndex from './components/PaperIndex.vue'
import CommunityLanding from './components/CommunityLanding.vue'
import { newsVisit, samePage } from './news-navigation'

import './styles/custom.css'

// Vite replaces this before bundling, so both modes omit the other mode's UI.
declare const __AGI_PREVIEW__: boolean
const PreviewBadge = __AGI_PREVIEW__ ? defineAsyncComponent(() => import('./components/PreviewBadge.vue')) : null
const CommunityPage = __AGI_PREVIEW__ ? defineAsyncComponent(() => import('./components/CommunityDemo.vue')) : CommunityLanding
const CommunityCitation = __AGI_PREVIEW__ ? defineAsyncComponent(() => import('./components/CommunityCitation.vue')) : null
const Discussion = __AGI_PREVIEW__
  ? defineAsyncComponent(() => import('./components/PreviewDiscussion.vue'))
  : defineAsyncComponent(() => import('./components/GiscusComments.vue'))

const nolebase = presetClient({
  enhancedReadabilities: true,
  highlightTargetedHeading: true,
  inlineLinkPreview: false,
  enhancedMark: true,
  pageProperties: true,
  gitChangelog: false,
  thumbnailHash: false,
  index: false,
})

export default {
  extends: DefaultTheme,
  Layout: defineComponent({
    setup() {
      const route = useRoute()
      const { frontmatter } = useData()
      watch(() => route.path, path => {
        if (!samePage(path, withBase('/news')) && !samePage(path, newsVisit.value?.destination)) newsVisit.value = null
      })
      return () => h(DefaultTheme.Layout, null, {
        'nav-bar-title-after': () => PreviewBadge && h(PreviewBadge),
        'layout-bottom': () => __AGI_PREVIEW__
          ? h('nav', { class: 'preview-tools', 'aria-label': '开发预览工具' }, [h('a', { href: withBase('/community') }, '社区讨论演示')])
          : null,
        'doc-before': () => {
          const visit = newsVisit.value
          return [
            visit && samePage(route.path, visit.destination)
              ? h('a', { class: 'news-return', href: visit.returnTo }, '‹ 返回新闻动态')
              : null,
            h(ConferenceCoverage),
          ]
        },
        'doc-after': () => [
          h(PageRelations),
          CommunityCitation && h(CommunityCitation),
          frontmatter.value.comments !== false && h(Discussion),
        ],
        'doc-footer-before': () => h(DocFooterLicense),
      })
    },
  }),
  enhanceApp(ctx) {
    nolebase?.enhanceApp?.(ctx)
    ctx.app.component('CommunityPage', CommunityPage)
    ctx.app.component('PersonProfile', PersonProfile)
    ctx.app.component('PaperIndex', PaperIndex)
    ctx.app.component('ResearchHome', ResearchHome)
    ctx.app.component('ResearchNews', ResearchNews)
    ctx.app.component('PeopleDirectory', PeopleDirectory)
    ctx.app.component('PeopleProfiles', PeopleProfiles)
    ctx.app.component('KnowledgeMap', KnowledgeMap)
  },
} satisfies Theme
