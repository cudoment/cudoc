import fs from 'node:fs'
import path from 'node:path'
import { defineConfig } from 'vitepress'
import { loadLibrary } from '@cudoment/cudoc/node/library'
import { markdown } from '../../markdown.mjs'
import { about, demoBase, installedVersion } from '../../../content/site.mjs'

// What the notice above every page says: the release that built these pages
// and where the tour, the guide, the source and the other demos are.
const demo = about({
  host: 'VitePress',
  version: installedVersion(path.resolve(), 'vitepress'),
  starter: 'vitepress init default theme',
  name: 'vitepress',
  guide: 'vitepress',
  tour: 'handbook/tour.html',
})

// The three cudoc features every host demo puts on its home page.
const features = JSON.parse(
  fs.readFileSync(path.resolve('../content/features.json'), 'utf8')
).map(({ title, description, tour, url }) => ({
  title,
  details: description,
  link: tour ? `/handbook/tour#${tour}` : url,
  linkText: tour ? 'See it in the tour' : 'Open the handbook as a PDF'
}))

// https://vitepress.dev/reference/site-config
export default defineConfig({
  title: "cudoc on VitePress",
  description: "One Markdown handbook, with sections reused across pages, richer tables and checked links, built by VitePress.",
  // The documentation site publishes this demo under a path of its own
  // (`docs-site/demos.mjs` sets `CUDOC_DEMO_BASE`).
  base: demoBase,
  markdown: markdown(loadLibrary('.cudoc/documents')),
  transformPageData(pageData) {
    if (pageData.relativePath === 'index.md')
      pageData.frontmatter.features = features
  },
  themeConfig: {
    // https://vitepress.dev/reference/default-theme-config
    demo,
    nav: [
      { text: 'Handbook', link: '/handbook/' },
      { text: 'Feature tour', link: '/handbook/tour' },
      { text: 'Host syntax', link: '/markdown-examples' }
    ],

    sidebar: [
      {
        text: 'Northlight handbook',
        items: [
          { text: 'Northlight Weather API', link: '/handbook/' },
          { text: 'Getting started', link: '/handbook/getting-started' },
          {
            text: 'Reference',
            items: [
              { text: 'Endpoint reference', link: '/handbook/reference/endpoints' },
              { text: 'Rate limits', link: '/handbook/reference/limits' },
              { text: 'Error codes', link: '/handbook/reference/errors' }
            ]
          },
          { text: 'Release notes', link: '/handbook/release-notes' }
        ]
      },
      {
        text: 'cudoc',
        items: [
          { text: 'Feature tour', link: '/handbook/tour' },
          { text: 'Host syntax', link: '/markdown-examples' }
        ]
      }
    ],

    socialLinks: [
      { icon: 'github', link: 'https://github.com/cudoment/cudoc' }
    ]
  }
})
