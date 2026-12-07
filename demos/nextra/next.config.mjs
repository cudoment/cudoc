import nextra from 'nextra'
import { cudocRemarkPlugins } from 'cudoc-nextra'
import embed from 'cudoc-remark/embed'
import { libraryLoader } from 'cudoc-remark/loader'
import { documentOptions } from './cudoc.config.mjs'
import { about, demoBase, installedVersion } from '../content/site.mjs'

// What the notice bar says: the release that built these pages and where
// the tour, the guide, the source and the other demos are.
const version = installedVersion(import.meta.dirname, 'nextra')
const demo = about({
  host: 'Nextra',
  version,
  starter: 'official docs starter',
  name: 'nextra',
  guide: 'nextra',
  tour: 'docs/tour/'
})

const withNextra = nextra({
  latex: true,
  search: {
    codeblocks: false
  },
  contentDirBasePath: '/docs',
  mdxOptions: {
    format: 'detect',
    remarkPlugins: [
      ...cudocRemarkPlugins(documentOptions),
      [embed, { sourceRoot: 'src/content', outDir: '.cudoc/documents' }]
    ]
  }
})

export default withNextra({
  reactStrictMode: true,
  // Static files, as GitHub Pages serves them: the documentation site
  // publishes this demo under a path of its own (`docs-site/demos.mjs` sets
  // `CUDOC_DEMO_BASE`), and nothing optimizes images there.
  // One directory per page: the handbook's home, /docs, is also the folder
  // of its other pages, and GitHub Pages answers a folder's address with
  // its index.html rather than with docs.html beside it.
  output: 'export',
  basePath: demoBase.replace(/\/$/, ''),
  trailingSlash: true,
  images: { unoptimized: true },
  // The layout reads the notice bar's text and links from here.
  env: {
    CUDOC_DEMO: JSON.stringify({ ...demo, version })
  },
  pageExtensions: ['js', 'jsx', 'ts', 'tsx', 'md', 'mdx'],
  webpack(config) {
    config.module.rules.push({
      test: /\.mdx?$/,
      use: [libraryLoader('.cudoc/documents')]
    })
    return config
  },
  // The demo installs apart from the workspace root, so Next.js is told
  // which lockfile is this app's.
  outputFileTracingRoot: import.meta.dirname
})
